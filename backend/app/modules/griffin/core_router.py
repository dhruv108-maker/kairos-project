"""Kairos-authenticated proxy for Griffin Academic workspace evaluation."""
from __future__ import annotations

import json
from uuid import uuid4
from typing import Any

from sqlalchemy import select

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from app.api.dependencies import CurrentAccount, DbSession, account_roles
from app.core.config import settings
from app.modules.griffin.inference_client import GriffinInferenceClient, GriffinInferenceError
from app.models.griffin_workspace import GriffinWorkspaceRecord

router = APIRouter(prefix="/griffin/core", tags=["Griffin Core"])

CORE_ROLES = {"STUDENT", "FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"}
MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_REPORT_COUNT = 30


async def _authorise(account: CurrentAccount, db: DbSession) -> None:
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if not roles.intersection(CORE_ROLES):
        raise HTTPException(status_code=403, detail="Griffin Core access is not permitted")


def _client() -> GriffinInferenceClient:
    if not settings.GRIFFIN_ENABLED:
        raise HTTPException(status_code=503, detail="Griffin integration is disabled")
    evaluation_base_url = settings.GRIFFIN_EVALUATION_BASE_URL
    if not evaluation_base_url:
        raise HTTPException(status_code=503, detail="Griffin academic evaluation API URL is not configured")
    try:
        return GriffinInferenceClient(
            evaluation_base_url,
            connect_timeout=settings.GRIFFIN_CONNECT_TIMEOUT_SECONDS,
            read_timeout=settings.GRIFFIN_READ_TIMEOUT_SECONDS,
        )
    except ValueError as exc:
        raise HTTPException(status_code=503, detail="Griffin integration is not configured") from exc


def _normalise_job_status(value: Any) -> str:
    """Translate Griffin lowercase lifecycle values to Kairos UI statuses."""
    status = str(value or "queued").strip().lower()
    return {
        "queued": "PENDING",
        "uploaded": "PENDING",
        "processing": "PROCESSING",
        "complete": "COMPLETED",
        "completed": "COMPLETED",
        "failed": "FAILED",
        "cancelled": "CANCELLED",
    }.get(status, status.upper())


def _upstream_error(exc: GriffinInferenceError) -> HTTPException:
    return HTTPException(status_code=502, detail=str(exc))


async def _read_pdf(file: UploadFile) -> tuple[str, bytes]:
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=415, detail="Only PDF documents are accepted")
    if file.content_type not in {"application/pdf", "application/octet-stream"}:
        raise HTTPException(status_code=415, detail="The uploaded document must be a PDF")
    content = await file.read(MAX_FILE_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail=f"{filename} is empty")
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail=f"{filename} exceeds the 25 MB limit")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail=f"{filename} is not a valid PDF")
    return filename, content


