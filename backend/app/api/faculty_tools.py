"""Tenant-isolated faculty mentoring, evaluation, and student repository endpoints."""
from datetime import date, datetime
from uuid import uuid4
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, func
from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep, account_roles
from app.models.academic import Account, FacultyProfile, Student, StudentProfile
from app.models.institutions import InstitutionMembership
from app.models.mentorship import FacultyStudentMentorship
from app.models.faculty_tools import FacultyMentoringSession, FacultyStudentEvaluation, StudentRepositoryItem
from app.models.storage import StorageFile
from app.models.internship import InternshipParticipation, InternshipWeeklyFeedback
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
    if profile is None: raise HTTPException(403, "Active faculty membership required")
    return profile

async def assigned(db, faculty_id, student_id, institution_id):
    ok = await db.scalar(select(FacultyStudentMentorship.id).where(
        FacultyStudentMentorship.institution_id == institution_id, FacultyStudentMentorship.faculty_id == faculty_id,
        FacultyStudentMentorship.student_id == student_id, FacultyStudentMentorship.is_active.is_(True)))
    if ok is None: raise HTTPException(403, "Student is not an active assigned mentee")
    row = (await db.execute(select(Student, StudentProfile, Account).join(StudentProfile, StudentProfile.student_id == Student.id)
        .join(Account, Account.id == Student.account_id).where(Student.id == student_id))).first()
    if row is None: raise HTTPException(404, "Student not found")
    return row

class SessionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_date: datetime
    mode: str = "video_call"
    duration_minutes: int = Field(default=30, ge=5, le=480)
    agenda_topics: str = Field(min_length=1, max_length=10000)
    discussion_summary: str = Field(min_length=1, max_length=20000)
    action_items: list[dict] = Field(default_factory=list)
    next_checkin_date: date | None = None
    participation_id: int | None = None

class EvaluationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    evaluation_period: str
    period_label: str = Field(min_length=1, max_length=160)
    technical_competency_score: float = Field(ge=0, le=100)
    communication_score: float = Field(ge=0, le=100)
    punctuality_consistency_score: float = Field(ge=0, le=100)
    problem_solving_score: float = Field(ge=0, le=100)
    grade_recommendation: str | None = None
    strengths_notes: str | None = None
    improvement_plan: str | None = None
    is_finalized: bool = False
    participation_id: int | None = None

class RepositoryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    folder_category: str
    title: str = Field(min_length=1, max_length=255)
    description: str | None = None
    external_link: str | None = Field(default=None, max_length=2048)
    storage_file_id: str | None = None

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
    f = await faculty_for(db, account, tenant); await assigned(db, f.id, student_id, tenant.institution_id)
    rows = (await db.scalars(select(FacultyMentoringSession).where(FacultyMentoringSession.institution_id == tenant.institution_id,
        FacultyMentoringSession.faculty_id == f.id, FacultyMentoringSession.student_id == student_id).order_by(FacultyMentoringSession.session_date.desc()))).all()
    return {"items": [{"id": x.id, "session_date": x.session_date.isoformat(), "mode": x.mode, "duration_minutes": x.duration_minutes,
        "agenda_topics": x.agenda_topics, "discussion_summary": x.discussion_summary, "action_items": x.action_items_json,
        "next_checkin_date": x.next_checkin_date.isoformat() if x.next_checkin_date else None} for x in rows]}

@router.post("/faculty/mentees/{student_id}/mentoring-sessions", status_code=201)
async def add_session(student_id: int, payload: SessionIn, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant); _, profile, _ = await assigned(db, f.id, student_id, tenant.institution_id)
    if payload.participation_id is not None and not await db.scalar(select(InternshipParticipation.id).where(InternshipParticipation.id == payload.participation_id, InternshipParticipation.institution_id == tenant.institution_id, InternshipParticipation.student_id == profile.id)):
        raise HTTPException(404, "Internship participation not found for this student")
    if payload.mode not in {"in_person", "video_call", "async_review"}: raise HTTPException(422, "Invalid session mode")
    items = []
    for item in payload.action_items:
        if not isinstance(item.get("task"), str) or not item["task"].strip(): raise HTTPException(422, "Action items require a task")
        items.append({"task": item["task"].strip(), "due_date": item.get("due_date"), "is_done": bool(item.get("is_done", False))})
    row = FacultyMentoringSession(id=str(uuid4()), institution_id=tenant.institution_id, faculty_id=f.id, student_id=student_id,
        participation_id=payload.participation_id, session_date=payload.session_date, mode=payload.mode,
        duration_minutes=payload.duration_minutes, agenda_topics=payload.agenda_topics, discussion_summary=payload.discussion_summary,
        action_items_json=items, next_checkin_date=payload.next_checkin_date)
    db.add(row); AuditService(db).record(str(account.id), tenant.institution_id, "faculty.mentoring_session_logged",
        "faculty_mentoring_session", row.id, {"student_id": student_id}); await db.commit()
    return {"id": row.id, "created": True}

