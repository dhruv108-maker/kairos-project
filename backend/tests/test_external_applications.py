from datetime import date, datetime, timedelta
import pytest
import pytest_asyncio
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.dependencies import account_roles
from app.api.student_external_applications import (
    ExternalApplicationCreate, ExternalApplicationUpdate, ReminderCreate, ReminderUpdate,
    create_external_application, update_external_application, create_application_reminder,
    update_application_reminder, list_external_applications, delete_external_application,
)
from app.api.faculty_dashboard import mentee_external_applications
from app.models import (
    Account, AccountRole, Base, Department, FacultyProfile, Institution, InstitutionMembership,
    Role, School, Student, StudentProfile, FacultyStudentMentorship,
)
from app.models.external_applications import StudentApplicationReminder, StudentExternalApplication
from app.modules.shared.tenant_context import TenantContext


@pytest_asyncio.fixture
async def external_application_env():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        await connection.run_sync(Base.metadata.create_all)
        enabled = await connection.exec_driver_sql("PRAGMA foreign_keys")
        assert enabled.scalar_one() == 1
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        accounts = [
            Account(id="student-a", email="a@student.test", password_hash="x", full_name="Student A", is_active=True, is_verified=True),
            Account(id="student-b", email="b@student.test", password_hash="x", full_name="Student B", is_active=True, is_verified=True),
            Account(id="faculty-a", email="fa@school.test", password_hash="x", full_name="Faculty A", is_active=True, is_verified=True),
            Account(id="faculty-unassigned", email="fu@school.test", password_hash="x", full_name="Faculty Unassigned", is_active=True, is_verified=True),
            Account(id="industry", email="industry@company.test", password_hash="x", full_name="Industry Mentor", is_active=True, is_verified=True),
            Account(id="student-c", email="c@other.test", password_hash="x", full_name="Other Institute Student", is_active=True, is_verified=True),
        ]
        db.add_all(accounts)
        roles = [Role(id="r-student", name="STUDENT"), Role(id="r-faculty", name="FACULTY"), Role(id="r-industry", name="INDUSTRY_MENTOR")]
        db.add_all(roles)
        institutions = [
            Institution(id="inst-a", name="Institute A", slug="institute-a", status="ACTIVE", created_by_account_id="student-a"),
            Institution(id="inst-b", name="Institute B", slug="institute-b", status="ACTIVE", created_by_account_id="student-c"),
        ]
        db.add_all(institutions)
        await db.flush()
        schools = [
            School(id="school-a", institution_id="inst-a", code="SA", name="School A", is_active=True, status="ACTIVE"),
            School(id="school-b", institution_id="inst-b", code="SB", name="School B", is_active=True, status="ACTIVE"),
        ]
        db.add_all(schools)
        await db.flush()
        db.add_all([
            Department(id="dept-a", school_id="school-a", code="DA", name="Department A", is_active=True, status="ACTIVE"),
            Department(id="dept-b", school_id="school-b", code="DB", name="Department B", is_active=True, status="ACTIVE"),
        ])
        await db.flush()
        db.add_all([
            Student(id=101, account_id="student-a", student_number="ST-A", legal_name="Student A"),
            Student(id=102, account_id="student-b", student_number="ST-B", legal_name="Student B"),
            Student(id=103, account_id="student-c", student_number="ST-C", legal_name="Student C"),
            StudentProfile(id=201, student_id=101, account_id="student-a", enrollment_number="EN-A", department_id="dept-a"),
            StudentProfile(id=202, student_id=102, account_id="student-b", enrollment_number="EN-B", department_id="dept-a"),
            StudentProfile(id=203, student_id=103, account_id="student-c", enrollment_number="EN-C", department_id="dept-b"),
            FacultyProfile(id=301, account_id="faculty-a", display_name="Faculty A", employee_number="F-A", department_id="dept-a"),
            FacultyProfile(id=302, account_id="faculty-unassigned", display_name="Faculty Unassigned", employee_number="F-U", department_id="dept-a"),
        ])
        await db.flush()
        role_map = {role.name: role.id for role in roles}
        db.add_all([
            AccountRole(account_id="student-a", role_id=role_map["STUDENT"], institution_id="inst-a"),
            AccountRole(account_id="student-b", role_id=role_map["STUDENT"], institution_id="inst-a"),
            AccountRole(account_id="student-c", role_id=role_map["STUDENT"], institution_id="inst-b"),
            AccountRole(account_id="faculty-a", role_id=role_map["FACULTY"], institution_id="inst-a"),
            AccountRole(account_id="faculty-unassigned", role_id=role_map["FACULTY"], institution_id="inst-a"),
            AccountRole(account_id="industry", role_id=role_map["INDUSTRY_MENTOR"], institution_id="inst-a"),
        ])
        db.add_all([
            InstitutionMembership(institution_id="inst-a", account_id="student-a", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id="inst-a", account_id="student-b", role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id="inst-a", account_id="faculty-a", role="FACULTY", status="ACTIVE"),
            InstitutionMembership(institution_id="inst-a", account_id="faculty-unassigned", role="FACULTY", status="ACTIVE"),
            InstitutionMembership(institution_id="inst-a", account_id="industry", role="INDUSTRY_MENTOR", status="ACTIVE"),
            InstitutionMembership(institution_id="inst-b", account_id="student-c", role="STUDENT", status="ACTIVE"),
            FacultyStudentMentorship(institution_id="inst-a", faculty_id=301, student_id=101, is_primary=True, is_active=True, assigned_by_account_id="faculty-a"),
        ])
        await db.commit()
        yield db
    await engine.dispose()


