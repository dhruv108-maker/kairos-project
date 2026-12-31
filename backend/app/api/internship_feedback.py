"""Authorized weekly internship feedback and daily-log review endpoints."""
from __future__ import annotations
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Literal
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.dependencies import CurrentAccount, DbSession, account_roles
from app.modules.audit.service import AuditService

router = APIRouter(prefix="/internship-feedback", tags=["internship-feedback"])
ReviewerType = Literal["student_self", "faculty_mentor", "industry_mentor"]

class WeeklyFeedbackInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    overall_rating: Decimal | None = Field(None, ge=0, le=5, max_digits=4, decimal_places=2)
    attendance_rating: int | None = Field(None, ge=1, le=5)
    technical_rating: int | None = Field(None, ge=1, le=5)
    communication_rating: int | None = Field(None, ge=1, le=5)
    strengths: str | None = Field(None, max_length=10000)
    improvement_areas: str | None = Field(None, max_length=10000)
    feedback_text: str | None = Field(None, max_length=20000)
    @field_validator("strengths", "improvement_areas", "feedback_text")
    @classmethod
    def trim_text(cls, value: str | None) -> str | None:
        if value is None: return None
        return value.strip() or None

class DailyLogFeedbackInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["acknowledged", "revision_required"]
    feedback_text: str = Field(min_length=1, max_length=20000)
    @field_validator("feedback_text")
    @classmethod
    def nonblank(cls, value: str) -> str:
        value = value.strip()
        if not value: raise ValueError("Feedback text cannot be blank")
        return value

def _json(item) -> dict:
    return {
        "id": item.id, "institution_id": item.institution_id,
        "participation_id": item.participation_id, "week_number": item.week_number,
        "week_start": item.week_start.isoformat(), "reviewer_type": item.reviewer_type,
        "reviewer_account_id": str(item.reviewer_account_id),
        "mentor_account_id": str(item.mentor_account_id) if item.mentor_account_id else None,
        "overall_rating": float(item.overall_rating) if item.overall_rating is not None else None,
        "attendance_rating": item.attendance_rating, "technical_rating": item.technical_rating,
        "communication_rating": item.communication_rating, "strengths": item.strengths,
        "improvement_areas": item.improvement_areas, "feedback_text": item.feedback_text,
        "status": item.status,
        "submitted_at": item.submitted_at.isoformat() if item.submitted_at else None,
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }


async def _reviewer(db: AsyncSession, account_id: str, roles: list[str]) -> tuple[str, int | None]:
    from sqlalchemy import select
    from app.models.academic import FacultyProfile
    from app.models.internship import IndustryMentorAssignment

    normalized = {role.upper() for role in roles}
    if "STUDENT" in normalized:
        return "student_self", None
    if normalized.intersection({"FACULTY", "FACULTY_MENTOR"}):
        profile_id = await db.scalar(select(FacultyProfile.id).where(
            FacultyProfile.account_id == account_id,
            FacultyProfile.employment_status == "active",
        ))
        if profile_id is None:
            raise HTTPException(403, "No active faculty profile is linked to this account")
        return "faculty_mentor", int(profile_id)
    if "INDUSTRY_MENTOR" not in normalized:
        raise HTTPException(403, "This account does not have an internship feedback reviewer role")
    assignment_id = await db.scalar(select(IndustryMentorAssignment.id).where(
        IndustryMentorAssignment.mentor_account_id == account_id,
        IndustryMentorAssignment.is_active.is_(True),
    ).limit(1))
    if assignment_id is None:
        raise HTTPException(403, "No active industry mentor assignment is linked to this account")
    return "industry_mentor", None


async def _participation(db: AsyncSession, participation_id: int) -> dict | None:
    from sqlalchemy import select
    from app.models.academic import StudentProfile
    from app.models.internship import InternshipParticipation, InternshipProvider

    row = (await db.execute(select(
        InternshipParticipation, StudentProfile.account_id, StudentProfile.student_id,
        InternshipProvider.company_name,
    ).join(StudentProfile, StudentProfile.id == InternshipParticipation.student_id)
      .outerjoin(InternshipProvider, InternshipProvider.id == InternshipParticipation.provider_id)
      .where(InternshipParticipation.id == participation_id))).first()
    if row is None:
        return None
    participation, student_account_id, legacy_student_id, company_name = row
    return {
        "id": participation.id, "institution_id": participation.institution_id,
        "student_id": participation.student_id, "legacy_student_id": legacy_student_id,
        "student_account_id": str(student_account_id), "title": participation.title,
        "provider_id": participation.provider_id, "starts_on": participation.starts_on,
        "ends_on": participation.ends_on, "status": participation.status,
        "company_name": company_name or "",
    }


async def _authorize(
    db: AsyncSession, account_id: str, kind: str, profile_id: int | None,
    participation_id: int, week_start: date,
) -> dict:
    from sqlalchemy import select, or_
    from app.models.academic import FacultyProfile
    from app.models.internship import IndustryMentorAssignment, InternshipParticipation, InternshipPlacement
    from app.models.mentorship import FacultyStudentMentorship

    p = await _participation(db, participation_id)
    if p is None:
        raise HTTPException(404, "Internship participation not found")
    if week_start.weekday() != 0:
        raise HTTPException(422, "week_start must be a Monday")
    week_end = week_start + timedelta(days=6)
    if (p["ends_on"] is not None and week_start > p["ends_on"]) or week_end < p["starts_on"]:
        raise HTTPException(422, "Selected feedback week is outside the internship date range")

    if kind == "student_self":
        allowed = p["student_account_id"] == account_id
    elif kind == "faculty_mentor":
        faculty = await db.scalar(select(FacultyProfile).where(
            FacultyProfile.account_id == account_id,
            FacultyProfile.id == profile_id,
            FacultyProfile.employment_status == "active",
        ))
        mentorship_id = await db.scalar(select(FacultyStudentMentorship.id).where(
            FacultyStudentMentorship.institution_id == p["institution_id"],
            FacultyStudentMentorship.student_id == p["legacy_student_id"],
            FacultyStudentMentorship.faculty_id == profile_id,
            FacultyStudentMentorship.is_active.is_(True),
            FacultyStudentMentorship.is_primary.is_(True),
            FacultyStudentMentorship.status == "active",
            or_(FacultyStudentMentorship.starts_on.is_(None), FacultyStudentMentorship.starts_on <= week_end),
            or_(FacultyStudentMentorship.ends_on.is_(None), FacultyStudentMentorship.ends_on >= week_start),
            or_(FacultyStudentMentorship.ended_at.is_(None), FacultyStudentMentorship.ended_at >= week_start),
        ).limit(1))
        placement_id = await db.scalar(select(InternshipParticipation.placement_id).where(
            InternshipParticipation.id == participation_id
        ))
        placement_supervisor = await db.scalar(select(InternshipPlacement.id).where(
            InternshipPlacement.id == placement_id,
            InternshipPlacement.institution_id == p["institution_id"],
            InternshipPlacement.faculty_supervisor_id == profile_id,
            InternshipPlacement.start_date <= week_end,
            InternshipPlacement.end_date >= week_start,
        ).limit(1))
        allowed = faculty is not None and (mentorship_id is not None or placement_supervisor is not None)
    else:
        assignment_id = await db.scalar(select(IndustryMentorAssignment.id).where(
            IndustryMentorAssignment.institution_id == p["institution_id"],
            IndustryMentorAssignment.participation_id == participation_id,
            IndustryMentorAssignment.mentor_account_id == account_id,
            IndustryMentorAssignment.is_active.is_(True),
            IndustryMentorAssignment.assigned_at <= week_end,
            or_(IndustryMentorAssignment.ended_at.is_(None), IndustryMentorAssignment.ended_at >= week_start),
        ).limit(1))
        allowed = assignment_id is not None
    if not allowed:
        raise HTTPException(403, "Reviewer is not assigned to this internship participation")
    return p


async def _feedback_rows(db: AsyncSession, participation_id: int, week_start: date | None,
                         account_id: str, reviewer_type: str) -> list[dict]:
    from sqlalchemy import select, or_, and_
    from app.models.internship import InternshipWeeklyFeedback

    stmt = select(InternshipWeeklyFeedback).where(InternshipWeeklyFeedback.participation_id == participation_id)
    if week_start is not None:
        stmt = stmt.where(InternshipWeeklyFeedback.week_start == week_start)
    stmt = stmt.where(or_(
        InternshipWeeklyFeedback.status != "draft",
        and_(InternshipWeeklyFeedback.reviewer_type == reviewer_type,
             InternshipWeeklyFeedback.reviewer_account_id == account_id),
    )).order_by(InternshipWeeklyFeedback.week_start.desc(), InternshipWeeklyFeedback.reviewer_type)
    return [_json(item) for item in (await db.scalars(stmt)).all()]


async def _owned_feedback(db: AsyncSession, participation_id: int, week_start: date,
                          account_id: str, reviewer_type: str):
    from sqlalchemy import select
    from app.models.internship import InternshipWeeklyFeedback

    return await db.scalar(select(InternshipWeeklyFeedback).where(
        InternshipWeeklyFeedback.participation_id == participation_id,
        InternshipWeeklyFeedback.week_start == week_start,
        InternshipWeeklyFeedback.reviewer_type == reviewer_type,
        InternshipWeeklyFeedback.reviewer_account_id == account_id,
    ).with_for_update())


@router.get("/participations")
async def list_feedback_participations(account: CurrentAccount, db: DbSession) -> dict:
    from sqlalchemy import select
    from app.models.academic import FacultyProfile, StudentProfile
    from app.models.internship import InternshipParticipation, IndustryMentorAssignment
    from app.models.mentorship import FacultyStudentMentorship

    account_id = str(account.id)
    kind, _profile_id = await _reviewer(db, account_id, await account_roles(db, account_id))
    stmt = select(InternshipParticipation)
    if kind == "student_self":
        stmt = stmt.join(StudentProfile, StudentProfile.id == InternshipParticipation.student_id).where(
            StudentProfile.account_id == account.id
        )
    elif kind == "faculty_mentor":
        stmt = stmt.join(StudentProfile, StudentProfile.id == InternshipParticipation.student_id).join(
            FacultyStudentMentorship, FacultyStudentMentorship.student_id == StudentProfile.student_id,
        ).join(FacultyProfile, FacultyProfile.id == FacultyStudentMentorship.faculty_id).where(
            FacultyProfile.account_id == account.id,
            FacultyStudentMentorship.institution_id == InternshipParticipation.institution_id,
            FacultyStudentMentorship.is_active.is_(True),
            FacultyStudentMentorship.is_primary.is_(True),
            FacultyStudentMentorship.status == "active",
        )
    else:
        stmt = stmt.join(IndustryMentorAssignment).where(
            IndustryMentorAssignment.participation_id == InternshipParticipation.id,
            IndustryMentorAssignment.mentor_account_id == account_id,
            IndustryMentorAssignment.is_active.is_(True),
        )
    items = list((await db.scalars(stmt.distinct().order_by(InternshipParticipation.starts_on.desc()))).all())
    return {"items": [{
        "id": item.id, "student_id": item.student_id, "title": item.title,
        "starts_on": item.starts_on.isoformat(), "ends_on": item.ends_on.isoformat(),
        "status": item.status, "provider_id": item.provider_id,
        "institution_id": item.institution_id,
    } for item in items], "reviewer_type": kind}


@router.get("/participations/{participation_id}")
async def get_weekly_feedback(participation_id: int, account: CurrentAccount, db: DbSession,
                              week_start: date | None = Query(None)) -> dict:
    account_id = str(account.id)
    kind, profile_id = await _reviewer(db, account_id, await account_roles(db, account_id))
    p = await _participation(db, participation_id)
    if p is None:
        raise HTTPException(404, "Internship participation not found")
    anchor = week_start or (p["starts_on"] - timedelta(days=p["starts_on"].weekday()))
    await _authorize(db, account_id, kind, profile_id, participation_id, anchor)
    return {"participation": p, "reviewer_type": kind,
            "items": await _feedback_rows(db, participation_id, week_start, account_id, kind)}


