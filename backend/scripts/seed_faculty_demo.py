"""Create an active, verified faculty demo identity in the local SQLite database.

Run from backend/:
    PYTHONPATH=. ../.venv/bin/python scripts/seed_faculty_demo.py

The script uses an existing active institution/school/department. It never
creates fake academic structures, overwrites an existing account, or prints
the password. The password is entered interactively and stored as a hash.
"""
import asyncio
import getpass
from uuid import uuid4

from sqlalchemy import func, select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.academic import (
    Account,
    AccountRole,
    Department,
    FacultyProfile,
    Role,
    School,
)
from app.models.institutions import Institution

DEFAULT_EMAIL = "faculty.demo@kairos.local"
DEFAULT_NAME = "Faculty Demo"
DEFAULT_EMPLOYEE_CODE = "FAC-DEMO-001"
DEFAULT_DESIGNATION = "Faculty Demo Tester"


async def main() -> None:
    print("Kairos faculty demo account setup")
    email = (input(f"Email [{DEFAULT_EMAIL}]: ").strip() or DEFAULT_EMAIL).lower()
    full_name = input(f"Full name [{DEFAULT_NAME}]: ").strip() or DEFAULT_NAME
    employee_code = input(
        f"Employee code [{DEFAULT_EMPLOYEE_CODE}]: "
    ).strip() or DEFAULT_EMPLOYEE_CODE
    designation = input(
        f"Designation [{DEFAULT_DESIGNATION}]: "
    ).strip() or DEFAULT_DESIGNATION
    password = getpass.getpass("Set a password (12+ characters): ")
    if len(password) < 12:
        raise SystemExit("Password must be at least 12 characters.")
    confirmation = getpass.getpass("Confirm password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")

    async with AsyncSessionLocal() as db:
        department_rows = (
            await db.execute(
                select(Department, School, Institution)
                .join(School, School.id == Department.school_id)
                .join(Institution, Institution.id == School.institution_id)
                .where(
                    Department.is_active.is_(True),
                    func.upper(Department.status) == "ACTIVE",
                    School.is_active.is_(True),
                    func.upper(School.status) == "ACTIVE",
                    func.upper(Institution.status) == "ACTIVE",
                )
                .order_by(Institution.name, School.name, Department.name)
            )
        ).all()

        if not department_rows:
            raise SystemExit(
                "No active institution/school/department combination exists. "
                "Activate the intended academic structure before seeding faculty."
            )

        print("\nChoose the faculty department:")
        for index, (department, school, institution) in enumerate(department_rows, 1):
            print(
                f"{index}. {institution.name} / {school.name} / "
                f"{department.name}"
            )
        choice = input(f"Selection [1]: ").strip() or "1"
        try:
            department, school, institution = department_rows[int(choice) - 1]
        except (ValueError, IndexError):
            raise SystemExit("Invalid department selection.") from None

        existing = await db.scalar(
            select(Account).where(func.lower(func.trim(Account.email)) == email)
        )
        if existing is not None:
            raise SystemExit(
                f"Account {email} already exists. No changes were made. "
                "Use a different email or manage the existing account explicitly."
            )

        employee_exists = await db.scalar(
            select(FacultyProfile.id).where(
                (FacultyProfile.employee_number == employee_code)
                | (FacultyProfile.employee_code == employee_code)
            )
        )
        if employee_exists is not None:
            raise SystemExit(
                f"Employee code {employee_code} is already assigned. No changes were made."
            )

        account = Account(
            id=str(uuid4()),
            email=email,
            password_hash=hash_password(password),
            full_name=full_name,
            display_name=full_name,
            account_status="active",
            is_active=True,
            is_verified=True,
            identity_verified=False,
        )
        db.add(account)
        await db.flush()

        profile = FacultyProfile(
            account_id=account.id,
            employee_number=employee_code,
            employee_code=employee_code,
            display_name=full_name,
            employment_status="active",
            department_id=department.id,
            designation=designation,
        )
        db.add(profile)

        role = await db.scalar(select(Role).where(Role.name == "FACULTY"))
        if role is None:
            role_values = {
                "name": "FACULTY",
                "description": "Kairos faculty role",
            }
            if db.get_bind().dialect.name == "sqlite":
                role_values["id"] = str(uuid4())
            role = Role(**role_values)
            db.add(role)
            await db.flush()

        db.add(
            AccountRole(
                account_id=account.id,
                role_id=role.id,
                institution_id=institution.id,
            )
        )
        await db.commit()

        print("\nFaculty demo account created successfully.")
        print(f"Email: {email}")
        print(f"Name: {full_name}")
        print(f"Employee code: {employee_code}")
        print(f"Institution: {institution.name}")
        print(f"School: {school.name}")
        print(f"Department: {department.name}")
        print("Role: FACULTY")
        print("Account: active and email-verified")
        print("Password: set securely (not displayed)")
        print("Identity verification: not asserted")


if __name__ == "__main__":
    asyncio.run(main())
