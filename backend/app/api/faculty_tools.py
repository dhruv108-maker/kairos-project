"""Tenant-isolated faculty mentoring, evaluation, and student repository endpoints."""
from datetime import date, datetime, timedelta
from uuid import uuid4
from urllib.parse import urlsplit
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, func
from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep, account_roles
from app.models.academic import Account, FacultyProfile, Student, StudentProfile, Department, School
from app.models.institutions import InstitutionMembership
from app.models.mentorship import FacultyStudentMentorship
from app.models.faculty_tools import FacultyMentoringSession, FacultyStudentEvaluation, StudentRepositoryItem
from app.models.storage import StorageFile
from app.models.naac import StudentSemesterPerformance
from app.models.internship import InternshipParticipation, InternshipWeeklyFeedback, InternshipWorkLog
from app.models.evaluation import GriffinEvaluation, GriffinResultSnapshot
from app.modules.audit.service import AuditService

router = APIRouter(tags=["faculty-mentoring-evaluation-repository"])
FOLDERS = {"resumes_cv", "internship_reports", "certificates_offers", "mentoring_notes", "project_artifacts"}
PERIODS = {"week_check", "mid_term", "final_viva", "milestone"}
GRADES = {"O", "A+", "A", "B+", "B", "C", "NEEDS_IMPROVEMENT"}


