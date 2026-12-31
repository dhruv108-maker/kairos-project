"""Tenant resolution and institution-scoped authorization primitives."""
from __future__ import annotations

from dataclasses import dataclass
from typing import FrozenSet

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.academic import AccountRole, Role
from app.models.institutions import Institution, InstitutionMembership
from app.modules.identity.service import IdentityService

ROLE_ALIASES = {
    "STUDENT": "STUDENT",
    "FACULTY": "FACULTY_MENTOR",
    "FACULTY_MENTOR": "FACULTY_MENTOR",
    "INDUSTRY_MENTOR": "INDUSTRY_MENTOR",
    "INSTITUTION_ADMIN": "INSTITUTE_ADMIN",
    "INSTITUTE_ADMIN": "INSTITUTE_ADMIN",
    "PLATFORM_ADMIN": "PLATFORM_ADMIN",
}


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
    """Resolve a tenant from active membership and authorize normalized Kairos roles."""
    tenant_id = institution_id.strip()
    if not tenant_id:
        raise HTTPException(status_code=400, detail="X-Institution-ID cannot be blank")

    institution = await db.scalar(select(Institution).where(Institution.id == tenant_id))
    if institution is None:
        raise HTTPException(status_code=404, detail="Institution not found")

    memberships = (
        await db.scalars(
            select(InstitutionMembership.role).where(
                InstitutionMembership.institution_id == tenant_id,
                InstitutionMembership.account_id == account_id,
                InstitutionMembership.status == "ACTIVE",
            )
        )
    ).all()
    tenant_roles = (
        await db.scalars(
            select(Role.name)
            .join(AccountRole, AccountRole.role_id == Role.id)
            .where(
                AccountRole.account_id == account_id,
                AccountRole.institution_id == tenant_id,
            )
        )
    ).all()
    global_roles = await IdentityService(db).roles_for(account_id)
    is_platform_admin = "PLATFORM_ADMIN" in {str(role).upper() for role in global_roles}

    # Only active membership and institution-scoped roles may grant tenant permissions.
    # Global roles are excluded, except PLATFORM_ADMIN as the explicit platform override.
    normalized = {
        ROLE_ALIASES.get(str(role).upper(), str(role).upper())
        for role in (*memberships, *tenant_roles)
    }
    if not memberships and not is_platform_admin:
        raise HTTPException(status_code=403, detail="No active membership in this institution")
    if institution.status != "ACTIVE" and not is_platform_admin:
        raise HTTPException(status_code=403, detail="Institution is not active")

    allowed = (
        {ROLE_ALIASES.get(role.upper(), role.upper()) for role in allowed_roles}
        if allowed_roles is not None else None
    )
    if allowed is not None and not is_platform_admin and not normalized.intersection(allowed):
        raise HTTPException(status_code=403, detail="Insufficient institution role")

    role = "PLATFORM_ADMIN" if is_platform_admin else sorted(normalized.intersection(allowed) if allowed else normalized)[0]
    return TenantContext(
        institution_id=tenant_id,
        account_id=str(account_id),
        role=role,
        is_platform_admin=is_platform_admin,
    )


def require_permission(context: TenantContext, *roles: str) -> None:
    allowed = {ROLE_ALIASES.get(role.upper(), role.upper()) for role in roles}
    if context.is_platform_admin:
        return
    if context.role not in allowed:
        raise HTTPException(status_code=403, detail="Insufficient institution permission")


def require_role(context: TenantContext, role: str) -> None:
    require_permission(context, role)
