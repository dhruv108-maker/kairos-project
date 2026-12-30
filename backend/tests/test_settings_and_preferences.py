import pytest
import pytest_asyncio
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.settings import (
    PreferencesPatch,
    ProfilePatch,
    change_settings_password,
    get_settings_me,
    patch_settings_preferences,
    patch_settings_profile,
)
from app.core.security import hash_password, verify_password
from app.models import Account, AuditEvent, Base, UserPreferences


@pytest_asyncio.fixture
async def settings_db():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        await connection.run_sync(Base.metadata.create_all)
        assert (await connection.exec_driver_sql("PRAGMA foreign_keys")).scalar_one() == 1
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        first = Account(
            id="settings-user-a", email="settings-a@example.test",
            password_hash=hash_password("CurrentPassword!234"),
            full_name="Settings User A", is_active=True, is_verified=True,
        )
        second = Account(
            id="settings-user-b", email="settings-b@example.test",
            password_hash=hash_password("CurrentPassword!234"),
            full_name="Settings User B", is_active=True, is_verified=True,
        )
        db.add_all([first, second])
        await db.commit()
        yield db, first, second
    await engine.dispose()


@pytest.mark.asyncio
async def test_settings_preferences_are_private_persisted_and_audited(settings_db):
    db, first, second = settings_db
    before = await get_settings_me(first, db)
    assert before["preferences"]["theme"] == "light"
    result = await patch_settings_preferences(
        PreferencesPatch(
            theme="dark", wallpaper="alpine-dawn-dusk", font_size="comfortable",
            ui_zoom=110, accent_color="violet", glass_frost="high-contrast",
            notifications={"daily_log_reminders": False},
        ),
        first,
        db,
    )
    assert result["preferences"]["theme"] == "dark"
    assert result["preferences"]["font_size"] == "comfortable"
    assert result["preferences"]["ui_zoom"] == 110
    assert result["preferences"]["accent_color"] == "violet"
    other = await get_settings_me(second, db)
    assert other["preferences"]["theme"] == "light"
    assert other["preferences"]["ui_zoom"] == 100
    stored = await db.get(UserPreferences, first.id)
    assert stored is not None
    assert stored.preferences_json["theme"] == "dark"
    assert stored.preferences_json["notifications"]["daily_log_reminders"] is False
    assert await db.scalar(
        select(func.count()).select_from(AuditEvent).where(
            AuditEvent.actor_account_id == first.id,
            AuditEvent.action == "settings.preferences_updated",
        )
    ) == 1


@pytest.mark.asyncio
async def test_settings_profile_updates_owned_fields_and_audits(settings_db):
    db, first, _ = settings_db
    result = await patch_settings_profile(
        ProfilePatch(full_name="Updated Name", phone="+919876543210", timezone="Asia/Kolkata"),
        first,
        db,
    )
    assert result["full_name"] == "Updated Name"
    assert first.display_name == "Updated Name"
    assert first.phone_number == "+919876543210"
    assert first.timezone == "Asia/Kolkata"
    assert await db.scalar(
        select(func.count()).select_from(AuditEvent).where(
            AuditEvent.actor_account_id == first.id,
            AuditEvent.action == "settings.profile_updated",
        )
    ) == 1


@pytest.mark.parametrize("payload", [
    {"role": "PLATFORM_ADMIN"},
    {"institution_id": "other-institute"},
    {"student_number": "OVERRIDE-001"},
])
def test_settings_profile_rejects_privilege_and_identity_fields(payload):
    with pytest.raises(ValidationError):
        ProfilePatch.model_validate(payload)


@pytest.mark.asyncio
async def test_settings_password_change_hashes_and_revokes_existing_tokens(settings_db):
    db, first, _ = settings_db
    result = await change_settings_password(
        __import__("app.api.settings", fromlist=["PasswordChange"]).PasswordChange(
            current_password="CurrentPassword!234",
            new_password="NewSecurePassword!567",
        ),
        first,
        db,
    )
    assert result == {"changed": True}
    assert verify_password("NewSecurePassword!567", first.password_hash)
    assert first.token_version == 1
    assert await db.scalar(
        select(func.count()).select_from(AuditEvent).where(
            AuditEvent.actor_account_id == first.id,
            AuditEvent.action == "settings.password_changed",
        )
    ) == 1