async def faculty_for(db, account, tenant):
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    if not roles.intersection({"FACULTY", "FACULTY_MENTOR"}) or tenant.role not in {"FACULTY", "FACULTY_MENTOR"}:
        raise HTTPException(403, "Faculty mentor access required")
    profile = await db.scalar(select(FacultyProfile).join(InstitutionMembership, InstitutionMembership.account_id == FacultyProfile.account_id).where(
        FacultyProfile.account_id == account.id, InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE", InstitutionMembership.role.in_({"FACULTY", "FACULTY_MENTOR"})))
    if profile is None:
        raise HTTPException(403, "Active faculty membership required")
    return profile


async def assigned(db, faculty_id: int, student_id: int, institution_id: str):
    row = (await db.execute(
        select(Student, StudentProfile, Account)
        .join(StudentProfile, StudentProfile.student_id == Student.id)
        .join(Account, Account.id == Student.account_id)
        .join(
            FacultyStudentMentorship,
            FacultyStudentMentorship.student_id == Student.id,
        )
        .join(
            InstitutionMembership,
            InstitutionMembership.account_id == Student.account_id,
        )
        .where(
            Student.id == student_id,
            FacultyStudentMentorship.institution_id == institution_id,
            FacultyStudentMentorship.faculty_id == faculty_id,
            FacultyStudentMentorship.is_active.is_(True),
            FacultyStudentMentorship.is_primary.is_(True),
            InstitutionMembership.institution_id == institution_id,
            InstitutionMembership.status == "ACTIVE",
            InstitutionMembership.role == "STUDENT",
        )
    )).first()

    if row is None:
        raise HTTPException(
            status_code=403,
            detail="Student is not an active assigned mentee in this institution",
        )

    return row


class SessionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_date: datetime
    mode: str = "video_call"
    duration_minutes: int = Field(default=30, ge=5, le=480)
    agenda_topics: str = Field(min_length=1, max_length=10000)
    discussion_summary: str = Field(min_length=1, max_length=20000)
    action_items: list[dict] = Field(default_factory=list, max_length=100)
    next_checkin_date: date | None = None
    participation_id: int | None = None

    @field_validator("mode")
    @classmethod
    def valid_mode(cls, value: str) -> str:
        if value not in {"in_person", "video_call", "async_review"}:
            raise ValueError("Invalid session mode")
        return value

    @field_validator("action_items")
    @classmethod
    def valid_actions(cls, value: list[dict]) -> list[dict]:
        normalized = []
        for item in value:
            task = item.get("task")
            due_date = item.get("due_date")
            if not isinstance(task, str) or not task.strip() or len(task) > 2000:
                raise ValueError("Action items require a task of at most 2000 characters")
            if due_date is not None:
                date.fromisoformat(due_date)
            normalized.append({"task": task.strip(), "due_date": due_date, "is_done": bool(item.get("is_done", False))})
        return normalized


class EvaluationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    evaluation_period: str
    period_label: str = Field(min_length=1, max_length=160)
    technical_competency_score: float = Field(ge=0, le=100)
    communication_score: float = Field(ge=0, le=100)
    punctuality_consistency_score: float = Field(ge=0, le=100)
    problem_solving_score: float = Field(ge=0, le=100)
    grade_recommendation: str | None = None
    strengths_notes: str | None = Field(default=None, max_length=10000)
    improvement_plan: str | None = Field(default=None, max_length=10000)
    is_finalized: bool = False
    participation_id: int | None = None

    @field_validator("evaluation_period")
    @classmethod
    def valid_period(cls, value: str) -> str:
        if value not in PERIODS:
            raise ValueError("Invalid evaluation period")
        return value

    @field_validator("grade_recommendation")
    @classmethod
    def valid_grade(cls, value: str | None) -> str | None:
        if value is not None and value not in GRADES:
            raise ValueError("Invalid grade recommendation")
        return value


class RepositoryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    folder_category: str
    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=10000)
    external_link: str | None = Field(default=None, max_length=2048)
    storage_file_id: str | None = None

    @field_validator("external_link")
    @classmethod
    def validate_link(cls, value: str | None) -> str | None:
        if value is None:
            return None
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("Link must be an absolute HTTP or HTTPS URL")
        return value


async def _tenant_student(db, student_id: int, institution_id: str) -> tuple[Student, StudentProfile]:
    row = (await db.execute(
        select(Student, StudentProfile)
        .join(StudentProfile, StudentProfile.student_id == Student.id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(Student.id == student_id, School.institution_id == institution_id)
    )).first()
    if row is None:
        raise HTTPException(404, "Student not found in this institution")
    return row


async def repository_role(student_id: int, account, db, tenant) -> str:
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    _, profile = await _tenant_student(db, student_id, tenant.institution_id)
    own_tenant = await db.scalar(select(InstitutionMembership.account_id).where(
        InstitutionMembership.account_id == account.id,
        InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE",
        InstitutionMembership.role == "STUDENT",
    ))
    if "STUDENT" in roles and tenant.role == "STUDENT" and own_tenant is not None:
        own = await db.scalar(select(Student.id).where(Student.id == student_id, Student.account_id == account.id))
        if own is None:
            raise HTTPException(403, "Not your repository")
        return "student"
    if roles.intersection({"FACULTY", "FACULTY_MENTOR"}) and tenant.role in {"FACULTY", "FACULTY_MENTOR"}:
        f = await faculty_for(db, account, tenant)
        await assigned(db, f.id, student_id, tenant.institution_id)
        return "faculty_mentor"
    if roles.intersection({"INSTITUTE_ADMIN", "INSTITUTION_ADMIN"}) and tenant.role in {"INSTITUTE_ADMIN", "INSTITUTION_ADMIN"}:
        membership = await db.scalar(select(InstitutionMembership.account_id).where(
            InstitutionMembership.account_id == account.id, InstitutionMembership.institution_id == tenant.institution_id,
            InstitutionMembership.status == "ACTIVE", InstitutionMembership.role.in_({"INSTITUTE_ADMIN", "INSTITUTION_ADMIN"})))
        if membership is None:
            raise HTTPException(403, "Active institution administrator membership required")
        return "institute_admin"
    raise HTTPException(403, "Repository access denied")


@router.get("/faculty/mentees/{student_id}/complete-profile")
async def complete_profile(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant)
    student, profile, owner = await assigned(db, f.id, student_id, tenant.institution_id)
    sessions = (await db.scalars(select(FacultyMentoringSession).where(
        FacultyMentoringSession.institution_id == tenant.institution_id, FacultyMentoringSession.faculty_id == f.id,
        FacultyMentoringSession.student_id == student_id).order_by(FacultyMentoringSession.session_date.desc()).limit(5))).all()
    evaluations = (await db.scalars(select(FacultyStudentEvaluation).where(
        FacultyStudentEvaluation.institution_id == tenant.institution_id, FacultyStudentEvaluation.faculty_id == f.id,
        FacultyStudentEvaluation.student_id == student_id).order_by(FacultyStudentEvaluation.evaluated_at.desc()).limit(5))).all()
    counts = (await db.execute(select(StudentRepositoryItem.folder_category, func.count()).where(
        StudentRepositoryItem.institution_id == tenant.institution_id, StudentRepositoryItem.student_id == student_id
    ).group_by(StudentRepositoryItem.folder_category))).all()
    history = (await db.scalars(select(FacultyStudentMentorship).where(
        FacultyStudentMentorship.institution_id == tenant.institution_id, FacultyStudentMentorship.student_id == student_id
    ).order_by(FacultyStudentMentorship.assigned_at.desc()))).all()
    participations = (await db.scalars(select(InternshipParticipation).where(
        InternshipParticipation.institution_id == tenant.institution_id, InternshipParticipation.student_id == profile.id
    ).order_by(InternshipParticipation.starts_on.desc()))).all()
    participation_ids = [row.id for row in participations]
    feedback_rows = (await db.scalars(select(InternshipWeeklyFeedback).where(
        InternshipWeeklyFeedback.institution_id == tenant.institution_id,
        InternshipWeeklyFeedback.participation_id.in_(participation_ids)
    ).order_by(InternshipWeeklyFeedback.week_number.asc()))).all() if participation_ids else []
    daily_logs = (await db.scalars(select(InternshipWorkLog).where(
        InternshipWorkLog.participation_id.in_(participation_ids)
    ).order_by(InternshipWorkLog.work_date.asc()))).all() if participation_ids else []
    weekly_hours = {}
    for log in daily_logs:
        iso = log.work_date.isocalendar()
        week_key = (iso.year, iso.week)
        weekly_hours[week_key] = weekly_hours.get(week_key, 0) + float(log.hours_worked or 0)
    timeline = {}
    for feedback in feedback_rows:
        point = timeline.setdefault(feedback.week_number, {"week_label": "Week " + str(feedback.week_number), "logged_hours": None,
            "student_self_rating": None, "faculty_rating": None, "industry_rating": None, "griffin_score": None, "faculty_eval_score": None})
        field = {"student_self": "student_self_rating", "faculty_mentor": "faculty_rating", "industry_mentor": "industry_rating"}.get(feedback.reviewer_type)
        if field and feedback.overall_rating is not None:
            point[field] = float(feedback.overall_rating) * 20
    for evaluation in evaluations:
        point = timeline.setdefault(evaluation.evaluated_at.isocalendar().week, {"week_label": "Week " + str(evaluation.evaluated_at.isocalendar().week),
            "logged_hours": None, "student_self_rating": None, "faculty_rating": None, "industry_rating": None, "griffin_score": None, "faculty_eval_score": None})
        point["faculty_eval_score"] = evaluation.overall_weighted_score
    for (year, week), hours in weekly_hours.items():
        point = timeline.setdefault(week, {"week_label": "Week " + str(week), "logged_hours": None,
            "student_self_rating": None, "faculty_rating": None, "industry_rating": None, "griffin_score": None, "faculty_eval_score": None})
        point["logged_hours"] = hours
    griffin_rows = (await db.execute(
        select(GriffinResultSnapshot, GriffinEvaluation, InternshipParticipation)
        .join(GriffinEvaluation, GriffinEvaluation.id == GriffinResultSnapshot.griffin_evaluation_id)
        .join(InternshipParticipation, InternshipParticipation.id == GriffinEvaluation.participation_id)
        .where(InternshipParticipation.institution_id == tenant.institution_id,
               InternshipParticipation.student_id == profile.id)
    )).all()
    for result, evaluation, participation in griffin_rows:
        if participation.start_date:
            from datetime import datetime as datetime_type
            iso = participation.start_date.isocalendar()
            point = timeline.setdefault(iso.week, {"week_label": "Week " + str(iso.week), "logged_hours": None,
                "student_self_rating": None, "faculty_rating": None, "industry_rating": None, "griffin_score": None, "faculty_eval_score": None})
            point["griffin_score"] = float(result.alignment_score) if result.alignment_score is not None else None
    return {"identity": {"student_id": student.id, "full_name": owner.full_name, "avatar_url": profile.profile_photo_url,
        "student_number": student.student_number, "email": owner.email, "phone": owner.phone_number, "skills": profile.skills or [],
        "linkedin_url": profile.linkedin_url, "github_url": profile.github_url, "portfolio_url": profile.portfolio_url,
        "aadhaar_verified": bool(owner.identity_verified), "department_id": profile.department_id, "programme_id": profile.programme_id,
        "cohort_id": profile.cohort_id}, "mentorship_history": [{"faculty_id": x.faculty_id, "assigned_at": x.assigned_at.isoformat(),
        "ended_at": x.ended_at.isoformat() if x.ended_at else None, "is_active": x.is_active} for x in history],
        "performance": [timeline[key] for key in sorted(timeline)], "internships": [{"participation_id": row.id, "title": row.title, "status": row.status, "starts_on": row.starts_on.isoformat(), "ends_on": row.ends_on.isoformat()} for row in participations], "mentoring_sessions": [{"id": x.id, "session_date": x.session_date.isoformat(),
        "mode": x.mode, "duration_minutes": x.duration_minutes, "agenda_topics": x.agenda_topics,
        "discussion_summary": x.discussion_summary, "action_items": x.action_items_json,
        "next_checkin_date": x.next_checkin_date.isoformat() if x.next_checkin_date else None} for x in sessions],
        "evaluations": [{"id": x.id, "evaluation_period": x.evaluation_period, "period_label": x.period_label,
        "technical_competency_score": x.technical_competency_score, "communication_score": x.communication_score,
        "punctuality_consistency_score": x.punctuality_consistency_score, "problem_solving_score": x.problem_solving_score,
        "overall_weighted_score": x.overall_weighted_score, "grade_recommendation": x.grade_recommendation,
        "is_finalized": x.is_finalized} for x in evaluations], "repository_counts": dict(counts)}


@router.get("/faculty/mentees/{student_id}/mentoring-sessions")
async def list_sessions(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant)
    await assigned(db, f.id, student_id, tenant.institution_id)
    rows = (await db.scalars(select(FacultyMentoringSession).where(FacultyMentoringSession.institution_id == tenant.institution_id,
        FacultyMentoringSession.faculty_id == f.id, FacultyMentoringSession.student_id == student_id).order_by(FacultyMentoringSession.session_date.desc()))).all()
    return {"items": [{"id": x.id, "session_date": x.session_date.isoformat(), "mode": x.mode, "duration_minutes": x.duration_minutes,
        "agenda_topics": x.agenda_topics, "discussion_summary": x.discussion_summary, "action_items": x.action_items_json,
        "next_checkin_date": x.next_checkin_date.isoformat() if x.next_checkin_date else None} for x in rows]}


@router.post("/faculty/mentees/{student_id}/mentoring-sessions", status_code=201)
async def add_session(student_id: int, payload: SessionIn, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant)
    _, profile, _ = await assigned(db, f.id, student_id, tenant.institution_id)
    if payload.participation_id is not None and not await db.scalar(select(InternshipParticipation.id).where(
        InternshipParticipation.id == payload.participation_id, InternshipParticipation.institution_id == tenant.institution_id,
        InternshipParticipation.student_id == profile.id)):
        raise HTTPException(404, "Internship participation not found for this student")
    row = FacultyMentoringSession(id=str(uuid4()), institution_id=tenant.institution_id, faculty_id=f.id, student_id=student_id,
        participation_id=payload.participation_id, session_date=payload.session_date, mode=payload.mode,
        duration_minutes=payload.duration_minutes, agenda_topics=payload.agenda_topics, discussion_summary=payload.discussion_summary,
        action_items_json=payload.action_items, next_checkin_date=payload.next_checkin_date)
    db.add(row)
    AuditService(db).record(str(account.id), tenant.institution_id, "faculty.mentoring_session_logged",
        "faculty_mentoring_session", row.id, {"student_id": student_id})
    await db.commit()
    return {"id": row.id, "created": True}


@router.patch("/faculty/mentoring-sessions/{session_id}/action-items")
async def patch_actions(session_id: str, action_items: list[dict], account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant)
    row = await db.scalar(select(FacultyMentoringSession).where(FacultyMentoringSession.id == session_id,
        FacultyMentoringSession.institution_id == tenant.institution_id, FacultyMentoringSession.faculty_id == f.id))
    if row is None:
        raise HTTPException(404, "Mentoring session not found")
    if any(not isinstance(x.get("task"), str) or not x["task"].strip() for x in action_items):
        raise HTTPException(422, "Invalid action item")
    row.action_items_json = [{"task": x["task"].strip(), "due_date": x.get("due_date"),
        "is_done": bool(x.get("is_done", False))} for x in action_items]
    await db.commit()
    return {"updated": True}


@router.get("/faculty/mentees/{student_id}/evaluations")
async def list_evaluations(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant)
    await assigned(db, f.id, student_id, tenant.institution_id)
    rows = (await db.scalars(select(FacultyStudentEvaluation).where(FacultyStudentEvaluation.institution_id == tenant.institution_id,
        FacultyStudentEvaluation.faculty_id == f.id, FacultyStudentEvaluation.student_id == student_id).order_by(FacultyStudentEvaluation.evaluated_at.desc()))).all()
    return {"items": [{"id": x.id, "evaluation_period": x.evaluation_period, "period_label": x.period_label,
        "technical_competency_score": x.technical_competency_score, "communication_score": x.communication_score,
        "punctuality_consistency_score": x.punctuality_consistency_score, "problem_solving_score": x.problem_solving_score,
        "overall_weighted_score": x.overall_weighted_score, "grade_recommendation": x.grade_recommendation,
        "strengths_notes": x.strengths_notes, "improvement_plan": x.improvement_plan, "is_finalized": x.is_finalized} for x in rows]}


@router.post("/faculty/mentees/{student_id}/evaluations", status_code=201)
async def add_evaluation(student_id: int, payload: EvaluationIn, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant)
    _, profile, _ = await assigned(db, f.id, student_id, tenant.institution_id)
    if payload.participation_id is not None and not await db.scalar(select(InternshipParticipation.id).where(
        InternshipParticipation.id == payload.participation_id, InternshipParticipation.institution_id == tenant.institution_id,
        InternshipParticipation.student_id == profile.id)):
        raise HTTPException(404, "Internship participation not found for this student")
    score = round(payload.technical_competency_score * .4 + payload.communication_score * .2 +
        payload.punctuality_consistency_score * .15 + payload.problem_solving_score * .25, 2)
    row = FacultyStudentEvaluation(id=str(uuid4()), institution_id=tenant.institution_id, faculty_id=f.id, student_id=student_id,
        participation_id=payload.participation_id, evaluation_period=payload.evaluation_period, period_label=payload.period_label,
        technical_competency_score=payload.technical_competency_score, communication_score=payload.communication_score,
        punctuality_consistency_score=payload.punctuality_consistency_score, problem_solving_score=payload.problem_solving_score,
        overall_weighted_score=score, grade_recommendation=payload.grade_recommendation, strengths_notes=payload.strengths_notes,
        improvement_plan=payload.improvement_plan, is_finalized=payload.is_finalized)
    db.add(row)
    AuditService(db).record(str(account.id), tenant.institution_id, "faculty.student_evaluated",
        "faculty_student_evaluation", row.id, {"student_id": student_id, "score": score})
    await db.commit()
    return {"id": row.id, "overall_weighted_score": score}


@router.get("/students/{student_id}/repository")
async def get_repository(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep, folder: str | None = Query(default=None)):
    await repository_role(student_id, account, db, tenant)
    if folder and folder not in FOLDERS:
        raise HTTPException(422, "Unknown repository folder")
    q = select(StudentRepositoryItem, StorageFile).outerjoin(StorageFile, StorageFile.id == StudentRepositoryItem.storage_file_id).where(
        StudentRepositoryItem.institution_id == tenant.institution_id, StudentRepositoryItem.student_id == student_id)
    if folder:
        q = q.where(StudentRepositoryItem.folder_category == folder)
    rows = (await db.execute(q.order_by(StudentRepositoryItem.created_at.desc()))).all()
    return {"items": [{"id": x.id, "folder_category": x.folder_category, "title": x.title, "description": x.description,
        "external_link": x.external_link, "sha256_hash": x.sha256_hash or (file.sha256_hash if file else None),
        "is_verified_by_faculty": x.is_verified_by_faculty, "created_at": x.created_at.isoformat(),
        "file_name": file.original_name if file else None, "file_path": file.file_path if file else None} for x, file in rows]}


@router.post("/students/{student_id}/repository", status_code=201)
async def add_repository_item(student_id: int, payload: RepositoryIn, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    role = await repository_role(student_id, account, db, tenant)
    if role == "institute_admin":
        raise HTTPException(403, "Administrators have read-only repository access")
    if payload.folder_category not in FOLDERS or not (payload.external_link or payload.storage_file_id):
        raise HTTPException(422, "Provide a supported folder and a file or link")
    if payload.storage_file_id and payload.external_link:
        raise HTTPException(422, "Provide either an uploaded file or an external link, not both")
    digest = None
    if payload.storage_file_id:
        file = await db.scalar(select(StorageFile).where(
            StorageFile.id == payload.storage_file_id,
            StorageFile.uploaded_by_account_id == str(account.id),
        ))
        if file is None:
            raise HTTPException(404, "Uploaded file not found")
        file_institution = await db.scalar(
            select(School.institution_id)
            .join(Department, Department.school_id == School.id)
            .join(StudentProfile, StudentProfile.department_id == Department.id)
            .where(StudentProfile.account_id == str(account.id))
        )
        if role == "faculty_mentor":
            membership = await db.scalar(select(InstitutionMembership.account_id).where(
                InstitutionMembership.account_id == account.id,
                InstitutionMembership.institution_id == tenant.institution_id,
                InstitutionMembership.status == "ACTIVE",
                InstitutionMembership.role.in_({"FACULTY", "FACULTY_MENTOR"}),
            ))
            if membership is None:
                raise HTTPException(403, "Active faculty membership required")
        if file_institution is not None and file_institution != tenant.institution_id:
            raise HTTPException(403, "Uploaded file belongs to another institution")
        digest = file.sha256_hash
    elif not payload.external_link.startswith(("https://", "http://")):
        raise HTTPException(422, "Link must use HTTP or HTTPS")
    row = StudentRepositoryItem(id=str(uuid4()), institution_id=tenant.institution_id, student_id=student_id,
        uploaded_by_account_id=str(account.id), uploaded_by_role=role, folder_category=payload.folder_category,
        title=payload.title, description=payload.description, storage_file_id=payload.storage_file_id,
        external_link=payload.external_link, sha256_hash=digest)
    db.add(row)
    await db.commit()
    return {"id": row.id, "created": True}


@router.patch("/students/{student_id}/repository/{item_id}/verify")
async def verify_repository_item(student_id: int, item_id: str, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    role = await repository_role(student_id, account, db, tenant)
    if role != "faculty_mentor":
        raise HTTPException(403, "Assigned faculty mentor access required")
    item = await db.scalar(select(StudentRepositoryItem).where(StudentRepositoryItem.id == item_id,
        StudentRepositoryItem.institution_id == tenant.institution_id, StudentRepositoryItem.student_id == student_id))
    if item is None:
        raise HTTPException(404, "Repository item not found")
    item.is_verified_by_faculty = True
    AuditService(db).record(str(account.id), tenant.institution_id, "faculty.repository_item_verified",
        "student_repository_item", item.id, {"student_id": student_id})
    await db.commit()
    return {"verified": True}


@router.get("/student/mentoring-sessions")
async def student_sessions(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    membership = await db.scalar(select(InstitutionMembership.account_id).where(
        InstitutionMembership.account_id == account.id, InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE", InstitutionMembership.role == "STUDENT"))
    if tenant.role != "STUDENT" or "STUDENT" not in roles or membership is None:
        raise HTTPException(403, "Student access required")
    student = await db.scalar(select(Student).where(Student.account_id == account.id))
    if student is None:
        raise HTTPException(404, "Student profile not found")
    rows = (await db.scalars(select(FacultyMentoringSession).where(FacultyMentoringSession.institution_id == tenant.institution_id,
        FacultyMentoringSession.student_id == student.id).order_by(FacultyMentoringSession.session_date.desc()))).all()
    return {"items": [{"id": x.id, "session_date": x.session_date.isoformat(), "agenda_topics": x.agenda_topics,
        "discussion_summary": x.discussion_summary, "action_items": x.action_items_json} for x in rows]}


@router.get("/student/evaluations")
async def student_evaluations(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    membership = await db.scalar(select(InstitutionMembership.account_id).where(
        InstitutionMembership.account_id == account.id, InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE", InstitutionMembership.role == "STUDENT"))
    if tenant.role != "STUDENT" or "STUDENT" not in roles or membership is None:
        raise HTTPException(403, "Student access required")
    student = await db.scalar(select(Student).where(Student.account_id == account.id))
    if student is None:
        raise HTTPException(404, "Student profile not found")
    rows = (await db.scalars(select(FacultyStudentEvaluation).where(FacultyStudentEvaluation.institution_id == tenant.institution_id,
        FacultyStudentEvaluation.student_id == student.id, FacultyStudentEvaluation.is_finalized.is_(True)))).all()
    return {"items": [{"id": x.id, "period_label": x.period_label, "overall_weighted_score": x.overall_weighted_score,
        "grade_recommendation": x.grade_recommendation, "strengths_notes": x.strengths_notes, "improvement_plan": x.improvement_plan} for x in rows]}


@router.get("/faculty/mentees/{student_id}/deep-profile")
async def mentee_deep_profile(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    faculty = await faculty_for(db, account, tenant)
    student, profile, owner = await assigned(db, faculty.id, student_id, tenant.institution_id)
    from app.models.naac import NaacStudentRecord, StudentSemesterPerformance
    from app.models.identity_verification import IdentityVerification
    from app.models.external_applications import StudentExternalApplication
    from app.models.evaluation import ReportSubmission, ReportVersion
    from app.models.storage import StorageFile
    from app.services.student_statistical_inference import compute_student_inference
    from app.modules.audit.service import AuditService
    semesters = (await db.scalars(select(StudentSemesterPerformance).where(
        StudentSemesterPerformance.institution_id == tenant.institution_id,
        StudentSemesterPerformance.student_id == student.id
    ).order_by(StudentSemesterPerformance.semester_number))).all()
    evidence = (await db.scalars(select(NaacStudentRecord).where(
        NaacStudentRecord.institution_id == tenant.institution_id,
        NaacStudentRecord.student_id == student.id
    ).order_by(NaacStudentRecord.event_date.desc()))).all()
    external = (await db.scalars(select(StudentExternalApplication).where(
        StudentExternalApplication.institution_id == tenant.institution_id,
        StudentExternalApplication.student_id == student.id
    ).order_by(StudentExternalApplication.created_at.desc()))).all()
    participations = (await db.scalars(select(InternshipParticipation).where(
        InternshipParticipation.institution_id == tenant.institution_id,
        InternshipParticipation.student_id == profile.id
    ))).all()
    pids = [row.id for row in participations]
    logs = (await db.scalars(select(InternshipWorkLog).where(
        InternshipWorkLog.institution_id == tenant.institution_id,
        InternshipWorkLog.student_id == profile.id,
        InternshipWorkLog.participation_id.in_(pids)
    ).order_by(InternshipWorkLog.work_date))).all() if pids else []
    versions = (await db.execute(
        select(ReportVersion, ReportSubmission, StorageFile)
        .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
        .join(InternshipParticipation, InternshipParticipation.placement_id == ReportSubmission.placement_id)
        .join(StorageFile, StorageFile.id == ReportVersion.file_id)
        .where(InternshipParticipation.institution_id == tenant.institution_id,
               InternshipParticipation.student_id == profile.id)
        .order_by(ReportVersion.submitted_at.desc())
    )).all()
    griffin = (await db.execute(
        select(GriffinResultSnapshot)
        .join(GriffinEvaluation, GriffinEvaluation.id == GriffinResultSnapshot.griffin_evaluation_id)
        .join(ReportVersion, ReportVersion.id == GriffinEvaluation.report_version_id)
        .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
        .join(InternshipParticipation, InternshipParticipation.placement_id == ReportSubmission.placement_id)
        .where(InternshipParticipation.institution_id == tenant.institution_id,
               InternshipParticipation.student_id == profile.id)
    )).scalars().all()
    weekly = {}
    for log in logs:
        key = log.work_date.isocalendar()[:2]
        weekly[key] = weekly.get(key, 0.0) + float(float(log.hours_worked or 0) or 0)
    weekly_hours = [weekly[key] for key in sorted(weekly)]
    feedback_rows = (await db.scalars(select(InternshipWeeklyFeedback).where(InternshipWeeklyFeedback.institution_id == tenant.institution_id, InternshipWeeklyFeedback.participation_id.in_(pids)))).all() if pids else []
    self_ratings = [float(row.overall_rating) for row in feedback_rows
                    if row.reviewer_type == "student_self" and row.overall_rating is not None]
    mentor_ratings = [float(row.overall_rating) for row in feedback_rows
                      if row.reviewer_type == "faculty_mentor" and row.overall_rating is not None]
    inference = compute_student_inference(
        db, tenant.institution_id, student.id,
        cgpa=float(profile.cgpa) if profile.cgpa is not None else None,
        attendance_pct=next((row.attendance_pct for row in reversed(semesters) if row.attendance_pct is not None), None),
        academic_series=[float(row.sgpa) for row in semesters if row.sgpa is not None],
        weekly_hours=weekly_hours,
        griffin_scores=[float(row.alignment_score) for row in griffin],
        log_weekdays=[row.work_date.strftime("%a") for row in logs],
        log_consistency_rate=sum(row.work_date >= date.today() - timedelta(days=13) for row in logs) / 14 * 100,
        career_track=getattr(profile, "career_track", None),
        verified_naac_count=sum(row.dvv_status in {"mentor_verified", "iqac_approved"} for row in evidence),
        internship_hours=sum(weekly_hours), self_ratings=self_ratings, mentor_ratings=mentor_ratings,
    )
    identity_verification = await db.scalar(select(IdentityVerification).where(
        IdentityVerification.account_id == str(owner.id)
    ).order_by(IdentityVerification.created_at.desc()).limit(1))
    history = (await db.scalars(select(FacultyStudentMentorship).where(
        FacultyStudentMentorship.institution_id == tenant.institution_id,
        FacultyStudentMentorship.student_id == student.id
    ).order_by(FacultyStudentMentorship.assigned_at.desc()))).all()
    sessions = (await db.scalars(select(FacultyMentoringSession).where(
        FacultyMentoringSession.institution_id == tenant.institution_id,
        FacultyMentoringSession.faculty_id == faculty.id,
        FacultyMentoringSession.student_id == student.id
    ).order_by(FacultyMentoringSession.session_date.desc()).limit(20))).all()
    evaluations = (await db.scalars(select(FacultyStudentEvaluation).where(
        FacultyStudentEvaluation.institution_id == tenant.institution_id,
        FacultyStudentEvaluation.faculty_id == faculty.id,
        FacultyStudentEvaluation.student_id == student.id
    ).order_by(FacultyStudentEvaluation.evaluated_at.desc()).limit(20))).all()
    AuditService(db).record(str(account.id), tenant.institution_id, "student.deep_profile_viewed",
                            "student", str(student.id), {"view": "faculty_mentor"})
    await db.commit()
    return {
        "identity": {"student_id": student.id, "full_name": owner.full_name, "student_number": student.student_number,
                     "email": owner.email, "avatar_url": profile.profile_photo_url, "skills": profile.skills or [],
                     "bio": profile.bio, "headline": getattr(profile, "headline", None),
                     "linkedin_url": profile.linkedin_url, "github_url": profile.github_url,
                     "portfolio_url": profile.portfolio_url, "identity_verified": bool(owner.identity_verified and identity_verification and identity_verification.status == "verified"),
                     "abc_id": getattr(profile, "abc_id", None), "cgpa": float(profile.cgpa) if profile.cgpa is not None else None,
                     "career_track": getattr(profile, "career_track", None)},
        "academic_records": [{"semester_number": row.semester_number, "sgpa": row.sgpa, "credits_earned": row.credits_earned,
                              "attendance_pct": row.attendance_pct, "backlog_count": row.backlog_count} for row in semesters],
        "internships": [{"participation_id": row.id, "title": row.title, "status": row.status,
                         "starts_on": row.starts_on.isoformat(), "ends_on": row.ends_on.isoformat()} for row in participations],
        "internship_logs": [{"work_date": row.work_date.isoformat(), "summary": row.summary, "status": row.status} for row in logs],
        "report_versions": [{"id": version.id, "submission_id": submission.id, "version_number": version.version_number,
                             "sha256_hash": storage.sha256_hash, "submitted_at": version.submitted_at.isoformat()}
                            for version, submission, storage in versions],
        "griffin_assessments": [{"score": float(row.alignment_score), "created_at": row.created_at.isoformat()} for row in griffin],
        "external_applications": [{"id": row.id, "organization_name": row.organization_name, "category": row.category,
                                   "country_or_location": row.country_or_location, "status": row.status,
                                   "program_or_role_title": row.program_or_role_title} for row in external],
        "naac_evidence": [{"id": row.id, "criterion": row.naac_criterion, "academic_year": row.academic_year,
                           "title": row.title, "level": row.level, "sha256_hash": row.sha256_hash,
                           "dvv_status": row.dvv_status, "event_date": row.event_date.isoformat()} for row in evidence],
        "statistical_inference": inference,
        "mentorship_history": [{"faculty_id": row.faculty_id, "assigned_at": row.assigned_at.isoformat(),
                                "ended_at": row.ended_at.isoformat() if row.ended_at else None,
                                "is_active": row.is_active} for row in history],
        "mentoring_sessions": [{"id": row.id, "session_date": row.session_date.isoformat(), "agenda_topics": row.agenda_topics,
                                "discussion_summary": row.discussion_summary, "action_items": row.action_items_json} for row in sessions],
        "evaluations": [{"id": row.id, "period_label": row.period_label, "overall_weighted_score": row.overall_weighted_score,
                         "technical_competency_score": row.technical_competency_score,
                         "communication_score": row.communication_score,
                         "punctuality_consistency_score": row.punctuality_consistency_score,
                         "problem_solving_score": row.problem_solving_score} for row in evaluations],
    }


from app.models.naac import NaacStudentRecord, NaacFacultyActivity, NaacSssResponse
from app.models.academic import Student as _Student
from app.models.storage import StorageFile as _StorageFile
from app.modules.audit.service import AuditService as _AuditService

class NaacStudentEvidenceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    naac_criterion: str
    academic_year: str = Field(min_length=7, max_length=16)
    title: str = Field(min_length=1, max_length=255)
    issuing_body_or_journal: str = Field(min_length=1, max_length=255)
    level: str
    outcome_or_score: str | None = Field(default=None, max_length=255)
    event_date: date
    storage_file_id: str | None = None
    remarks: str | None = Field(default=None, max_length=10000)

    @field_validator("naac_criterion")
    @classmethod
    def criterion_allowed(cls, value: str) -> str:
        from app.models.naac import STUDENT_CRITERIA
        if value not in STUDENT_CRITERIA:
            raise ValueError("Unsupported NAAC student criterion")
        return value

    @field_validator("level")
    @classmethod
    def level_allowed(cls, value: str) -> str:
        if value not in {"institutional", "state", "national", "international"}:
            raise ValueError("Unsupported evidence level")
        return value


class NaacFacultyActivityIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    naac_criterion: str
    academic_year: str = Field(min_length=7, max_length=16)
    title: str = Field(min_length=1, max_length=255)
    beneficiary_count: int = Field(default=1, ge=1, le=1000000)
    description: str | None = Field(default=None, max_length=10000)
    storage_file_id: str | None = None
    event_date: date

    @field_validator("naac_criterion")
    @classmethod
    def criterion_allowed(cls, value: str) -> str:
        from app.models.naac import FACULTY_CRITERIA
        if value not in FACULTY_CRITERIA:
            raise ValueError("Unsupported NAAC faculty criterion")
        return value


class NaacSssIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    academic_year: str = Field(min_length=7, max_length=16)
    teaching_learning_score: int = Field(ge=1, le=5)
    mentoring_support_score: int = Field(ge=1, le=5)
    internship_exposure_score: int = Field(ge=1, le=5)
    ict_infrastructure_score: int = Field(ge=1, le=5)
    overall_satisfaction_score: int = Field(ge=1, le=5)
    qualitative_feedback: str | None = Field(default=None, max_length=10000)


@router.get("/students/{student_id}/naac/evidence")
async def list_naac_student_evidence(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await repository_role(student_id, account, db, tenant)
    rows = (await db.scalars(select(NaacStudentRecord).where(
        NaacStudentRecord.institution_id == tenant.institution_id,
        NaacStudentRecord.student_id == student_id
    ).order_by(NaacStudentRecord.event_date.desc()))).all()
    return {"items": [{"id": row.id, "criterion": row.naac_criterion, "academic_year": row.academic_year,
                       "title": row.title, "issuing_body_or_journal": row.issuing_body_or_journal,
                       "level": row.level, "outcome_or_score": row.outcome_or_score,
                       "event_date": row.event_date.isoformat(), "storage_file_id": row.storage_file_id,
                       "sha256_hash": row.sha256_hash, "dvv_status": row.dvv_status,
                       "remarks": row.remarks} for row in rows]}


@router.post("/students/{student_id}/naac/evidence", status_code=201)
async def create_naac_student_evidence(student_id: int, payload: NaacStudentEvidenceIn,
                                       account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    access = await repository_role(student_id, account, db, tenant)
    student = await db.scalar(select(_Student).where(_Student.id == student_id))
    if student is None:
        raise HTTPException(404, "Student not found")
    digest = None
    if payload.storage_file_id:
        stored = await db.scalar(select(_StorageFile).where(_StorageFile.id == payload.storage_file_id))
        if stored is None:
            raise HTTPException(404, "Evidence file not found")
        if stored.uploaded_by_account_id != str(account.id) and access == "student":
            raise HTTPException(403, "Students may submit only files they uploaded")
        digest = stored.sha256_hash
    row = NaacStudentRecord(id=str(uuid4()), institution_id=tenant.institution_id, student_id=student_id,
        naac_criterion=payload.naac_criterion, academic_year=payload.academic_year, title=payload.title.strip(),
        issuing_body_or_journal=payload.issuing_body_or_journal.strip(), level=payload.level,
        outcome_or_score=payload.outcome_or_score, event_date=payload.event_date,
        storage_file_id=payload.storage_file_id, sha256_hash=digest, remarks=payload.remarks)
    db.add(row)
    _AuditService(db).record(str(account.id), tenant.institution_id, "naac.student_evidence_submitted",
                             "naac_student_record", row.id,
                             {"criterion": row.naac_criterion, "sha256": digest, "access_role": access})
    await db.commit()
    return {"id": row.id, "dvv_status": row.dvv_status, "sha256_hash": row.sha256_hash}


@router.patch("/faculty/mentees/{student_id}/naac/evidence/{record_id}/verify")
async def verify_naac_student_evidence(student_id: int, record_id: str, account: CurrentAccount,
                                        db: DbSession, tenant: TenantContextDep, payload: dict | None = None):
    faculty = await faculty_for(db, account, tenant)
    await assigned(db, faculty.id, student_id, tenant.institution_id)
    row = await db.scalar(select(NaacStudentRecord).where(
        NaacStudentRecord.id == record_id, NaacStudentRecord.student_id == student_id,
        NaacStudentRecord.institution_id == tenant.institution_id))
    if row is None:
        raise HTTPException(404, "NAAC evidence not found")
    if row.dvv_status not in {"pending_mentor", "rejected"}:
        raise HTTPException(409, "Evidence has already progressed beyond mentor verification")
    remarks = (payload or {}).get("remarks")
    if remarks is not None and (not isinstance(remarks, str) or len(remarks) > 10000):
        raise HTTPException(422, "Remarks must be a string of at most 10000 characters")
    row.dvv_status = "mentor_verified"
    row.verified_by_faculty_id = faculty.id
    row.verified_at = datetime.utcnow()
    row.remarks = remarks or row.remarks
    _AuditService(db).record(str(account.id), tenant.institution_id, "naac.student_evidence_mentor_verified",
                             "naac_student_record", row.id, {"sha256": row.sha256_hash})
    await db.commit()
    return {"id": row.id, "dvv_status": row.dvv_status, "verified_at": row.verified_at.isoformat()}


@router.post("/student/naac/sss", status_code=201)
async def submit_student_satisfaction(payload: NaacSssIn, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    student_profile = await db.scalar(select(StudentProfile).where(StudentProfile.account_id == str(account.id)))
    if student_profile is None:
        raise HTTPException(404, "Student profile not found")
    student = await db.scalar(select(_Student).where(_Student.id == student_profile.student_id))
    if student is None:
        raise HTTPException(404, "Student record not found")
    membership = await db.scalar(select(InstitutionMembership.account_id).where(
        InstitutionMembership.account_id == str(account.id), InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.role == "STUDENT", InstitutionMembership.status == "ACTIVE"))
    if membership is None:
        raise HTTPException(403, "Active student membership required")
    row = NaacSssResponse(id=str(uuid4()), institution_id=tenant.institution_id, student_id=student.id,
                          **payload.model_dump())
    db.add(row)
    _AuditService(db).record(str(account.id), tenant.institution_id, "naac.student_satisfaction_submitted",
                             "naac_sss_response", row.id, {"academic_year": row.academic_year})
    try:
        await db.commit()
    except Exception as exc:
        await db.rollback()
        if "uq_naac_sss_student_year" in str(exc) or "UNIQUE constraint failed" in str(exc):
            raise HTTPException(409, "A satisfaction response has already been submitted for this academic year") from None
        raise
    return {"id": row.id, "submitted_at": row.submitted_at.isoformat()}


@router.get("/institution/naac/sss/aggregates")
async def naac_sss_aggregates(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    if not roles.intersection({"INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"}):
        raise HTTPException(403, "Institution administrator access required")
    membership = await db.scalar(select(InstitutionMembership.account_id).where(
        InstitutionMembership.account_id == str(account.id), InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE", InstitutionMembership.role.in_({"INSTITUTION_ADMIN", "INSTITUTE_ADMIN"})))
    if membership is None and not roles.intersection({"ADMIN", "PLATFORM_ADMIN"}):
        raise HTTPException(403, "Active institution administrator membership required")
    columns = [func.avg(getattr(NaacSssResponse, key)).label(key) for key in (
        "teaching_learning_score", "mentoring_support_score", "internship_exposure_score",
        "ict_infrastructure_score", "overall_satisfaction_score")]
    result = (await db.execute(select(*columns, func.count(NaacSssResponse.id).label("response_count")).where(
        NaacSssResponse.institution_id == tenant.institution_id
    ))).one()
    if result.response_count < 5:
        return {"academic_year": None, "response_count": result.response_count, "averages": None,
                "suppressed": True, "reason": "Minimum five responses required for aggregate disclosure"}
    return {"academic_year": None, "response_count": result.response_count, "suppressed": False,
            "averages": {key: round(float(getattr(result, key) or 0), 2) for key in (
                "teaching_learning_score", "mentoring_support_score", "internship_exposure_score",
                "ict_infrastructure_score", "overall_satisfaction_score")}}


@router.post("/faculty/naac/activities", status_code=201)
async def create_naac_faculty_activity(payload: NaacFacultyActivityIn, account: CurrentAccount,
                                       db: DbSession, tenant: TenantContextDep):
    faculty = await faculty_for(db, account, tenant)
    digest = None
    if payload.storage_file_id:
        stored = await db.scalar(select(_StorageFile).where(_StorageFile.id == payload.storage_file_id))
        if stored is None:
            raise HTTPException(404, "Evidence file not found")
        digest = stored.sha256_hash
    row = NaacFacultyActivity(id=str(uuid4()), institution_id=tenant.institution_id, faculty_id=faculty.id,
                              **payload.model_dump(), sha256_hash=digest)
    db.add(row)
    _AuditService(db).record(str(account.id), tenant.institution_id, "naac.faculty_activity_recorded",
                             "naac_faculty_activity", row.id, {"criterion": row.naac_criterion, "sha256": digest})
    await db.commit()
    return {"id": row.id, "sha256_hash": row.sha256_hash}


class NaacIqacDecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: str
    remarks: str | None = Field(default=None, max_length=10000)

    @field_validator("decision")
    @classmethod
    def valid_decision(cls, value: str) -> str:
        if value not in {"iqac_approved", "rejected"}:
            raise ValueError("Decision must be iqac_approved or rejected")
        return value


@router.post("/institution/naac/evidence/{record_id}/iqac-decision")
async def iqac_decide_naac_evidence(record_id: str, payload: NaacIqacDecisionIn,
                                    account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = {role.upper() for role in await account_roles(db, str(account.id))}
    if not roles.intersection({"INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"}):
        raise HTTPException(403, "Institution IQAC access required")
    membership = await db.scalar(select(InstitutionMembership.account_id).where(
        InstitutionMembership.account_id == str(account.id),
        InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE",
        InstitutionMembership.role.in_({"INSTITUTION_ADMIN", "INSTITUTE_ADMIN"}),
    ))
    if membership is None and not roles.intersection({"ADMIN", "PLATFORM_ADMIN"}):
        raise HTTPException(403, "Active institution administrator membership required")
    row = await db.scalar(select(NaacStudentRecord).where(
        NaacStudentRecord.id == record_id,
        NaacStudentRecord.institution_id == tenant.institution_id,
    ))
    if row is None:
        raise HTTPException(404, "NAAC evidence not found in this institution")
    if row.dvv_status != "mentor_verified":
        raise HTTPException(409, "Only mentor-verified evidence can receive an IQAC decision")
    row.dvv_status = payload.decision
    if payload.remarks is not None:
        row.remarks = payload.remarks
    _AuditService(db).record(str(account.id), tenant.institution_id, "naac.student_evidence_iqac_decision",
                             "naac_student_record", row.id,
                             {"decision": row.dvv_status, "sha256": row.sha256_hash})
    await db.commit()
    return {"id": row.id, "dvv_status": row.dvv_status}


@router.get("/institution/naac/ssr-readiness")
async def institution_naac_ssr_readiness(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    roles = {role.upper() for role in await account_roles(db, str(account.id))}
    if not roles.intersection({"INSTITUTION_ADMIN", "INSTITUTE_ADMIN", "ADMIN", "PLATFORM_ADMIN"}):
        raise HTTPException(403, "Institution SSR access required")
    membership = await db.scalar(select(InstitutionMembership.account_id).where(
        InstitutionMembership.account_id == str(account.id),
        InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE",
        InstitutionMembership.role.in_({"INSTITUTION_ADMIN", "INSTITUTE_ADMIN"}),
    ))
    if membership is None and not roles.intersection({"ADMIN", "PLATFORM_ADMIN"}):
        raise HTTPException(403, "Active institution administrator membership required")
    student_rows = (await db.execute(
        select(NaacStudentRecord.naac_criterion, NaacStudentRecord.dvv_status, func.count())
        .where(NaacStudentRecord.institution_id == tenant.institution_id)
        .group_by(NaacStudentRecord.naac_criterion, NaacStudentRecord.dvv_status)
    )).all()
    faculty_rows = (await db.execute(
        select(NaacFacultyActivity.naac_criterion, func.count(), func.sum(NaacFacultyActivity.beneficiary_count))
        .where(NaacFacultyActivity.institution_id == tenant.institution_id)
        .group_by(NaacFacultyActivity.naac_criterion)
    )).all()
    criteria = {}
    from app.models.naac import STUDENT_CRITERIA, FACULTY_CRITERIA
    for criterion in STUDENT_CRITERIA:
        status_counts = {status: 0 for status in ("pending_mentor", "mentor_verified", "iqac_approved", "rejected")}
        for key, status, count in student_rows:
            if key == criterion:
                status_counts[status] = int(count)
        criteria[criterion] = {"evidence": status_counts,
                               "total": sum(status_counts.values()),
                               "dvv_approved": status_counts["iqac_approved"]}
    for criterion in FACULTY_CRITERIA:
        rows = [row for row in faculty_rows if row[0] == criterion]
        criteria[criterion] = {"activity_count": int(rows[0][1]) if rows else 0,
                               "beneficiary_count": int(rows[0][2] or 0) if rows else 0}
    return {"institution_id": tenant.institution_id, "criteria": criteria,
            "student_evidence_total": sum(value["total"] for key, value in criteria.items() if key in STUDENT_CRITERIA),
            "faculty_activity_total": sum(value["activity_count"] for key, value in criteria.items() if key in FACULTY_CRITERIA)}
