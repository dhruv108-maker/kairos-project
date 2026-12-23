"""Authenticated Griffin Core report-evaluation proxy.

The browser only talks to Kairos. Griffin credentials remain server-side.
The upstream paths mirror the Griffin Studio main-branch API contract.
"""
from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from app.api.dependencies import CurrentAccount, DbSession, account_roles
from app.core.config import settings
from app.modules.griffin.inference_client import GriffinInferenceClient, GriffinInferenceError

router = APIRouter(prefix="/griffin/core", tags=["Griffin Core"])

CORE_ROLES = {"STUDENT", "FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"}
MAX_REPORT_BYTES = 25 * 1024 * 1024


async def _authorise(account: CurrentAccount, db: DbSession) -> None:
    roles = {role.upper() for role in await account_roles(db, account.id)}
    if not roles.intersection(CORE_ROLES):
        raise HTTPException(status_code=403, detail="Griffin Core access is not permitted")


def _client() -> GriffinInferenceClient:
    if not settings.GRIFFIN_ENABLED:
        raise HTTPException(status_code=503, detail="Griffin integration is disabled")
    if not settings.GRIFFIN_BASE_URL or settings.GRIFFIN_API_KEY is None:
        raise HTTPException(status_code=503, detail="Griffin integration is not configured")
    try:
        return GriffinInferenceClient(
            settings.GRIFFIN_BASE_URL,
            settings.GRIFFIN_API_KEY,
            connect_timeout=settings.GRIFFIN_CONNECT_TIMEOUT_SECONDS,
            read_timeout=settings.GRIFFIN_READ_TIMEOUT_SECONDS,
        )
    except ValueError as exc:
        raise HTTPException(status_code=503, detail="Griffin integration is not configured") from exc


def _upstream_error(exc: GriffinInferenceError) -> HTTPException:
    return HTTPException(status_code=502, detail=str(exc))


@router.post("/reports", status_code=201)
async def upload_report(
    account: CurrentAccount,
    db: DbSession,
    file: UploadFile = File(...),
) -> dict[str, Any]:
    await _authorise(account, db)
    filename = (file.filename or "").strip()
    if not filename.lower().endswith(".pdf") or file.content_type not in {"application/pdf", "application/octet-stream"}:
        raise HTTPException(status_code=415, detail="Only PDF reports are accepted")
    content = await file.read(MAX_REPORT_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded report is empty")
    if len(content) > MAX_REPORT_BYTES:
        raise HTTPException(status_code=413, detail="The PDF report exceeds the 25 MB limit")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="The uploaded file is not a valid PDF document")
    try:
        return await _client().upload_report(filename, "application/pdf", content)
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.post("/evaluate/{job_id}")
async def start_evaluation(job_id: str, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        return await _client().start_evaluation(job_id)
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/evaluate/{job_id}/events")
async def evaluation_events(job_id: str, account: CurrentAccount, db: DbSession) -> StreamingResponse:
    await _authorise(account, db)
    client = _client()

    async def stream():
        try:
            async for chunk in client.evaluation_events(job_id):
                yield chunk
        except GriffinInferenceError as exc:
            payload = json.dumps({"step": "error", "progress": 0, "detail": str(exc)})
            yield f"event: error\\ndata: {payload}\\n\\n".encode()

    return StreamingResponse(stream(), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
    })


@router.get("/results/{job_id}")
async def evaluation_results(job_id: str, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    await _authorise(account, db)
    try:
        return await _client().results(job_id)
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc
