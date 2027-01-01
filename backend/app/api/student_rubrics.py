"""Mandatory student and assigned-mentee rubric endpoints.

Authorization is derived from active institution membership and institution-scoped
roles. Global account roles are deliberately not required: a valid student may
have an institution membership without a matching global role row, and users may
hold more than one role in the same institution.
"""

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep
from app.models.academic import AccountRole, Role
from app.models.institutions import InstitutionMembership
from app.services.student_rubrics_service import StudentRubricsService

router = APIRouter(tags=["student rubrics"])

ROLE_ALIASES = {
    "FACULTY": "FACULTY_MENTOR",
    "FACULTY_MENTOR": "FACULTY_MENTOR",
    "STUDENT": "STUDENT",
}


async def _institution_roles(db: DbSession, account_id: str, institution_id: str) -> set[str]:
    membership_roles = (
        await db.scalars(
            select(InstitutionMembership.role).where(
                InstitutionMembership.account_id == account_id,
                InstitutionMembership.institution_id == institution_id,
                InstitutionMembership.status == "ACTIVE",
            )
        )
    ).all()
    assigned_roles = (
        await db.scalars(
            select(Role.name)
            .join(AccountRole, AccountRole.role_id == Role.id)
            .where(
                AccountRole.account_id == account_id,
                AccountRole.institution_id == institution_id,
            )
        )
    ).all()
    return {
        ROLE_ALIASES.get(str(role).strip().upper(), str(role).strip().upper())
        for role in (*membership_roles, *assigned_roles)
        if role
    }


@router.get("/student/rubrics/me")
async def get_my_rubrics(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = await _institution_roles(db, str(account.id), tenant.institution_id)
    if "STUDENT" not in roles:
        raise HTTPException(status_code=403, detail="Student rubric access requires an active student membership in this institution")
    return await StudentRubricsService(db, tenant).student_profile(account)


@router.get("/faculty/rubrics/mentees")
async def get_assigned_mentees_rubrics(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = await _institution_roles(db, str(account.id), tenant.institution_id)
    if not roles.intersection({"FACULTY", "FACULTY_MENTOR"}):
        raise HTTPException(status_code=403, detail="Faculty mentor rubric access requires an active faculty membership in this institution")
    return await StudentRubricsService(db, tenant).faculty_overview(account)
