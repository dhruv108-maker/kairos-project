"""Tenant-scoped Faculty, Internship and Feedback APIs.

Every route derives its institution exclusively from the authenticated TenantContext.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep, account_roles
from app.models.academic import Account, Department, FacultyProfile, School, Student, StudentProfile
from app.models.audit import AuditEvent
from app.models.employers import EmployerMembership
from app.models.institutions import InstitutionMembership
from app.models.internship import (
    IndustryMentorAssignment,
    InternshipApplication,
    InternshipOpportunity,
    InternshipParticipation,
    InternshipPlacement,
    InternshipProvider,
    InternshipWeeklyFeedback,
    InternshipWorkLog,
)
from app.models.mentorship import FacultyStudentMentorship
from app.modules.audit.service import AuditService
from app.modules.shared.tenant_context import TenantContext, require_permission

router = APIRouter(tags=["kairos-v2-batch1"])


def _http_404() -> HTTPException:
    return HTTPException(status_code=404, detail="Resource not found in this institution")


async def _student_for_account(db: AsyncSession, account_id: str, institution_id: str) -> tuple[Student, StudentProfile]:
    rows = (await db.execute(
        select(Student, StudentProfile)
        .join(StudentProfile, StudentProfile.student_id == Student.id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(Student.account_id == account_id, School.institution_id == institution_id)
    )).first()
    if rows is None:
        raise _http_404()
    return rows


async def _student_in_tenant(db: AsyncSession, student_profile_id: int, institution_id: str) -> tuple[Student, StudentProfile]:
    rows = (await db.execute(
        select(Student, StudentProfile)
        .join(StudentProfile, StudentProfile.student_id == Student.id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(StudentProfile.id == student_profile_id, School.institution_id == institution_id)
    )).first()
    if rows is None:
        raise _http_404()
    return rows


async def _faculty_in_tenant(db: AsyncSession, faculty_id: int, institution_id: str) -> tuple[FacultyProfile, Account]:
    rows = (await db.execute(
        select(FacultyProfile, Account)
        .join(Account, Account.id == FacultyProfile.account_id)
        .join(InstitutionMembership, InstitutionMembership.account_id == Account.id)
        .where(
            FacultyProfile.id == faculty_id,
            InstitutionMembership.institution_id == institution_id,
            InstitutionMembership.role == "FACULTY",
            InstitutionMembership.status == "ACTIVE",
            FacultyProfile.employment_status == "active",
            Account.is_active.is_(True),
        )
    )).first()
    if rows is None:
        raise _http_404()
    return rows


async def _active_employer_member(db: AsyncSession, provider: InternshipProvider, account_id: str) -> bool:
    if not provider.employer_organization_id:
        return False
    return await db.scalar(select(EmployerMembership.id).where(
        EmployerMembership.organization_id == provider.employer_organization_id,
        EmployerMembership.account_id == account_id,
        EmployerMembership.status == "ACTIVE",
    )) is not None


async def _participation(db: AsyncSession, participation_id: int, tenant: TenantContext) -> InternshipParticipation:
    item = await db.scalar(select(InternshipParticipation).where(
        InternshipParticipation.id == participation_id,
        InternshipParticipation.institution_id == tenant.institution_id,
    ))
    if item is None:
        raise _http_404()
    return item


async def _reviewer_access(
    db: AsyncSession,
    account: Account,
    tenant: TenantContext,
    participation: InternshipParticipation,
    reviewer_type: str,
) -> tuple[Student | None, FacultyProfile | None, str | None]:
    roles = await account_roles(db, str(account.id))
    normalized = {r.upper() for r in roles}
    student, profile = await _student_in_tenant(db, participation.student_id, tenant.institution_id)
    if reviewer_type == "student_self":
        if "STUDENT" not in normalized or str(student.account_id) != str(account.id):
            raise HTTPException(status_code=403, detail="Only the owning student may submit self feedback")
        return student, None, None
    if reviewer_type == "faculty_mentor":
        if "FACULTY" not in normalized:
            raise HTTPException(status_code=403, detail="Faculty mentor role required")
        faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
        if faculty is None:
            raise HTTPException(status_code=403, detail="Faculty profile required")
        assigned = await db.scalar(select(FacultyStudentMentorship.id).where(
            FacultyStudentMentorship.institution_id == tenant.institution_id,
            FacultyStudentMentorship.student_id == student.id,
            FacultyStudentMentorship.faculty_id == faculty.id,
            FacultyStudentMentorship.is_primary.is_(True),
            FacultyStudentMentorship.is_active.is_(True),
        ).limit(1))
        placement = await db.get(InternshipPlacement, participation.placement_id)
        if assigned is None and (placement is None or placement.faculty_supervisor_id != faculty.id):
            raise HTTPException(status_code=403, detail="Faculty member is not assigned to this student")
        return student, faculty, None
    if reviewer_type == "industry_mentor":
        if "INDUSTRY_MENTOR" not in normalized:
            raise HTTPException(status_code=403, detail="Industry mentor role required")
        active = await db.scalar(select(IndustryMentorAssignment.id).where(
            IndustryMentorAssignment.institution_id == tenant.institution_id,
            IndustryMentorAssignment.participation_id == participation.id,
            IndustryMentorAssignment.mentor_account_id == str(account.id),
            IndustryMentorAssignment.is_active.is_(True),
        ).limit(1))
        if active is None:
            # Preserve existing placement-level account assignment for historical placements.
            placement = await db.get(InternshipPlacement, participation.placement_id)
            provider = await db.get(InternshipProvider, participation.provider_id)
            if placement is None or placement.industry_mentor_account_id != str(account.id) or provider is None:
                raise HTTPException(status_code=403, detail="Industry mentor is not assigned to this participation")
            if not await _active_employer_member(db, provider, str(account.id)):
                raise HTTPException(status_code=403, detail="Active employer membership is required")
        return student, None, str(account.id)
    raise HTTPException(status_code=422, detail="Unsupported reviewer_type")


class OpportunityCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider_id: str = Field(min_length=1, max_length=36)
    title: str = Field(min_length=1, max_length=255)
    description: str = Field(min_length=1, max_length=20000)
    location: str = Field(min_length=1, max_length=150)
    stipend_amount: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)
    application_deadline: date
    starts_on: date | None = None
    ends_on: date | None = None

    @field_validator("title", "description", "location")
    @classmethod
    def trim_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank")
        return value

    @model_validator(mode="after")
    def check_dates(self):
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValueError("ends_on must be on or after starts_on")
        return self


class ProviderCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    company_name: str = Field(min_length=1, max_length=255)
    website: str | None = Field(default=None, max_length=255)
    industry_sector: str | None = Field(default=None, max_length=100)
    contact_email: str | None = Field(default=None, max_length=255)


class MentorAssign(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mentor_account_id: str = Field(min_length=1, max_length=36)


class DailyLogCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    log_date: date
    summary: str = Field(min_length=3, max_length=255)
    tasks_completed: str = Field(min_length=3, max_length=10000)
    skills_used: str | None = Field(default=None, max_length=5000)
    challenges: str | None = Field(default=None, max_length=5000)
    learning_outcomes: str | None = Field(default=None, max_length=5000)
    next_steps: str | None = Field(default=None, max_length=5000)


class WeeklyFeedbackCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    week_number: int = Field(ge=1)
    reviewer_type: str
    overall_rating: Decimal | None = Field(default=None, ge=0, le=5, max_digits=4, decimal_places=2)
    attendance_rating: int | None = Field(default=None, ge=1, le=5)
    technical_rating: int | None = Field(default=None, ge=1, le=5)
    communication_rating: int | None = Field(default=None, ge=1, le=5)
    strengths: str | None = Field(default=None, max_length=10000)
    improvement_areas: str | None = Field(default=None, max_length=10000)
    feedback_text: str | None = Field(default=None, max_length=20000)

    @field_validator("reviewer_type")
    @classmethod
    def valid_reviewer_type(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in {"student_self", "faculty_mentor", "industry_mentor"}:
            raise ValueError("reviewer_type must be student_self, faculty_mentor, or industry_mentor")
        return value

    @field_validator("strengths", "improvement_areas", "feedback_text")
    @classmethod
    def trim_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


def _log_payload(row: InternshipWorkLog) -> dict:
    return {
        "id": row.id, "participation_id": row.participation_id,
        "log_date": (row.log_date or row.work_date).isoformat(),
        "summary": row.summary, "tasks_completed": row.tasks_completed,
        "skills_used": row.skills_used, "challenges": row.challenges,
        "learning_outcomes": row.learning_outcomes, "next_steps": row.next_steps,
        "status": row.status,
    }


def _weekly_payload(row: InternshipWeeklyFeedback) -> dict:
    return {
        "id": row.id, "participation_id": row.participation_id,
        "week_number": row.week_number, "week_start": row.week_start.isoformat(),
        "reviewer_type": row.reviewer_type, "reviewer_account_id": row.reviewer_account_id,
        "overall_rating": str(row.overall_rating) if row.overall_rating is not None else None,
        "attendance_rating": row.attendance_rating, "technical_rating": row.technical_rating,
        "communication_rating": row.communication_rating, "strengths": row.strengths,
        "improvement_areas": row.improvement_areas, "feedback_text": row.feedback_text,
        "status": row.status, "submitted_at": row.submitted_at.isoformat() if row.submitted_at else None,
    }


@router.get("/internships/opportunities")
async def list_tenant_opportunities(account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    rows = (await db.execute(
        select(InternshipOpportunity, InternshipProvider)
        .join(InternshipProvider, InternshipProvider.id == InternshipOpportunity.provider_id)
        .where(
            InternshipOpportunity.institution_id == tenant.institution_id,
            InternshipOpportunity.is_active.is_(True),
            InternshipOpportunity.lifecycle_status == "PUBLISHED",
        ).order_by(InternshipOpportunity.created_at.desc())
    )).all()
    return {"items": [{
        "id": opp.id, "provider_id": provider.id, "company_name": provider.company_name,
        "title": opp.title, "description": opp.description, "location": opp.location,
        "stipend_amount": str(opp.stipend_amount), "application_deadline": opp.application_deadline.isoformat(),
        "starts_on": opp.starts_on.isoformat() if opp.starts_on else None,
        "ends_on": opp.ends_on.isoformat() if opp.ends_on else None,
    } for opp, provider in rows]}


@router.post("/internships/opportunities", status_code=201)
async def create_tenant_opportunity(payload: OpportunityCreate, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    require_permission(tenant, "INSTITUTE_ADMIN")
    provider = await db.scalar(select(InternshipProvider).where(
        InternshipProvider.id == payload.provider_id,
        (InternshipProvider.institution_id == tenant.institution_id) | (InternshipProvider.institution_id.is_(None)),
    ))
    if provider is None:
        raise HTTPException(status_code=404, detail="Internship provider not found")
    if provider.institution_id is None:
        provider.institution_id = tenant.institution_id
    opportunity = InternshipOpportunity(
        id=str(uuid4()), institution_id=tenant.institution_id,
        provider_id=provider.id, title=payload.title, description=payload.description,
        location=payload.location, stipend_amount=payload.stipend_amount,
        application_deadline=payload.application_deadline, starts_on=payload.starts_on,
        ends_on=payload.ends_on, is_active=True, lifecycle_status="PUBLISHED",
    )
    db.add(opportunity)
    AuditService(db).record(str(account.id), tenant.institution_id, "internship.opportunity_published",
        "internship_opportunity", opportunity.id, {"provider_id": provider.id, "title": opportunity.title})
    await db.commit()
    await db.refresh(opportunity)
    return {"id": opportunity.id, "provider_id": provider.id, "title": opportunity.title,
        "institution_id": tenant.institution_id, "lifecycle_status": opportunity.lifecycle_status}


@router.post("/internships/opportunities/{opportunity_id}/apply", status_code=201)
async def apply_tenant_opportunity(opportunity_id: str, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    require_permission(tenant, "STUDENT")
    _, profile = await _student_for_account(db, str(account.id), tenant.institution_id)
    opportunity = await db.scalar(select(InternshipOpportunity).where(
        InternshipOpportunity.id == opportunity_id,
        InternshipOpportunity.institution_id == tenant.institution_id,
        InternshipOpportunity.is_active.is_(True),
        InternshipOpportunity.lifecycle_status == "PUBLISHED",
    ))
    if opportunity is None:
        raise _http_404()
    exists = await db.scalar(select(InternshipApplication.id).where(
        InternshipApplication.opportunity_id == opportunity.id,
        InternshipApplication.student_id == profile.id,
    ))
    if exists is not None:
        raise HTTPException(status_code=409, detail="Student has already applied to this opportunity")
    application = InternshipApplication(
        id=str(uuid4()), opportunity_id=opportunity.id, student_id=profile.id,
        status="APPLIED", recruitment_stage="SUBMITTED",
    )
    db.add(application)
    AuditService(db).record(str(account.id), tenant.institution_id, "internship.applied",
        "internship_application", application.id, {"opportunity_id": opportunity.id})
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Student has already applied to this opportunity") from None
    await db.refresh(application)
    return {"id": application.id, "opportunity_id": application.opportunity_id, "status": application.recruitment_stage}


@router.post("/internships/applications/{application_id}/select", status_code=201)
async def select_application(application_id: str, payload: dict, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    require_permission(tenant, "INSTITUTE_ADMIN", "FACULTY_MENTOR")
    application = await db.scalar(select(InternshipApplication).join(
        InternshipOpportunity, InternshipOpportunity.id == InternshipApplication.opportunity_id
    ).where(InternshipApplication.id == application_id, InternshipOpportunity.institution_id == tenant.institution_id))
    if application is None:
        raise _http_404()
    opportunity = await db.get(InternshipOpportunity, application.opportunity_id)
    provider = await db.get(InternshipProvider, opportunity.provider_id)
    placement = await db.scalar(select(InternshipPlacement).where(InternshipPlacement.application_id == application.id))
    if placement is not None:
        raise HTTPException(status_code=409, detail="Application already has a placement")
    start_date = date.fromisoformat(payload["start_date"]) if payload.get("start_date") else opportunity.starts_on
    end_date = date.fromisoformat(payload["end_date"]) if payload.get("end_date") else opportunity.ends_on
    if start_date is None or end_date is None or end_date < start_date:
        raise HTTPException(status_code=422, detail="Valid start_date and end_date are required")
    student = await db.get(StudentProfile, application.student_id)
    if student is None:
        raise _http_404()
    placement = InternshipPlacement(
        id=str(uuid4()), application_id=application.id, student_id=student.id,
        institution_id=tenant.institution_id, start_date=start_date, end_date=end_date,
        status="PENDING_CONFIRMATION",
    )
    db.add(placement)
    application.status = "ACCEPTED"
    application.recruitment_stage = "ACCEPTED"
    participation = InternshipParticipation(
        institution_id=tenant.institution_id, application_id=application.id, placement_id=placement.id,
        student_id=student.id, provider_id=provider.id, title=opportunity.title,
        starts_on=start_date, ends_on=end_date, status="pending_confirmation",
    )
    db.add(participation)
    AuditService(db).record(str(account.id), tenant.institution_id, "participation.created",
        "internship_participation", None, {"application_id": application.id})
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Application is already selected") from None
    await db.refresh(participation)
    return {"id": participation.id, "placement_id": placement.id, "application_id": application.id, "status": participation.status}


@router.post("/internships/participations/{participation_id}/industry-mentor", status_code=201)
async def assign_industry_mentor(participation_id: int, payload: MentorAssign, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    require_permission(tenant, "INSTITUTE_ADMIN")
    participation = await _participation(db, participation_id, tenant)
    mentor = await db.get(Account, payload.mentor_account_id)
    if mentor is None or not mentor.is_active:
        raise HTTPException(status_code=404, detail="Active mentor account not found")
    if "INDUSTRY_MENTOR" not in {r.upper() for r in await account_roles(db, str(mentor.id))}:
        raise HTTPException(status_code=422, detail="Account must have INDUSTRY_MENTOR role")
    provider = await db.get(InternshipProvider, participation.provider_id)
    if provider is None or not await _active_employer_member(db, provider, str(mentor.id)):
        raise HTTPException(status_code=403, detail="Mentor must have an active membership in the provider organization")
    now = datetime.now(timezone.utc)
    old = (await db.scalars(select(IndustryMentorAssignment).where(
        IndustryMentorAssignment.institution_id == tenant.institution_id,
        IndustryMentorAssignment.participation_id == participation.id,
        IndustryMentorAssignment.is_active.is_(True),
    ).with_for_update())).all()
    for row in old:
        row.is_active = False
        row.ended_at = now
    assignment = IndustryMentorAssignment(
        institution_id=tenant.institution_id, participation_id=participation.id,
        mentor_account_id=str(mentor.id), is_active=True, assigned_at=now,
    )
    placement = await db.get(InternshipPlacement, participation.placement_id)
    if placement:
        placement.industry_mentor_account_id = str(mentor.id)
    db.add(assignment)
    AuditService(db).record(str(account.id), tenant.institution_id, "industry_mentor.assigned",
        "industry_mentor_assignment", None, {"participation_id": participation.id, "mentor_account_id": str(mentor.id)})
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Mentor assignment changed concurrently") from None
    await db.refresh(assignment)
    return {"id": assignment.id, "participation_id": assignment.participation_id,
        "mentor_account_id": assignment.mentor_account_id, "is_active": assignment.is_active,
        "assigned_at": assignment.assigned_at.isoformat(), "ended_at": None}


@router.get("/internships/participations/{participation_id}/mentor-history")
async def industry_mentor_history(participation_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    require_permission(tenant, "INSTITUTE_ADMIN", "FACULTY_MENTOR")
    participation = await _participation(db, participation_id, tenant)
    rows = (await db.scalars(select(IndustryMentorAssignment).where(
        IndustryMentorAssignment.institution_id == tenant.institution_id,
        IndustryMentorAssignment.participation_id == participation.id,
    ).order_by(IndustryMentorAssignment.assigned_at.desc()))).all()
    return {"items": [{"id": row.id, "mentor_account_id": row.mentor_account_id,
        "is_active": row.is_active, "assigned_at": row.assigned_at.isoformat(),
        "ended_at": row.ended_at.isoformat() if row.ended_at else None} for row in rows]}


@router.get("/participations/{participation_id}/daily-logs")
async def list_participation_daily_logs(participation_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    participation = await _participation(db, participation_id, tenant)
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    if "STUDENT" in roles:
        student, _ = await _student_for_account(db, str(account.id), tenant.institution_id)
        if student.id != participation.student_id:
            raise _http_404()
    elif "FACULTY" in roles:
        await _reviewer_access(db, account, tenant, participation, "faculty_mentor")
    elif "INDUSTRY_MENTOR" in roles:
        await _reviewer_access(db, account, tenant, participation, "industry_mentor")
    elif tenant.role != "INSTITUTE_ADMIN" and not tenant.is_platform_admin:
        raise HTTPException(status_code=403, detail="Insufficient institution permission")
    logs = (await db.scalars(select(InternshipWorkLog).where(
        InternshipWorkLog.participation_id == participation.id,
        InternshipWorkLog.institution_id == tenant.institution_id,
    ).order_by(InternshipWorkLog.work_date.desc()))).all()
    return {"items": [_log_payload(row) for row in logs]}


@router.post("/participations/{participation_id}/daily-logs", status_code=201)
async def create_participation_daily_log(participation_id: int, payload: DailyLogCreate, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    require_permission(tenant, "STUDENT")
    participation = await _participation(db, participation_id, tenant)
    student, profile = await _student_for_account(db, str(account.id), tenant.institution_id)
    if profile.id != participation.student_id:
        raise _http_404()
    if payload.log_date > date.today():
        raise HTTPException(status_code=422, detail="log_date cannot be in the future")
    placement = await db.get(InternshipPlacement, participation.placement_id)
    if placement is None or placement.status not in {"ACTIVE", "ONGOING"}:
        raise HTTPException(status_code=409, detail="Daily logs require an active participation")
    duplicate = await db.scalar(select(InternshipWorkLog.id).where(
        InternshipWorkLog.participation_id == participation.id,
        InternshipWorkLog.log_date == payload.log_date,
    ))
    if duplicate is not None:
        raise HTTPException(status_code=409, detail="A daily log already exists for this participation and date")
    row = InternshipWorkLog(
        id=str(uuid4()), placement_id=placement.id, participation_id=participation.id,
        institution_id=tenant.institution_id, log_date=payload.log_date, work_date=payload.log_date,
        student_id=profile.id, summary=payload.summary, tasks_completed=payload.tasks_completed,
        skills_used=payload.skills_used, challenges=payload.challenges,
        learning_outcomes=payload.learning_outcomes, next_steps=payload.next_steps, status="DRAFT",
    )
    db.add(row)
    AuditService(db).record(str(account.id), tenant.institution_id, "internship.daily_log_created",
        "internship_daily_log", row.id, {"participation_id": participation.id, "log_date": payload.log_date.isoformat()})
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="A daily log already exists for this participation and date") from None
    await db.refresh(row)
    return _log_payload(row)


@router.put("/participations/{participation_id}/daily-logs/{log_id}")
async def update_participation_daily_log(participation_id: int, log_id: str, payload: DailyLogCreate, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    require_permission(tenant, "STUDENT")
    participation = await _participation(db, participation_id, tenant)
    student, profile = await _student_for_account(db, str(account.id), tenant.institution_id)
    if profile.id != participation.student_id:
        raise _http_404()
    row = await db.scalar(select(InternshipWorkLog).where(
        InternshipWorkLog.id == log_id,
        InternshipWorkLog.participation_id == participation.id,
        InternshipWorkLog.institution_id == tenant.institution_id,
    ))
    if row is None:
        raise _http_404()
    if row.status != "DRAFT":
        raise HTTPException(status_code=409, detail="Only draft daily logs can be edited")
    if payload.log_date > date.today():
        raise HTTPException(status_code=422, detail="log_date cannot be in the future")
    duplicate = await db.scalar(select(InternshipWorkLog.id).where(
        InternshipWorkLog.participation_id == participation.id,
        InternshipWorkLog.log_date == payload.log_date,
        InternshipWorkLog.id != row.id,
    ))
    if duplicate is not None:
        raise HTTPException(status_code=409, detail="A daily log already exists for this participation and date")
    for key in ("log_date", "summary", "tasks_completed", "skills_used", "challenges", "learning_outcomes", "next_steps"):
        value = getattr(payload, key)
        setattr(row, "work_date" if key == "log_date" else key, value)
    row.log_date = payload.log_date
    await db.commit()
    await db.refresh(row)
    return _log_payload(row)


@router.get("/participations/{participation_id}/weekly-feedback")
async def list_weekly_feedback(participation_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep, week_number: int | None = Query(default=None, ge=1)) -> dict:
    participation = await _participation(db, participation_id, tenant)
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    accessible = []
    for reviewer_type in ("student_self", "faculty_mentor", "industry_mentor"):
        try:
            _, _, mentor = await _reviewer_access(db, account, tenant, participation, reviewer_type)
            accessible.append((reviewer_type, mentor))
        except HTTPException as exc:
            if exc.status_code not in {403, 404}:
                raise
    if not accessible and tenant.role != "INSTITUTE_ADMIN" and not tenant.is_platform_admin:
        raise HTTPException(status_code=403, detail="No reviewer assignment for this participation")
    stmt = select(InternshipWeeklyFeedback).where(
        InternshipWeeklyFeedback.institution_id == tenant.institution_id,
        InternshipWeeklyFeedback.participation_id == participation.id,
    )
    if week_number is not None:
        stmt = stmt.where(InternshipWeeklyFeedback.week_number == week_number)
    if not (tenant.role == "INSTITUTE_ADMIN" or tenant.is_platform_admin):
        stmt = stmt.where(
            InternshipWeeklyFeedback.status != "draft"
        )
    rows = (await db.scalars(stmt.order_by(InternshipWeeklyFeedback.week_number, InternshipWeeklyFeedback.reviewer_type))).all()
    return {"items": [_weekly_payload(row) for row in rows]}


@router.post("/participations/{participation_id}/weekly-feedback", status_code=201)
async def create_weekly_feedback(participation_id: int, payload: WeeklyFeedbackCreate, account: CurrentAccount, db: DbSession, tenant: TenantContextDep) -> dict:
    participation = await _participation(db, participation_id, tenant)
    _, faculty, mentor_account_id = await _reviewer_access(db, account, tenant, participation, payload.reviewer_type)
    week_start = participation.starts_on + timedelta(days=(payload.week_number - 1) * 7)
    if week_start > participation.ends_on:
        raise HTTPException(status_code=422, detail="week_number is outside the participation dates")
    duplicate = await db.scalar(select(InternshipWeeklyFeedback.id).where(
        InternshipWeeklyFeedback.institution_id == tenant.institution_id,
        InternshipWeeklyFeedback.participation_id == participation.id,
        InternshipWeeklyFeedback.week_number == payload.week_number,
        InternshipWeeklyFeedback.reviewer_type == payload.reviewer_type,
        InternshipWeeklyFeedback.reviewer_account_id == str(account.id),
        InternshipWeeklyFeedback.mentor_account_id == mentor_account_id,
    ))
    if duplicate is not None:
        raise HTTPException(status_code=409, detail="Feedback for this reviewer and week already exists")
    row = InternshipWeeklyFeedback(
        institution_id=tenant.institution_id, participation_id=participation.id,
        week_number=payload.week_number, week_start=week_start, reviewer_type=payload.reviewer_type,
        reviewer_account_id=str(account.id), mentor_account_id=mentor_account_id,
        overall_rating=payload.overall_rating, attendance_rating=payload.attendance_rating,
        technical_rating=payload.technical_rating, communication_rating=payload.communication_rating,
        strengths=payload.strengths, improvement_areas=payload.improvement_areas,
        feedback_text=payload.feedback_text, status="submitted", submitted_at=datetime.now(timezone.utc),
    )
    db.add(row)
    AuditService(db).record(str(account.id), tenant.institution_id, "internship.weekly_feedback_submitted",
        "internship_weekly_feedback", None,
        {"participation_id": participation.id, "week_number": payload.week_number, "reviewer_type": payload.reviewer_type})
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Feedback for this reviewer and week already exists") from None
    await db.refresh(row)
    return _weekly_payload(row)
