"""Authenticated Kairos routes for Griffin's deployed generic inference API."""
from __future__ import annotations
import asyncio
from typing import Any
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from app.api.dependencies import CurrentAccount, DbSession, require_role
from app.core.config import settings
from app.modules.griffin.inference_client import GriffinInferenceClient, GriffinInferenceError

router = APIRouter(prefix="/griffin", tags=["Griffin intelligence"])

def _client() -> GriffinInferenceClient:
    if not settings.GRIFFIN_ENABLED:
        raise HTTPException(status_code=503, detail="Griffin integration is disabled")
    if not settings.GRIFFIN_BASE_URL or settings.GRIFFIN_API_KEY is None:
        raise HTTPException(status_code=503, detail="Griffin integration is not configured")
    try:
        return GriffinInferenceClient(settings.GRIFFIN_BASE_URL, settings.GRIFFIN_API_KEY,
            connect_timeout=settings.GRIFFIN_CONNECT_TIMEOUT_SECONDS,
            read_timeout=settings.GRIFFIN_READ_TIMEOUT_SECONDS)
    except ValueError as exc:
        raise HTTPException(status_code=503, detail="Griffin integration is not configured") from exc

def _upstream_error(exc: GriffinInferenceError) -> HTTPException:
    return HTTPException(status_code=502, detail=str(exc))

class ChatMessage(BaseModel):
    role: str = Field(pattern="^(system|user|assistant)$")
    content: str = Field(min_length=1, max_length=50000)

class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=100)
    model: str | None = Field(default=None, max_length=200)
    temperature: float = Field(default=0.2, ge=0, le=2)
    max_tokens: int = Field(default=512, ge=1, le=512)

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
async def griffin_chat(body: ChatRequest, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    roles = await __import__("app.api.dependencies", fromlist=["account_roles"]).account_roles(db, account.id)
    if not any(role in {"ADMIN", "PLATFORM_ADMIN"} for role in roles):
        raise HTTPException(status_code=403, detail="Griffin Chat is restricted to administrators")
    payload = {"messages": [item.model_dump() for item in body.messages],
               "temperature": body.temperature, "max_tokens": body.max_tokens}
    model = getattr(settings, "GRIFFIN_MODEL_ID", None)
    if body.model or model:
        payload["model"] = body.model or model
    try:
        return await _client().chat(payload)
    except GriffinInferenceError as exc:
        raise _upstream_error(exc) from exc
