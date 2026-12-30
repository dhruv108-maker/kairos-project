from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.api.dependencies import get_tenant_context
from app.modules.shared.tenant_context import resolve_tenant_context


@pytest.mark.asyncio
async def test_tenant_dependency_rejects_missing_institution_header():
    with pytest.raises(HTTPException) as exc:
        await get_tenant_context(account=object(), db=object(), institution_id=None)
    assert exc.value.status_code == 400
    assert exc.value.detail == "X-Institution-ID header is required"


@pytest.mark.asyncio
async def test_tenant_dependency_rejects_blank_institution_header():
    with pytest.raises(HTTPException) as exc:
        await get_tenant_context(account=object(), db=object(), institution_id="  ")
    assert exc.value.status_code == 400
    assert exc.value.detail == "X-Institution-ID header is required"


def test_shared_api_client_attaches_selected_institution_header():
    from pathlib import Path

    source = Path(__file__).resolve().parents[2] / "src" / "api" / "kairos-client.ts"
    content = source.read_text(encoding="utf-8")
    assert 'headers.set("X-Institution-ID", institutionId)' in content
    assert "ensureActiveInstitutionId" in content
