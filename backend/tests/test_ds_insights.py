from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest
import pytest_asyncio
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.models import (
    Account, AccountRole, Base, Department, FacultyProfile, Institution,
    InstitutionMembership, Role, School, Student, StudentProfile,
    FacultyStudentMentorship, InternshipProvider, InternshipOpportunity,
    InternshipApplication, InternshipPlacement, InternshipParticipation,
    InternshipWorkLog, InternshipWeeklyFeedback, ReportSubmission, ReportVersion,
    GriffinEvaluation, GriffinResultSnapshot, StorageFile,
)
from app.modules.analytics.router import student_ds_insights, faculty_ds_insights
from app.modules.shared.tenant_context import TenantContext


@pytest_asyncio.fixture
async def ds_env():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        await connection.run_sync(Base.metadata.create_all)
        assert (await connection.exec_driver_sql("PRAGMA foreign_keys")).scalar_one() == 1

    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        db.add_all([
            Account(id="ds-student-a", email="dsa@example.test", password_hash="x", full_name="Student A", is_active=True, is_verified=True),
            Account(id="ds-student-b", email="dsb@example.test", password_hash="x", full_name="Student B", is_active=True, is_verified=True),
            Account(id="ds-student-c", email="dsc@example.test", password_hash="x", full_name="Student C", is_active=True, is_verified=True),
            Account(id="ds-faculty", email="faculty@example.test", password_hash="x", full_name="Faculty Mentor", is_active=True, is_verified=True),
            Account(id="ds-industry", email="industry@example.test", password_hash="x", full_name="Industry Mentor", is_active=True, is_verified=True),
        ])
        db.add_all([
            Role(id="ds-role-student", name="STUDENT"),
            Role(id="ds-role-faculty", name="FACULTY"),
            Role(id="ds-role-industry", name="INDUSTRY_MENTOR"),
        ])
        db.add_all([
            Institution(id="ds-inst-a", name="Institute A", slug="ds-institute-a", status="ACTIVE", created_by_account_id="ds-student-a"),
            Institution(id="ds-inst-b", name="Institute B", slug="ds-institute-b", status="ACTIVE", created_by_account_id="ds-student-c"),
        ])
        await db.flush()
        db.add_all([
            School(id="ds-school-a", institution_id="ds-inst-a", code="DSA", name="School A", is_active=True, status="ACTIVE"),
            School(id="ds-school-b", institution_id="ds-inst-b", code="DSB", name="School B", is_active=True, status="ACTIVE"),
        ])
        await db.flush()
        db.add_all([
            Department(id="ds-dept-a", school_id="ds-school-a", code="DSDA", name="Department A", is_active=True, status="ACTIVE"),
            Department(id="ds-dept-b", school_id="ds-school-b", code="DSDB", name="Department B", is_active=True, status="ACTIVE"),
        ])
        await db.flush()
        db.add_all([
            Student(id=9101, account_id="ds-student-a", student_number="DS-A", legal_name="Student A"),
            Student(id=9102, account_id="ds-student-b", student_number="DS-B", legal_name="Student B"),
            Student(id=9103, account_id="ds-student-c", student_number="DS-C", legal_name="Student C"),
            StudentProfile(id=9201, student_id=9101, account_id="ds-student-a", enrollment_number="DS-EN-A", department_id="ds-dept-a"),
            StudentProfile(id=9202, student_id=9102, account_id="ds-student-b", enrollment_number="DS-EN-B", department_id="ds-dept-a"),
            StudentProfile(id=9203, student_id=9103, account_id="ds-student-c", enrollment_number="DS-EN-C", department_id="ds-dept-b"),
            FacultyProfile(id=9301, account_id="ds-faculty", display_name="Faculty Mentor", employee_number="DS-F-1", department_id="ds-dept-a"),
        ])
        await db.flush()
        role_ids = {"STUDENT": "ds-role-student", "FACULTY": "ds-role-faculty", "INDUSTRY_MENTOR": "ds-role-industry"}
        db.add_all([
            AccountRole(account_id="ds-student-a", role_id=role_ids["STUDENT"], institution_id="ds-inst-a"),
            AccountRole(account_id="ds-student-b", role_id=role_ids["STUDENT"], institution_id="ds-inst-a"),
            AccountRole(account_id="ds-student-c", role_id=role_ids["STUDENT"], institution_id="ds-inst-b"),
            AccountRole(account_id="ds-faculty", role_id=role_ids["FACULTY"], institution_id="ds-inst-a"),
            AccountRole(account_id="ds-industry", role_id=role_ids["INDUSTRY_MENTOR"], institution_id="ds-inst-a"),
        ])
        db.add_all([
            InstitutionMembership(institution_id="ds-inst-a", account_id="ds-student-a", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id="ds-inst-a", account_id="ds-student-b", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id="ds-inst-b", account_id="ds-student-c", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id="ds-inst-a", account_id="ds-faculty", role="FACULTY", status="ACTIVE"),
            InstitutionMembership(institution_id="ds-inst-a", account_id="ds-industry", role="INDUSTRY_MENTOR", status="ACTIVE"),
            FacultyStudentMentorship(institution_id="ds-inst-a", faculty_id=9301, student_id=9101, is_primary=True, is_active=True, assigned_by_account_id="ds-faculty"),
        ])
        await db.flush()

        profile_a = await db.scalar(select(StudentProfile).where(StudentProfile.account_id == "ds-student-a"))
        assert profile_a is not None
        profile_a_id = profile_a.id
        provider = InternshipProvider(id="ds-provider", institution_id="ds-inst-a", company_name="Research Systems")
        opportunity = InternshipOpportunity(
            id="ds-opportunity", institution_id="ds-inst-a", provider_id="ds-provider",
            title="Research Internship", description="Research", location="Remote",
            application_deadline=date(2027, 1, 30),
        )
        application = InternshipApplication(
            id="ds-application", opportunity_id="ds-opportunity", student_id=profile_a_id,
            status="APPLIED", recruitment_stage="SUBMITTED",
        )
        placement = InternshipPlacement(
            id="ds-placement", application_id="ds-application", student_id=profile_a_id,
            faculty_supervisor_id=9301, institution_id="ds-inst-a",
            start_date=date(2026, 10, 1), end_date=date(2027, 3, 31), status="ACTIVE",
        )
        db.add(provider)
        await db.flush()
        db.add(opportunity)
        await db.flush()
        assert await db.get(StudentProfile, profile_a_id) is not None
        db.add(application)
        await db.flush()
        db.add(placement)
        await db.flush()
        participation = InternshipParticipation(
            institution_id="ds-inst-a", application_id="ds-application",
            placement_id="ds-placement", student_id=profile_a_id, provider_id="ds-provider",
            title="Research Internship", starts_on=date(2026, 10, 1),
            ends_on=date(2027, 3, 31), status="active",
        )
        db.add(participation)
        await db.flush()
        fixed_today = date(2026, 12, 30)
        db.add_all([
            InternshipWorkLog(
                id="ds-log-1", placement_id="ds-placement", participation_id=participation.id,
                log_date=fixed_today-timedelta(days=6), institution_id="ds-inst-a",
                student_id=profile_a_id, work_date=fixed_today-timedelta(days=6), hours_worked=Decimal("4.50"),
                summary="Research", tasks_completed="Completed experiment", status="SUBMITTED",
            ),
            InternshipWorkLog(
                id="ds-log-2", placement_id="ds-placement", participation_id=participation.id,
                log_date=fixed_today-timedelta(days=5), institution_id="ds-inst-a",
                student_id=profile_a_id, work_date=fixed_today-timedelta(days=5), hours_worked=Decimal("3.50"),
                summary="Analysis", tasks_completed="Analysed data", status="SUBMITTED",
            ),
        ])
        db.add_all([
            InternshipWeeklyFeedback(
                institution_id="ds-inst-a", participation_id=participation.id, week_number=12,
                week_start=fixed_today-timedelta(days=7), reviewer_type="student_self",
                reviewer_account_id="ds-student-a", overall_rating=Decimal("5.00"),
                status="submitted", submitted_at=datetime(2026, 12, 30, 10),
            ),
            InternshipWeeklyFeedback(
                institution_id="ds-inst-a", participation_id=participation.id, week_number=12,
                week_start=fixed_today-timedelta(days=7), reviewer_type="faculty_mentor",
                reviewer_account_id="ds-faculty", mentor_account_id="ds-faculty",
                overall_rating=Decimal("4.00"), status="submitted",
                submitted_at=datetime(2026, 12, 30, 11),
            ),
            InternshipWeeklyFeedback(
                institution_id="ds-inst-a", participation_id=participation.id, week_number=12,
                week_start=fixed_today-timedelta(days=7), reviewer_type="industry_mentor",
                reviewer_account_id="ds-industry", mentor_account_id="ds-industry",
                overall_rating=Decimal("2.00"), status="submitted",
                submitted_at=datetime(2026, 12, 30, 12),
            ),
        ])
        db.add(StorageFile(
            id="ds-file", original_name="report.pdf", file_path="/reports/report.pdf",
            file_size_bytes=100, mime_type="application/pdf", sha256_hash="a"*64,
            uploaded_by_account_id="ds-student-a",
        ))
        db.add(ReportSubmission(
            id="ds-report", placement_id="ds-placement", title="Research Report",
            latest_version_number=2, status="SUBMITTED",
        ))
        await db.flush()
        db.add_all([
            ReportVersion(id="ds-version-1", submission_id="ds-report", version_number=1, file_id="ds-file"),
            ReportVersion(id="ds-version-2", submission_id="ds-report", version_number=2, file_id="ds-file"),
        ])
        await db.flush()
        db.add_all([
            GriffinEvaluation(
                id="ds-eval-1", report_version_id="ds-version-1", griffin_project_id="p",
                griffin_report_id="r1", current_status="COMPLETED",
            ),
            GriffinEvaluation(
                id="ds-eval-2", report_version_id="ds-version-2", griffin_project_id="p",
                griffin_report_id="r2", current_status="COMPLETED",
            ),
        ])
        await db.flush()
        db.add_all([
            GriffinResultSnapshot(
                id="ds-snapshot-1", griffin_evaluation_id="ds-eval-1",
                alignment_score=Decimal("52.00"), topic_match_count=2,
                extracted_evidence_summary={},
                raw_griffin_result={"Methodology": 55, "Technical Depth": 60, "Evidence": 50, "Reflection": 65, "Clarity": 70},
            ),
            GriffinResultSnapshot(
                id="ds-snapshot-2", griffin_evaluation_id="ds-eval-2",
                alignment_score=Decimal("58.00"), topic_match_count=3,
                extracted_evidence_summary={},
                raw_griffin_result={"Methodology": 62, "Technical Depth": 61, "Evidence": 48, "Reflection": 67, "Clarity": 72},
            ),
        ])
        await db.commit()
        yield db, participation.id
    await engine.dispose()