@router.get("/status")
async def griffin_core_status(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        health = await _client().health()
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc
    if health.get("status") != "healthy" or health.get("database") != "connected":
        raise HTTPException(status_code=503, detail="Griffin Academic API or its database is not ready")
    return {"available": True, "engine": health.get("engine"), "database": "connected"}


@router.post("/workspaces", status_code=201)
async def create_workspace(
    account: CurrentAccount,
    db: DbSession,
    title: str = Form("New academic evaluation"),
) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        payload = await _client().create_workspace(title.strip()[:255], user_id=str(account.id))
        record = GriffinWorkspaceRecord(
            id=str(uuid4()), owner_account_id=account.id,
            griffin_workspace_id=str(payload["id"]),
            title=title.strip()[:255] or "New academic evaluation",
        )
        db.add(record)
        await db.commit()
        return payload
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.post("/curriculum", status_code=201)
async def upload_curriculum(
    account: CurrentAccount,
    db: DbSession,
    workspace_id: str = Form(...),
    title: str = Form("Curriculum"),
    file: UploadFile = File(...),
) -> dict[str, Any]:
    await _authorise(account, db)
    filename, content = await _read_pdf(file)
    try:
        payload = await _client().upload_curriculum(
            workspace_id, title.strip()[:255] or filename, filename, content,
            user_id=str(account.id),
        )
        record = await db.scalar(select(GriffinWorkspaceRecord).where(
            GriffinWorkspaceRecord.griffin_workspace_id == workspace_id,
            GriffinWorkspaceRecord.owner_account_id == account.id,
        ))
        if record:
            record.curriculum = {"id": payload.get("id"), "title": payload.get("title") or title, "filename": filename, "total_units": payload.get("total_units"), "total_topics": payload.get("total_topics")}
            await db.commit()
        return payload
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/curriculum/{curriculum_id}/preview")
async def curriculum_preview(
    curriculum_id: str, account: CurrentAccount, db: DbSession,
) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        return await _client().curriculum_preview(curriculum_id, user_id=str(account.id))
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.post("/reports", status_code=201)
async def upload_reports(
    account: CurrentAccount,
    db: DbSession,
    workspace_id: str = Form(...),
    student_name: str | None = Form(None),
    files: list[UploadFile] = File(...),
) -> dict[str, Any]:
    await _authorise(account, db)
    roles = {role.upper() for role in await account_roles(db, account.id)}
    can_batch = bool(roles.intersection({"FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"}))
    if "STUDENT" in roles and not can_batch:
        if len(files) > 1:
            raise HTTPException(status_code=403, detail="Student accounts can submit only their own report")
        student_name = account.full_name
    elif len(files) > 1:
        # Let Griffin identify each candidate independently in a batch.
        student_name = None
    if not files or len(files) > MAX_REPORT_COUNT:
        raise HTTPException(status_code=422, detail=f"Upload between 1 and {MAX_REPORT_COUNT} report PDFs")
    prepared: list[tuple[str, bytes]] = []
    total_bytes = 0
    for item in files:
        document = await _read_pdf(item)
        total_bytes += len(document[1])
        if total_bytes > 100 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Combined report uploads exceed 100 MB")
        prepared.append(document)
    try:
        uploaded = await _client().upload_reports(
            workspace_id, prepared, student_name=student_name,
            user_id=str(account.id),
        )
        record = await db.scalar(select(GriffinWorkspaceRecord).where(
            GriffinWorkspaceRecord.griffin_workspace_id == workspace_id,
            GriffinWorkspaceRecord.owner_account_id == account.id,
        ))
        if record:
            record.reports = [{"id": item.get("id"), "filename": item.get("filename"), "student_name": item.get("student_name")} for item in uploaded]
            await db.commit()
        return {"items": uploaded, "count": len(uploaded)}
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.post("/evaluations", status_code=202)
async def start_evaluation(
    account: CurrentAccount,
    db: DbSession,
    workspace_id: str = Form(...),
    report_ids: list[str] = Form(...),
) -> dict[str, Any]:
    await _authorise(account, db)
    if not report_ids or len(report_ids) > MAX_REPORT_COUNT:
        raise HTTPException(status_code=422, detail="Select at least one and no more than 30 uploaded reports")
    try:
        payload = await _client().start_workspace_evaluation(
            workspace_id, report_ids, user_id=str(account.id),
        )
        payload["status"] = _normalise_job_status(payload.get("status"))
        record = await db.scalar(select(GriffinWorkspaceRecord).where(
            GriffinWorkspaceRecord.griffin_workspace_id == workspace_id,
            GriffinWorkspaceRecord.owner_account_id == account.id,
        ))
        if record:
            record.griffin_job_id = str(payload.get("job_id") or "")
            record.status = payload["status"]
            await db.commit()
        for job in payload.get("jobs", []):
            if isinstance(job, dict):
                job["status"] = _normalise_job_status(job.get("status"))
        return payload
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/evaluations/{job_id}/status")
async def evaluation_status(
    job_id: str, account: CurrentAccount, db: DbSession,
) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        payload = await _client().evaluation_status(job_id, user_id=str(account.id))
        payload["status"] = _normalise_job_status(payload.get("status"))
        payload["current_step"] = payload.get("step")
        record = await db.scalar(select(GriffinWorkspaceRecord).where(
            GriffinWorkspaceRecord.griffin_job_id == job_id,
            GriffinWorkspaceRecord.owner_account_id == account.id,
        ))
        if record:
            record.status = payload["status"]
            await db.commit()
        return payload
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/evaluations/{job_id}/logs")
async def evaluation_logs(
    job_id: str, account: CurrentAccount, db: DbSession,
) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        return await _client().evaluation_logs(job_id, user_id=str(account.id))
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/evaluations/{job_id}/stream")
async def evaluation_stream(
    job_id: str, account: CurrentAccount, db: DbSession,
) -> StreamingResponse:
    await _authorise(account, db)
    client = _client()
    user_id = str(account.id)

    async def stream():
        try:
            async for chunk in client.evaluation_events(job_id, user_id=user_id):
                yield chunk
        except GriffinInferenceError as exc:
            payload = json.dumps({"status": "FAILED", "detail": str(exc)})
            yield f"event: error\ndata: {payload}\n\n".encode()

    return StreamingResponse(stream(), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
    })


