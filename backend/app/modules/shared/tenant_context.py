"""Tenant resolution and institution-scoped authorization primitives."""
from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.institutions import Institution, InstitutionMembership
from app.modules.identity.service import IdentityService


@dataclass(frozen=True, slots=True)
class TenantContext:
    institution_id: str
    account_id: str
    role: str
    is_platform_admin: bool = False


async def resolve_tenant_context(
    db: AsyncSession,
    *,
    account_id: str,
    institution_id: str,
    allowed_roles: set[str] | frozenset[str] | None = None,
) -> TenantContext:
    """Verify tenant existence and the account's active membership or platform role."""
    tenant_id = institution_id.strip()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="X-Institution-ID cannot be blank")

    institution_exists = await db.scalar(
        select(Institution.id).where(Institution.id == tenant_id)
    )
    if institution_exists is None:
        raise HTTPException(status_code=404, detail="Institution not found")

    from app.models.academic import AccountRole, Role
    membership_roles = {
        str(role).upper()
        for role in (
            await db.execute(
                select(InstitutionMembership.role).where(
                    InstitutionMembership.account_id == account_id,
                    InstitutionMembership.institution_id == tenant_id,
                    InstitutionMembership.status == "ACTIVE",
                )
            )
        ).scalars().all()
    }
    # Global account roles remain authoritative for platform-wide administration.
    # Institution-scoped AccountRole assignments are also recognized for deployments
    # that keep per-tenant grants in account_roles.
    tenant_roles = {
        str(role).upper()
        for role in (
            await db.execute(
                select(Role.name).join(AccountRole, AccountRole.role_id == Role.id).where(
                    AccountRole.account_id == account_id,
                    AccountRole.institution_id == tenant_id,
                )
            )
        ).scalars().all()
    }
    membership_roles.update(tenant_roles)
    global_roles = {
        str(role).upper()
        for role in await IdentityService(db).roles_for(account_id)
    }
    is_platform_admin = "PLATFORM_ADMIN" in global_roles

    if not membership_roles and not is_platform_admin:
        raise HTTPException(status_code=403, detail="No active membership in this institution")

    allowed = (
        {role.upper() for role in allowed_roles}
        if allowed_roles is not None
        else None
    )
    if allowed is not None and not is_platform_admin and not membership_roles.intersection(allowed):
        raise HTTPException(status_code=403, detail="Insufficient institution role")

    effective_role = (
        "PLATFORM_ADMIN"
        if is_platform_admin
        else sorted(membership_roles.intersection(allowed) or membership_roles)[0]
    )
    return TenantContext(
        institution_id=tenant_id,
        account_id=account_id,
        role=effective_role,
        is_platform_admin=is_platform_admin,
    )