@pytest.mark.asyncio
async def test_student_ds_insights_are_tenant_scoped_and_deterministic(ds_env):
    db, _ = ds_env
    account = await db.get(Account, "ds-student-a")
    result = await student_ds_insights(
        account, db, TenantContext("ds-inst-a", "ds-student-a", "STUDENT")
    )
    assert result["student_id"] == 9101
    assert result["logging_consistency"]["rolling_14_day_logged_days"] == 2
    assert result["logging_consistency"]["current_streak_days"] == 0
    assert result["griffin"]["trajectory"] == [
        {"version": 1, "score": 52.0}, {"version": 2, "score": 58.0}
    ]
    assert result["griffin"]["version_delta"] == 6.0
    assert result["griffin"]["lowest_dimension"] == {"dimension": "Evidence", "score": 48.0}
    assert result["hours_pace"]["available"] is True
    assert sum(item["hours_logged"] for item in result["weekly_work_and_quality"]["items"]) == 8.0
    assert result["weekly_work_and_quality"]["weekly_target_available"] is False
    assert result["overall_performance_index"]["score"] == 40.8
    assert result["overall_performance_index"]["tier"] == "Needs Focus"
    assert "Missing sources are excluded" in result["overall_performance_index"]["explanation"]
    assert result["quality_dimensions"][0]["dimension"] == "Work Consistency"
    with pytest.raises(HTTPException) as denied:
        await student_ds_insights(
            await db.get(Account, "ds-faculty"), db,
            TenantContext("ds-inst-a", "ds-faculty", "FACULTY_MENTOR"),
        )
    assert denied.value.status_code == 403


