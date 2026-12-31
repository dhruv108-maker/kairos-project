"""Attach every existing Kairos account to a selected institution.

Run from backend/:
    python scripts/link_accounts_to_institution.py

The script discovers institution/account IDs from the database, previews all
changes, creates a SQLite backup, and commits atomically after confirmation.
It never deletes memberships or changes non-faculty role assignments.
"""
from __future__ import annotations

import asyncio
import sqlite3
from datetime import datetime
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal, DATABASE_CONFIG, SQLITE_DATABASE
from app.models.academic import Account, AccountRole, FacultyProfile, Role, StudentProfile
from app.models.institutions import Institution, InstitutionMembership


def normalize(value: str) -> str:
    return " ".join(value.casefold().replace("-", " ").replace("_", " ").split())


def backup_database() -> Path:
    source = Path(SQLITE_DATABASE)
    if not source.is_file():
        raise SystemExit(f"SQLite database does not exist: {source}")
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    destination = source.with_name(f"{source.stem}.before-institution-link-{stamp}{source.suffix}")
    with sqlite3.connect(source) as source_db, sqlite3.connect(destination) as backup_db:
        source_db.backup(backup_db)
    return destination


async def choose_institution(db: AsyncSession) -> Institution:
    institutions = list(
        (await db.scalars(select(Institution).order_by(Institution.name))).all()
    )
    if not institutions:
        raise SystemExit("No institution records exist. Create the institution first.")

    query = input("Institution name or slug [GSFCU]: ").strip() or "GSFCU"
    needle = normalize(query)
    matches = [
        item for item in institutions
        if needle in normalize(item.name) or needle in normalize(item.slug)
    ]
    if not matches:
        print("No direct match. Available institutions:")
        matches = institutions

    print("\nAvailable matches:")
    for index, institution in enumerate(matches, 1):
        print(
            f"{index}. {institution.name} | slug={institution.slug} "
            f"| status={institution.status} | id={institution.id}"
        )
    raw = input("Select institution number: ").strip()
    try:
        selected = matches[int(raw) - 1]
    except (ValueError, IndexError):
        raise SystemExit("Invalid institution selection. No changes made.") from None

    if normalize(selected.status) != "active":
        raise SystemExit(
            "The selected institution is not ACTIVE. Activate it before linking accounts."
        )
    return selected


async def main() -> None:
    if DATABASE_CONFIG.drivername != "sqlite+aiosqlite":
        raise SystemExit("This utility is restricted to the configured local SQLite database.")

    async with AsyncSessionLocal() as db:
        institution = await choose_institution(db)
        accounts = list(
            (
                await db.scalars(
                    select(Account)
                    .where(
                        Account.is_active.is_(True),
                        func.lower(Account.account_status) == "active",
                    )
                    .order_by(Account.email)
                )
            ).all()
        )
        if not accounts:
            raise SystemExit("No accounts found. Nothing to link.")

        faculty_profile_ids = set(
            (await db.scalars(select(FacultyProfile.account_id))).all()
        )
        faculty_role = await db.scalar(
            select(Role).where(func.upper(Role.name) == "FACULTY")
        )
        faculty_role_ids: set[int | str] = set()
        if faculty_role is not None:
            faculty_role_ids = set(
                (await db.scalars(
                    select(AccountRole.account_id).where(
                        AccountRole.role_id == faculty_role.id
                    )
                )).all()
            )

        faculty_ids = faculty_profile_ids | faculty_role_ids
        student_profile_ids = set(
            (await db.scalars(select(StudentProfile.account_id))).all()
        )
        role_rows = (
            await db.execute(
                select(AccountRole.account_id, Role.name)
                .join(Role, Role.id == AccountRole.role_id)
                .where(AccountRole.account_id.in_([account.id for account in accounts]))
            )
        ).all()
        roles_by_account: dict[int | str, set[str]] = {}
        for account_id, role_name in role_rows:
            roles_by_account.setdefault(account_id, set()).add(str(role_name).upper())

        def desired_membership_role(account_id: int | str) -> str:
            roles = roles_by_account.get(account_id, set())
            if account_id in faculty_ids or roles.intersection({"FACULTY", "FACULTY_MENTOR"}):
                return "FACULTY"
            if roles.intersection({"INSTITUTE_ADMIN", "INSTITUTION_ADMIN"}):
                return "INSTITUTE_ADMIN"
            if account_id in student_profile_ids or "STUDENT" in roles:
                return "STUDENT"
            if "INDUSTRY_MENTOR" in roles:
                return "INDUSTRY_MENTOR"
            if "PLATFORM_ADMIN" in roles:
                return "PLATFORM_ADMIN"
            return "MEMBER"
        memberships = {
            item.account_id: item
            for item in (
                await db.scalars(
                    select(InstitutionMembership).where(
                        InstitutionMembership.institution_id == institution.id
                    )
                )
            ).all()
        }

        missing = [account for account in accounts if account.id not in memberships]
        existing = [account for account in accounts if account.id in memberships]
        faculty_accounts = [account for account in accounts if account.id in faculty_ids]
        print("\nChange preview")
        print(f"Institution: {institution.name} ({institution.slug})")
        print(f"Active accounts found: {len(accounts)}")
        print(f"New memberships: {len(missing)}")
        print(f"Existing memberships to verify/update: {len(existing)}")
        print(f"Faculty accounts detected: {len(faculty_accounts)}")
        print(f"Other accounts: {len(accounts) - len(faculty_accounts)}")

        if faculty_accounts and faculty_role is None:
            raise SystemExit(
                "Faculty accounts were detected, but the FACULTY role is missing. "
                "No changes made; restore the role record before retrying."
            )

        for account in accounts:
            membership = memberships.get(account.id)
            desired_role = desired_membership_role(account.id)
            if membership is None:
                db.add(
                    InstitutionMembership(
                        institution_id=institution.id,
                        account_id=account.id,
                        role=desired_role,
                        status="ACTIVE",
                    )
                )
            elif normalize(membership.role) == "member" and desired_role != "MEMBER":
                membership.role = desired_role

        if faculty_role is not None:
            for account in faculty_accounts:
                role_assignment = await db.get(
                    AccountRole, (account.id, faculty_role.id)
                )
                if role_assignment is None:
                    db.add(
                        AccountRole(
                            account_id=account.id,
                            role_id=faculty_role.id,
                            institution_id=institution.id,
                        )
                    )
                elif role_assignment.institution_id is None:
                    role_assignment.institution_id = institution.id

        await db.flush()
        print("\nReady to link active accounts to this institution.")
        print("Existing memberships at other institutions and their status values")
        print("will be preserved. Existing generic MEMBER roles are refined only")
        print("when a known student/faculty/admin/industry role is detected.")
        print("All new memberships are created as ACTIVE.")
        confirmation = input("Apply these changes? Type LINK to confirm: ").strip()
        if confirmation != "LINK":
            await db.rollback()
            raise SystemExit("Cancelled. No database changes were committed.")

        backup_path = backup_database()
        try:
            await db.commit()
        except Exception:
            await db.rollback()
            raise

        print("\nCompleted successfully.")
        print(f"Institution: {institution.name}")
        print(f"Accounts linked: {len(accounts)}")
        print(f"Faculty accounts scoped to this institution: {len(faculty_accounts)}")
        print(f"SQLite backup: {backup_path}")


if __name__ == "__main__":
    asyncio.run(main())
