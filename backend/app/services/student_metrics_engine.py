"""Canonical student metrics engine.

This module is the public interface used by student and faculty analytics.
Scoring, evidence selection, tenant filtering, and cohort comparisons are kept
inside the existing deterministic performance implementation.
"""
from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.performance_model import compute_student_comprehensive_metrics


async def calculate_student_metrics(
    db: AsyncSession,
    tenant_context: Any,
    student_profile_id: int,
    *,
    visible_profile_ids: set[int] | None = None,
) -> dict[str, Any]:
    """Calculate the canonical student metrics payload for one tenant.

    tenant_context must provide an institution_id. Faculty callers should pass
    the set of profile IDs visible through active mentorship assignments.
    """
    institution_id = str(getattr(tenant_context, "institution_id", "") or "").strip()
    if not institution_id:
        raise ValueError("TenantContext.institution_id is required")
    return await compute_student_comprehensive_metrics(
        db, institution_id, int(student_profile_id),
        visible_profile_ids=visible_profile_ids,
    )