@pytest.mark.asyncio
async def test_student_can_create_update_remind_snooze_and_complete(external_application_env):
    db = external_application_env
    student = await db.get(Account, "student-a")
    tenant = TenantContext("inst-a", "student-a", "STUDENT")
    created = await create_external_application(
        ExternalApplicationCreate(
            category="foreign_institute", organization_name="ETH Zurich",
            program_or_role_title="MSc Robotics", deadline_date=date.today()+timedelta(days=21),
        ), student, db, tenant,
    )
    assert created["organization_name"] == "ETH Zurich"
    assert len(created["reminders"]) == 1
    assert created["reminders"][0]["reminder_type"] == "deadline"
    updated = await update_external_application(
        created["id"], ExternalApplicationUpdate(status="applied", contact_email="PI@ETH.example"),
        student, db, tenant,
    )
    assert updated["status"] == "applied"
    assert updated["contact_email"] == "pi@eth.example"
    reminder = await create_application_reminder(
        created["id"], ReminderCreate(title="Send LOR follow-up", remind_at=datetime.utcnow()+timedelta(days=1)),
        student, db, tenant,
    )
    snoozed = await update_application_reminder(
        reminder["id"], ReminderUpdate(snooze_days=3), student, db, tenant,
    )
    assert datetime.fromisoformat(snoozed["remind_at"]) > datetime.utcnow()+timedelta(days=2)
    completed = await update_application_reminder(
        reminder["id"], ReminderUpdate(is_completed=True), student, db, tenant,
    )
    assert completed["is_completed"] is True
    assert completed["completed_at"] is not None


@pytest.mark.asyncio
async def test_only_active_assigned_faculty_can_read_and_never_mutate(external_application_env):
    db = external_application_env
    student = await db.get(Account, "student-a")
    faculty = await db.get(Account, "faculty-a")
    tenant_student = TenantContext("inst-a", "student-a", "STUDENT")
    tenant_faculty = TenantContext("inst-a", "faculty-a", "FACULTY_MENTOR")
    created = await create_external_application(
        ExternalApplicationCreate(organization_name="CERN", program_or_role_title="Summer Research"),
        student, db, tenant_student,
    )
    result = await mentee_external_applications(101, faculty, db, tenant_faculty)
    assert result["read_only"] is True
    assert result["items"][0]["id"] == created["id"]
    from app.api.faculty_dashboard import router as faculty_router
    external_routes = [route for route in faculty_router.routes if "external-applications" in route.path]
    assert len(external_routes) == 1
    assert external_routes[0].methods == {"GET"}


@pytest.mark.asyncio
async def test_unassigned_faculty_and_other_students_are_denied(external_application_env):
    db = external_application_env
    tenant = TenantContext("inst-a", "faculty-unassigned", "FACULTY_MENTOR")
    with pytest.raises(HTTPException) as unassigned:
        await mentee_external_applications(101, await db.get(Account, "faculty-unassigned"), db, tenant)
    assert unassigned.value.status_code == 403
    owner = await db.get(Account, "student-a")
    owned = await create_external_application(
        ExternalApplicationCreate(organization_name="Oxford", program_or_role_title="DPhil"),
        owner, db, TenantContext("inst-a", "student-a", "STUDENT"),
    )
    with pytest.raises(HTTPException) as other_student:
        await update_external_application(
            owned["id"], ExternalApplicationUpdate(status="offer"),
            await db.get(Account, "student-b"), db, TenantContext("inst-a", "student-b", "STUDENT"),
        )
    assert other_student.value.status_code == 404
    rows = (await db.scalars(select(StudentExternalApplication).where(StudentExternalApplication.student_id == 102))).all()
    assert rows == []


@pytest.mark.asyncio
async def test_industry_mentor_and_other_institute_cannot_read_student_application(external_application_env):
    db = external_application_env
    with pytest.raises(HTTPException) as industry:
        await mentee_external_applications(
            101, await db.get(Account, "industry"), db, TenantContext("inst-a", "industry", "INDUSTRY_MENTOR")
        )
    assert industry.value.status_code == 403
    with pytest.raises(HTTPException) as cross_tenant:
        await list_external_applications(
            await db.get(Account, "student-c"), db, TenantContext("inst-a", "student-c", "STUDENT")
        )
    assert cross_tenant.value.status_code == 403


@pytest.mark.asyncio
async def test_deactivating_mentorship_revokes_faculty_read_access(external_application_env):
    db = external_application_env
    assignment = await db.scalar(select(FacultyStudentMentorship).where(
        FacultyStudentMentorship.faculty_id == 301, FacultyStudentMentorship.student_id == 101
    ))
    assignment.is_active = False
    await db.commit()
    with pytest.raises(HTTPException) as revoked:
        await mentee_external_applications(
            101, await db.get(Account, "faculty-a"), db, TenantContext("inst-a", "faculty-a", "FACULTY_MENTOR")
        )
    assert revoked.value.status_code == 403


@pytest.mark.asyncio
async def test_deleting_owned_application_cascades_its_reminders(external_application_env):
    db = external_application_env
    student = await db.get(Account, "student-a")
    tenant = TenantContext("inst-a", "student-a", "STUDENT")
    application = await create_external_application(
        ExternalApplicationCreate(
            organization_name="TU Munich", program_or_role_title="Research MSc",
            deadline_date=date.today()+timedelta(days=10),
        ), student, db, tenant,
    )
    reminder_id = application["reminders"][0]["id"]
    await delete_external_application(application["id"], student, db, tenant)
    assert await db.get(StudentExternalApplication, application["id"]) is None
    assert await db.get(StudentApplicationReminder, reminder_id) is None
