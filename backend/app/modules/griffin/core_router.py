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
from app.models.griffin_workspace import GriffinWorkspaceRecord, StudentGriffinAssessment
from app.models.internship import InternshipPlacement
from app.models.academic import StudentProfile, FacultyProfile, Student, Account
from app.models.evaluation import GriffinEvaluation, GriffinResultSnapshot, ReportVersion, ReportSubmission
from app.models.institutions import InstitutionMembership
from app.modules.institutions.service import InstitutionService, InstitutionAccessError

router = APIRouter(prefix="/griffin/core", tags=["Griffin Core"])

CORE_ROLES = {"STUDENT", "FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"}
MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_REPORT_COUNT = 30


async def _authorise(account: CurrentAccount, db: DbSession) -> None:
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if not roles.intersection(CORE_ROLES):
        raise HTTPException(status_code=403, detail="Griffin Core access is not permitted")



async def _linked_placement_for_actor(
    placement_id: str, account: CurrentAccount, db: DbSession,
) -> tuple[InternshipPlacement, StudentProfile]:
    placement = await db.get(InternshipPlacement, placement_id)
    if placement is None or placement.status != "ACTIVE" or not placement.institution_id:
        raise HTTPException(status_code=404, detail="Active placement not found")
    student = await db.get(StudentProfile, placement.student_id)
    if student is None:
        raise HTTPException(status_code=409, detail="Placement student profile is unavailable")
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if "PLATFORM_ADMIN" in roles:
        return placement, student
    if "STUDENT" in roles:
        own = await db.scalar(select(StudentProfile.id).where(
            StudentProfile.id == placement.student_id, StudentProfile.account_id == account.id))
        if own is None:
            raise HTTPException(status_code=404, detail="Active placement not found")
        return placement, student
    if "FACULTY" in roles:
        faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
        member = await db.scalar(select(InstitutionMembership.account_id).where(
            InstitutionMembership.institution_id == placement.institution_id,
            InstitutionMembership.account_id == account.id,
            InstitutionMembership.role == "FACULTY",
            InstitutionMembership.status == "ACTIVE",
        ))
        if faculty is None or faculty.id != placement.faculty_supervisor_id or member is None:
            raise HTTPException(status_code=404, detail="Active placement not found")
        return placement, student
    if "INSTITUTION_ADMIN" in roles:
        try:
            await InstitutionService(db).require_admin(placement.institution_id, account.id)
        except InstitutionAccessError:
            raise HTTPException(status_code=404, detail="Active placement not found") from None
        return placement, student
    raise HTTPException(status_code=403, detail="Placement-linked Griffin access is not permitted")


async def _workspace_for_actor(workspace_id: str, account: CurrentAccount, db: DbSession) -> GriffinWorkspaceRecord:
    record = await db.scalar(select(GriffinWorkspaceRecord).where(
        GriffinWorkspaceRecord.griffin_workspace_id == workspace_id))
    if record is None:
        raise HTTPException(status_code=404, detail="Griffin workspace not found")
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if record.placement_id:
        placement, _ = await _linked_placement_for_actor(record.placement_id, account, db)
        if placement.id == record.placement_id:
            return record
    elif record.owner_account_id == account.id or "PLATFORM_ADMIN" in roles:
        return record
    raise HTTPException(status_code=404, detail="Griffin workspace not found")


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



