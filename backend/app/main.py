from __future__ import annotations

from contextlib import asynccontextmanager
import asyncio
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.config import get_settings
from app.integrations.griffin.client import GriffinClient, GriffinError


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(system|user|assistant)$")
    content: str = Field(min_length=1, max_length=50000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=100)
    model: str | None = None
    temperature: float = Field(default=0.2, ge=0, le=2)
    max_tokens: int = Field(default=1024, ge=1, le=8192)


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.griffin = None
        if settings.griffin_enabled and settings.griffin_base_url and settings.griffin_api_key:
            app.state.griffin = GriffinClient(
                settings.griffin_base_url,
                settings.griffin_api_key,
                settings.griffin_connect_timeout_seconds,
                settings.griffin_read_timeout_seconds,
            )
        yield

    app = FastAPI(title="Kairos API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type", "X-Kairos-API-Key"],
    )

    async def require_api_key(x_kairos_api_key: str | None = Header(default=None)) -> None:
        if not settings.kairos_api_key:
            raise HTTPException(status_code=503, detail="Kairos API authentication is not configured")
        if x_kairos_api_key != settings.kairos_api_key:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Kairos API credentials")

    def get_griffin(request: Request) -> GriffinClient:
        if not settings.griffin_enabled:
            raise HTTPException(status_code=503, detail="Griffin integration is disabled")
        client = getattr(request.app.state, "griffin", None)
        if client is None:
            raise HTTPException(status_code=503, detail="Griffin integration is not configured")
        return client

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "service": "kairos-api"}

    @app.get("/ready")
    async def ready() -> dict[str, Any]:
        configured = bool(settings.kairos_api_key)
        return {"status": "ready" if configured else "not_ready", "authentication_configured": configured}

    @app.get("/api/v1/griffin/status", dependencies=[Depends(require_api_key)])
    async def griffin_status(request: Request) -> dict[str, Any]:
        client = get_griffin(request)
        try:
            health_data, ready_data, version_data = await asyncio.gather(
                client.health(), client.readiness(), client.version()
            )
            return {"enabled": True, "connected": True, "health": health_data, "readiness": ready_data, "version": version_data}
        except GriffinError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @app.get("/api/v1/griffin/capabilities", dependencies=[Depends(require_api_key)])
    async def griffin_capabilities(request: Request) -> dict[str, Any]:
        client = get_griffin(request)
        try:
            models = await client.models()
            version = await client.version()
            return {
                "provider": "griffin",
                "generic_inference": {"available": True, "chat_completions": True, "text_generation": True},
                "specialized": {
                    "document_parsing": False,
                    "curriculum_extraction": False,
                    "curriculum_analysis": False,
                    "report_evaluation": False,
                    "learning_outcome_mapping": False,
                },
                "model_catalog": models,
                "version": version,
                "note": "Specialized capabilities remain disabled until Griffin publishes and deploys dedicated versioned API contracts.",
            }
        except GriffinError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @app.get("/api/v1/griffin/models", dependencies=[Depends(require_api_key)])
    async def griffin_models(request: Request) -> dict[str, Any]:
        client = get_griffin(request)
        try:
            return await client.models()
        except GriffinError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @app.post("/api/v1/griffin/chat", dependencies=[Depends(require_api_key)])
    async def griffin_chat(body: ChatRequest, request: Request) -> dict[str, Any]:
        client = get_griffin(request)
        request_id = str(uuid4())
        payload = {
            "model": body.model or settings.griffin_model_id,
            "messages": [message.model_dump() for message in body.messages],
            "temperature": body.temperature,
            "max_tokens": body.max_tokens,
        }
        try:
            result = await client.chat(payload)
            return {"request_id": request_id, "provider": "griffin", "result": result}
        except GriffinError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    return app


app = create_app()
