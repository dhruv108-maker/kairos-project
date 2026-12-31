"""Institution-scoped faculty administration endpoints."""
from __future__ import annotations

from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import CurrentAccount, DbSession, require_tenant_role, require_tenant_permission, TenantContextDep
from app.models.academic import Account, Department, FacultyProfile, School, StudentProfile
from app.models.institutions import InstitutionMembership
from app.models.mentorship import FacultyStudentMentorship
from app.models.academic import Student
from app.modules.identity.service import IdentityService
from app.modules.audit.service import AuditService
from app.modules.shared.tenant_context import require_permission
from sqlalchemy import text

router = APIRouter(prefix="/faculty-management", tags=["faculty-management"])
ADMIN_ROLES = {"INSTITUTION_ADMIN", "PLATFORM_ADMIN"}



class FacultyCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    account_id: str = Field(min_length=1, max_length=36)
    display_name: str = Field(min_length=1, max_length=200)
    employee_number: str | None = Field(default=None, max_length=80)
    designation: str | None = Field(default=None, max_length=150)
    department_id: str | None = Field(default=None, max_length=36)

    @field_validator("account_id", "display_name", "employee_number", "designation", "department_id")
    @classmethod
    def trim_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank")
        return value


class FacultyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str | None = Field(default=None, min_length=1, max_length=200)
    employee_number: str | None = Field(default=None, max_length=80)
    designation: str | None = Field(default=None, max_length=150)
    department_id: str | None = Field(default=None, max_length=36)

    @field_validator("display_name", "employee_number", "designation", "department_id")
    @classmethod
    def trim_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


def _faculty_payload(profile: FacultyProfile, person: Account) -> dict:
    return {
        "id": profile.id,
        "account_id": str(profile.account_id),
        "name": profile.display_name or person.full_name,
        "email": person.email,
        "employee_number": profile.employee_number,
        "designation": profile.designation,
        "department_id": profile.department_id,
        "employment_status": profile.employment_status,
    }


async def _tenant_admin(db, account, institution_id: str) -> None:
    await require_tenant_permission(db, account, institution_id, "INSTITUTE_ADMIN")



class MentorshipAssign(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: int = Field(gt=0)
    faculty_id: int = Field(gt=0)
    notes: str | None = Field(default=None, max_length=4000)


@router.post("/faculty-mentorships/assign", status_code=201)
async def assign_primary_mentor(
    payload: MentorshipAssign,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
) -> dict:
    from sqlalchemy import select
    from sqlalchemy.exc import IntegrityError
    from app.models.academic import Department, School

    if tenant.role != "INSTITUTE_ADMIN" and not tenant.is_platform_admin:
        raise HTTPException(status_code=403, detail="Institute administrator permission required")
    student = await db.scalar(
        select(Student)
        .join(StudentProfile, StudentProfile.student_id == Student.id)
        .where(Student.id == payload.student_id)
    )
    faculty_profile = await db.get(FacultyProfile, payload.faculty_id)
    if student is None or faculty_profile is None:
        raise HTTPException(status_code=404, detail="Student or faculty record not found")
    student_account = await db.get(Account, student.account_id)
    faculty_membership = await db.scalar(select(InstitutionMembership).where(
        InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.account_id == faculty_profile.account_id,
        InstitutionMembership.role.in_({"FACULTY", "FACULTY_MENTOR"}),
        InstitutionMembership.status == "ACTIVE",
    ))
    if student_account is None or faculty_membership is None:
        raise HTTPException(status_code=404, detail="Student or faculty record not found in this institution")
    student_tenant = await db.scalar(
        select(School.institution_id)
        .join(Department, Department.school_id == School.id)
        .join(StudentProfile, StudentProfile.department_id == Department.id)
        .where(StudentProfile.student_id == student.id)
    )
    if student_tenant != tenant.institution_id:
        raise HTTPException(status_code=404, detail="Student not found in this institution")

    # BEGIN IMMEDIATE is SQLite's write lock. In a normal request transaction, acquire
    # the same lock before closing the previous active primary row.
    bind = db.get_bind()
    if bind.dialect.name == "sqlite":
        await db.execute(text("UPDATE faculty_mentorships SET is_active=is_active WHERE 1=0"))
    current = (await db.scalars(select(FacultyStudentMentorship).where(
        FacultyStudentMentorship.institution_id == tenant.institution_id,
        FacultyStudentMentorship.student_id == student.id,
        FacultyStudentMentorship.is_primary.is_(True),
        FacultyStudentMentorship.is_active.is_(True),
    ).with_for_update())).all()
    now = datetime.now(timezone.utc)
    for row in current:
        row.is_active = False
        row.ended_at = now
        row.ends_on = now
        row.status = "inactive"
    assignment = FacultyStudentMentorship(
        institution_id=tenant.institution_id,
        faculty_id=faculty_profile.id,
        student_id=student.id,
        is_primary=True,
        is_active=True,
        assigned_at=now,
        starts_on=now,
        status="active",
        assigned_by_account_id=account.id,
        notes=payload.notes,
    )
    db.add(assignment)
    AuditService(db).record(str(account.id), tenant.institution_id, "mentorship.assigned",
        "faculty_mentorship", None, {"student_id": student.id, "faculty_id": faculty_profile.id})
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Student already has an active primary mentor") from None
    await db.refresh(assignment)
    return {"id": assignment.id, "institution_id": assignment.institution_id,
        "student_id": assignment.student_id, "faculty_id": assignment.faculty_id,
        "is_primary": assignment.is_primary, "is_active": assignment.is_active,
        "assigned_at": assignment.assigned_at.isoformat(), "ended_at": None}


@router.get("/students/{student_id}/mentorship-history")
async def mentorship_history(
    student_id: int,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
) -> dict:
    roles = {r.upper() for r in await IdentityService(db).roles_for(str(account.id))}
    student = await db.get(Student, student_id)
    if student is None:
        raise HTTPException(status_code=404, detail="Student not found")
    if "STUDENT" in roles:
        if str(student.account_id) != str(account.id):
            raise HTTPException(status_code=404, detail="Student not found")
    elif roles.intersection({"FACULTY", "FACULTY_MENTOR"}):
        faculty = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
        assigned = await db.scalar(select(FacultyStudentMentorship.id).where(
            FacultyStudentMentorship.institution_id == tenant.institution_id,
            FacultyStudentMentorship.student_id == student_id,
            FacultyStudentMentorship.faculty_id == faculty.id if faculty else False,
        ).limit(1))
        if assigned is None:
            raise HTTPException(status_code=404, detail="Student not found")
    elif tenant.role != "INSTITUTE_ADMIN" and not tenant.is_platform_admin:
        raise HTTPException(status_code=403, detail="Insufficient institution permission")
    items = (await db.scalars(select(FacultyStudentMentorship).where(
        FacultyStudentMentorship.institution_id == tenant.institution_id,
        FacultyStudentMentorship.student_id == student_id,
    ).order_by(FacultyStudentMentorship.assigned_at.desc()))).all()
    return {"items": [{
        "id": item.id, "student_id": item.student_id, "faculty_id": item.faculty_id,
        "is_primary": item.is_primary, "is_active": item.is_active,
        "assigned_at": item.assigned_at.isoformat(), "ended_at": item.ended_at.isoformat() if item.ended_at else None,
        "assigned_by_account_id": item.assigned_by_account_id, "notes": item.notes,
    } for item in items]}


@router.get("/faculty")
async def faculty_roster(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=100, ge=1, le=250),
    offset: int = Query(default=0, ge=0),
) -> dict:
    require_permission(tenant, "INSTITUTE_ADMIN")
    stmt = select(FacultyProfile, Account).join(Account, Account.id == FacultyProfile.account_id).join(
        InstitutionMembership, InstitutionMembership.account_id == FacultyProfile.account_id
    ).where(
        InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.role == "FACULTY",
        InstitutionMembership.status == "ACTIVE",
        FacultyProfile.employment_status == "active",
        Account.is_active.is_(True),
    )
    if search:
        stmt = stmt.where(Account.full_name.ilike(f"%{search.strip()}%") | Account.email.ilike(f"%{search.strip()}%"))
    rows = (await db.execute(stmt.order_by(FacultyProfile.display_name).limit(limit).offset(offset))).all()
    return {"items": [_faculty_payload(profile, person) for profile, person in rows], "limit": limit, "offset": offset}



@router.get("")
async def list_faculty(
    account: CurrentAccount,
    db: DbSession,
    institution_id: str = Query(min_length=1, max_length=36),
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict:
    # The faculty mentorship screen is available to faculty mentors as well as
    # institution administrators. Keep roster reads tenant-scoped, but do not
    # require an admin role for this read-only endpoint.
    await require_tenant_role(
        db,
        account,
        institution_id,
        {"FACULTY", "FACULTY_MENTOR", "INSTITUTE_ADMIN", "INSTITUTION_ADMIN", "PLATFORM_ADMIN"},
    )
    stmt = (
        select(FacultyProfile, Account)
        .join(Account, Account.id == FacultyProfile.account_id)
        .join(InstitutionMembership, InstitutionMembership.account_id == FacultyProfile.account_id)
        .where(
            InstitutionMembership.institution_id == institution_id,
            InstitutionMembership.role == "FACULTY",
            InstitutionMembership.status == "ACTIVE",
            Account.is_active.is_(True),
        )
    )
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            Account.full_name.ilike(pattern)
            | Account.email.ilike(pattern)
            | FacultyProfile.employee_number.ilike(pattern)
        )
    rows = (await db.execute(
        stmt.order_by(FacultyProfile.display_name.asc()).offset(offset).limit(limit)
    )).all()
    return {"items": [_faculty_payload(profile, person) for profile, person in rows],
            "limit": limit, "offset": offset}



@router.post("", status_code=201)
async def create_faculty(
    payload: FacultyCreate,
    account: CurrentAccount,
    db: DbSession,
    institution_id: str = Query(min_length=1, max_length=36),
) -> dict:
    await _tenant_admin(db, account, institution_id)
    person = await db.get(Account, payload.account_id)
    if person is None or not person.is_active:
        raise HTTPException(status_code=404, detail="Active account not found")
    roles = {role.upper() for role in await IdentityService(db).roles_for(str(person.id))}
    if "FACULTY" not in roles:
        raise HTTPException(status_code=422, detail="Account must have the FACULTY role")
    existing_membership = await db.scalar(
        select(InstitutionMembership.account_id).where(
            InstitutionMembership.institution_id == institution_id,
            InstitutionMembership.account_id == person.id,
            InstitutionMembership.status == "ACTIVE",
        )
    )
    if existing_membership is not None:
        raise HTTPException(status_code=409, detail="Account is already an active institution member")
    if payload.department_id is not None:
        department = await db.scalar(
            select(Department.id).join(School, School.id == Department.school_id).where(
                Department.id == payload.department_id,
                School.institution_id == institution_id,
            )
        )
        if department is None:
            raise HTTPException(status_code=422, detail="Department does not belong to this institution")
    existing_profile = await db.scalar(
        select(FacultyProfile).where(FacultyProfile.account_id == person.id)
    )
    if existing_profile is not None:
        raise HTTPException(status_code=409, detail="Account already has a faculty profile")
    profile = FacultyProfile(
        account_id=person.id,
        display_name=payload.display_name,
        employee_number=payload.employee_number,
        designation=payload.designation,
        department_id=payload.department_id,
        employment_status="active",
    )
    membership = InstitutionMembership(
        institution_id=institution_id,
        account_id=person.id,
        role="FACULTY",
        status="ACTIVE",
    )
    db.add_all([profile, membership])
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Faculty member conflicts with an existing record") from None
    await db.refresh(profile)
    return _faculty_payload(profile, person)


@router.delete("/{faculty_id}", status_code=204)
async def deactivate_faculty(
    faculty_id: int,
    account: CurrentAccount,
    db: DbSession,
    institution_id: str = Query(min_length=1, max_length=36),
) -> None:
    await _tenant_admin(db, account, institution_id)
    membership = await db.scalar(
        select(InstitutionMembership)
        .join(FacultyProfile, FacultyProfile.account_id == InstitutionMembership.account_id)
        .where(
            FacultyProfile.id == faculty_id,
            InstitutionMembership.institution_id == institution_id,
            InstitutionMembership.role == "FACULTY",
            InstitutionMembership.status == "ACTIVE",
        )
    )
    if membership is None:
        raise HTTPException(status_code=404, detail="Faculty member not found in this institution")
    profile = await db.scalar(select(FacultyProfile).where(FacultyProfile.id == faculty_id))
    membership.status = "INACTIVE"
    if profile is not None:
        profile.employment_status = "inactive"
    await db.commit()


@router.patch("/{faculty_id}")
async def update_faculty(
    faculty_id: int,
    payload: FacultyUpdate,
    account: CurrentAccount,
    db: DbSession,
    institution_id: str = Query(min_length=1, max_length=36),
) -> dict:
    await _tenant_admin(db, account, institution_id)
    profile = await db.scalar(
        select(FacultyProfile)
        .join(InstitutionMembership, InstitutionMembership.account_id == FacultyProfile.account_id)
        .where(
            FacultyProfile.id == faculty_id,
            InstitutionMembership.institution_id == institution_id,
            InstitutionMembership.role == "FACULTY",
            InstitutionMembership.status == "ACTIVE",
        )
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="Faculty member not found in this institution")

    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="No faculty fields supplied")
    if "department_id" in changes and changes["department_id"] is not None:
        department = await db.scalar(
            select(Department.id)
            .join(School, School.id == Department.school_id)
            .where(
                Department.id == changes["department_id"],
                School.institution_id == institution_id,
            )
        )
        if department is None:
            raise HTTPException(status_code=422, detail="Department does not belong to this institution")
    for field, value in changes.items():
        setattr(profile, field, value)
    await db.commit()
    await db.refresh(profile)
    person = await db.get(Account, profile.account_id)
    return _faculty_payload(profile, person)
