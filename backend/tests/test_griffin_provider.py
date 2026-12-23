from types import SimpleNamespace

import pytest

from app.modules.griffin.contracts import GriffinTaskRequest
from app.modules.griffin.provider import (
    GriffinProviderConfigurationError,
    GriffinProviderUnavailable,
    GriffinTaskNotFound,
    MockGriffinProvider,
    UnavailableLiveGriffinProvider,
    create_griffin_provider,
)


def settings(**overrides):
    values = {
        "GRIFFIN_ENABLED": False,
        "GRIFFIN_PROVIDER": "disabled",
        "ENVIRONMENT": "development",
        "GRIFFIN_BASE_URL": None,
        "GRIFFIN_API_KEY": None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def task_request():
    return GriffinTaskRequest(
        request_id="request-001",
        task_type="student_job_matching",
        tenant_ref="institution-001",
        subject_ref="student-001",
        input_snapshot={"profile_version": 3, "jobs": []},
    )


@pytest.mark.asyncio
async def test_disabled_provider_fails_closed_without_fabricating_a_result():
    provider = create_griffin_provider(settings())

    health = await provider.health()
    assert health.status == "DISABLED"
    assert health.is_mock is False

    with pytest.raises(GriffinProviderUnavailable):
        await provider.submit_task(task_request(), idempotency_key="request-001")


@pytest.mark.asyncio
async def test_mock_provider_is_explicit_and_idempotent():
    provider = create_griffin_provider(
        settings(GRIFFIN_ENABLED=True, GRIFFIN_PROVIDER="mock")
    )
    assert isinstance(provider, MockGriffinProvider)

    first = await provider.submit_task(task_request(), idempotency_key="same-request")
    second = await provider.submit_task(task_request(), idempotency_key="same-request")

    assert first == second
    assert first.provider == "mock"
    assert first.is_mock is True
    assert first.status == "COMPLETED"

    result = await provider.get_task(first.provider_task_id)
    assert result.result["mock"] is True
    assert "not a Griffin inference" in result.result["notice"]


@pytest.mark.asyncio
async def test_mock_provider_returns_not_found_for_unknown_task():
    provider = MockGriffinProvider()

    with pytest.raises(GriffinTaskNotFound):
        await provider.get_task("mock-does-not-exist")


def test_mock_provider_is_rejected_in_production():
    with pytest.raises(GriffinProviderConfigurationError, match="prohibited in production"):
        create_griffin_provider(
            settings(
                GRIFFIN_ENABLED=True,
                GRIFFIN_PROVIDER="mock",
                ENVIRONMENT="production",
            )
        )


@pytest.mark.asyncio
async def test_live_provider_fails_closed_without_blocking_kairos_startup():
    provider = create_griffin_provider(
        settings(
            GRIFFIN_ENABLED=True,
            GRIFFIN_PROVIDER="griffin",
            GRIFFIN_BASE_URL="https://griffin.example.test",
            GRIFFIN_API_KEY="not-a-real-key",
        )
    )
    assert isinstance(provider, UnavailableLiveGriffinProvider)
    assert (await provider.health()).status == "UNAVAILABLE"

    with pytest.raises(GriffinProviderUnavailable, match="specialised Griffin"):
        await provider.submit_task(task_request(), idempotency_key="request-001")


def test_unsupported_provider_name_is_rejected():
    with pytest.raises(GriffinProviderConfigurationError, match="Unsupported"):
        create_griffin_provider(
            settings(GRIFFIN_ENABLED=True, GRIFFIN_PROVIDER="unexpected")
        )
