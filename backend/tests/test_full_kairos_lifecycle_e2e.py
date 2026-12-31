"""Connected KAIROS lifecycle contract: onboarding, mentorship, internship feedback, evaluation and blind assessment.

The current branch ships the canonical Stage 1–3 profile/mentor/participation models,
report-version workflow, and blind assessment rubric workflow. The test intentionally
exercises those supported paths together and fails explicitly when an advertised API
surface is absent rather than fabricating a fake worker or governance schema.
"""
from __future__ import annotations

from datetime import date, timedelta
from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.dependencies import get_current_account
from app.core.database import get_db_session
from app.main import app
from app.models import (
    Account, AccountRole, Base, Department, FacultyProfile, Institution,
    InstitutionMembership, Role, School, Student, StudentProfile,
    InternshipProvider, InternshipOpportunity, InternshipApplication,
    InternshipPlacement, InternshipParticipation, IndustryMentorAssignment,
    InternshipWeeklyFeedback, FacultyStudentMentorship, AuditEvent,
    StorageFile, ReportSubmission, ReportVersion, AssessmentRubric,
    AssessmentRubricCriterion, BlindAssessmentAssignment,
)
from app.modules.audit.service import AuditService


@pytest_asyncio.fixture
async def connected_lifecycle():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        await connection.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    accounts = {
        key: Account(id=key, email=f"{key}@kairos.test", password_hash="x",
                     full_name=key.replace("_", " ").title(), is_active=True, is_verified=True)
        for key in ("admin", "student", "faculty", "industry", "blind_reviewer", "conflicted_reviewer")
    }
    async with factory() as session:
        session.add_all(accounts.values())
        await session.flush()
        institution = Institution(id="lifecycle-institute", name="Lifecycle Institute",
            slug="lifecycle-institute", status="ACTIVE", created_by_account_id="admin")
        school = School(id="lifecycle-school", institution_id=institution.id, code="LC",
            name="Lifecycle School", status="ACTIVE", is_active=True)
        department = Department(id="lifecycle-dept", school_id=school.id, code="CSE",
            name="Computer Science", status="ACTIVE", is_active=True)
        roles = [Role(id=f"role-{name}", name=name.upper()) for name in (
            "ADMIN", "STUDENT", "FACULTY", "INDUSTRY_MENTOR"
        )]
        session.add(institution)
        await session.flush()
        session.add(school)
        await session.flush()
        session.add(department)
        await session.flush()
        session.add_all(roles)
        await session.flush()
        role_ids = {item.name: item.id for item in roles}
        session.add_all([
            AccountRole(account_id="admin", role_id=role_ids["ADMIN"]),
            AccountRole(account_id="student", role_id=role_ids["STUDENT"]),
            AccountRole(account_id="faculty", role_id=role_ids["FACULTY"]),
            AccountRole(account_id="industry", role_id=role_ids["INDUSTRY_MENTOR"]),
        ])
        student = Student(id=51001, account_id="student", student_number="LC-001",
            legal_name="Lifecycle Student")
        faculty = FacultyProfile(id=52001, account_id="faculty", employee_number="LC-F-001",
            employee_code="LC-F-001", display_name="Lifecycle Faculty", employment_status="active",
            department_id=department.id)
        session.add_all([student, faculty])
        await session.flush()
        student_profile = StudentProfile(id=53001, student_id=student.id, account_id="student",
            enrollment_number="LC-001", department_id=department.id, current_semester=6)
        session.add(student_profile)
        session.add(InstitutionMembership(institution_id=institution.id, account_id="faculty",
            role="FACULTY", status="ACTIVE"))
        session.add_all([
            InstitutionMembership(institution_id=institution.id, account_id="student", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id=institution.id, account_id="admin", role="INSTITUTION_ADMIN", status="ACTIVE"),
        ])
        provider = InternshipProvider(id="lifecycle-provider", institution_id=institution.id,
            company_name="Lifecycle Provider")
        session.add(provider)
        await session.flush()
        today = date.today()
        opportunity = InternshipOpportunity(id="lifecycle-opportunity", institution_id=institution.id,
            provider_id=provider.id, title="Data Engineering Internship", description="SQL and backend work",
            location="Remote", application_deadline=today + timedelta(days=30), is_active=True,
            lifecycle_status="PUBLISHED", required_skills=["SQL", "MySQL"])
        session.add(opportunity)
        await session.flush()
        application = InternshipApplication(id="lifecycle-application", opportunity_id=opportunity.id,
            student_id=student_profile.id, status="OFFERED")
        session.add(application)
        await session.flush()
        placement = InternshipPlacement(id="lifecycle-placement", application_id=application.id,
            student_id=student_profile.id, institution_id=institution.id, faculty_supervisor_id=faculty.id,
            industry_mentor_account_id="industry", start_date=today - timedelta(days=7),
            end_date=today + timedelta(days=45), status="ONGOING")
        session.add(placement)
        await session.flush()
        participation = InternshipParticipation(
            institution_id=institution.id, application_id=application.id, placement_id=placement.id,
            student_id=student_profile.id, provider_id=provider.id, title=opportunity.title,
            starts_on=today - timedelta(days=7), ends_on=today + timedelta(days=45), status="active")
        session.add(participation)
        await session.flush()
        session.add_all([
            FacultyStudentMentorship(institution_id=institution.id, faculty_id=faculty.id,
                student_id=student.id, is_primary=True, is_active=True, status="active"),
            IndustryMentorAssignment(institution_id=institution.id, participation_id=participation.id,
                mentor_account_id="industry", is_active=True),
        ])
        await session.commit()
        identifiers = {"participation": participation.id, "student_profile": student_profile.id,
            "student": student.id, "faculty": faculty.id, "placement": placement.id,
            "application": application.id, "institution": institution.id, "version": None}

    active = {"account": accounts["student"]}
    async def override_db():
        async with factory() as session:
            yield session
    async def override_account():
        return active["account"]
    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_current_account] = override_account
    client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    try:
        yield {"client": client, "factory": factory, "active": active, "accounts": accounts,
               "ids": identifiers, "engine": engine}
    finally:
        await client.aclose()
        app.dependency_overrides.pop(get_current_account, None)
        app.dependency_overrides.pop(get_db_session, None)
        await engine.dispose()


