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


@pytest.mark.asyncio
async def test_tenant_context_uses_active_membership_only(monkeypatch):
    from app.modules.shared import tenant_context

    class FakeResult:
        def __init__(self, values):
            self._values = values
        def all(self):
            return self._values

    class FakeDb:
        def __init__(self):
            self.calls = 0
        async def scalar(self, statement):
            return type("Institution", (), {"id": "tenant-a", "status": "ACTIVE"})()
        async def scalars(self, statement):
            self.calls += 1
            return FakeResult(["FACULTY"] if self.calls == 1 else ["FACULTY"])
    class FakeIdentity:
        def __init__(self, db):
            pass
        async def roles_for(self, account_id):
            return ["FACULTY"]

    monkeypatch.setattr(tenant_context, "IdentityService", FakeIdentity)
    context = await tenant_context.resolve_tenant_context(
        FakeDb(), account_id="user-a", institution_id="tenant-a"
    )
    assert context.role == "FACULTY_MENTOR"


@pytest.mark.asyncio
async def test_tenant_context_rejects_inactive_membership_even_with_global_faculty_role(monkeypatch):
    from app.modules.shared import tenant_context

    class FakeResult:
        def all(self):
            return []
    class FakeDb:
        async def scalar(self, statement):
            return type("Institution", (), {"id": "tenant-a", "status": "ACTIVE"})()
        async def scalars(self, statement):
            return FakeResult()
    class FakeIdentity:
        def __init__(self, db):
            pass
        async def roles_for(self, account_id):
            return ["FACULTY"]
    monkeypatch.setattr(tenant_context, "IdentityService", FakeIdentity)
    with pytest.raises(HTTPException) as denied:
        await tenant_context.resolve_tenant_context(
            FakeDb(), account_id="user-a", institution_id="tenant-a"
        )
    assert denied.value.status_code == 403


def test_shared_api_client_bootstraps_all_tenant_context_route_families():
    from pathlib import Path

    source = Path(__file__).resolve().parents[2] / "src" / "api" / "kairos-client.ts"
    content = source.read_text(encoding="utf-8")
    for family in (
        "student\\/", "institution\\/", "analytics\\/",
        "blind-assessments\\/", "assessment-rubrics",
    ):
        assert family in content


def test_sqlite_institution_linker_is_valid_and_assigns_student_role():
    import ast
    from pathlib import Path

    script = Path(__file__).resolve().parents[1] / "scripts" / "link_accounts_to_institution.py"
    source = script.read_text(encoding="utf-8")
    ast.parse(source, filename=str(script))
    assert "StudentProfile.account_id" in source
    assert '"STUDENT" in roles' in source
    assert 'Account.is_active.is_(True)' in source
    assert 'func.lower(Account.account_status) == "active"' in source