@pytest.mark.asyncio
async def test_faculty_ds_insights_only_include_active_assigned_mentees_and_detect_divergence(ds_env):
    db, _ = ds_env
    result = await faculty_ds_insights(
        await db.get(Account, "ds-faculty"), db,
        TenantContext("ds-inst-a", "ds-faculty", "FACULTY_MENTOR"),
    )
    assert result["cohort_size"] == 1
    assert result["cohort_health_summary"]["total_active_mentees"] == 1
    assert len(result["mentee_detailed_matrix"]) == 1
    assert result["mentee_detailed_matrix"][0]["student_id"] == 9101
    assert isinstance(result["weekly_cohort_progress"], list)
    mentee = result["risk_matrix"][0]
    assert mentee["student_id"] == 9101
    assert mentee["risk_score"] > 0
    assert mentee["risk_tier"] in {"Watchlist", "High Attention"}
    assert any("Griffin score" in driver for driver in mentee["risk_drivers"])
    assert len(result["feedback_divergence"]) == 1
    divergence = result["feedback_divergence"][0]
    assert divergence["student_id"] == 9101
    assert divergence["difference"] == 3.0
    assert divergence["direction"] == "overestimates"
    assert result["review_workload"]["weekly_review_load_next_14_days"] == 2
    with pytest.raises(HTTPException) as denied:
        await faculty_ds_insights(
            await db.get(Account, "ds-student-a"), db,
            TenantContext("ds-inst-a", "ds-student-a", "STUDENT"),
        )
    assert denied.value.status_code == 403
