"""Provider interface and safe development provider for Griffin workflows.

The live Griffin runtime's generic text endpoints are not a confirmed contract for
Kairos job matching or report evaluation. The live provider therefore remains
fail-closed until those specialised endpoints and schemas are published.
"""
from __future__ import annotations

from hashlib import sha256
from typing import Any, Protocol, runtime_checkable

from app.modules.griffin.contracts import (
    GriffinProviderHealth,
    GriffinTaskReceipt,
    GriffinTaskRequest,
    GriffinTaskResult,
)


class GriffinProviderError(RuntimeError):
    """Base exception for provider-boundary failures."""


class GriffinProviderUnavailable(GriffinProviderError):
    """Raised when the requested Griffin capability is not available."""


class GriffinProviderConfigurationError(GriffinProviderError):
    """Raised when an unsafe or incomplete provider configuration is selected."""


class GriffinTaskNotFound(GriffinProviderError):
    """Raised when a provider task identifier is unknown to the selected provider."""


@runtime_checkable
class GriffinProvider(Protocol):
    async def submit_task(
        self, request: GriffinTaskRequest, *, idempotency_key: str
    ) -> GriffinTaskReceipt: ...

    async def get_task(self, provider_task_id: str) -> GriffinTaskResult: ...

    async def health(self) -> GriffinProviderHealth: ...


class DisabledGriffinProvider:
    """Explicit disabled provider. It never fabricates a successful AI response."""

    async def submit_task(
        self, request: GriffinTaskRequest, *, idempotency_key: str
    ) -> GriffinTaskReceipt:
        raise GriffinProviderUnavailable(
            "Griffin is disabled. Configure an approved provider before requesting AI work."
        )

    async def get_task(self, provider_task_id: str) -> GriffinTaskResult:
        raise GriffinProviderUnavailable("Griffin task retrieval is disabled.")

    async def health(self) -> GriffinProviderHealth:
        return GriffinProviderHealth(
            provider="disabled", status="DISABLED", is_mock=False,
            detail="Griffin is disabled by server configuration.",
        )


class UnavailableLiveGriffinProvider:
    """Live-provider placeholder that keeps Kairos available while failing closed."""

    _detail = (
        "The specialised Griffin job-matching and report-evaluation API contract "
        "is not configured. Live dispatch remains disabled; generic text endpoints "
        "are not treated as a substitute."
    )

    async def submit_task(
        self, request: GriffinTaskRequest, *, idempotency_key: str
    ) -> GriffinTaskReceipt:
        raise GriffinProviderUnavailable(self._detail)

    async def get_task(self, provider_task_id: str) -> GriffinTaskResult:
        raise GriffinProviderUnavailable(self._detail)

    async def health(self) -> GriffinProviderHealth:
        return GriffinProviderHealth(
            provider="griffin", status="UNAVAILABLE", is_mock=False,
            detail=self._detail,
        )


class MockGriffinProvider:
    """Deterministic development/test provider, clearly marked as non-production AI."""

    def __init__(self) -> None:
        self._tasks: dict[str, GriffinTaskResult] = {}

    async def submit_task(
        self, request: GriffinTaskRequest, *, idempotency_key: str
    ) -> GriffinTaskReceipt:
        if not idempotency_key.strip():
            raise GriffinProviderConfigurationError("An idempotency key is required.")

        digest = sha256(idempotency_key.encode("utf-8")).hexdigest()[:24]
        provider_task_id = f"mock-{digest}"
        existing = self._tasks.get(provider_task_id)
        if existing is not None:
            return existing.receipt

        receipt = GriffinTaskReceipt(
            provider="mock", provider_task_id=provider_task_id,
            status="COMPLETED", is_mock=True,
        )
        result = GriffinTaskResult(
            receipt=receipt,
            result={
                "mock": True,
                "task_type": request.task_type,
                "notice": "Deterministic mock fixture. This is not a Griffin inference or assessment.",
            },
        )
        self._tasks[provider_task_id] = result
        return receipt

    async def get_task(self, provider_task_id: str) -> GriffinTaskResult:
        try:
            return self._tasks[provider_task_id]
        except KeyError:
            raise GriffinTaskNotFound("Mock Griffin task was not found.") from None

    async def health(self) -> GriffinProviderHealth:
        return GriffinProviderHealth(
            provider="mock", status="READY",
            capabilities=["student_job_matching", "academic_report_evaluation"],
            is_mock=True,
            detail="Development/test fixture provider. Results are not live AI output.",
        )


def create_griffin_provider(settings: Any) -> GriffinProvider:
    """Build the configured provider without silently falling back to mock mode."""
    if not settings.GRIFFIN_ENABLED or settings.GRIFFIN_PROVIDER == "disabled":
        return DisabledGriffinProvider()

    provider_name = str(settings.GRIFFIN_PROVIDER).strip().lower()
    environment = str(settings.ENVIRONMENT).strip().lower()

    if provider_name == "mock":
        if environment in {"production", "prod"}:
            raise GriffinProviderConfigurationError(
                "The mock Griffin provider is prohibited in production."
            )
        return MockGriffinProvider()

    if provider_name == "griffin":
        return UnavailableLiveGriffinProvider()

    raise GriffinProviderConfigurationError(
        f"Unsupported GRIFFIN_PROVIDER value: {settings.GRIFFIN_PROVIDER!r}."
    )
