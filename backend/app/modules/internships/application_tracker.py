"""Unified student and assigned-mentor application tracker endpoints."""
from datetime import date
from uuid import uuid4
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import CurrentAccount, DbSession, require_role
from app.models.academic import Account, FacultyProfile, StudentProfile
from app.models.mentorship import FacultyStudentMentorship
from app.models.internship import InternshipApplication, InternshipOpportunity, InternshipProvider
from app.models.student_application_tracker import StudentApplicationTracker

router = APIRouter(prefix="/applications/tracker", tags=["student-application-tracker"])
STATUSES = {"SHARED", "PLANNED", "APPLIED", "ASSESSMENT", "INTERVIEW", "OFFER", "REJECTED", "WITHDRAWN", "ENQUIRY", "REFERRAL"}


class TrackerRecordInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    organization: str = Field(min_length=1, max_length=255)
    role_title: str = Field(min_length=1, max_length=255)
    location: str | None = Field(default=None, max_length=150)
    application_url: str | None = Field(default=None, max_length=2048)
    reference_id: str | None = Field(default=None, max_length=120)
    application_channel: str | None = Field(default=None, max_length=120)
    application_date: date | None = None
    status: str = "APPLIED"
    latest_update: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=10000)

    @field_validator("organization", "role_title")
    @classmethod
    def clean_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank")
        return value

    @field_validator("status")
    @classmethod
    def clean_status(cls, value: str) -> str:
        value = value.strip().upper()
        if value not in STATUSES:
            raise ValueError("Unsupported application status")
        return value

    @field_validator("application_url")
    @classmethod
    def validate_url(cls, value: str | None) -> str | None:
        if value:
            parsed = urlparse(value)
            if parsed.scheme not in {"http", "https"} or not parsed.netloc:
                raise ValueError("Application URL must be an HTTP(S) URL")
        return value


