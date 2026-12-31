from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from app.models.academic import Department, School, StudentProfile, FacultyProfile, Student
from app.models.mentorship import FacultyStudentMentorship
from app.modules.shared.tenant_context import require_permission
from app.services.performance_model import compute_collective_performance, compute_student_performance

from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep
from app.modules.analytics.service import AnalyticsAccessError, AnalyticsService
from app.modules.institutions.service import InstitutionAccessError
from app.services.ds_insights import DSInsightsService

router = APIRouter(tags=["dashboards and analytics"])


@router.get("/students/me/dashboard")
async def student_dashboard(account: CurrentAccount, db: DbSession):
    try:
        return await AnalyticsService(db).student_dashboard(account.id)
    except AnalyticsAccessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None


@router.get("/faculty/me/dashboard")
async def faculty_dashboard(account: CurrentAccount, db: DbSession):
    try:
        return await AnalyticsService(db).faculty_dashboard(account.id)
    except AnalyticsAccessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None


@router.get("/institutions/{institution_id}/dashboard")
async def institution_dashboard(institution_id: str, account: CurrentAccount, db: DbSession):
    try:
        return await AnalyticsService(db).institution_dashboard(institution_id, account.id)
    except (AnalyticsAccessError, InstitutionAccessError) as exc:
        raise HTTPException(status_code=exc.status_code, detail=getattr(exc, "message", str(exc))) from None



@router.get("/analytics/student/ds-insights")
async def student_ds_insights(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    return await DSInsightsService(db, tenant).student(account)


@router.get("/analytics/faculty/ds-insights")
async def faculty_ds_insights(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    return await DSInsightsService(db, tenant).faculty(account)

from app.models.academic import Department, School
from app.models.academic import StudentProfile, FacultyProfile, Student
from app.models.institutions import InstitutionMembership
from app.services.performance_model import (
    compute_collective_performance,
    compute_student_performance,
)


async def _student_profile_for_account(db, account_id: str, institution_id: str) -> StudentProfile:
    profile = await db.scalar(
        select(StudentProfile)
        .join(Student, Student.id == StudentProfile.student_id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(StudentProfile.account_id == account_id, School.institution_id == institution_id)
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found in the active institution")
    return profile


@router.get("/analytics/performance/me")
async def student_performance_me(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    require_permission(tenant, "STUDENT")
    profile = await _student_profile_for_account(db, str(account.id), tenant.institution_id)
    result = await compute_student_performance(db, tenant.institution_id, int(profile.id))
    result["collective"] = await compute_collective_performance(
        db, tenant.institution_id, names_visible=False
    )
    result["collective_benchmark"] = result["collective"]["collective_weekly_trend"]
    return result


@router.get("/analytics/performance/student/{student_id}")
async def student_performance_detail(
    student_id: int,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    require_permission(tenant, "FACULTY_MENTOR", "INSTITUTE_ADMIN", "PLATFORM_ADMIN")
    profile = await db.scalar(
        select(StudentProfile)
        .join(Student, Student.id == StudentProfile.student_id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(StudentProfile.id == student_id, School.institution_id == tenant.institution_id)
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="Student not found in the active institution")
    if tenant.role == "FACULTY_MENTOR":
        faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
        if faculty is None:
            raise HTTPException(status_code=403, detail="Faculty mentor account required")
        assigned = await db.scalar(
            select(FacultyStudentMentorship.id).where(
                FacultyStudentMentorship.institution_id == tenant.institution_id,
                FacultyStudentMentorship.faculty_id == faculty.id,
                FacultyStudentMentorship.student_id == profile.student_id,
                FacultyStudentMentorship.is_active.is_(True),
                FacultyStudentMentorship.status == "active",
            )
        )
        if assigned is None:
            raise HTTPException(status_code=403, detail="Student is not an actively assigned mentee")
    visible_profile_ids = None
    if tenant.role == "FACULTY_MENTOR":
        visible_profile_ids = {int(value) for value in (await db.scalars(
            select(StudentProfile.id)
            .join(Student, Student.id == StudentProfile.student_id)
            .join(Department, Department.id == StudentProfile.department_id)
            .join(School, School.id == Department.school_id)
            .join(FacultyStudentMentorship, FacultyStudentMentorship.student_id == Student.id)
            .where(
                School.institution_id == tenant.institution_id,
                FacultyStudentMentorship.institution_id == tenant.institution_id,
                FacultyStudentMentorship.faculty_id == faculty.id,
                FacultyStudentMentorship.is_active.is_(True),
                FacultyStudentMentorship.status == "active",
            )
        )).all()}
    result = await compute_student_performance(
        db, tenant.institution_id, int(profile.id), visible_profile_ids=visible_profile_ids
    )
    collective = await compute_collective_performance(
        db, tenant.institution_id,
        names_visible=tenant.role in {"FACULTY_MENTOR", "INSTITUTE_ADMIN", "PLATFORM_ADMIN"},
        visible_profile_ids=visible_profile_ids,
    )
    result["collective"] = collective
    return result


@router.get("/analytics/performance/collective")
async def collective_performance(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    require_permission(tenant, "STUDENT", "FACULTY_MENTOR", "INSTITUTE_ADMIN", "PLATFORM_ADMIN")
    if tenant.role == "FACULTY_MENTOR":
        faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
        if faculty is None:
            raise HTTPException(status_code=403, detail="Faculty mentor account required")
        assignments = (await db.scalars(
            select(FacultyStudentMentorship.student_id).where(
                FacultyStudentMentorship.institution_id == tenant.institution_id,
                FacultyStudentMentorship.faculty_id == faculty.id,
                FacultyStudentMentorship.is_active.is_(True),
                FacultyStudentMentorship.status == "active",
            )
        )).all()
        if not assignments:
            return await compute_collective_performance(db, tenant.institution_id, names_visible=False, visible_profile_ids=set())
        profile_ids = (await db.scalars(
            select(StudentProfile.id).where(StudentProfile.student_id.in_(assignments))
        )).all()
        return await compute_collective_performance(
            db, tenant.institution_id, names_visible=True, visible_profile_ids={int(value) for value in profile_ids}
        )
    return await compute_collective_performance(
        db, tenant.institution_id,
        names_visible=tenant.role in {"INSTITUTE_ADMIN", "PLATFORM_ADMIN"},
    )
