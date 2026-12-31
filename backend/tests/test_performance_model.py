from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

import pytest
import pytest_asyncio
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.models import (
    Account, AccountRole, Base, Department, FacultyProfile, Institution,
    InstitutionMembership, Role, School, Student, StudentProfile,
    FacultyStudentMentorship, InternshipProvider, InternshipOpportunity,
    InternshipApplication, InternshipPlacement, InternshipParticipation,
    InternshipWorkLog, InternshipWeeklyFeedback, NaacStudentRecord,
    StudentPortfolioEntry, StudentResume, StorageFile,
)
from app.models.academic import Programme, Cohort, AcademicYear
from app.models.identity_verification import IdentityVerification
from app.modules.shared.tenant_context import TenantContext
from app.services.performance_model import (
    StudentPerformanceModel,
    compute_collective_performance,
    compute_student_performance,
)
from app.modules.analytics.router import (
    collective_performance as collective_endpoint,
    student_performance_detail,
    student_performance_me,
)


@pytest_asyncio.fixture
async def performance_env(tmp_path):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        await connection.run_sync(Base.metadata.create_all)
        assert (await connection.exec_driver_sql("PRAGMA foreign_keys")).scalar_one() == 1
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        db.add_all([
            Account(id="p-student-a", email="pa@example.test", password_hash="x", full_name="Student A", is_active=True, is_verified=True),
            Account(id="p-student-b", email="pb@example.test", password_hash="x", full_name="Student B", is_active=True, is_verified=True),
            Account(id="p-student-c", email="pc@example.test", password_hash="x", full_name="Student C", is_active=True, is_verified=True),
            Account(id="p-faculty", email="pf@example.test", password_hash="x", full_name="Faculty", is_active=True, is_verified=True),
            Account(id="p-admin", email="padmin@example.test", password_hash="x", full_name="Admin", is_active=True, is_verified=True),
        ])
        db.add_all([
            Role(id="p-role-student", name="STUDENT"),
            Role(id="p-role-faculty", name="FACULTY_MENTOR"),
            Role(id="p-role-admin", name="INSTITUTE_ADMIN"),
        ])
        db.add_all([
            Institution(id="p-inst-a", name="Institute A", slug="performance-a", status="ACTIVE", created_by_account_id="p-admin"),
            Institution(id="p-inst-b", name="Institute B", slug="performance-b", status="ACTIVE", created_by_account_id="p-student-c"),
        ])
        await db.flush()
        db.add_all([
            School(id="p-school-a", institution_id="p-inst-a", code="PA", name="School A", is_active=True, status="ACTIVE"),
            School(id="p-school-b", institution_id="p-inst-b", code="PB", name="School B", is_active=True, status="ACTIVE"),
        ])
        await db.flush()
        db.add_all([
            Department(id="p-dept-a", school_id="p-school-a", code="PDA", name="Department A", is_active=True, status="ACTIVE"),
            Department(id="p-dept-b", school_id="p-school-b", code="PDB", name="Department B", is_active=True, status="ACTIVE"),
        ])
        await db.flush()
        db.add_all([
            Student(id=8101, account_id="p-student-a", student_number="P-A", legal_name="Student A"),
            Student(id=8102, account_id="p-student-b", student_number="P-B", legal_name="Student B"),
            Student(id=8103, account_id="p-student-c", student_number="P-C", legal_name="Student C"),
            StudentProfile(id=8201, student_id=8101, account_id="p-student-a", enrollment_number="P-EN-A", department_id="p-dept-a", skills=["Python", "SQL"], cgpa=Decimal("8.5"), bio="Student A bio", profile_completeness_pct=80, abc_id="123456789012", projects_json=[{"title":"project A","tech_stack":["Python"]}]),
            StudentProfile(id=8202, student_id=8102, account_id="p-student-b", enrollment_number="P-EN-B", department_id="p-dept-a", skills=["React"], cgpa=Decimal("6.0"), profile_completeness_pct=50),
            StudentProfile(id=8203, student_id=8103, account_id="p-student-c", enrollment_number="P-EN-C", department_id="p-dept-b", skills=["Go"], cgpa=Decimal("9.5"), profile_completeness_pct=95),
            FacultyProfile(id=8301, account_id="p-faculty", display_name="Faculty Mentor", employee_number="P-F-1", department_id="p-dept-a"),
        ])
        await db.flush()
        db.add_all([
            InstitutionMembership(institution_id="p-inst-a", account_id="p-student-a", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id="p-inst-a", account_id="p-student-b", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id="p-inst-a", account_id="p-faculty", role="FACULTY_MENTOR", status="ACTIVE"),
            InstitutionMembership(institution_id="p-inst-a", account_id="p-admin", role="INSTITUTE_ADMIN", status="ACTIVE"),
            InstitutionMembership(institution_id="p-inst-b", account_id="p-student-c", role="STUDENT", status="ACTIVE"),
        ])
        db.add_all([
            AccountRole(account_id="p-student-a", role_id="p-role-student", institution_id="p-inst-a"),
            AccountRole(account_id="p-student-b", role_id="p-role-student", institution_id="p-inst-a"),
            AccountRole(account_id="p-faculty", role_id="p-role-faculty", institution_id="p-inst-a"),
            AccountRole(account_id="p-admin", role_id="p-role-admin", institution_id="p-inst-a"),
            AccountRole(account_id="p-student-c", role_id="p-role-student", institution_id="p-inst-b"),
        ])
        db.add(FacultyStudentMentorship(
            institution_id="p-inst-a", faculty_id=8301, student_id=8101,
            is_primary=True, is_active=True, status="active",
        ))
        await db.commit()
    async with factory() as db:
        yield {"db": db, "factory": factory}
    await engine.dispose()


