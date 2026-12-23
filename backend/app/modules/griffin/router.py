"""Authenticated Kairos proxy routes for Griffin inference and document intelligence."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import time
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.api.dependencies import CurrentAccount, DbSession
from app.core.config import settings
from app.modules.griffin.inference_client import GriffinInferenceClient, GriffinInferenceError
from app.modules.storage.service import StorageService, StorageWorkflowError

router = APIRouter(prefix="/griffin", tags=["Griffin intelligence"])


def _client() -> GriffinInferenceClient:
    if not settings.GRIFFIN_ENABLED:
        raise HTTPException(status_code=503, detail="Griffin integration is disabled")
    if not settings.GRIFFIN_BASE_URL or settings.GRIFFIN_API_KEY is None:
        raise HTTPException(status_code=503, detail="Griffin integration is not configured")
    try:
        return GriffinInferenceClient(
            settings.GRIFFIN_BASE_URL, settings.GRIFFIN_API_KEY,
            connect_timeout=settings.GRIFFIN_CONNECT_TIMEOUT_SECONDS,
            read_timeout=settings.GRIFFIN_READ_TIMEOUT_SECONDS,
        )
    except ValueError as exc:
        raise HTTPException(status_code=503, detail="Griffin integration is not configured") from exc


def _upstream_error(exc: GriffinInferenceError) -> HTTPException:
    return HTTPException(status_code=502, detail=str(exc))

def _access_token(account_id: str, resource_id: str, kind: str) -> str:
    payload = {"sub": account_id, "rid": resource_id, "kind": kind, "exp": int(time.time()) + 86400}
    raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).rstrip(b"=")
    key = settings.JWT_SECRET_KEY.get_secret_value().encode()
    sig = base64.urlsafe_b64encode(hmac.new(key, raw, hashlib.sha256).digest()).rstrip(b"=")
    return raw.decode() + "." + sig.decode()

def _check_access(token: str | None, account_id: str, resource_id: str, kind: str) -> None:
    missing = HTTPException(status_code=404, detail="Griffin document resource not found")
    if not token or "." not in token or len(token) > 2048:
        raise missing
    raw, supplied = token.split(".", 1)
    key = settings.JWT_SECRET_KEY.get_secret_value().encode()
    expected = base64.urlsafe_b64encode(hmac.new(key, raw.encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
    if not hmac.compare_digest(supplied, expected):
        raise missing
    try:
        payload = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
    except (ValueError, TypeError):
        raise missing from None
    if payload.get("sub") != account_id or payload.get("rid") != resource_id or payload.get("kind") != kind or payload.get("exp", 0) < time.time():
        raise missing


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(system|user|assistant)$")
    content: str = Field(min_length=1, max_length=50000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=100)
    model: str | None = Field(default=None, max_length=200)
    temperature: float = Field(default=0.2, ge=0, le=2)
    max_tokens: int = Field(default=1024, ge=1, le=8192)


class DocumentParseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    file_id: str = Field(min_length=1, max_length=128)
    document_type: Literal["curriculum", "report"]
    options: dict[str, Any] = Field(default_factory=dict)


@router.get("/status")
async def griffin_status(_: CurrentAccount) -> dict[str, Any]:
    client = _client()
    try:
        health, ready, version = await asyncio.gather(client.health(), client.readiness(), client.version())
        return {"provider": "griffin", "enabled": True, "health": health, "readiness": ready, "version": version}
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/models")
async def griffin_models(_: CurrentAccount) -> dict[str, Any]:
    try:
        return await _client().models()
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.post("/chat")
async def griffin_chat(body: ChatRequest, _: CurrentAccount) -> dict[str, Any]:
    payload = {"messages": [item.model_dump() for item in body.messages],
               "temperature": body.temperature, "max_tokens": body.max_tokens}
    model = getattr(settings, "GRIFFIN_MODEL_ID", None)
    if body.model or model:
        payload["model"] = body.model or model
    try:
        return await _client().chat(payload)
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.post("/documents/parse", status_code=202)
async def griffin_parse_document(
    body: DocumentParseRequest, account: CurrentAccount, db: DbSession
) -> dict[str, Any]:
    """Send an authorised Kairos-stored document to Griffin's native parser.

    Kairos does not extract text, tokenize, OCR, or reinterpret parser output.
    """
    try:
        item, path = await StorageService(db).get_download(body.file_id, account.id)
    except StorageWorkflowError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None

    if item.mime_type != "application/pdf" or path.suffix.lower() != ".pdf":
        raise HTTPException(status_code=415, detail="Griffin document parsing currently accepts PDF files only")
    try:
        content = await asyncio.to_thread(path.read_bytes)
        result = await _client().parse_document(filename=Path(item.original_name).name, content=content, mime_type=item.mime_type, document_type=body.document_type, options=body.options)
        resource_id = result.get("job_id") or result.get("document_id")
        kind = "job" if result.get("job_id") else "document"
        if resource_id:
            result["kairos_access_token"] = _access_token(account.id, str(resource_id), kind)
            result["kairos_access_expires_in"] = 86400
        return result
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/documents/parse/{job_id}")
async def griffin_parse_job(job_id: str, account: CurrentAccount, access_token: str | None = Header(default=None, alias="X-Kairos-Document-Access")) -> dict[str, Any]:
    if not job_id.strip() or len(job_id) > 256:
        raise HTTPException(status_code=422, detail="Invalid Griffin parse job identifier")
    _check_access(access_token, account.id, job_id, "job")
    try:
        result = await _client().parse_job(job_id)
        document_id = result.get("document_id")
        if document_id:
            result["kairos_access_token"] = _access_token(account.id, str(document_id), "document")
            result["kairos_access_expires_in"] = 86400
        return result
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc


@router.get("/documents/{document_id}/evidence")
async def griffin_document_evidence(document_id: str, account: CurrentAccount, access_token: str | None = Header(default=None, alias="X-Kairos-Document-Access")) -> dict[str, Any]:
    if not document_id.strip() or len(document_id) > 256:
        raise HTTPException(status_code=422, detail="Invalid Griffin document identifier")
    _check_access(access_token, account.id, document_id, "document")
    try:
        return await _client().document_evidence(document_id)
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc
