from __future__ import annotations

from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.dependencies import CurrentAccount, DbSession, account_roles
from app.core.security import hash_password, verify_password
from app.models.academic import Account, FacultyProfile, Student, StudentProfile
from app.models.audit import AuditEvent
from app.models.institutions import Institution, InstitutionMembership
from app.models.user_preferences import UserPreferences
from app.modules.audit.service import AuditService

router = APIRouter(prefix="/settings/me", tags=["workspace settings"])

Theme = Literal["light", "dark", "system"]
Wallpaper = Literal["botanical-mist", "alpine-dawn-dusk", "minimal-studio-mesh"]
FontSize = Literal["compact", "default", "comfortable", "large"]
Accent = Literal["emerald", "cobalt", "amber", "violet", "coral"]
GlassFrost = Literal["airy-clear", "balanced-milky", "high-contrast"]
NOTIFICATION_KEYS = {
    "daily_log_reminders",
    "weekly_feedback_alerts",
    "griffin_completion_alerts",
    "external_application_deadlines",
}
DEFAULT_PREFERENCES: dict[str, Any] = {
    "theme": "light",
    "wallpaper": "botanical-mist",
    "font_size": "default",
    "ui_zoom": 100,
    "accent_color": "emerald",
    "glass_frost": "balanced-milky",
    "reduce_motion": False,
    "notifications": {
        "daily_log_reminders": True,
        "weekly_feedback_alerts": True,
        "griffin_completion_alerts": True,
        "external_application_deadlines": True,
    },
}


class PreferencesPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    theme: Theme | None = None
    wallpaper: Wallpaper | None = None
    font_size: FontSize | None = None
    ui_zoom: int | None = Field(default=None, ge=85, le=120)
    accent_color: Accent | None = None
    glass_frost: GlassFrost | None = None
    reduce_motion: bool | None = None
    notifications: dict[str, bool] | None = None

    @field_validator("notifications")
    @classmethod
    def validate_notifications(cls, value: dict[str, bool] | None) -> dict[str, bool] | None:
        if value is not None and set(value) - NOTIFICATION_KEYS:
            raise ValueError("Unsupported notification preference")
        return value


class ProfilePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    timezone: str | None = Field(default=None, max_length=64)
    bio: str | None = Field(default=None, max_length=4000)
    linkedin_url: str | None = Field(default=None, max_length=500)
    github_url: str | None = Field(default=None, max_length=500)
    portfolio_url: str | None = Field(default=None, max_length=500)
    skills: list[str] | None = Field(default=None, max_length=80)
    designation: str | None = Field(default=None, max_length=150)
    office_hours: str | None = Field(default=None, max_length=500)

    @field_validator("skills")
    @classmethod
    def normalize_skills(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        cleaned = list(dict.fromkeys(skill.strip() for skill in value if skill.strip()))
        if any(len(skill) > 80 for skill in cleaned):
            raise ValueError("Each skill must be 80 characters or fewer")
        return cleaned

    @field_validator("linkedin_url", "github_url", "portfolio_url")
    @classmethod
    def validate_urls(cls, value: str | None) -> str | None:
        if value and not value.startswith(("https://", "http://")):
            raise ValueError("Profile links must use http:// or https://")
        return value


class PasswordChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)


async def _membership(db: DbSession, account_id: str) -> dict[str, Any] | None:
    result = await db.execute(
        select(InstitutionMembership, Institution)
        .join(Institution, Institution.id == InstitutionMembership.institution_id)
        .where(
            InstitutionMembership.account_id == account_id,
            InstitutionMembership.status == "ACTIVE",
            Institution.status == "ACTIVE",
        )
        .order_by(InstitutionMembership.institution_id)
        .limit(1)
    )
    row = result.first()
    if row is None:
        return None
    membership, institution = row
    return {
        "institution_id": str(institution.id),
        "institution_name": institution.name,
        "role": membership.role,
        "status": membership.status,
    }


async def _preferences(db: DbSession, account_id: str) -> UserPreferences:
    record = await db.get(UserPreferences, account_id)
    if record is None:
        record = UserPreferences(account_id=account_id, notification_preferences={}, preferences_json={})
        db.add(record)
        await db.flush()
    return record