@router.patch("/faculty/mentoring-sessions/{session_id}/action-items")
async def patch_actions(session_id: str, action_items: list[dict], account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant)
    row = await db.scalar(select(FacultyMentoringSession).where(FacultyMentoringSession.id == session_id,
        FacultyMentoringSession.institution_id == tenant.institution_id, FacultyMentoringSession.faculty_id == f.id))
    if row is None: raise HTTPException(404, "Mentoring session not found")
    if any(not isinstance(x.get("task"), str) or not x["task"].strip() for x in action_items): raise HTTPException(422, "Invalid action item")
    row.action_items_json = [{"task": x["task"].strip(), "due_date": x.get("due_date"), "is_done": bool(x.get("is_done", False))} for x in action_items]
    await db.commit(); return {"updated": True}

@router.get("/faculty/mentees/{student_id}/evaluations")
async def list_evaluations(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant); await assigned(db, f.id, student_id, tenant.institution_id)
    rows = (await db.scalars(select(FacultyStudentEvaluation).where(FacultyStudentEvaluation.institution_id == tenant.institution_id,
        FacultyStudentEvaluation.faculty_id == f.id, FacultyStudentEvaluation.student_id == student_id).order_by(FacultyStudentEvaluation.evaluated_at.desc()))).all()
    return {"items": [{"id": x.id, "evaluation_period": x.evaluation_period, "period_label": x.period_label,
        "technical_competency_score": x.technical_competency_score, "communication_score": x.communication_score,
        "punctuality_consistency_score": x.punctuality_consistency_score, "problem_solving_score": x.problem_solving_score,
        "overall_weighted_score": x.overall_weighted_score, "grade_recommendation": x.grade_recommendation,
        "strengths_notes": x.strengths_notes, "improvement_plan": x.improvement_plan, "is_finalized": x.is_finalized} for x in rows]}