@router.put("/participations/{participation_id}/weeks/{week_start}")
async def save_weekly_feedback(participation_id: int, week_start: date, payload: WeeklyFeedbackInput,
                               account: CurrentAccount, db: DbSession) -> dict:
    from app.models.internship import InternshipWeeklyFeedback

    account_id = str(account.id)
    kind, profile_id = await _reviewer(db, account_id, await account_roles(db, account_id))
    p = await _authorize(db, account_id, kind, profile_id, participation_id, week_start)
    if p["status"].lower() not in {"active", "completed"}:
        raise HTTPException(409, "Feedback is available only for active or completed internships")
    row = await _owned_feedback(db, participation_id, week_start, account_id, kind)
    if row and row.status in {"submitted", "locked"}:
        raise HTTPException(409, "Submitted or locked feedback cannot be edited")
    data = payload.model_dump()
    if row is None:
        row = InternshipWeeklyFeedback(
            institution_id=p["institution_id"], participation_id=participation_id,
            week_number=max(1, ((week_start - p["starts_on"]).days // 7) + 1),
            week_start=week_start, reviewer_type=kind, reviewer_account_id=account_id,
            mentor_account_id=account_id if kind == "industry_mentor" else None, **data,
        )
        db.add(row)
    else:
        for name, value in data.items():
            setattr(row, name, value)
    try:
        await db.flush()
        AuditService(db).record(account_id, p["institution_id"], "weekly_feedback.saved",
            "internship_weekly_feedback", str(row.id), {"reviewer_type": kind, "week_start": week_start.isoformat()})
        await db.commit()
        await db.refresh(row)
        return _json(row)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Feedback changed concurrently; refresh and retry") from None


@router.post("/participations/{participation_id}/weeks/{week_start}/submit")
async def submit_weekly_feedback(participation_id: int, week_start: date, account: CurrentAccount,
                                 db: DbSession) -> dict:
    from datetime import datetime, timezone

    account_id = str(account.id)
    kind, profile_id = await _reviewer(db, account_id, await account_roles(db, account_id))
    p = await _authorize(db, account_id, kind, profile_id, participation_id, week_start)
    row = await _owned_feedback(db, participation_id, week_start, account_id, kind)
    if row is None:
        raise HTTPException(404, "Save a draft before submitting feedback")
    if row.status not in {"draft", "returned"}:
        raise HTTPException(409, "Only draft or returned feedback can be submitted")
    if not any(value is not None and (not isinstance(value, str) or value.strip()) for value in (
        row.overall_rating, row.attendance_rating, row.technical_rating, row.communication_rating,
        row.strengths, row.improvement_areas, row.feedback_text,
    )):
        raise HTTPException(422, "Add a rating or written feedback before submitting")
    row.status = "submitted"
    row.submitted_at = datetime.now(timezone.utc).replace(tzinfo=None)
    AuditService(db).record(account_id, p["institution_id"], "weekly_feedback.submitted",
        "internship_weekly_feedback", str(row.id),
        {"reviewer_type": kind, "week_start": week_start.isoformat()})
    await db.commit()
    await db.refresh(row)
    return _json(row)


async def _faculty_feedback_transition(participation_id: int, week_start: date, feedback_id: int,
                                       action: str, account: CurrentAccount, db: DbSession) -> dict:
    from sqlalchemy import select
    from app.models.internship import InternshipWeeklyFeedback

    account_id = str(account.id)
    kind, profile_id = await _reviewer(db, account_id, await account_roles(db, account_id))
    if kind != "faculty_mentor":
        raise HTTPException(403, "Only the assigned faculty mentor can review student reflections")
    p = await _authorize(db, account_id, kind, profile_id, participation_id, week_start)
    row = await db.scalar(select(InternshipWeeklyFeedback).where(
        InternshipWeeklyFeedback.id == feedback_id,
        InternshipWeeklyFeedback.participation_id == participation_id,
        InternshipWeeklyFeedback.week_start == week_start,
        InternshipWeeklyFeedback.reviewer_type == "student_self",
    ).with_for_update())
    if row is None:
        raise HTTPException(404, "Student feedback not found")
    if row.status != "submitted":
        raise HTTPException(409, "Only submitted student feedback can be returned or locked")
    row.status = "returned" if action == "return" else "locked"
    AuditService(db).record(account_id, p["institution_id"], f"weekly_feedback.{action}",
        "internship_weekly_feedback", str(row.id), {"reviewer_type": row.reviewer_type})
    await db.commit()
    await db.refresh(row)
    return _json(row)


@router.post("/participations/{participation_id}/weeks/{week_start}/records/{feedback_id}/return")
async def return_student_feedback(participation_id: int, week_start: date, feedback_id: int,
                                  account: CurrentAccount, db: DbSession) -> dict:
    return await _faculty_feedback_transition(participation_id, week_start, feedback_id, "return", account, db)


@router.post("/participations/{participation_id}/weeks/{week_start}/records/{feedback_id}/lock")
async def lock_student_feedback(participation_id: int, week_start: date, feedback_id: int,
                                account: CurrentAccount, db: DbSession) -> dict:
    return await _faculty_feedback_transition(participation_id, week_start, feedback_id, "lock", account, db)


@router.post("/daily-logs/{daily_log_id}/feedback")
async def review_daily_log(daily_log_id: int, payload: DailyLogFeedbackInput, account: CurrentAccount, db: DbSession) -> dict:
    account_id = _account_id(account)
    kind, profile_id = await _reviewer(db, account_id, await account_roles(db, str(account.id)))
    if kind == "student_self": raise HTTPException(403, "Students cannot review daily logs")
    log = (await db.execute(text("""SELECT id,participation_id,log_date,status FROM internship_daily_logs WHERE id=:id"""), {"id": daily_log_id})).first()
    if log is None: raise HTTPException(404, "Daily log not found")
    if log.status != "submitted": raise HTTPException(409, "Only submitted daily logs can be reviewed")
    await _authorize(db, account_id, kind, profile_id, int(log.participation_id), log.log_date - timedelta(days=log.log_date.weekday()))
    faculty_id = profile_id if kind == "faculty_mentor" else None
    mentor_id = profile_id if kind == "industry_mentor" else None
    try:
        result = await db.execute(text("""INSERT INTO internship_work_feedback
          (daily_log_id,reviewer_type,reviewer_account_id,faculty_id,industry_mentor_id,decision,feedback_text)
          VALUES (:daily_log_id,:reviewer_type,:account_id,:faculty_id,:mentor_id,:decision,:feedback_text)"""),
          {"daily_log_id": daily_log_id, "reviewer_type": kind, "account_id": account_id, "faculty_id": faculty_id,
           "mentor_id": mentor_id, "decision": payload.decision, "feedback_text": payload.feedback_text})
        if kind == "faculty_mentor":
            await db.execute(text("""UPDATE internship_daily_logs SET faculty_review_status=:decision,faculty_feedback=:feedback,
              faculty_reviewed_by_faculty_id=:profile_id,faculty_reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=:id"""),
              {"decision": payload.decision, "feedback": payload.feedback_text, "profile_id": profile_id, "id": daily_log_id})
        else:
            await db.execute(text("""UPDATE internship_daily_logs SET industry_review_status=:decision,industry_feedback=:feedback,
              industry_reviewed_by_mentor_id=:profile_id,industry_reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=:id"""),
              {"decision": payload.decision, "feedback": payload.feedback_text, "profile_id": profile_id, "id": daily_log_id})
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Daily-log review could not be saved; refresh and retry") from None
    return {"id": int(result.lastrowid), "daily_log_id": daily_log_id, "reviewer_type": kind,
            "decision": payload.decision, "feedback_text": payload.feedback_text}
