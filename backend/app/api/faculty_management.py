"""Institution-scoped faculty administration endpoints."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import CurrentAccount, DbSession, require_tenant_role
from app.models.academic import Account, Department, FacultyProfile, School
from app.models.institutions import InstitutionMembership
from app.modules.identity.service import IdentityService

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
    await require_tenant_role(db, account, institution_id, ADMIN_ROLES)


@router.get("")
async def list_faculty(
    account: CurrentAccount,
    db: DbSession,
    institution_id: str = Query(min_length=1, max_length=36),
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict:
    await _tenant_admin(db, account, institution_id)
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