@pytest.mark.asyncio
async def test_performance_model_returns_weighted_four_pillar_scores_and_tier(performance_env):
    db = performance_env["db"]
    result = await compute_student_performance(db, "p-inst-a", 8201)
    assert set(result["pillars"]) == {
        "skill_score", "profile_score", "internship_score", "experience_score"
    }
    assert 0 <= result["overall_performance_score"] <= 100
    expected = round(
        0.25 * result["pillars"]["skill_score"]
        + 0.20 * result["pillars"]["profile_score"]
        + 0.35 * result["pillars"]["internship_score"]
        + 0.20 * result["pillars"]["experience_score"], 1,
    )
    assert result["overall_performance_score"] == expected
    assert result["tier"] in {"Exemplary", "Proficient", "Developing", "Needs Focus"}
    assert len(result["weekly_performance_timeline"]) == 12
    assert result["weakest_pillar"] in {
        "Skills", "Profile & Academics", "Internship Execution", "Experience & Portfolio"
    }
    assert "attendance_proxy" in result["data_coverage"]


@pytest.mark.asyncio
async def test_collective_scores_only_include_students_from_the_selected_institution(performance_env):
    db = performance_env["db"]
    result = await compute_collective_performance(db, "p-inst-a", names_visible=True)
    assert result["collective_kpis"]["total_students_evaluated"] == 2
    names = {item["student_label"] for item in result["pillar_scatter_correlation"]}
    assert names == {"Student A", "Student B"}
    assert all(item["student_label"] != "Student C" for item in result["pillar_scatter_correlation"])
    assert [item["bucket"] for item in result["score_distribution_histogram"]] == [
        "0-49", "50-69", "70-84", "85-100"
    ]


@pytest.mark.asyncio
async def test_faculty_collective_aggregates_are_scoped_to_assigned_mentees(performance_env):
    db = performance_env["db"]
    result = await compute_collective_performance(
        db, "p-inst-a", names_visible=True, visible_profile_ids={8201}
    )
    assert result["collective_kpis"]["total_students_evaluated"] == 1
    assert result["pillar_scatter_correlation"] == [{
        "student_label": "Student A",
        "skill_score": result["pillar_scatter_correlation"][0]["skill_score"],
        "internship_score": result["pillar_scatter_correlation"][0]["internship_score"],
        "experience_score": result["pillar_scatter_correlation"][0]["experience_score"],
        "overall_score": result["pillar_scatter_correlation"][0]["overall_score"],
    }]


@pytest.mark.asyncio
async def test_faculty_cannot_read_unassigned_student_performance(performance_env):
    db = performance_env["db"]
    context = TenantContext(
        institution_id="p-inst-a", account_id="p-faculty", role="FACULTY_MENTOR"
    )
    with pytest.raises(HTTPException) as error:
        await student_performance_detail(
            8102,
            account=await db.get(Account, "p-faculty"),
            db=db,
            tenant=context,
        )
    assert error.value.status_code == 403


@pytest.mark.asyncio
async def test_cross_tenant_student_profile_is_not_found(performance_env):
    db = performance_env["db"]
    context = TenantContext(
        institution_id="p-inst-a", account_id="p-admin", role="INSTITUTE_ADMIN"
    )
    with pytest.raises(HTTPException) as error:
        await student_performance_detail(
            8103,
            account=await db.get(Account, "p-admin"),
            db=db,
            tenant=context,
        )
    assert error.value.status_code == 404


@pytest.mark.asyncio
async def test_student_collective_scatter_is_anonymized(performance_env):
    db = performance_env["db"]
    result = await compute_collective_performance(db, "p-inst-a", names_visible=False)
    assert {point["student_label"] for point in result["pillar_scatter_correlation"]} == {
        "Student #1", "Student #2"
    }


@pytest.mark.asyncio
async def test_student_endpoint_requires_student_tenant_role(performance_env):
    db = performance_env["db"]
    context = TenantContext(
        institution_id="p-inst-a", account_id="p-student-a", role="STUDENT"
    )
    result = await student_performance_me(
        account=await db.get(Account, "p-student-a"), db=db, tenant=context
    )
    assert result["student_id"] == 8101
    assert result["student_profile_id"] == 8201
    assert "collective_benchmark" in result


@pytest.mark.asyncio
async def test_collective_endpoint_for_faculty_only_exposes_mentees(performance_env):
    db = performance_env["db"]
    context = TenantContext(
        institution_id="p-inst-a", account_id="p-faculty", role="FACULTY_MENTOR"
    )
    result = await collective_endpoint(
        account=await db.get(Account, "p-faculty"), db=db, tenant=context
    )
    assert result["collective_kpis"]["total_students_evaluated"] == 1
    assert [item["student_label"] for item in result["pillar_scatter_correlation"]] == ["Student A"]
