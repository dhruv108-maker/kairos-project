"""Mandatory student and assigned-mentee rubric endpoints."""

from fastapi import APIRouter, HTTPException

from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep, account_roles
from app.services.student_rubrics_service import StudentRubricsService

router = APIRouter(tags=["student rubrics"])


@router.get("/student/rubrics/me")
async def get_my_rubrics(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = {str(role).upper() for role in await account_roles(db, str(account.id))}
    if tenant.role != "STUDENT" or "STUDENT" not in roles:
        raise HTTPException(status_code=403, detail="Student rubric access requires an active student role")
    return await StudentRubricsService(db, tenant).student_profile(account)


@router.get("/faculty/rubrics/mentees")
async def get_assigned_mentees_rubrics(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = {str(role).upper() for role in await account_roles(db, str(account.id))}
    if tenant.role != "FACULTY_MENTOR" or not roles.intersection({"FACULTY", "FACULTY_MENTOR"}):
        raise HTTPException(status_code=403, detail="Faculty mentor rubric access required")
    return await StudentRubricsService(db, tenant).faculty_overview(account)
