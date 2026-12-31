from fastapi import APIRouter, HTTPException
from sqlalchemy import or_, select
from app.models.academic import Department, School, StudentProfile, FacultyProfile, Student
from app.models.mentorship import FacultyStudentMentorship
from app.modules.shared.tenant_context import require_permission
from app.services.performance_model import compute_collective_performance, compute_student_performance
from app.services.student_metrics_engine import calculate_student_metrics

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
    # Performance dashboards must resolve the canonical student identity, not
    # depend exclusively on the optional profile-side account_id link. Older
    # imported records may only have students.account_id populated.
    profile = await db.scalar(
        select(StudentProfile)
        .join(Student, Student.id == StudentProfile.student_id)
        .outerjoin(Department, Department.id == StudentProfile.department_id)
        .outerjoin(School, School.id == Department.school_id)
        .where(
            or_(
                StudentProfile.account_id == account_id,
                Student.account_id == account_id,
            ),
            or_(
                School.institution_id == institution_id,
                StudentProfile.department_id.is_(None),
            ),
        )
        .order_by(StudentProfile.id.asc())
        .limit(1)
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="Student profile not found in the active institution")
    return profile


@router.get("/student/comprehensive-dashboard")
async def student_comprehensive_dashboard(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    require_permission(tenant, "STUDENT")
    profile = await _student_profile_for_account(db, str(account.id), tenant.institution_id)
    try:
        return await calculate_student_metrics(db, tenant, int(profile.id))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from None


@router.get("/faculty/comprehensive-dashboard")
async def faculty_comprehensive_dashboard(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    require_permission(tenant, "FACULTY_MENTOR")
    faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
    if faculty is None:
        raise HTTPException(status_code=403, detail="Faculty mentor account required")
    mentee_ids = (await db.scalars(
        select(FacultyStudentMentorship.student_id).where(
            FacultyStudentMentorship.institution_id == tenant.institution_id,
            FacultyStudentMentorship.faculty_id == faculty.id,
            FacultyStudentMentorship.is_active.is_(True),
            FacultyStudentMentorship.status == "active",
        )
    )).all()
    if not mentee_ids:
        return {"collective_mentees_summary": {"total_mentees": 0, "avg_performance": 0,
                "avg_experience": 0, "avg_internship_quality": 0,
                "level_distribution": {"L1": 0, "L2": 0, "L3": 0, "L4": 0}},
                "collective_mentees_graph": [], "collective_weekly_trend": [], "mentees_full_cards": []}
    profile_rows = (await db.execute(
        select(StudentProfile.id, Student.id, Account.full_name, Student.legal_name, Student.student_number)
        .join(Student, Student.id == StudentProfile.student_id)
        .join(Account, Account.id == StudentProfile.account_id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(School.institution_id == tenant.institution_id, Student.id.in_(mentee_ids))
    )).all()
    profile_ids = {int(row[0]) for row in profile_rows}
    cards = []
    for profile_id, canonical_id, full_name, legal_name, student_number in profile_rows:
        try:
            metric = await calculate_student_metrics(
                db, tenant, int(profile_id), visible_profile_ids=profile_ids
            )
        except LookupError:
            continue
        metric["student_name"] = full_name or legal_name
        metric["student_number"] = student_number
        cards.append(metric)
    level_distribution = {f"L{level}": sum(1 for item in cards if item["student_level"]["level"] == level)
                          for level in range(1, 5)}
    count = len(cards)
    average = lambda key: round(sum(float(item.get(key, 0) or 0) for item in cards) / count, 1) if count else 0.0
    collective_graph = [{
        "student_id": item["student_id"], "student_name": item["student_name"],
        "student_number": item["student_number"],
        "overall_performance": item["overall_performance_score"],
        "skill_score": item["pillars"]["skill_score"], "profile_score": item["pillars"]["profile_score"],
        "internship_score": item["pillars"]["internship_score"],
        "experience_score": item["pillars"]["experience_score"],
        "student_level": item["student_level"]["label"],
        "total_applications": len(item["all_applications"]),
        "active_offers": item["application_status_counts"]["Offer"],
        "logged_hours": item["metrics"].get("logged_hours", 0),
    } for item in cards]
    weekly = {}
    for item in cards:
        for point in item.get("weekly_performance_timeline", []):
            bucket = weekly.setdefault(point["week"], {"overall": [], "internship": [], "experience": []})
            bucket["overall"].append(float(point.get("overall_index", 0)))
            bucket["internship"].append(float(point.get("internship_idx", 0)))
            bucket["experience"].append(float(point.get("experience_idx", 0)))
    weekly_trend = [{
        "week_label": week,
        "avg_overall_performance": round(sum(values["overall"]) / len(values["overall"]), 1),
        "avg_internship_quality": round(sum(values["internship"]) / len(values["internship"]), 1),
        "avg_experience_score": round(sum(values["experience"]) / len(values["experience"]), 1),
    } for week, values in sorted(weekly.items())]
    return {
        "collective_mentees_summary": {
            "total_mentees": count, "avg_performance": average("overall_performance_score"),
            "avg_experience": average("experience_score"),
            "avg_internship_quality": round(sum(item["pillars"]["internship_score"] for item in cards) / count, 1) if count else 0,
            "level_distribution": level_distribution,
        },
        "collective_mentees_graph": collective_graph,
        "collective_weekly_trend": weekly_trend,
        "mentees_full_cards": cards,
    }


@router.get("/faculty/mentees/{student_id}/comprehensive")
async def faculty_mentee_comprehensive(
    student_id: int,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    require_permission(tenant, "FACULTY_MENTOR")
    faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
    if faculty is None:
        raise HTTPException(status_code=403, detail="Faculty mentor account required")
    assigned = await db.scalar(select(FacultyStudentMentorship.id).where(
        FacultyStudentMentorship.institution_id == tenant.institution_id,
        FacultyStudentMentorship.faculty_id == faculty.id,
        FacultyStudentMentorship.student_id == student_id,
        FacultyStudentMentorship.is_active.is_(True),
        FacultyStudentMentorship.status == "active",
    ))
    if assigned is None:
        raise HTTPException(status_code=403, detail="Student is not an actively assigned mentee")
    profile = await db.scalar(select(StudentProfile).join(Student, Student.id == StudentProfile.student_id)
        .outerjoin(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .where(Student.id == student_id, School.institution_id == tenant.institution_id))
    if profile is None:
        raise HTTPException(status_code=403, detail="Student is outside the active institution")
    visible = {int(value) for value in (await db.scalars(
        select(StudentProfile.id).join(Student, Student.id == StudentProfile.student_id)
        .join(Department, Department.id == StudentProfile.department_id)
        .join(School, School.id == Department.school_id)
        .join(FacultyStudentMentorship, FacultyStudentMentorship.student_id == Student.id)
        .where(School.institution_id == tenant.institution_id,
            FacultyStudentMentorship.institution_id == tenant.institution_id,
            FacultyStudentMentorship.faculty_id == faculty.id,
            FacultyStudentMentorship.is_active.is_(True), FacultyStudentMentorship.status == "active")
    )).all()}
    try:
        return await calculate_student_metrics(
            db, tenant, int(profile.id), visible_profile_ids=visible
        )
    except LookupError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from None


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
        .where(Student.id == student_id, School.institution_id == tenant.institution_id)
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