@router.get("/evaluations/{job_id}/results")
async def evaluation_results(
    job_id: str, account: CurrentAccount, db: DbSession,
) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        payload = await _client().evaluation_results(job_id, user_id=str(account.id))
        # Griffin V1 returns one report envelope containing evidence-alignment
        # rows. Preserve it as one report result instead of inventing scores or
        # presenting evidence rows as separate student reports.
        report = payload.get("report") if isinstance(payload, dict) else {}
        report = report if isinstance(report, dict) else {}
        metadata = report.get("metadata") if isinstance(report.get("metadata"), dict) else {}
        response = {
            "job_id": job_id,
            "status": _normalise_job_status(payload.get("status") or "complete"),
            "results": [{
                "id": report.get("id") or job_id,
                "report_id": report.get("id") or "",
                "report_name": report.get("name") or "Student report",
                "student_name": metadata.get("student_name"),
                "overall_verdict": "Evidence alignment completed; curriculum coverage is unavailable from Griffin V1.",
                "griffin_result": payload,
            }],
        }
        record = await db.scalar(select(GriffinWorkspaceRecord).where(
            GriffinWorkspaceRecord.griffin_job_id == job_id,
            GriffinWorkspaceRecord.owner_account_id == account.id,
        ))
        if record:
            record.status = response["status"]
            record.results = response
            await db.commit()
        return response
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/workspaces")
async def list_saved_workspaces(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    """List persisted Griffin workspace summaries for the signed-in owner."""
    await _authorise(account, db)
    roles = {role.upper() for role in await account_roles(db, account.id)}
    query = select(GriffinWorkspaceRecord)
    if not roles.intersection({"FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"}):
        query = query.where(GriffinWorkspaceRecord.owner_account_id == account.id)
    records = (await db.scalars(query.order_by(GriffinWorkspaceRecord.updated_at.desc()).limit(100))).all()
    return {"items": [{
        "id": row.id, "workspace_id": row.griffin_workspace_id, "title": row.title,
        "status": row.status, "curriculum": row.curriculum, "reports": row.reports,
        "job_id": row.griffin_job_id, "results": row.results,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    } for row in records]}


@router.get("/workspaces/{record_id}")
async def get_saved_workspace(record_id: str, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    """Return one saved workspace to its owner or an authorised reviewer."""
    await _authorise(account, db)
    roles = {role.upper() for role in await account_roles(db, account.id)}
    query = select(GriffinWorkspaceRecord).where(GriffinWorkspaceRecord.id == record_id)
    if not roles.intersection({"FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"}):
        query = query.where(GriffinWorkspaceRecord.owner_account_id == account.id)
    row = await db.scalar(query)
    if not row:
        raise HTTPException(status_code=404, detail="Saved Griffin workspace was not found")
    return {
        "id": row.id, "workspace_id": row.griffin_workspace_id, "title": row.title,
        "status": row.status, "curriculum": row.curriculum, "reports": row.reports,
        "job_id": row.griffin_job_id, "results": row.results,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }
