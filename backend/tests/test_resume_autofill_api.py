from __future__ import annotations

import hashlib
import io
import uuid
from datetime import date

import pytest
import pytest_asyncio
from docx import Document
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.dependencies import get_current_account
from app.core.database import get_db_session
from app.main import app
from app.models import Account, AccountRole, Base, Institution, InstitutionMembership
from app.models.academic import Student, StudentProfile, Role, School, Department, Programme
from app.models.audit import AuditEvent
from app.models.faculty_tools import StudentRepositoryItem
from app.models.portfolio import StudentPortfolioEntry, StudentResume
from app.models.storage import StorageFile


def _resume_docx() -> bytes:
    document = Document()
    document.add_paragraph("Dhruv Sharma")
    document.add_paragraph("dhruv@example.test")
    document.add_paragraph("linkedin.com/in/dhruv-sharma")
    document.add_paragraph("github.com/dhruv108-maker")
    document.add_paragraph("ABC ID: 123456789012")
    document.add_paragraph("Education")
    document.add_paragraph("B.Tech Computer Science")
    document.add_paragraph("CGPA: 8.60/10")
    document.add_paragraph("Technical Skills")
    document.add_paragraph("Python SQL React")
    document.add_paragraph("Projects")
    document.add_paragraph("Kairos Project")
    document.add_paragraph("A React and FastAPI portal backed by SQL.")
    document.add_paragraph("Certifications")
    document.add_paragraph("NPTEL Programming Certificate 2025")
    stream = io.BytesIO()
    document.save(stream)
    return stream.getvalue()


@pytest_asyncio.fixture
async def resume_api(tmp_path, monkeypatch):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        institution = Institution(
            id="institution-a", name="Example Institute", slug="example-institute",
            status="ACTIVE", created_by_account_id="account-student",
        )
        school = School(id="school-a", institution_id=institution.id, code="SCH-A", name="School of Computing")
        department = Department(id="department-a", school_id=school.id, code="CSE-A", name="Computer Science")
        programme = Programme(id="programme-a", department_id=department.id, code="BTECH-A", name="B.Tech Computer Science", degree_level="undergraduate", duration_years=4)
        student_role = Role(id="role-student", name="STUDENT", description="Student")
        faculty_role = Role(id="role-faculty", name="FACULTY_MENTOR", description="Faculty")
        student_account = Account(
            id="account-student", email="student@example.test", password_hash="x",
            full_name="Student One", is_active=True, is_verified=True,
        )
        faculty_account = Account(
            id="account-faculty", email="faculty@example.test", password_hash="x",
            full_name="Faculty One", is_active=True, is_verified=True,
        )
        session.add_all([institution, school, department, programme, student_role, faculty_role, student_account, faculty_account])
        await session.flush()
        session.add_all([
            AccountRole(account_id=student_account.id, role_id=student_role.id),
            AccountRole(account_id=faculty_account.id, role_id=faculty_role.id),
            InstitutionMembership(institution_id=institution.id, account_id=student_account.id, role="STUDENT", status="ACTIVE"),
            InstitutionMembership(institution_id=institution.id, account_id=faculty_account.id, role="FACULTY_MENTOR", status="ACTIVE"),
        ])
        student = Student(
            id=1, account_id=student_account.id, student_number="STU-001",
            legal_name="Student One",
        )
        profile = StudentProfile(
            id=1, student_id=student.id, account_id=student_account.id,
            enrollment_number="ENR-001", department_id=department.id, programme_id=programme.id, current_semester=1, skills=["Java"],
        )
        session.add_all([student, profile])
        await session.commit()

    selected_account = {"value": student_account}

    async def override_db():
        async with factory() as session:
            yield session

    async def override_account():
        return selected_account["value"]

    monkeypatch.setattr("app.modules.storage.service.settings.VPS_STORAGE_PATH", tmp_path)
    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_current_account] = override_account
    client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    try:
        yield {
            "client": client,
            "account": selected_account,
            "student": student,
            "profile": profile,
            "factory": factory,
            "institution_id": institution.id,
            "docx": _resume_docx,
        }
    finally:
        await client.aclose()
        app.dependency_overrides.pop(get_current_account, None)
        app.dependency_overrides.pop(get_db_session, None)
        await engine.dispose()


@pytest.mark.asyncio
async def test_resume_upload_archives_hash_and_returns_review_diff(resume_api):
    response = await resume_api["client"].post(
        "/api/v1/student/deep-profile/parse-resume",
        headers={"X-Institution-ID": resume_api["institution_id"]},
        files={"file": ("student.docx", resume_api["docx"](), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["storage_file_id"]
    assert len(result["sha256_hash"]) == 64
    assert result["extracted_profile"]["skills"] == ["FastAPI", "Java", "Python", "React", "SQL"] or {"Python", "SQL", "React"} <= set(result["extracted_profile"]["skills"])
    assert "skills" in result["diff_preview"]
    assert result["confidence_scores"]["cgpa"] > 0.9
    async with resume_api["factory"]() as session:
        storage = await session.get(StorageFile, result["storage_file_id"])
        resume = await session.scalar(select(StudentResume).where(StudentResume.storage_file_id == result["storage_file_id"]))
        archived = await session.scalar(select(StudentRepositoryItem).where(StudentRepositoryItem.storage_file_id == result["storage_file_id"]))
        event = await session.scalar(select(AuditEvent).where(AuditEvent.action == "student.resume_parsed"))
        assert storage and storage.sha256_hash == hashlib.sha256(resume_api["docx"]()).hexdigest()
        assert resume and archived and archived.folder_category == "resumes_cv"
        assert archived.sha256_hash == storage.sha256_hash
        assert event is not None


@pytest.mark.asyncio
async def test_resume_apply_smart_merge_preserves_existing_and_immutable_student_fields(resume_api):
    upload = await resume_api["client"].post(
        "/api/v1/student/deep-profile/parse-resume",
        headers={"X-Institution-ID": resume_api["institution_id"]},
        files={"file": ("student.docx", resume_api["docx"](), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert upload.status_code == 200, upload.text
    parsed = upload.json()
    payload = {
        "storage_file_id": parsed["storage_file_id"],
        "extracted_profile": parsed["extracted_profile"],
        "selected_sections": ["identity", "skills", "projects", "certifications", "education"],
        "merge_mode": "merge_smart",
    }
    applied = await resume_api["client"].post(
        "/api/v1/student/deep-profile/apply-parsed-resume",
        headers={"X-Institution-ID": resume_api["institution_id"]},
        json=payload,
    )
    assert applied.status_code == 200, applied.text
    assert applied.json()["profile"]["skills"] == ["Java", "FastAPI", "Python", "React", "SQL"]
    async with resume_api["factory"]() as session:
        student = await session.get(Student, resume_api["student"].id)
        profile = await session.get(StudentProfile, resume_api["profile"].id)
        event = await session.scalar(select(AuditEvent).where(AuditEvent.action == "student.profile_autofilled_from_resume"))
        assert student.student_number == "STU-001"
        assert student.account_id == "account-student"
        assert profile.abc_id == "123456789012"
        assert profile.profile_completeness_pct > 0
        assert event is not None


@pytest.mark.asyncio
async def test_resume_endpoints_reject_cross_tenant_and_non_student_access(resume_api):
    client = resume_api["client"]
    upload = await client.post(
        "/api/v1/student/deep-profile/parse-resume",
        headers={"X-Institution-ID": "institution-other"},
        files={"file": ("student.docx", resume_api["docx"](), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert upload.status_code == 404
    async with resume_api["factory"]() as session:
        faculty = await session.get(Account, "account-faculty")
        resume_api["account"]["value"] = faculty
    faculty_upload = await client.post(
        "/api/v1/student/deep-profile/parse-resume",
        headers={"X-Institution-ID": resume_api["institution_id"]},
        files={"file": ("student.docx", resume_api["docx"](), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert faculty_upload.status_code == 403


@pytest.mark.asyncio
async def test_apply_rejects_injected_tenant_and_student_fields(resume_api):
    response = await resume_api["client"].post(
        "/api/v1/student/deep-profile/apply-parsed-resume",
        headers={"X-Institution-ID": resume_api["institution_id"]},
        json={
            "storage_file_id": "unknown",
            "extracted_profile": {"skills": [], "student_number": "STU-HACKED", "institution_id": "institution-other"},
            "merge_mode": "merge_smart",
        },
    )
    assert response.status_code == 422
