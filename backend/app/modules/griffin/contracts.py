"""Versioned internal contracts between Kairos domain services and Griffin providers."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


GriffinTaskType = Literal["student_job_matching", "academic_report_evaluation"]
GriffinTaskStatus = Literal[
    "QUEUED", "SUBMITTED", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED", "EXPIRED"
]


class GriffinTaskRequest(BaseModel):
    """Purpose-limited, versioned snapshot assembled by an authorised Kairos service."""

    model_config = ConfigDict(extra="forbid")

    schema_version: str = Field(default="1.0", min_length=1, max_length=20)
    request_id: str = Field(min_length=1, max_length=128)
    task_type: GriffinTaskType
    tenant_ref: str = Field(min_length=1, max_length=128)
    subject_ref: str = Field(min_length=1, max_length=128)
    input_snapshot: dict[str, Any]


class GriffinTaskReceipt(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: Literal["mock", "griffin", "disabled"]
    provider_task_id: str = Field(min_length=1, max_length=256)
    status: GriffinTaskStatus
    is_mock: bool


class GriffinTaskResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    receipt: GriffinTaskReceipt
    result: dict[str, Any] | None = None


class GriffinProviderHealth(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: Literal["mock", "griffin", "disabled"]
    status: Literal["READY", "DISABLED", "UNAVAILABLE"]
    capabilities: list[GriffinTaskType] = Field(default_factory=list)
    is_mock: bool
    detail: str | None = None