@router.post("/faculty/mentees/{student_id}/evaluations", status_code=201)
async def add_evaluation(student_id: int, payload: EvaluationIn, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    f = await faculty_for(db, account, tenant); _, profile, _ = await assigned(db, f.id, student_id, tenant.institution_id)
    if payload.participation_id is not None and not await db.scalar(select(InternshipParticipation.id).where(InternshipParticipation.id == payload.participation_id, InternshipParticipation.institution_id == tenant.institution_id, InternshipParticipation.student_id == profile.id)):
        raise HTTPException(404, "Internship participation not found for this student")
    if payload.evaluation_period not in PERIODS or (payload.grade_recommendation and payload.grade_recommendation not in GRADES):
        raise HTTPException(422, "Invalid evaluation period or grade")
    score = round(payload.technical_competency_score * .4 + payload.communication_score * .2 +
        payload.punctuality_consistency_score * .15 + payload.problem_solving_score * .25, 2)
    row = FacultyStudentEvaluation(id=str(uuid4()), institution_id=tenant.institution_id, faculty_id=f.id, student_id=student_id,
        participation_id=payload.participation_id, evaluation_period=payload.evaluation_period, period_label=payload.period_label,
        technical_competency_score=payload.technical_competency_score, communication_score=payload.communication_score,
        punctuality_consistency_score=payload.punctuality_consistency_score, problem_solving_score=payload.problem_solving_score,
        overall_weighted_score=score, grade_recommendation=payload.grade_recommendation, strengths_notes=payload.strengths_notes,
        improvement_plan=payload.improvement_plan, is_finalized=payload.is_finalized)
    db.add(row); AuditService(db).record(str(account.id), tenant.institution_id, "faculty.student_evaluated",
        "faculty_student_evaluation", row.id, {"student_id": student_id, "score": score}); await db.commit()
    return {"id": row.id, "overall_weighted_score": score}

async def repository_role(student_id, account, db, tenant):
    roles = {r.upper() for r in await account_roles(db, str(account.id))}
    if "STUDENT" in roles and tenant.role == "STUDENT":
        own = await db.scalar(select(Student.id).where(Student.id == student_id, Student.account_id == account.id))
        if own is None: raise HTTPException(403, "Not your repository")
        return "student"
    if roles.intersection({"FACULTY", "FACULTY_MENTOR"}) and tenant.role in {"FACULTY", "FACULTY_MENTOR"}:
        f = await faculty_for(db, account, tenant); await assigned(db, f.id, student_id, tenant.institution_id); return "faculty_mentor"
    if roles.intersection({"INSTITUTE_ADMIN", "INSTITUTION_ADMIN", "ADMIN"}) and tenant.role in {"INSTITUTE_ADMIN", "INSTITUTION_ADMIN", "ADMIN"}:
        if not await db.scalar(select(Student.id).where(Student.id == student_id)): raise HTTPException(404, "Student not found")
        return "institute_admin"
    raise HTTPException(403, "Repository access denied")

@router.get("/students/{student_id}/repository")
async def get_repository(student_id: int, account: CurrentAccount, db: DbSession, tenant: TenantContextDep, folder: str | None = Query(default=None)):
    await repository_role(student_id, account, db, tenant)
    if folder and folder not in FOLDERS: raise HTTPException(422, "Unknown repository folder")
    q = select(StudentRepositoryItem, StorageFile).outerjoin(StorageFile, StorageFile.id == StudentRepositoryItem.storage_file_id).where(
        StudentRepositoryItem.institution_id == tenant.institution_id, StudentRepositoryItem.student_id == student_id)
    if folder: q = q.where(StudentRepositoryItem.folder_category == folder)
    rows = (await db.execute(q.order_by(StudentRepositoryItem.created_at.desc()))).all()
    return {"items": [{"id": x.id, "folder_category": x.folder_category, "title": x.title, "description": x.description,
        "external_link": x.external_link, "sha256_hash": x.sha256_hash or (file.sha256_hash if file else None),
        "is_verified_by_faculty": x.is_verified_by_faculty, "created_at": x.created_at.isoformat(),
        "file_name": file.original_name if file else None, "file_path": file.file_path if file else None} for x, file in rows]}

@router.post("/students/{student_id}/repository", status_code=201)
async def add_repository_item(student_id: int, payload: RepositoryIn, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    role = await repository_role(student_id, account, db, tenant)
    if role == "institute_admin": raise HTTPException(403, "Administrators have read-only repository access")
    if payload.folder_category not in FOLDERS or not (payload.external_link or payload.storage_file_id):
        raise HTTPException(422, "Provide a supported folder and a file or link")
    digest = None
    if payload.storage_file_id:
        file = await db.scalar(select(StorageFile).where(StorageFile.id == payload.storage_file_id, StorageFile.uploaded_by_account_id == str(account.id)))
        if file is None: raise HTTPException(404, "Uploaded file not found")
        digest = file.sha256_hash
    elif not payload.external_link.startswith(("https://", "http://")): raise HTTPException(422, "Link must use HTTP or HTTPS")
    row = StudentRepositoryItem(id=str(uuid4()), institution_id=tenant.institution_id, student_id=student_id,
        uploaded_by_account_id=str(account.id), uploaded_by_role=role, folder_category=payload.folder_category,
        title=payload.title, description=payload.description, storage_file_id=payload.storage_file_id,
        external_link=payload.external_link, sha256_hash=digest)
    db.add(row); await db.commit(); return {"id": row.id, "created": True}

@router.patch("/students/{student_id}/repository/{item_id}/verify")
async def verify_repository_item(student_id: int, item_id: str, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    role = await repository_role(student_id, account, db, tenant)
    if role != "faculty_mentor": raise HTTPException(403, "Assigned faculty mentor access required")
    item = await db.scalar(select(StudentRepositoryItem).where(StudentRepositoryItem.id == item_id,
        StudentRepositoryItem.institution_id == tenant.institution_id, StudentRepositoryItem.student_id == student_id))
    if item is None: raise HTTPException(404, "Repository item not found")
    item.is_verified_by_faculty = True
    AuditService(db).record(str(account.id), tenant.institution_id, "faculty.repository_item_verified",
        "student_repository_item", item.id, {"student_id": student_id}); await db.commit(); return {"verified": True}

@router.get("/student/mentoring-sessions")
async def student_sessions(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    if tenant.role != "STUDENT" or "STUDENT" not in {r.upper() for r in await account_roles(db, str(account.id))}: raise HTTPException(403, "Student access required")
    student = await db.scalar(select(Student).where(Student.account_id == account.id))
    if student is None: raise HTTPException(404, "Student profile not found")
    rows = (await db.scalars(select(FacultyMentoringSession).where(FacultyMentoringSession.institution_id == tenant.institution_id,
        FacultyMentoringSession.student_id == student.id).order_by(FacultyMentoringSession.session_date.desc()))).all()
    return {"items": [{"id": x.id, "session_date": x.session_date.isoformat(), "agenda_topics": x.agenda_topics,
        "discussion_summary": x.discussion_summary, "action_items": x.action_items_json} for x in rows]}

@router.get("/student/evaluations")
async def student_evaluations(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    if tenant.role != "STUDENT" or "STUDENT" not in {r.upper() for r in await account_roles(db, str(account.id))}: raise HTTPException(403, "Student access required")
    student = await db.scalar(select(Student).where(Student.account_id == account.id))
    if student is None: raise HTTPException(404, "Student profile not found")
    rows = (await db.scalars(select(FacultyStudentEvaluation).where(FacultyStudentEvaluation.institution_id == tenant.institution_id,
        FacultyStudentEvaluation.student_id == student.id, FacultyStudentEvaluation.is_finalized.is_(True)))).all()
    return {"items": [{"id": x.id, "period_label": x.period_label, "overall_weighted_score": x.overall_weighted_score,
        "grade_recommendation": x.grade_recommendation, "strengths_notes": x.strengths_notes, "improvement_plan": x.improvement_plan} for x in rows]}
