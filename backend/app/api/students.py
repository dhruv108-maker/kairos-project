from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.auth import _account_public
from app.api.dependencies import CurrentAccount, DbSession, require_role
from app.api.schemas import ProfileUpdate, StudentProfileResponse
from app.models.academic import AcademicYear, Cohort, Department, Programme, School, Student, StudentProfile
from app.models.portfolio import StudentAcademicRecord, StudentPortfolioEntry, StudentResume
from app.models.internship import InternshipApplication, InternshipOpportunity, InternshipPlacement, InternshipProvider, InternshipWorkLog
from app.models.storage import StorageFile
from app.modules.academics.service import AcademicService
from app.modules.shared.exceptions import KairosDomainError
from app.modules.student_portfolio.service import StudentPortfolioService

router = APIRouter(prefix="/students", tags=["students"])

COLLECTION_KIND = {
    "skills": "skill", "projects": "project", "certifications": "certification",
    "experience": "experience", "research": "research", "awards": "award",
    "achievements": "achievement", "activities": "activity",
}
ENTRY_FIELDS = {
    "title", "description", "organization", "url", "credential_id",
    "proficiency", "start_date", "end_date", "issued_date",
}
ACADEMIC_FIELDS = {
    "institution_name", "qualification", "field_of_study", "start_date",
    "end_date", "semester", "grade_value", "grade_max", "grading_scale", "description",
}


class PortfolioPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=10000)
    organization: str | None = Field(default=None, max_length=255)
    url: str | None = Field(default=None, max_length=2048)
    credential_id: str | None = Field(default=None, max_length=255)
    proficiency: str | None = Field(default=None, max_length=64)
    start_date: date | None = None
    end_date: date | None = None
    issued_date: date | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("title cannot be blank")
        return value

    @field_validator("url")
    @classmethod
    def validate_http_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("url must be an absolute HTTP or HTTPS URL")
        return value

    @model_validator(mode="after")
    def validate_dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("end_date cannot precede start_date")
        return self


class AcademicPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    institution_name: str = Field(min_length=1, max_length=255)
    qualification: str = Field(min_length=1, max_length=255)
    field_of_study: str | None = Field(default=None, max_length=255)
    start_date: date | None = None
    end_date: date | None = None
    semester: str | None = Field(default=None, max_length=32)
    grade_value: float | None = Field(default=None, ge=0)
    grade_max: float | None = Field(default=None, gt=0)
    grading_scale: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=10000)

    @field_validator("institution_name", "qualification")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("value cannot be blank")
        return value

    @model_validator(mode="after")
    def validate_record(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("end_date cannot precede start_date")
        if self.grade_value is not None and self.grade_max is not None and self.grade_value > self.grade_max:
            raise ValueError("grade_value cannot exceed grade_max")
        return self


class ResumePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    storage_file_id: str = Field(min_length=1, max_length=36)
    label: str = Field(min_length=1, max_length=255)
    is_primary: bool = False


async def _commit_or_conflict(db: Any, detail: str = "Request conflicts with existing data") -> None:
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail=detail) from None


async def _student(account: Any, db: Any) -> StudentProfile:
    await require_role(db, account, "STUDENT")
    profile = await AcademicService(db).student_profile_for_account(account.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found")
    return profile


async def _service_call(operation):
    try:
        return await operation
    except KairosDomainError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from None


def _row(row: Any, exclude: set[str] | None = None) -> dict[str, Any]:
    excluded = exclude or set()
    return {column.name: getattr(row, column.name) for column in row.__table__.columns if column.name not in excluded}


@router.get("/me", response_model=StudentProfileResponse)
async def get_my_student_profile(account: CurrentAccount, db: DbSession) -> StudentProfileResponse:
    profile = await _student(account, db)
    department = await db.get(Department, profile.department_id) if profile.department_id else None
    return StudentProfileResponse(
        account=await _account_public(db, account),
        student={"id": profile.id, "enrollment_number": profile.enrollment_number,
                 "school_id": department.school_id if department else None,
                 "department_id": profile.department_id, "programme_id": profile.programme_id, "cohort_id": profile.cohort_id,
                 "current_semester": profile.current_semester,
                 "cgpa": str(profile.cgpa) if profile.cgpa is not None else None},
    )


@router.patch("/me", response_model=StudentProfileResponse)
async def update_my_student_profile(payload: ProfileUpdate, account: CurrentAccount, db: DbSession) -> StudentProfileResponse:
    await _student(account, db)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="No profile fields supplied")
    for key, value in changes.items():
        setattr(account, key, value)
    await _commit_or_conflict(db)
    await db.refresh(account)
    return await get_my_student_profile(account, db)


@router.get("/me/enrollments")
async def get_my_enrollment_context(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    await _student(account, db)
    context = await AcademicService(db).enrollment_context(account.id)
    if context is None:
        raise HTTPException(status_code=404, detail="Student academic context not found")
    return context

@router.get("/me/completeness")
async def profile_completeness(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    return await StudentPortfolioService(db).completeness(profile, account)

@router.get("/me/summary")
async def profile_summary(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    return await StudentPortfolioService(db).summary(profile, account)

@router.get("/me/academics")
@router.get("/me/academic-records")
async def list_academic_records(account: CurrentAccount, db: DbSession, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict[str, Any]:
    profile = await _student(account, db)
    rows = await StudentPortfolioService(db).list_academic_records(profile.id, limit, offset)
    return {"items": [_row(row) for row in rows], "limit": limit, "offset": offset}

@router.post("/me/academic-records", status_code=201)
async def create_academic_record(payload: AcademicPayload, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    row = await _service_call(StudentPortfolioService(db).create_academic_record(profile.id, payload.model_dump()))
    return _row(row)

@router.get("/me/academic-records/{record_id}")
async def get_academic_record(record_id: str, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    row = await _service_call(StudentPortfolioService(db).get_academic_record(profile.id, record_id))
    return _row(row)

@router.patch("/me/academic-records/{record_id}")
async def update_academic_record(record_id: str, payload: dict[str, Any], account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    if not payload or set(payload) - ACADEMIC_FIELDS:
        raise HTTPException(status_code=422, detail="Invalid or empty academic record update")
    current = await _service_call(StudentPortfolioService(db).get_academic_record(profile.id, record_id))
    try:
        validated = AcademicPayload.model_validate({key: value for key, value in {**_row(current), **payload}.items() if key in ACADEMIC_FIELDS})
    except ValidationError:
        raise HTTPException(status_code=422, detail="Invalid request fields") from None
    row = await _service_call(StudentPortfolioService(db).update_academic_record(profile.id, record_id, validated.model_dump()))
    return _row(row)

@router.delete("/me/academic-records/{record_id}", status_code=204)
async def delete_academic_record(record_id: str, account: CurrentAccount, db: DbSession) -> None:
    profile = await _student(account, db)
    await _service_call(StudentPortfolioService(db).delete_academic_record(profile.id, record_id))

@router.get("/me/cv")
async def get_cv(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    return await StudentPortfolioService(db).cv(profile, account)

@router.patch("/me/cv")
async def patch_cv(account: CurrentAccount, db: DbSession, payload: dict[str, Any]) -> dict[str, Any]:
    await _student(account, db)
    allowed = {"full_name", "phone_number"}
    if not payload or set(payload) - allowed:
        raise HTTPException(status_code=422, detail="CV profile updates may only include full_name and phone_number")
    try:
        validated = ProfileUpdate.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="Invalid request fields") from None
    for key, value in validated.model_dump(exclude_unset=True).items():
        setattr(account, key, value)
    await _commit_or_conflict(db)
    await db.refresh(account)
    return await get_cv(account, db)


@router.post("/me/cv/preview")
async def cv_preview(account: CurrentAccount, db: DbSession, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    cv = await get_cv(account, db)
    if payload:
        allowed = {"full_name", "phone_number"}
        if set(payload) - allowed:
            raise HTTPException(status_code=422, detail="Only full_name and phone_number preview overrides are supported")
        cv["profile"].update(payload)
    return {"preview": cv, "persisted": False}


@router.get("/me/cv/completeness")
async def cv_completeness(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    return await profile_completeness(account, db)


@router.get("/me/resumes")
async def list_resumes(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    rows = await StudentPortfolioService(db).list_resumes(profile.id)
    return {"items": [_row(row, {"student_profile_id"}) for row in rows]}

@router.post("/me/resumes", status_code=201)
async def create_resume(payload: ResumePayload, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    row = await _service_call(StudentPortfolioService(db).create_resume(profile.id, account.id, payload.model_dump()))
    return _row(row, {"student_profile_id"})

@router.get("/me/resumes/{resume_id}")
async def get_resume(resume_id: str, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    row = await _service_call(StudentPortfolioService(db).get_resume(profile.id, resume_id))
    return _row(row, {"student_profile_id"})

@router.delete("/me/resumes/{resume_id}", status_code=204)
async def delete_resume(resume_id: str, account: CurrentAccount, db: DbSession) -> None:
    profile = await _student(account, db)
    await _service_call(StudentPortfolioService(db).delete_resume(profile.id, resume_id))

@router.get("/me/internships")
async def internship_history(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    profile = await _student(account, db)
    rows = (await db.execute(
        select(InternshipPlacement, InternshipOpportunity.title, InternshipProvider.company_name)
        .join(InternshipApplication, InternshipApplication.id == InternshipPlacement.application_id)
        .join(InternshipOpportunity, InternshipOpportunity.id == InternshipApplication.opportunity_id)
        .join(InternshipProvider, InternshipProvider.id == InternshipOpportunity.provider_id)
        .where(InternshipPlacement.student_id == profile.id)
        .order_by(InternshipPlacement.start_date.desc())
    )).all()
    return {"items": [
        {"id": placement.id, "title": title, "organization": company, "start_date": placement.start_date,
         "end_date": placement.end_date, "status": placement.status}
        for placement, title, company in rows
    ]}


@router.get("/me/timeline")
async def timeline(account: CurrentAccount, db: DbSession, limit: int = Query(100, ge=1, le=200)) -> dict[str, Any]:
    profile = await _student(account, db)
    return await StudentPortfolioService(db).timeline(profile, limit)

@router.get("/me/{collection}")
async def list_portfolio_collection(collection: str, account: CurrentAccount, db: DbSession, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict[str, Any]:
    if collection not in COLLECTION_KIND:
        raise HTTPException(status_code=404, detail="Portfolio collection not found")
    profile = await _student(account, db)
    rows = await StudentPortfolioService(db).list_entries(profile.id, COLLECTION_KIND[collection], limit, offset)
    return {"items": [_row(row, {"student_profile_id", "kind", "verified_by_account_id"}) for row in rows], "limit": limit, "offset": offset}

@router.post("/me/{collection}", status_code=201)
async def create_portfolio_entry(collection: str, payload: PortfolioPayload, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    if collection not in COLLECTION_KIND:
        raise HTTPException(status_code=404, detail="Portfolio collection not found")
    profile = await _student(account, db)
    row = await _service_call(StudentPortfolioService(db).create_entry(profile.id, COLLECTION_KIND[collection], payload.model_dump()))
    return _row(row, {"student_profile_id", "kind", "verified_by_account_id"})

@router.get("/me/{collection}/{record_id}")
async def get_portfolio_entry(collection: str, record_id: str, account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    if collection not in COLLECTION_KIND:
        raise HTTPException(status_code=404, detail="Portfolio collection not found")
    profile = await _student(account, db)
    row = await _service_call(StudentPortfolioService(db).get_entry(profile.id, COLLECTION_KIND[collection], record_id))
    return _row(row, {"student_profile_id", "kind", "verified_by_account_id"})

@router.patch("/me/{collection}/{record_id}")
async def update_portfolio_entry(collection: str, record_id: str, payload: dict[str, Any], account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    if collection not in COLLECTION_KIND:
        raise HTTPException(status_code=404, detail="Portfolio collection not found")
    if not payload or set(payload) - ENTRY_FIELDS:
        raise HTTPException(status_code=422, detail="Invalid or empty portfolio update")
    profile = await _student(account, db)
    current = await _service_call(StudentPortfolioService(db).get_entry(profile.id, COLLECTION_KIND[collection], record_id))
    try:
        validated = PortfolioPayload.model_validate({key: value for key, value in {**_row(current), **payload}.items() if key in ENTRY_FIELDS})
    except ValidationError:
        raise HTTPException(status_code=422, detail="Invalid request fields") from None
    row = await _service_call(StudentPortfolioService(db).update_entry(profile.id, COLLECTION_KIND[collection], record_id, validated.model_dump()))
    return _row(row, {"student_profile_id", "kind", "verified_by_account_id"})

@router.delete("/me/{collection}/{record_id}", status_code=204)
async def delete_portfolio_entry(collection: str, record_id: str, account: CurrentAccount, db: DbSession) -> None:
    if collection not in COLLECTION_KIND:
        raise HTTPException(status_code=404, detail="Portfolio collection not found")
    profile = await _student(account, db)
    await _service_call(StudentPortfolioService(db).delete_entry(profile.id, COLLECTION_KIND[collection], record_id))




@router.get("/me/deep-profile")
async def get_my_deep_profile(account: CurrentAccount, db: DbSession):
    from app.models.naac import NaacStudentRecord, StudentSemesterPerformance
    from app.models.identity_verification import IdentityVerification
    from app.models.external_applications import StudentExternalApplication
    from app.models.internship import InternshipParticipation, InternshipWorkLog
    from app.models.portfolio import StudentAcademicRecord, StudentPortfolioEntry
    from app.models.mentorship import FacultyStudentMentorship
    from app.models.academic import FacultyProfile
    from app.models.evaluation import ReportSubmission, ReportVersion, GriffinEvaluation, GriffinResultSnapshot
    from app.models.storage import StorageFile
    from app.models.institutions import InstitutionMembership
    from app.models.mentorship import FacultyStudentMentorship
    from app.services.student_statistical_inference import compute_student_inference
    from app.modules.shared.tenant_context import resolve_tenant_context
    from sqlalchemy import func
    profile = await _student(account, db)
    student = await db.scalar(select(Student).where(Student.id == profile.student_id))
    if student is None:
        raise HTTPException(status_code=404, detail="Student record not found")
    institution_id = getattr(profile, "institution_id", None)
    if institution_id is None:
        membership = await db.scalar(select(InstitutionMembership).where(
            InstitutionMembership.account_id == str(account.id),
            InstitutionMembership.status == "ACTIVE", InstitutionMembership.role == "STUDENT"
        ).order_by(InstitutionMembership.created_at.desc()).limit(1))
        if membership is None:
            raise HTTPException(status_code=403, detail="Active student institution membership required")
        institution_id = membership.institution_id
    semesters = (await db.scalars(select(StudentSemesterPerformance).where(
        StudentSemesterPerformance.institution_id == institution_id,
        StudentSemesterPerformance.student_id == student.id
    ).order_by(StudentSemesterPerformance.semester_number))).all()
    evidence = (await db.scalars(select(NaacStudentRecord).where(
        NaacStudentRecord.institution_id == institution_id,
        NaacStudentRecord.student_id == student.id
    ).order_by(NaacStudentRecord.event_date.desc()))).all()
    cv_academics = (await db.scalars(select(StudentAcademicRecord).where(
        StudentAcademicRecord.student_profile_id == profile.id
    ).order_by(StudentAcademicRecord.start_date.desc()))).all()
    portfolio_entries = (await db.scalars(select(StudentPortfolioEntry).where(
        StudentPortfolioEntry.student_profile_id == profile.id
    ).order_by(StudentPortfolioEntry.created_at.desc()))).all()
    active_mentor = (await db.execute(
        select(FacultyStudentMentorship, FacultyProfile, Account)
        .join(FacultyProfile, FacultyProfile.id == FacultyStudentMentorship.faculty_id)
        .join(Account, Account.id == FacultyProfile.account_id)
        .where(FacultyStudentMentorship.institution_id == institution_id,
               FacultyStudentMentorship.student_id == student.id,
               FacultyStudentMentorship.is_active.is_(True),
               FacultyStudentMentorship.is_primary.is_(True))
        .order_by(FacultyStudentMentorship.assigned_at.desc())
        .limit(1)
    )).first()
    external = (await db.scalars(select(StudentExternalApplication).where(
        StudentExternalApplication.institution_id == institution_id,
        StudentExternalApplication.student_id == student.id
    ).order_by(StudentExternalApplication.created_at.desc()))).all()
    participation_rows = (await db.scalars(select(InternshipParticipation).where(
        InternshipParticipation.institution_id == institution_id,
        InternshipParticipation.student_id == profile.id
    ))).all()
    participation_ids = [row.id for row in participation_rows]
    logs = (await db.scalars(select(InternshipWorkLog).where(
        InternshipWorkLog.institution_id == institution_id,
        InternshipWorkLog.student_id == profile.id,
        InternshipWorkLog.participation_id.in_(participation_ids)
    ).order_by(InternshipWorkLog.work_date))).all() if participation_ids else []
    latest_identity = await db.scalar(select(IdentityVerification).where(
        IdentityVerification.account_id == str(account.id)
    ).order_by(IdentityVerification.created_at.desc()).limit(1))
    versions = (await db.execute(
        select(ReportVersion, ReportSubmission, StorageFile)
        .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
        .join(InternshipParticipation, InternshipParticipation.placement_id == ReportSubmission.placement_id)
        .join(StorageFile, StorageFile.id == ReportVersion.file_id)
        .where(InternshipParticipation.institution_id == institution_id,
               InternshipParticipation.student_id == profile.id)
        .order_by(ReportVersion.submitted_at.desc())
    )).all()
    griffin_rows = (await db.execute(
        select(GriffinResultSnapshot)
        .join(GriffinEvaluation, GriffinEvaluation.id == GriffinResultSnapshot.griffin_evaluation_id)
        .join(ReportVersion, ReportVersion.id == GriffinEvaluation.report_version_id)
        .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
        .join(InternshipParticipation, InternshipParticipation.placement_id == ReportSubmission.placement_id)
        .where(InternshipParticipation.institution_id == institution_id,
               InternshipParticipation.student_id == profile.id)
    )).scalars().all()
    weekday_labels = [row.work_date.strftime("%a") for row in logs]
    weekly = {}
    for row in logs:
        key = row.work_date.isocalendar()[:2]
        weekly[key] = weekly.get(key, 0.0) + float(getattr(row, "hours_worked", 0) or 0)
    weekly_hours = [weekly[key] for key in sorted(weekly)]
    griffin_scores = [float(row.alignment_score) for row in griffin_rows]
    cohort_query = select(StudentProfile).join(Student, Student.id == StudentProfile.student_id).join(Department, Department.id == StudentProfile.department_id).join(School, School.id == Department.school_id).where(School.institution_id == institution_id)
    cohort_query = cohort_query.where(StudentProfile.programme_id == profile.programme_id) if profile.programme_id else cohort_query.where(StudentProfile.department_id == profile.department_id)
    cohort_profiles = (await db.scalars(cohort_query)).all()
    cohort_cgpa = [float(row.cgpa) for row in cohort_profiles if row.cgpa is not None and row.id != profile.id]
    cohort_hours = []
    for peer in cohort_profiles:
        if peer.id == profile.id:
            continue
        peer_logs = (await db.scalars(select(InternshipWorkLog).where(
            InternshipWorkLog.institution_id == institution_id, InternshipWorkLog.student_id == peer.id
        ))).all()
        cohort_hours.append(sum(float(float(item.hours_worked or 0) or 0) for item in peer_logs))
    inference = compute_student_inference(
        db, institution_id, student.id, cgpa=float(profile.cgpa) if profile.cgpa is not None else None,
        academic_series=[float(row.sgpa) for row in semesters if row.sgpa is not None],
        weekly_hours=weekly_hours, griffin_scores=griffin_scores,
        cohort_values={"cgpa": cohort_cgpa, "internship_logged_hours": cohort_hours},
        log_weekdays=weekday_labels, career_track=getattr(profile, "career_track", None),
        verified_naac_count=sum(row.dvv_status in {"mentor_verified", "iqac_approved"} for row in evidence),
        internship_hours=sum(weekly_hours),
        attendance_pct=next((row.attendance_pct for row in reversed(semesters) if row.attendance_pct is not None), None),
    )
    completeness_items = {
        "academic_bank_credit_id": bool(getattr(profile, "abc_id", None)),
        "cgpa": profile.cgpa is not None,
        "skills": bool(profile.skills),
        "bio": bool(profile.bio),
        "portfolio_url": bool(profile.portfolio_url),
        "linkedin_url": bool(profile.linkedin_url),
        "github_url": bool(profile.github_url),
        "academic_semester_records": bool(semesters),
        "naac_evidence": bool(evidence),
    }
    completeness = round(sum(completeness_items.values()) * 100 / len(completeness_items))
    profile.profile_completeness_pct = completeness
    await db.commit()
    return {
        "student": {"student_id": student.id, "student_number": student.student_number,
                    "legal_name": student.legal_name, "full_name": account.full_name,
                    "abc_id": getattr(profile, "abc_id", None), "admission_year": getattr(profile, "admission_year", None),
                    "current_semester": profile.current_semester, "cgpa": float(profile.cgpa) if profile.cgpa is not None else None,
                    "learner_tier": getattr(profile, "learner_tier", "standard"),
                    "recommended_learner_tier": inference["recommended_learner_tier"],
                    "career_track": getattr(profile, "career_track", None), "bio": profile.bio,
                    "headline": getattr(profile, "headline", None), "skills": profile.skills or [],
                    "linkedin_url": profile.linkedin_url, "github_url": profile.github_url,
                    "portfolio_url": profile.portfolio_url, "profile_completeness_pct": completeness,
                    "missing_profile_items": [key for key, value in completeness_items.items() if not value]},
        "identity": {"email_verified": bool(account.is_verified),
                     "identity_verified": bool(account.identity_verified and latest_identity and latest_identity.status == "verified"),
                     "verification_status": latest_identity.status if latest_identity else "not_started"},
        "academic_records": [{"semester_number": row.semester_number, "sgpa": row.sgpa,
                              "credits_earned": row.credits_earned, "attendance_pct": row.attendance_pct,
                              "backlog_count": row.backlog_count, "recorded_at": row.recorded_at.isoformat()} for row in semesters],
        "education_history": [{"id": row.id, "institution_name": row.institution_name,
                               "qualification": row.qualification, "field_of_study": row.field_of_study,
                               "start_date": row.start_date.isoformat() if row.start_date else None,
                               "end_date": row.end_date.isoformat() if row.end_date else None,
                               "grade_value": float(row.grade_value) if row.grade_value is not None else None,
                               "grade_max": float(row.grade_max) if row.grade_max is not None else None,
                               "is_verified": row.is_verified} for row in cv_academics],
        "portfolio": [{"id": row.id, "kind": row.kind, "title": row.title, "description": row.description,
                       "organization": row.organization, "url": row.url, "credential_id": row.credential_id,
                       "proficiency": row.proficiency, "is_verified": row.is_verified,
                       "issued_date": row.issued_date.isoformat() if row.issued_date else None} for row in portfolio_entries],
        "active_faculty_mentor": ({"faculty_id": active_mentor[1].id, "name": active_mentor[2].full_name,
                                   "designation": active_mentor[1].designation,
                                   "assigned_at": active_mentor[0].assigned_at.isoformat()} if active_mentor else None),
        "internship_participations": [{"id": row.id, "title": row.title, "status": row.status,
                                       "starts_on": row.starts_on.isoformat(), "ends_on": row.ends_on.isoformat()} for row in participation_rows],
        "internship_logs": [{"work_date": row.work_date.isoformat(), "summary": row.summary,
                             "status": row.status} for row in logs],
        "report_versions": [{"id": version.id, "submission_id": submission.id,
                             "version_number": version.version_number, "submitted_at": version.submitted_at.isoformat(),
                             "sha256_hash": storage.sha256_hash} for version, submission, storage in versions],
        "griffin_assessments": [{"alignment_score": float(row.alignment_score), "created_at": row.created_at.isoformat()}
                                for row in griffin_rows],
        "external_applications": [{"id": row.id, "category": row.category, "organization_name": row.organization_name,
                                   "country_or_location": row.country_or_location, "program_or_role_title": row.program_or_role_title,
                                   "status": row.status, "applied_date": row.applied_date.isoformat() if row.applied_date else None}
                                  for row in external],
        "naac_evidence": [{"id": row.id, "criterion": row.naac_criterion, "academic_year": row.academic_year,
                           "title": row.title, "level": row.level, "outcome_or_score": row.outcome_or_score,
                           "sha256_hash": row.sha256_hash, "dvv_status": row.dvv_status,
                           "event_date": row.event_date.isoformat()} for row in evidence],
        "statistical_inference": inference,
    }