@router.get("")
async def get_settings_me(account: CurrentAccount, db: DbSession) -> dict[str, Any]:
    roles = await account_roles(db, str(account.id))
    role_set = {role.upper() for role in roles}
    student_profile = await db.scalar(
        select(StudentProfile).options(selectinload(StudentProfile.account))
        .where(StudentProfile.account_id == account.id)
    )
    student = await db.scalar(select(Student).where(Student.account_id == account.id))
    faculty_profile = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
    record = await _preferences(db, str(account.id))
    saved = {**DEFAULT_PREFERENCES, **(record.preferences_json or {})}
    saved["notifications"] = {
        **DEFAULT_PREFERENCES["notifications"],
        **(record.preferences_json or {}).get("notifications", {}),
    }
    membership = await _membership(db, str(account.id))
    await db.commit()
    return {
        "account": {
            "id": str(account.id),
            "full_name": account.full_name,
            "email": account.email,
            "phone": account.phone_number,
            "avatar_url": student_profile.profile_photo_url if student_profile else None,
            "timezone": account.timezone or "Asia/Kolkata",
            "roles": roles,
            "identity_verified": bool(account.identity_verified),
            "email_verified": bool(account.is_verified),
            "last_login_at": account.last_login_at.isoformat() if account.last_login_at else None,
        },
        "student": ({
            "student_number": student.student_number if student else None,
            "bio": student_profile.bio,
            "linkedin_url": student_profile.linkedin_url,
            "github_url": student_profile.github_url,
            "portfolio_url": student_profile.portfolio_url,
            "skills": student_profile.skills or [],
        } if student_profile and ("STUDENT" in role_set or "STUDENT" in roles) else None),
        "faculty_mentor": ({
            "designation": faculty_profile.designation,
            "specialization": None,
            "office_hours": faculty_profile.office_hours,
        } if faculty_profile and role_set.intersection({"FACULTY", "FACULTY_MENTOR"}) else None),
        "institution_membership": membership,
        "preferences": saved,
    }


@router.patch("/preferences")
async def patch_settings_preferences(
    payload: PreferencesPatch,
    account: CurrentAccount,
    db: DbSession,
) -> dict[str, Any]:
    changes = payload.model_dump(exclude_unset=True, exclude_none=True)
    record = await _preferences(db, str(account.id))
    saved = {**DEFAULT_PREFERENCES, **(record.preferences_json or {})}
    if "notifications" in changes:
        saved["notifications"] = {**DEFAULT_PREFERENCES["notifications"], **saved.get("notifications", {}), **changes.pop("notifications")}
    saved.update(changes)
    record.preferences_json = saved
    record.theme_mode = saved["theme"]
    record.accent_color = saved["accent_color"]
    record.font_size = {"compact": "small", "default": "default", "comfortable": "large", "large": "xlarge"}[saved["font_size"]]
    record.notification_preferences = dict(saved["notifications"])
    membership = await _membership(db, str(account.id))
    AuditService(db).record(
        str(account.id), membership["institution_id"] if membership else None,
        "settings.preferences_updated", "user_preferences", str(account.id),
        {"fields": sorted(payload.model_fields_set)},
    )
    await db.commit()
    await db.refresh(record)
    return {"preferences": saved, "updated_at": record.updated_at.isoformat() if record.updated_at else None}


@router.patch("/profile")
async def patch_settings_profile(
    payload: ProfilePatch,
    account: CurrentAccount,
    db: DbSession,
) -> dict[str, Any]:
    changes = payload.model_dump(exclude_unset=True)
    if "full_name" in changes and changes["full_name"] is not None:
        account.full_name = changes["full_name"].strip()
        account.display_name = account.full_name
    if "phone" in changes:
        account.phone_number = changes.pop("phone")
    if "timezone" in changes:
        account.timezone = changes.pop("timezone")
    roles = {role.upper() for role in await account_roles(db, str(account.id))}
    student_profile = await db.scalar(select(StudentProfile).where(StudentProfile.account_id == account.id))
    faculty_profile = await db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account.id))
    student_fields = {"bio", "linkedin_url", "github_url", "portfolio_url", "skills"}
    faculty_fields = {"designation", "office_hours"}
    if set(changes).intersection(student_fields):
        if "STUDENT" not in roles or student_profile is None:
            raise HTTPException(status_code=403, detail="Student profile fields are not available for this account")
        for key in student_fields.intersection(changes):
            setattr(student_profile, key, changes[key])
    if set(changes).intersection(faculty_fields):
        if not roles.intersection({"FACULTY", "FACULTY_MENTOR"}) or faculty_profile is None:
            raise HTTPException(status_code=403, detail="Faculty profile fields are not available for this account")
        for key in faculty_fields.intersection(changes):
            setattr(faculty_profile, key, changes[key])
    membership = await _membership(db, str(account.id))
    AuditService(db).record(
        str(account.id), membership["institution_id"] if membership else None,
        "settings.profile_updated", "account", str(account.id),
        {"fields": sorted(payload.model_fields_set)},
    )
    await db.commit()
    return {"updated": True, "full_name": account.full_name, "phone": account.phone_number, "timezone": account.timezone}


@router.post("/password")
async def change_settings_password(
    payload: PasswordChange,
    account: CurrentAccount,
    db: DbSession,
) -> dict[str, bool]:
    if not verify_password(payload.current_password, account.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="New password must differ from current password")
    account.password_hash = hash_password(payload.new_password)
    account.token_version += 1
    membership = await _membership(db, str(account.id))
    AuditService(db).record(
        str(account.id), membership["institution_id"] if membership else None,
        "settings.password_changed", "account", str(account.id),
    )
    await db.commit()
    return {"changed": True}
