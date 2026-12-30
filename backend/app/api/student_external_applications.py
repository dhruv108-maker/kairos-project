"""Student-owned external applications and reminder management."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep, account_roles
from app.models.academic import Student, StudentProfile, Department, School
from app.models.external_applications import StudentApplicationReminder, StudentExternalApplication
from app.modules.audit.service import AuditService

router = APIRouter(prefix="/student/external-applications", tags=["student-external-applications"])

Category = Literal["foreign_institute", "external_internship", "research_lab", "scholarship", "other"]
ApplicationStatus = Literal["drafting", "applied", "follow_up_sent", "interview", "offer", "rejected", "withdrawn"]
ReminderType = Literal["deadline", "follow_up", "interview_prep", "document_submission", "custom"]


class ExternalApplicationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Category = "foreign_institute"
    organization_name: str = Field(min_length=1, max_length=255)
    country_or_location: str | None = Field(None, max_length=150)
    program_or_role_title: str = Field(min_length=1, max_length=255)
    application_url: str | None = Field(None, max_length=2048)
    contact_person_name: str | None = Field(None, max_length=180)
    contact_email: str | None = Field(None, max_length=255)
    status: ApplicationStatus = "drafting"
    applied_date: date | None = None
    deadline_date: date | None = None
    notes: str | None = Field(None, max_length=20000)

    @field_validator("organization_name", "program_or_role_title")
    @classmethod
    def trim_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank")
        return value

    @field_validator("application_url")
    @classmethod
    def safe_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        value = value.strip()
        if not value.startswith(("https://", "http://")):
            raise ValueError("Application URL must use http or https")
        return value

    @field_validator("contact_email")
    @classmethod
    def normalize_email(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        value = value.strip().lower()
        if "@" not in value or value.startswith("@") or value.endswith("@"):
            raise ValueError("Enter a valid contact email")
        return value


class ExternalApplicationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Category | None = None
    organization_name: str | None = Field(None, min_length=1, max_length=255)
    country_or_location: str | None = Field(None, max_length=150)
    program_or_role_title: str | None = Field(None, min_length=1, max_length=255)
    application_url: str | None = Field(None, max_length=2048)
    contact_person_name: str | None = Field(None, max_length=180)
    contact_email: str | None = Field(None, max_length=255)
    status: ApplicationStatus | None = None
    applied_date: date | None = None
    deadline_date: date | None = None
    notes: str | None = Field(None, max_length=20000)

    @field_validator("organization_name", "program_or_role_title")
    @classmethod
    def trim_optional_required(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank")
        return value

    @field_validator("application_url")
    @classmethod
    def safe_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        value = value.strip()
        if not value.startswith(("https://", "http://")):
            raise ValueError("Application URL must use http or https")
        return value

    @field_validator("contact_email")
    @classmethod
    def normalize_email(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        value = value.strip().lower()
        if "@" not in value or value.startswith("@") or value.endswith("@"):
            raise ValueError("Enter a valid contact email")
        return value


class ReminderCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=255)
    reminder_type: ReminderType = "follow_up"
    remind_at: datetime

    @field_validator("title")
    @classmethod
    def trim_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Reminder title cannot be blank")
        return value


class ReminderUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(None, min_length=1, max_length=255)
    is_completed: bool | None = None
    snooze_days: Literal[1, 3, 7] | None = None
    remind_at: datetime | None = None

    @field_validator("title")
    @classmethod
    def trim_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Reminder title cannot be blank")
        return value


async def _student_id(db: AsyncSession, account: CurrentAccount, institution_id: str) -> int:
    roles = {role.upper() for role in await account_roles(db, str(account.id))}
    if "STUDENT" not in roles:
        raise HTTPException(status_code=403, detail="Student role required")
    student_id = await db.scalar(
        select(Student.id)
        .join(StudentProfile, StudentProfile.student_id == Student.id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(Student.account_id == account.id, School.institution_id == institution_id)
    )
    if student_id is None:
        raise HTTPException(status_code=403, detail="Authenticated account is not linked to a student identity")
    return int(student_id)


def _date_time(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc).replace(tzinfo=None)
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def _reminder_json(row: StudentApplicationReminder) -> dict:
    return {
        "id": row.id,
        "external_application_id": row.external_application_id,
        "title": row.title,
        "reminder_type": row.reminder_type,
        "remind_at": row.remind_at.isoformat(),
        "is_completed": row.is_completed,
        "completed_at": row.completed_at.isoformat() if row.completed_at else None,
        "created_at": row.created_at.isoformat(),
    }


def _application_json(row: StudentExternalApplication, reminders: list[StudentApplicationReminder]) -> dict:
    return {
        "id": row.id,
        "institution_id": row.institution_id,
        "category": row.category,
        "organization_name": row.organization_name,
        "country_or_location": row.country_or_location,
        "program_or_role_title": row.program_or_role_title,
        "application_url": row.application_url,
        "contact_person_name": row.contact_person_name,
        "contact_email": row.contact_email,
        "status": row.status,
        "applied_date": row.applied_date.isoformat() if row.applied_date else None,
        "deadline_date": row.deadline_date.isoformat() if row.deadline_date else None,
        "notes": row.notes,
        "created_at": row.created_at.isoformat(),
        "updated_at": row.updated_at.isoformat(),
        "reminders": [_reminder_json(item) for item in reminders],
    }


async def _owned_application(
    db: AsyncSession, application_id: str, institution_id: str, student_id: int
) -> StudentExternalApplication:
    row = await db.scalar(select(StudentExternalApplication).where(
        StudentExternalApplication.id == application_id,
        StudentExternalApplication.institution_id == institution_id,
        StudentExternalApplication.student_id == student_id,
    ))
    if row is None:
        raise HTTPException(status_code=404, detail="External application not found")
    return row


async def _application_response(
    db: AsyncSession, row: StudentExternalApplication, institution_id: str, student_id: int
) -> dict:
    reminders = (await db.scalars(select(StudentApplicationReminder).where(
        StudentApplicationReminder.external_application_id == row.id,
        StudentApplicationReminder.institution_id == institution_id,
        StudentApplicationReminder.student_id == student_id,
    ).order_by(StudentApplicationReminder.remind_at.asc()))).all()
    return _application_json(row, list(reminders))


@router.get("")
async def list_external_applications(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
    category: Category | None = Query(None),
    status: ApplicationStatus | None = Query(None),
    search: str | None = Query(None, max_length=120),
):
    student_id = await _student_id(db, account, tenant.institution_id)
    query = select(StudentExternalApplication).where(
        StudentExternalApplication.institution_id == tenant.institution_id,
        StudentExternalApplication.student_id == student_id,
    )
    if category:
        query = query.where(StudentExternalApplication.category == category)
    if status:
        query = query.where(StudentExternalApplication.status == status)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(or_(
            StudentExternalApplication.organization_name.ilike(term),
            StudentExternalApplication.program_or_role_title.ilike(term),
            StudentExternalApplication.country_or_location.ilike(term),
            StudentExternalApplication.contact_person_name.ilike(term),
        ))
    rows = (await db.scalars(query.order_by(
        StudentExternalApplication.deadline_date.asc().nullslast(),
        StudentExternalApplication.updated_at.desc(),
    ))).all()
    application_ids = [row.id for row in rows]
    reminder_rows = (await db.scalars(select(StudentApplicationReminder).where(
        StudentApplicationReminder.institution_id == tenant.institution_id,
        StudentApplicationReminder.student_id == student_id,
        StudentApplicationReminder.external_application_id.in_(application_ids or ["__none__"]),
    ).order_by(StudentApplicationReminder.remind_at.asc()))).all()
    reminders_by_application: dict[str, list[StudentApplicationReminder]] = {}
    for reminder in reminder_rows:
        reminders_by_application.setdefault(reminder.external_application_id, []).append(reminder)
    return {"items": [
        _application_json(row, reminders_by_application.get(row.id, [])) for row in rows
    ]}


@router.post("", status_code=201)
async def create_external_application(
    payload: ExternalApplicationCreate,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    student_id = await _student_id(db, account, tenant.institution_id)
    now = datetime.utcnow()
    row = StudentExternalApplication(
        id=str(uuid4()),
        institution_id=tenant.institution_id,
        student_id=student_id,
        **payload.model_dump(),
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    await db.flush()
    if row.deadline_date is not None:
        db.add(StudentApplicationReminder(
            id=str(uuid4()),
            institution_id=tenant.institution_id,
            student_id=student_id,
            external_application_id=row.id,
            title=f"Application deadline: {row.organization_name}",
            reminder_type="deadline",
            remind_at=datetime.combine(row.deadline_date, time(9, 0)),
            created_at=now,
        ))
    AuditService(db).record(
        str(account.id), tenant.institution_id, "external_application.created",
        "student_external_application", row.id,
        {"category": row.category, "organization_name": row.organization_name, "status": row.status},
    )
    await db.commit()
    await db.refresh(row)
    return await _application_response(db, row, tenant.institution_id, student_id)


@router.patch("/{application_id}")
async def update_external_application(
    application_id: str,
    payload: ExternalApplicationUpdate,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    student_id = await _student_id(db, account, tenant.institution_id)
    row = await _owned_application(db, application_id, tenant.institution_id, student_id)
    updates = payload.model_dump(exclude_unset=True)
    old_status = row.status
    for key, value in updates.items():
        setattr(row, key, value)
    row.updated_at = datetime.utcnow()
    if row.status != old_status:
        AuditService(db).record(
            str(account.id), tenant.institution_id, "external_application.status_changed",
            "student_external_application", row.id, {"from": old_status, "to": row.status},
        )
    await db.commit()
    await db.refresh(row)
    return await _application_response(db, row, tenant.institution_id, student_id)


@router.delete("/{application_id}", status_code=204)
async def delete_external_application(
    application_id: str,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    student_id = await _student_id(db, account, tenant.institution_id)
    row = await _owned_application(db, application_id, tenant.institution_id, student_id)
    await db.delete(row)
    await db.commit()
    return Response(status_code=204)


@router.get("/reminders/upcoming")
async def upcoming_reminders(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    student_id = await _student_id(db, account, tenant.institution_id)
    now = datetime.utcnow()
    limit = now + timedelta(days=14)
    rows = (await db.scalars(select(StudentApplicationReminder).where(
        StudentApplicationReminder.institution_id == tenant.institution_id,
        StudentApplicationReminder.student_id == student_id,
        StudentApplicationReminder.is_completed.is_(False),
        StudentApplicationReminder.remind_at <= limit,
    ).order_by(StudentApplicationReminder.remind_at.asc()))).all()
    completed = (await db.scalars(select(StudentApplicationReminder).where(
        StudentApplicationReminder.institution_id == tenant.institution_id,
        StudentApplicationReminder.student_id == student_id,
        StudentApplicationReminder.is_completed.is_(True),
    ).order_by(StudentApplicationReminder.completed_at.desc()).limit(30))).all()
    return {
        "items": [_reminder_json(item) for item in rows],
        "completed": [_reminder_json(item) for item in completed],
        "overdue_count": sum(1 for item in rows if item.remind_at < now),
    }


@router.post("/{application_id}/reminders", status_code=201)
async def create_application_reminder(
    application_id: str,
    payload: ReminderCreate,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    student_id = await _student_id(db, account, tenant.institution_id)
    await _owned_application(db, application_id, tenant.institution_id, student_id)
    now = datetime.utcnow()
    reminder = StudentApplicationReminder(
        id=str(uuid4()),
        institution_id=tenant.institution_id,
        student_id=student_id,
        external_application_id=application_id,
        title=payload.title,
        reminder_type=payload.reminder_type,
        remind_at=_date_time(payload.remind_at),
        created_at=now,
    )
    db.add(reminder)
    await db.commit()
    await db.refresh(reminder)
    return _reminder_json(reminder)


@router.patch("/reminders/{reminder_id}")
async def update_application_reminder(
    reminder_id: str,
    payload: ReminderUpdate,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    student_id = await _student_id(db, account, tenant.institution_id)
    reminder = await db.scalar(select(StudentApplicationReminder).where(
        StudentApplicationReminder.id == reminder_id,
        StudentApplicationReminder.institution_id == tenant.institution_id,
        StudentApplicationReminder.student_id == student_id,
    ))
    if reminder is None:
        raise HTTPException(status_code=404, detail="Reminder not found")
    changes = payload.model_dump(exclude_unset=True)
    if "snooze_days" in changes and changes["snooze_days"] is not None:
        reminder.remind_at = datetime.utcnow() + timedelta(days=changes.pop("snooze_days"))
        reminder.is_completed = False
        reminder.completed_at = None
    if "remind_at" in changes and changes["remind_at"] is not None:
        reminder.remind_at = _date_time(changes["remind_at"])
        reminder.is_completed = False
        reminder.completed_at = None
    if "title" in changes and changes["title"] is not None:
        reminder.title = changes["title"]
    if changes.get("is_completed") is True:
        reminder.is_completed = True
        reminder.completed_at = datetime.utcnow()
    elif changes.get("is_completed") is False:
        reminder.is_completed = False
        reminder.completed_at = None
    await db.commit()
    await db.refresh(reminder)
    return _reminder_json(reminder)


@router.delete("/reminders/{reminder_id}", status_code=204)
async def delete_application_reminder(
    reminder_id: str,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    student_id = await _student_id(db, account, tenant.institution_id)
    reminder = await db.scalar(select(StudentApplicationReminder).where(
        StudentApplicationReminder.id == reminder_id,
        StudentApplicationReminder.institution_id == tenant.institution_id,
        StudentApplicationReminder.student_id == student_id,
    ))
    if reminder is None:
        raise HTTPException(status_code=404, detail="Reminder not found")
    await db.delete(reminder)
    await db.commit()
    return Response(status_code=204)