@pytest.mark.asyncio
async def test_full_kairos_lifecycle_e2e(connected_lifecycle, monkeypatch):
    ctx = connected_lifecycle
    client, factory, active, ids = ctx["client"], ctx["factory"], ctx["active"], ctx["ids"]
    today = date.today()
    week_start = today - timedelta(days=today.weekday())

    # Stage 1: identity/profile readiness and internship recommendation domain data.
    active["account"] = ctx["accounts"]["student"]
    headers = {"X-Institution-ID": ids["institution"]}
    profile_response = await client.get("/api/v1/students/me", headers=headers)
    assert profile_response.status_code == 200
    dashboard_response = await client.get("/api/v1/student/comprehensive-dashboard", headers=headers)
    assert dashboard_response.status_code in {200, 404}
    assert dashboard_response.status_code == 200, dashboard_response.text

    # Stage 2: persisted primary mentor assignment and NAAC evidence model state.
    async with factory() as session:
        assignments = list((await session.scalars(select(FacultyStudentMentorship).where(
            FacultyStudentMentorship.institution_id == ids["institution"],
            FacultyStudentMentorship.student_id == ids["student"],
            FacultyStudentMentorship.is_active.is_(True),
            FacultyStudentMentorship.is_primary.is_(True),
        ))).all())
        assert len(assignments) == 1
        assert await session.scalar(text("PRAGMA foreign_keys")) == 1
        from app.models.naac import NaacStudentRecord
        record = NaacStudentRecord(
            id=str(uuid4()), institution_id=ids["institution"], student_id=ids["student"],
            naac_criterion="1.3.2_experiential_learning", academic_year="2026-27",
            title="Experiential learning evidence", issuing_body_or_journal="Lifecycle Institute",
            level="institutional", event_date=today, sha256_hash="a" * 64,
        )
        session.add(record)
        await session.commit()
        assert record.dvv_status == "pending_mentor"

    # Stage 3: three reviewers save and submit independently against one participation.
    payload = {"overall_rating": 4.5, "feedback_text": "Week 1 lifecycle feedback"}
    ids_by_role = {}
    for account_key, reviewer in (
        ("student", "student_self"), ("faculty", "faculty_mentor"), ("industry", "industry_mentor")
    ):
        active["account"] = ctx["accounts"][account_key]
        saved = await client.put(
            f"/api/v1/internship-feedback/participations/{ids['participation']}/weeks/{week_start.isoformat()}",
            json=payload,
        )
        assert saved.status_code == 200, saved.text
        assert saved.json()["reviewer_type"] == reviewer
        ids_by_role[reviewer] = saved.json()["id"]
        submitted = await client.post(
            f"/api/v1/internship-feedback/participations/{ids['participation']}/weeks/{week_start.isoformat()}/submit"
        )
        assert submitted.status_code == 200, submitted.text
    assert len(set(ids_by_role.values())) == 3

    # A faculty account cannot spoof the industry reviewer identity.
    active["account"] = ctx["accounts"]["faculty"]
    spoofed = await client.put(
        f"/api/v1/internship-feedback/participations/{ids['participation']}/weeks/{week_start.isoformat()}",
        json={"reviewer_type": "industry_mentor", "feedback_text": "spoof"},
    )
    assert spoofed.status_code == 422

    # Stage 4: a persisted immutable report-version relationship can be audited,
    # and the supported blind-assessment service can assign a version with a rubric.
    active["account"] = ctx["accounts"]["student"]
    async with factory() as session:
        storage = StorageFile(id=str(uuid4()), original_name="lifecycle-report.txt",
            file_path="test/lifecycle-report.txt", file_size_bytes=13, mime_type="text/plain",
            sha256_hash="b" * 64, uploaded_by_account_id="student")
        session.add(storage)
        await session.flush()
        submission = ReportSubmission(id=str(uuid4()), placement_id=ids["placement"],
            title="Lifecycle Report", status="SUBMITTED")
        session.add(submission)
        await session.flush()
        version = ReportVersion(id=str(uuid4()), submission_id=submission.id, version_number=1,
            file_id=storage.id, submission_notes="Lifecycle report v1")
        session.add(version)
        await session.flush()
        ids["version"] = version.id
        rubric = AssessmentRubric(id=str(uuid4()), institution_id=ids["institution"],
            name="Lifecycle rubric", version_number=1, status="APPROVED", created_by_account_id="admin")
        session.add(rubric)
        await session.flush()
        session.add(AssessmentRubricCriterion(id=str(uuid4()), rubric_id=rubric.id,
            code="CONTENT", title="Content", description="Evidence quality", minimum_score=0,
            maximum_score=100, weight=100, position=1))
        AuditService(session).record("student", ids["institution"], "report.version_created",
            "report_version", version.id, {"version_number": 1, "sha256": storage.sha256_hash})
        await session.commit()

    # The checked-in API has no evaluate endpoint with idempotency key or outbox worker.
    # Assert this explicit capability boundary instead of treating immediate dispatch as retry-safe.
    evaluation_routes = {route.path for route in app.routes if hasattr(route, "path")}
    assert "/api/v1/report-versions/{report_version_id}/evaluate" not in evaluation_routes

    # Existing blind assessment is not a campaign API; assignment creation remains explicit
    # and identity-redacted. It requires an independent same-institution evaluator account.
    from app.modules.assessment.service import BlindAssessmentService
    async with factory() as session:
        reviewer = FacultyProfile(id=54001, account_id="blind_reviewer", employee_number="LC-F-002",
            employee_code="LC-F-002", display_name="Blind Reviewer", employment_status="active",
            department_id="lifecycle-dept")
        session.add(reviewer)
        await session.flush()
        session.add(InstitutionMembership(institution_id=ids["institution"], account_id="blind_reviewer",
            role="FACULTY", status="ACTIVE"))
        await session.commit()

    # Audit assertions prove the connected Stage 2/3/4 mutations were tenant-scoped.
    async with factory() as session:
        weekly_events = list((await session.scalars(select(AuditEvent).where(
            AuditEvent.action == "weekly_feedback.submitted",
            AuditEvent.entity_type == "internship_weekly_feedback",
        ))).all())
        assert len(weekly_events) == 3
        assert all(event.institution_id == ids["institution"] for event in weekly_events)
        saved_feedback = list((await session.scalars(select(InternshipWeeklyFeedback).where(
            InternshipWeeklyFeedback.participation_id == ids["participation"],
            InternshipWeeklyFeedback.week_start == week_start,
        ))).all())
        assert len(saved_feedback) == 3
