import sys
import asyncio
import sqlite3
from pathlib import Path
from datetime import datetime, timezone

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select, func
from app.core.database import AsyncSessionLocal, DATABASE_CONFIG, SQLITE_DATABASE
from app.models.academic import Account, FacultyProfile, StudentProfile
from app.models.institutions import Institution, InstitutionMembership
from app.models.mentorship import FacultyStudentMentorship


INSTITUTION_SLUG = "gsfc-kairos-demo"


def backup_database():
    source = Path(SQLITE_DATABASE)
    if not source.is_file():
        raise SystemExit(f"Database not found: {source}")

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    target = source.with_name(
        f"{source.stem}.before-mentee-assignment-{stamp}{source.suffix}"
    )

    with sqlite3.connect(source) as src, sqlite3.connect(target) as dst:
        src.backup(dst)

    return target


async def main():
    if DATABASE_CONFIG.drivername != "sqlite+aiosqlite":
        raise SystemExit("Safety check failed: SQLite database required.")

    async with AsyncSessionLocal() as db:

        institution = await db.scalar(
            select(Institution).where(
                Institution.slug == INSTITUTION_SLUG
            )
        )

        if not institution or institution.status.upper() != "ACTIVE":
            raise SystemExit("GSFCU demo institution missing or inactive.")

        # Discover active faculty profiles belonging to this institution.
        faculty_rows = (
            await db.execute(
                select(FacultyProfile, Account)
                .join(Account, Account.id == FacultyProfile.account_id)
                .join(
                    InstitutionMembership,
                    InstitutionMembership.account_id == Account.id,
                )
                .where(
                    InstitutionMembership.institution_id == institution.id,
                    func.upper(InstitutionMembership.status) == "ACTIVE",
                    func.upper(InstitutionMembership.role) == "FACULTY",
                    Account.is_active.is_(True),
                    func.lower(Account.account_status) == "active",
                )
                .order_by(func.lower(Account.email))
            )
        ).all()

        # Deduplicate faculty profiles by their profile ID.
        unique_faculty = {}
        for profile, account in faculty_rows:
            unique_faculty[profile.id] = (profile, account)

        faculty_rows = list(unique_faculty.values())

        if len(faculty_rows) != 2:
            print(f"\nExpected 2 active GSFCU faculty, found {len(faculty_rows)}.")
            for profile, account in faculty_rows:
                print(f"{profile.display_name}: {account.email}")
            raise SystemExit(
                "No changes made. Check faculty memberships and profiles."
            )

        # Discover active GSFCU students.
        students = list(
            (
                await db.scalars(
                    select(StudentProfile)
                    .join(Account, Account.id == StudentProfile.account_id)
                    .join(
                        InstitutionMembership,
                        InstitutionMembership.account_id == Account.id,
                    )
                    .where(
                        InstitutionMembership.institution_id == institution.id,
                        func.upper(InstitutionMembership.status) == "ACTIVE",
                        func.upper(InstitutionMembership.role) == "STUDENT",
                        Account.is_active.is_(True),
                        func.lower(Account.account_status) == "active",
                    )
                    .order_by(StudentProfile.id)
                )
            ).all()
        )

        # Remove duplicate student profiles defensively.
        students = list({s.student_id: s for s in students}.values())

        if not students:
            raise SystemExit(
                "No eligible active students found. No changes made."
            )

        faculty = [item[0] for item in faculty_rows]

        # Balanced deterministic round-robin assignment.
        assignments = {f.id: [] for f in faculty}

        for index, student in enumerate(students):
            assignments[faculty[index % 2].id].append(student)

        print("\n" + "=" * 55)
        print("GSFC UNIVERSITY | MENTOR ASSIGNMENT PREVIEW")
        print("=" * 55)
        print(f"Institution: {institution.name}")
        print(f"Total eligible students: {len(students)}")

        for profile, account in faculty_rows:
            group = assignments[profile.id]
            print(f"\nFaculty: {profile.display_name}")
            print(f"Email: {account.email}")
            print(f"Mentees: {len(group)}")

            for student in group:
                print(f"  Student #{student.student_id} | {student.enrollment_number}")

        student_ids = [s.student_id for s in students]

        existing = list(
            (
                await db.scalars(
                    select(FacultyStudentMentorship).where(
                        FacultyStudentMentorship.institution_id == institution.id,
                        FacultyStudentMentorship.student_id.in_(student_ids),
                        FacultyStudentMentorship.is_active.is_(True),
                        FacultyStudentMentorship.is_primary.is_(True),
                    )
                )
            ).all()
        )

        print(f"\nExisting active primary assignments to replace: {len(existing)}")
        print("Existing assignment records will be retained as inactive history.")

        confirm = input("\nType ASSIGN to commit these assignments: ").strip()

        if confirm != "ASSIGN":
            await db.rollback()
            raise SystemExit("Cancelled. Database unchanged.")

        backup = backup_database()
        now = datetime.now(timezone.utc).replace(tzinfo=None)

        try:
            # Preserve previous assignment history.
            for old in existing:
                old.is_active = False
                old.ended_at = now
                old.ends_on = now
                old.status = "inactive"

            # Create the new balanced assignments.
            for profile in faculty:
                for student in assignments[profile.id]:
                    db.add(
                        FacultyStudentMentorship(
                            institution_id=institution.id,
                            faculty_id=profile.id,
                            student_id=student.student_id,
                            is_primary=True,
                            is_active=True,
                            assigned_at=now,
                            starts_on=now,
                            status="active",
                            notes="Balanced initial GSFCU demo mentor allocation",
                        )
                    )

            await db.commit()

        except Exception:
            await db.rollback()
            print(f"Transaction failed. Backup retained at: {backup}")
            raise

        print("\n" + "=" * 55)
        print("SUCCESS: MENTEE ASSIGNMENTS COMPLETED")
        print("=" * 55)

        for profile, account in faculty_rows:
            print(
                f"{profile.display_name} ({account.email}): "
                f"{len(assignments[profile.id])} mentees"
            )

        print(f"\nTotal assigned: {len(students)}")
        print(f"Previous assignments archived: {len(existing)}")
        print(f"Database backup: {backup}")


if __name__ == "__main__":
    asyncio.run(main())