def _tracked(row: StudentApplicationTracker) -> dict:
    return {
        "id": row.id, "source_type": row.source_type, "organization": row.organization,
        "role_title": row.role_title, "location": row.location, "application_url": row.application_url,
        "reference_id": row.reference_id, "application_channel": row.application_channel,
        "application_date": row.application_date.isoformat() if row.application_date else None,
        "status": row.status, "latest_update": row.latest_update, "notes": row.notes,
        "shared_by_faculty_id": row.shared_by_faculty_id,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


async def _student(db: AsyncSession, account_id: str) -> StudentProfile:
    student = await db.scalar(select(StudentProfile).where(StudentProfile.account_id == account_id))
    if student is None:
        raise HTTPException(status_code=404, detail="Student profile not found")
    return student


async def _portal_rows(db: AsyncSession, student_ids: list[int]):
    return (await db.execute(
        select(InternshipApplication, InternshipOpportunity, InternshipProvider, StudentProfile)
        .join(InternshipOpportunity, InternshipOpportunity.id == InternshipApplication.opportunity_id)
        .join(InternshipProvider, InternshipProvider.id == InternshipOpportunity.provider_id)
        .join(StudentProfile, StudentProfile.id == InternshipApplication.student_id)
        .where(StudentProfile.id.in_(student_ids))
        .order_by(InternshipApplication.applied_at.desc())
    )).all()


def _portal(app, opportunity, provider, student=None) -> dict:
    item = {
        "id": app.id, "source_type": "KAIROS_PORTAL", "organization": provider.company_name,
        "role_title": opportunity.title, "location": opportunity.location,
        "application_url": opportunity.public_application_url, "reference_id": None,
        "application_channel": "Kairos Jobs Portal",
        "application_date": app.applied_at.date().isoformat() if app.applied_at else None,
        "status": {"SUBMITTED": "APPLIED", "UNDER_REVIEW": "ASSESSMENT", "SHORTLISTED": "INTERVIEW", "ACCEPTED": "OFFER"}.get(app.status, app.status),
        "latest_update": None, "notes": None,
    }
    if student is not None:
        item["student"] = {"id": student.id, "name": student.account.full_name, "enrollment_number": student.enrollment_number}
    return item


@router.get("/me")
async def list_my_tracker(account: CurrentAccount, db: DbSession) -> dict:
    await require_role(db, account, "STUDENT")
    student = await _student(db, account.id)
    tracked = (await db.execute(
        select(StudentApplicationTracker).where(StudentApplicationTracker.student_profile_id == student.id)
        .order_by(StudentApplicationTracker.application_date.desc(), StudentApplicationTracker.created_at.desc())
    )).scalars().all()
    portal = await _portal_rows(db, [student.id])
    items = [_portal(app, opportunity, provider) for app, opportunity, provider, _ in portal]
    return {"items": items + [_tracked(row) for row in tracked], "total": len(items) + len(tracked)}


@router.post("/me", status_code=201)
async def create_my_tracker_record(payload: TrackerRecordInput, account: CurrentAccount, db: DbSession) -> dict:
    await require_role(db, account, "STUDENT")
    student = await _student(db, account.id)
    row = StudentApplicationTracker(
        id=str(uuid4()), student_profile_id=student.id, source_type="STUDENT_MANUAL",
        created_by_account_id=account.id, **payload.model_dump(),
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _tracked(row)


@router.patch("/me/{record_id}")
async def edit_my_tracker_record(record_id: str, payload: TrackerRecordInput, account: CurrentAccount, db: DbSession) -> dict:
    await require_role(db, account, "STUDENT")
    student = await _student(db, account.id)
    row = await db.scalar(select(StudentApplicationTracker).where(
        StudentApplicationTracker.id == record_id,
        StudentApplicationTracker.student_profile_id == student.id,
        StudentApplicationTracker.source_type.in_({"STUDENT_MANUAL", "FACULTY_SHARED"}),
    ))
    if row is None:
        raise HTTPException(status_code=404, detail="Editable application record not found")
    for key, value in payload.model_dump().items():
        setattr(row, key, value)
    await db.commit()
    await db.refresh(row)
    return _tracked(row)


@router.get("/mentor/students")
async def mentor_student_applications(account: CurrentAccount, db: DbSession) -> dict:
    await require_role(db, account, "FACULTY")
    faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
    if faculty is None:
        raise HTTPException(status_code=404, detail="Faculty profile not found")
    student_ids = list((await db.execute(select(FacultyStudentMentorship.student_id).where(
        FacultyStudentMentorship.faculty_id == faculty.id,
        FacultyStudentMentorship.status == "active",
    ))).scalars().all())
    if not student_ids:
        return {"items": [], "total": 0}
    profiles = (await db.execute(
        select(StudentProfile).where(StudentProfile.student_id.in_(student_ids))
    )).scalars().all()
    for profile in profiles:
        await db.refresh(profile, attribute_names=["account"])
    profile_map = {profile.id: {"id": profile.id, "name": profile.account.full_name, "enrollment_number": profile.enrollment_number} for profile in profiles}
    manual = (await db.execute(
        select(StudentApplicationTracker).where(StudentApplicationTracker.student_profile_id.in_([profile.id for profile in profiles]))
        .order_by(StudentApplicationTracker.application_date.desc(), StudentApplicationTracker.created_at.desc())
    )).scalars().all()
    portal = await _portal_rows(db, [profile.id for profile in profiles])
    items = [_portal(app, opportunity, provider, student) for app, opportunity, provider, student in portal]
    items += [{**_tracked(row), "student": profile_map[row.student_profile_id]} for row in manual]
    return {"items": items, "students": list(profile_map.values()), "total": len(items)}


@router.post("/mentor/share", status_code=201)
async def mentor_share_opportunity(payload: TrackerRecordInput, student_profile_id: int, account: CurrentAccount, db: DbSession) -> dict:
    await require_role(db, account, "FACULTY")
    faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
    if faculty is None:
        raise HTTPException(status_code=404, detail="Faculty profile not found")
    assigned = await db.scalar(select(FacultyStudentMentorship.id).join(
        StudentProfile, StudentProfile.student_id == FacultyStudentMentorship.student_id,
    ).where(
        FacultyStudentMentorship.faculty_id == faculty.id,
        StudentProfile.id == student_profile_id,
        FacultyStudentMentorship.status == "active",
    ))
    if assigned is None:
        raise HTTPException(status_code=403, detail="You can share opportunities only with currently assigned students")
    data = payload.model_dump()
    data.update(status="SHARED", application_date=None)
    row = StudentApplicationTracker(
        id=str(uuid4()), student_profile_id=student_profile_id, source_type="FACULTY_SHARED",
        shared_by_faculty_id=faculty.id, created_by_account_id=account.id, **data,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _tracked(row)
