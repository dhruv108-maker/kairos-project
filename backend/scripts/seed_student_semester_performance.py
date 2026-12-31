"""Seed seven semesters of clearly synthetic student performance into SQLite.

Run from backend/:
  python scripts/seed_student_semester_performance.py --database-url sqlite:///./kairos.db

The seeder is idempotent: existing semester rows are preserved. All generated
values are synthetic demo data and must never be represented as official grades.
"""
from __future__ import annotations

import argparse
import hashlib
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import create_engine, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.models import (
    Account, Department, Institution, School, Student, StudentProfile, StudentSemesterPerformance,
)

DEMO_NAMESPACE = NAMESPACE_URL
DEMO_PREFIX = "kairos-synthetic-semester-performance-v1"


def stable_number(student_id: int, semester: int, modulus: int) -> int:
    raw = f"{DEMO_PREFIX}:{student_id}:{semester}".encode("utf-8")
    return int(hashlib.sha256(raw).hexdigest()[:12], 16) % modulus


def demo_values(student_id: int, semester: int) -> tuple[float, float, float, int]:
    base = 7.05 + stable_number(student_id, 0, 90) / 100.0
    progression = (semester - 1) * 0.075
    variation = (stable_number(student_id, semester, 61) - 30) / 100.0
    sgpa = round(min(9.65, max(5.8, base + progression + variation)), 2)
    attendance = round(min(98.0, max(72.0, 79.0 + stable_number(student_id, semester, 1900) / 100.0)), 1)
    credits = float(18 + stable_number(student_id, semester, 7))
    backlogs = 1 if semester <= 2 and stable_number(student_id, semester, 9) == 0 else 0
    return sgpa, credits, attendance, backlogs


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed seven synthetic semesters into a SQLite Kairos database.")
    parser.add_argument("--database-url", required=True, help="SQLite SQLAlchemy URL, e.g. sqlite:///./kairos.db")
    parser.add_argument("--institution-id", help="Optional institution ID; defaults to every institution with students.")
    parser.add_argument("--email", help="Seed only the student account with this exact email address.")
    args = parser.parse_args()

    url = make_url(args.database_url)
    if url.get_backend_name() != "sqlite":
        raise SystemExit("Safety stop: this script writes only to SQLite databases.")
    if not url.database or url.database == ":memory:":
        raise SystemExit("Use a persistent SQLite file path, not an in-memory database.")

    engine = create_engine(url, connect_args={"check_same_thread": False})
    inserted = 0
    skipped = 0
    student_count = 0
    try:
        with Session(engine) as session, session.begin():
            institutions = session.scalars(
                select(Institution).where(Institution.id == args.institution_id)
                if args.institution_id else select(Institution).order_by(Institution.id)
            ).all()
            if not institutions:
                raise SystemExit("No matching institution exists in this SQLite database.")

            for institution in institutions:
                students_query = (
                    select(Student.id, StudentProfile.current_semester)
                    .join(StudentProfile, StudentProfile.student_id == Student.id)
                    .join(Account, Account.id == Student.account_id)
                    .join(Department, Department.id == StudentProfile.department_id)
                    .join(School, School.id == Department.school_id)
                    .where(School.institution_id == institution.id)
                    .order_by(Student.id)
                )
                if args.email:
                    students_query = students_query.where(Account.email == args.email.strip().lower())
                students = session.execute(students_query).all()
                if args.email and not students:
                    continue
                for student_id, current_semester in students:
                    student_count += 1
                    first_semester = max(1, int(current_semester or 1) - 6)
                    for semester in range(first_semester, int(current_semester or 1) + 1):
                        existing = session.scalar(select(StudentSemesterPerformance.id).where(
                            StudentSemesterPerformance.institution_id == institution.id,
                            StudentSemesterPerformance.student_id == student_id,
                            StudentSemesterPerformance.semester_number == semester,
                        ))
                        if existing:
                            skipped += 1
                            continue
                        sgpa, credits, attendance, backlogs = demo_values(int(student_id), semester)
                        record_id = str(uuid5(
                            DEMO_NAMESPACE,
                            f"{DEMO_PREFIX}:{institution.id}:{student_id}:{semester}",
                        ))
                        session.add(StudentSemesterPerformance(
                            id=record_id,
                            institution_id=institution.id,
                            student_id=student_id,
                            semester_number=semester,
                            sgpa=sgpa,
                            credits_earned=credits,
                            attendance_pct=attendance,
                            backlog_count=backlogs,
                            recorded_at=datetime.now(timezone.utc).replace(tzinfo=None),
                        ))
                        inserted += 1
            if args.email and student_count == 0:
                raise SystemExit("No student account with a student profile was found for " + args.email + ".")
    finally:
        engine.dispose()

    print("Synthetic semester performance seed completed.")
    print(f"Students processed: {student_count}")
    print(f"Semester rows inserted: {inserted}")
    print(f"Existing rows preserved: {skipped}")
    print("Target email: " + (args.email or "all students"))
    print("Scope: up to the latest seven enrolled semesters; SQLite only; synthetic demo values.")


if __name__ == "__main__":
    main()