def _infer_curriculum_subject(topic: str) -> str:
    """Assign a conservative subject bucket to legacy evidence topics."""
    value = topic.casefold()
    rules = (
        (("architecture", "system design", "design methodology", "design pattern"), "Software Engineering & Architecture"),
        (("implementation", "technology stack", "programming", "development", "framework"), "Programming & Application Development"),
        (("testing", "validation", "quality assurance", "traceability"), "Software Testing & Quality Assurance"),
        (("problem definition", "scope definition", "requirement", "planning"), "Project Planning & Requirements Engineering"),
        (("result", "discussion", "conclusion", "documentation", "report"), "Technical Communication & Project Evaluation"),
    )
    for keywords, subject in rules:
        if any(keyword in value for keyword in keywords):
            return subject
    return "Applied Computing & Project Work"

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
    placement_id: str | None = Form(None),
) -> dict[str, Any]:
    await _authorise(account, db)
    placement = student = None
    if placement_id:
        placement, student = await _linked_placement_for_actor(placement_id, account, db)
    try:
        payload = await _client().create_workspace(title.strip()[:255], user_id=str(account.id))
        record = GriffinWorkspaceRecord(
            id=str(uuid4()), owner_account_id=account.id,
            griffin_workspace_id=str(payload["id"]),
            title=title.strip()[:255] or "New academic evaluation",
            placement_id=placement.id if placement else None,
            student_profile_id=student.id if student else None,
            institution_id=placement.institution_id if placement else None,
            linkage_status="LINKED" if placement else "UNLINKED",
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
    await _workspace_for_actor(workspace_id, account, db)
    try:
        payload = await _client().upload_curriculum(
            workspace_id, title.strip()[:255] or filename, filename, content,
            user_id=str(account.id),
        )
        record = await _workspace_for_actor(workspace_id, account, db)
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
    record = await _workspace_for_actor(workspace_id, account, db)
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
    record = await _workspace_for_actor(workspace_id, account, db)
    if not report_ids or len(report_ids) > MAX_REPORT_COUNT:
        raise HTTPException(status_code=422, detail="Select at least one and no more than 30 uploaded reports")
    try:
        payload = await _client().start_workspace_evaluation(
            workspace_id, report_ids, user_id=str(account.id),
        )
        payload["status"] = _normalise_job_status(payload.get("status"))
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
    record = await db.scalar(select(GriffinWorkspaceRecord).where(GriffinWorkspaceRecord.griffin_job_id == job_id))
    if record is None:
        raise HTTPException(status_code=404, detail="Griffin evaluation not found")
    await _workspace_for_actor(record.griffin_workspace_id, account, db)
    try:
        payload = await _client().evaluation_status(job_id, user_id=str(account.id))
        payload["status"] = _normalise_job_status(payload.get("status"))
        payload["current_step"] = payload.get("step")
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
    record = await db.scalar(select(GriffinWorkspaceRecord).where(GriffinWorkspaceRecord.griffin_job_id == job_id))
    if record is None:
        raise HTTPException(status_code=404, detail="Griffin evaluation not found")
    await _workspace_for_actor(record.griffin_workspace_id, account, db)
    try:
        return await _client().evaluation_logs(job_id, user_id=str(account.id))
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/evaluations/{job_id}/stream")
async def evaluation_stream(
    job_id: str, account: CurrentAccount, db: DbSession,
) -> StreamingResponse:
    await _authorise(account, db)
    record = await db.scalar(select(GriffinWorkspaceRecord).where(GriffinWorkspaceRecord.griffin_job_id == job_id))
    if record is None:
        raise HTTPException(status_code=404, detail="Griffin evaluation not found")
    await _workspace_for_actor(record.griffin_workspace_id, account, db)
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
    record = await db.scalar(select(GriffinWorkspaceRecord).where(GriffinWorkspaceRecord.griffin_job_id == job_id))
    if record is None:
        raise HTTPException(status_code=404, detail="Griffin evaluation not found")
    await _workspace_for_actor(record.griffin_workspace_id, account, db)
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
        if record:
            record.status = response["status"]
            record.results = response
            if response["status"] == "COMPLETED" and record.linkage_status == "LINKED" and record.placement_id and record.student_profile_id:
                report_data = report
                score = report_data.get("overall_score", report_data.get("alignment_score", report_data.get("score")))
                try:
                    score_value = float(score) if score is not None else None
                    if score_value is not None and not 0 <= score_value <= 100:
                        score_value = None
                except (TypeError, ValueError):
                    score_value = None
                feedback_value = report_data.get("feedback") or report_data.get("summary") or report_data.get("recommendations")
                if isinstance(feedback_value, (dict, list)):
                    feedback_value = json.dumps(feedback_value, ensure_ascii=False)
                tags = report_data.get("competency_tags") or report_data.get("competencies") or report_data.get("skills")
                if not isinstance(tags, list):
                    tags = []
                assessment = await db.scalar(select(StudentGriffinAssessment).where(
                    StudentGriffinAssessment.workspace_record_id == record.id))
                if assessment is None:
                    assessment = StudentGriffinAssessment(
                        id=str(uuid4()), student_profile_id=record.student_profile_id,
                        placement_id=record.placement_id, workspace_record_id=record.id,
                        griffin_job_id=job_id, overall_score=score_value,
                        feedback=str(feedback_value)[:12000] if feedback_value else None,
                        competency_tags=tags, raw_result=payload,
                    )
                    db.add(assessment)
                else:
                    assessment.griffin_job_id = job_id
                    assessment.overall_score = score_value
                    assessment.feedback = str(feedback_value)[:12000] if feedback_value else None
                    assessment.competency_tags = tags
                    assessment.raw_result = payload
            await db.commit()
        return response
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc



@router.get("/profile-assessments/me")
async def my_griffin_profile_assessments(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if "STUDENT" not in roles:
        raise HTTPException(status_code=403, detail="Student profile access required")
    profile = await db.scalar(select(StudentProfile).where(StudentProfile.account_id == account.id))
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found")
    rows = (await db.scalars(
        select(StudentGriffinAssessment)
        .where(StudentGriffinAssessment.student_profile_id == profile.id)
        .order_by(StudentGriffinAssessment.created_at.desc())
    )).all()
    return {"items": [{
        "id": item.id, "placement_id": item.placement_id, "griffin_job_id": item.griffin_job_id,
        "overall_score": float(item.overall_score) if item.overall_score is not None else None,
        "feedback": item.feedback, "competency_tags": item.competency_tags or [],
        "created_at": item.created_at.isoformat() if item.created_at else None,
    } for item in rows]}


@router.get("/workspaces")
async def list_saved_workspaces(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    """List persisted Griffin workspace summaries for the signed-in owner."""
    await _authorise(account, db)
    roles = {role.upper() for role in await account_roles(db, account.id)}
    query = select(GriffinWorkspaceRecord)
    if not roles.intersection({"FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"}):
        query = query.where(GriffinWorkspaceRecord.owner_account_id == account.id)
    candidates = (await db.scalars(query.order_by(GriffinWorkspaceRecord.updated_at.desc()).limit(500))).all()
    records = []
    for candidate in candidates:
        try:
            await _workspace_for_actor(candidate.griffin_workspace_id, account, db)
            records.append(candidate)
        except HTTPException:
            continue
        if len(records) >= 100:
            break
    items = [{
        "id": row.id, "workspace_id": row.griffin_workspace_id, "title": row.title,
        "status": row.status, "curriculum": row.curriculum, "reports": row.reports,
        "placement_id": row.placement_id, "linkage_status": row.linkage_status,
        "job_id": row.griffin_job_id, "results": row.results,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    } for row in records]

    # Older Kairos report evaluations pre-date GriffinWorkspaceRecord. Expose
    # their persisted snapshots in the same response contract so the Griffin
    # dashboard does not appear empty when valid historical results exist.
    # Student visibility is strictly scoped to the authenticated account.
    if roles.intersection({"STUDENT", "FACULTY", "INSTITUTION_ADMIN", "PLATFORM_ADMIN"}):
        legacy_query = (
            select(GriffinResultSnapshot, GriffinEvaluation, ReportVersion,
                   ReportSubmission, InternshipPlacement, StudentProfile, Student, Account)
            .join(GriffinEvaluation, GriffinEvaluation.id == GriffinResultSnapshot.griffin_evaluation_id)
            .join(ReportVersion, ReportVersion.id == GriffinEvaluation.report_version_id)
            .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
            .join(InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
            .join(StudentProfile, StudentProfile.id == InternshipPlacement.student_id)
            .join(Student, Student.id == StudentProfile.student_id)
            .join(Account, Account.id == Student.account_id)
            .where(GriffinEvaluation.current_status == "COMPLETED")
            .order_by(GriffinResultSnapshot.created_at.desc())
            .limit(100)
        )
        if "STUDENT" in roles and not roles.intersection({"FACULTY", "INSTITUTION_ADMIN", "PLATFORM_ADMIN"}):
            legacy_query = legacy_query.where(StudentProfile.account_id == account.id)

        legacy_rows = (await db.execute(legacy_query)).all()
        existing_ids = {item["id"] for item in items}
        for snapshot, evaluation, version, submission, placement, profile, student, owner in legacy_rows:
            if evaluation.id in existing_ids:
                continue
            if not roles.intersection({"STUDENT", "PLATFORM_ADMIN"}):
                try:
                    await _linked_placement_for_actor(placement.id, account, db)
                except HTTPException:
                    continue

            summary = snapshot.extracted_evidence_summary if isinstance(snapshot.extracted_evidence_summary, dict) else {}
            raw = snapshot.raw_griffin_result if isinstance(snapshot.raw_griffin_result, dict) else {}
            evidence_rows = summary.get("evidence") if isinstance(summary.get("evidence"), list) else []
            evidence_results = []
            for index, evidence in enumerate(evidence_rows):
                if not isinstance(evidence, dict):
                    continue
                score = evidence.get("score")
                try:
                    score_value = float(score) if score is not None else float(snapshot.alignment_score)
                except (TypeError, ValueError):
                    score_value = float(snapshot.alignment_score)
                topic = str(evidence.get("topic") or f"Evidence topic {index + 1}")
                evidence_results.append({
                    "id": f"{evaluation.id}-evidence-{index + 1}",
                    "evidence": topic,
                    "status": evidence.get("status") or "matched",
                    "matches": [{
                        "subject": str(
                            evidence.get("subject")
                            or evidence.get("subject_name")
                            or evidence.get("course")
                            or evidence.get("unit_name")
                            or evidence.get("unit")
                            or _infer_curriculum_subject(topic)
                        ),
                        "topic": topic,
                        "subject_score": score_value,
                        "topic_score": score_value,
                        "alignment_score": score_value,
                    }],
                })
            report_payload = {
                "report": {
                    "id": evaluation.griffin_report_id,
                    "name": submission.title,
                    "metadata": {
                        "title": submission.title,
                        "student_name": owner.full_name,
                        "authors": owner.full_name,
                    },
                },
                "results": evidence_results,
                "pipeline": "Kairos persisted Griffin evaluation",
                "source": raw.get("source") or "KAIROS_PERSISTED_EVALUATION",
                "alignment_score": float(snapshot.alignment_score),
                "topic_match_count": snapshot.topic_match_count,
                "rubric_scores": raw.get("rubric_scores", {}),
                "graph_data": raw.get("graph_data", {}),
                "strengths": summary.get("strengths", []),
                "improvement_areas": summary.get("improvement_areas", []),
            }
            legacy_job_id = evaluation.griffin_job_id or evaluation.id
            legacy_results = {
                "job_id": legacy_job_id,
                "status": "COMPLETED",
                "total_results": 1,
                "results": [{
                    "id": evaluation.griffin_report_id,
                    "report_id": evaluation.griffin_report_id,
                    "report_name": submission.title,
                    "student_name": owner.full_name,
                    "overall_verdict": (
                        "Synthetic demonstration data. Not an evaluation returned by the live Griffin API."
                        if str(raw.get("source", "")).startswith("KAIROS_SYNTHETIC")
                        else "Persisted Griffin evaluation result."
                    ),
                    "griffin_result": report_payload,
                }],
            }
            items.append({
                "id": evaluation.id,
                "workspace_id": f"kairos-legacy-{evaluation.id}",
                "title": f"{submission.title} · Griffin evaluation",
                "status": "COMPLETED",
                "curriculum": None,
                "reports": [{"id": evaluation.griffin_report_id, "filename": submission.title}],
                "placement_id": placement.id,
                "linkage_status": "LINKED",
                "job_id": legacy_job_id,
                "results": legacy_results,
                "created_at": snapshot.created_at.isoformat() if snapshot.created_at else None,
                "updated_at": evaluation.updated_at.isoformat() if evaluation.updated_at else None,
            })

    items.sort(key=lambda item: item.get("updated_at") or item.get("created_at") or "", reverse=True)
    return {"items": items[:100]}


@router.get("/workspaces/{record_id}")
async def get_saved_workspace(record_id: str, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    """Return one saved workspace to its owner or an authorised reviewer."""
    await _authorise(account, db)
    row = await db.scalar(select(GriffinWorkspaceRecord).where(GriffinWorkspaceRecord.id == record_id))
    if not row:
        raise HTTPException(status_code=404, detail="Saved Griffin workspace was not found")
    await _workspace_for_actor(row.griffin_workspace_id, account, db)
    return {
        "id": row.id, "workspace_id": row.griffin_workspace_id, "title": row.title,
        "status": row.status, "curriculum": row.curriculum, "reports": row.reports,
        "job_id": row.griffin_job_id, "results": row.results,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }
