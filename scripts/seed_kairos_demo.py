#!/usr/bin/env python3
"""
Seed a realistic, deterministic KAIROS demo instance.

Run from the repository root:
    .venv/bin/python backend/scripts/seed_kairos_demo.py

The script uses the configured local SQLite database, never drops tables, never
deletes existing records, and never changes the password of an existing account.
Synthetic account password (new accounts only): KairosDemo@2026!
"""
from __future__ import annotations
import uuid
import hashlib
import random
import sys
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = PROJECT_ROOT / "backend"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import Session
from sqlalchemy.engine import make_url

from app.core.database import DATABASE_URL
from app.core.security import hash_password
from app.models import (
    Account, AccountRole, AcademicYear, Cohort, Department, FacultyProfile,
    Institution, InstitutionMembership, InternshipApplication, InternshipOpportunity,
    InternshipPlacement, InternshipProvider, InternshipParticipation,
    InternshipWorkLog, InternshipWeeklyFeedback, IndustryMentorAssignment,
    GriffinEvaluation, GriffinEvaluationAttempt, GriffinResultSnapshot,
    ReportRequirement, ReportSubmission, ReportVersion, FinalEvaluationOutcome,
    School, Programme, Student, StudentProfile, StudentPortfolioEntry, StorageFile,
    FacultyStudentMentorship, Role,
)
from app.models.academic import StudentEnrollment
from app.models.base import Base


NAMESPACE = uuid.UUID("f3e68e1a-0c1d-4d20-b8d5-8f0b74b20261")
TARGET_EMAIL = "23sc06007@gsfcuniversity.ac.in"
DEMO_PASSWORD = "KairosDemo@2026!"
INSTITUTION_SLUG = "gsfc-kairos-demo"


def uid(key: str) -> str:
    return str(uuid.uuid5(NAMESPACE, key))


def seeded(session: Session, model, key: str, **values):
    """Insert a stable string-primary-key row once; leave existing rows intact."""
    obj = session.get(model, uid(key))
    if obj is None:
        obj = model(id=uid(key), **values)
        session.add(obj)
        session.flush()
    return obj


def account_for(session: Session, email: str, full_name: str, role: Role,
                institution_id: str | None, *, target: bool = False) -> Account:
    account = session.query(Account).filter(Account.email == email).one_or_none()
    if account is None:
        account = Account(
            id=uid(f"account:{email}"),
            email=email,
            password_hash=hash_password(DEMO_PASSWORD),
            full_name=full_name,
            display_name=full_name,
            account_status="active",
            is_active=True,
            is_verified=True,
            identity_verified=True,
        )
        session.add(account)
        session.flush()
    # Existing real accounts are deliberately not modified, including credentials.
    link = session.get(AccountRole, (account.id, role.id))
    if link is None:
        session.add(AccountRole(
            account_id=account.id, role_id=role.id, institution_id=institution_id
        ))
    return account


def membership(session: Session, institution_id: str, account_id: str, role: str):
    row = session.get(InstitutionMembership, (institution_id, account_id))
    if row is None:
        session.add(InstitutionMembership(
            institution_id=institution_id, account_id=account_id,
            role=role, status="ACTIVE",
        ))


def main() -> None:
    url = make_url(DATABASE_URL)
    if url.drivername != "sqlite+aiosqlite":
        raise RuntimeError(
            f"This demo seeder is for the KAIROS local SQLite database; got {url.drivername!r}."
        )
    sync_url = url.set(drivername="sqlite")
    engine = create_engine(sync_url, connect_args={"timeout": 30})
    required = {
        "accounts", "institutions", "student_profiles", "students",
        "internship_opportunities", "internship_participations",
        "internship_daily_logs", "griffin_evaluations",
    }
    missing = required - set(inspect(engine).get_table_names())
    if missing:
        raise RuntimeError(
            "Database schema is incomplete. Run the KAIROS migrations first. Missing: "
            + ", ".join(sorted(missing))
        )

    rng = random.Random(2306007)
    today = date.today()

    with Session(engine) as session, session.begin():
        # Academic and tenant foundation
        admin_role = session.query(Role).filter_by(name="INSTITUTION_ADMIN").one_or_none()
        if admin_role is None:
            admin_role = Role(id=str(uuid.uuid4()),name="INSTITUTION_ADMIN", code="INSTITUTION_ADMIN",
                              description="Demo institution administrator")
            session.add(admin_role)
            session.flush()
        faculty_role = session.query(Role).filter_by(name="FACULTY").one_or_none()
        if faculty_role is None:
            faculty_role = Role(id=str(uuid.uuid4()),name="FACULTY", code="FACULTY",
                                description="Faculty mentor")
            session.add(faculty_role)
            session.flush()
        student_role = session.query(Role).filter_by(name="STUDENT").one_or_none()
        if student_role is None:
            student_role = Role(id=str(uuid.uuid4()),name="STUDENT", code="STUDENT",
                                description="Student")
            session.add(student_role)
            session.flush()
        industry_role = session.query(Role).filter_by(name="INDUSTRY_MENTOR").one_or_none()
        if industry_role is None:
            industry_role = Role(id=str(uuid.uuid4()),name="INDUSTRY_MENTOR", code="INDUSTRY_MENTOR",
                                 description="Industry mentor")
            session.add(industry_role)
            session.flush()

        admin = account_for(
            session, "kairos.demo.admin@gsfcuniversity.ac.in",
            "KAIROS Demo Administrator", admin_role, None
        )
        institution = session.query(Institution).filter_by(
            slug=INSTITUTION_SLUG
        ).one_or_none()
        if institution is None:
            institution = Institution(
                id=uid("institution:gsfc"),
                name="GSFC University",
                slug=INSTITUTION_SLUG,
                status="ACTIVE",
                contact_email="placements@gsfcuniversity.ac.in",
                institution_type="UNIVERSITY",
                description="KAIROS realistic workflow demonstration tenant",
                address="Vadodara, Gujarat, India",
                country="India",
                state="Gujarat",
                city="Vadodara",
                created_by_account_id=admin.id,
            )
            session.add(institution)
            session.flush()
        membership(session, institution.id, admin.id, "INSTITUTION_ADMIN")

        school = session.query(School).filter_by(code="KAIROS-DEMO-SCI").one_or_none()
        if school is None:
            school = School(id=uid("school:science"), institution_id=institution.id,
                            code="KAIROS-DEMO-SCI", name="School of Science and Technology")
            session.add(school)
            session.flush()
        department = session.query(Department).filter_by(code="KAIROS-DEMO-CSE").one_or_none()
        if department is None:
            department = Department(id=uid("department:cse"), school_id=school.id,
                                    code="KAIROS-DEMO-CSE",
                                    name="Computer Science and Engineering")
            session.add(department)
            session.flush()
        programme = session.query(Programme).filter_by(code="KAIROS-DEMO-BTECH-CSE").one_or_none()
        if programme is None:
            programme = Programme(
                id=uid("programme:btech-cse"), department_id=department.id,
                code="KAIROS-DEMO-BTECH-CSE",
                name="B.Tech Computer Science and Engineering",
                degree_level="UNDERGRADUATE", duration_years=4,
            )
            session.add(programme)
            session.flush()

        academic_year = session.query(AcademicYear).filter_by(
            year_label="2026-27 KAIROS DEMO"
        ).one_or_none()
        if academic_year is None:
            academic_year = AcademicYear(
                id=uid("academic-year:2026-27"),
                institution_id=institution.id,
                year_label="2026-27 KAIROS DEMO",
                start_date=date(2026, 7, 1), end_date=date(2027, 6, 30),
                is_current=True,
            )
            session.add(academic_year)
            session.flush()

        cohorts = {}
        for semester in (3, 7):
            cohort = session.query(Cohort).filter_by(
                programme_id=programme.id, academic_year_id=academic_year.id,
                name=f"Semester {semester} - Demo",
            ).one_or_none()
            if cohort is None:
                cohort = Cohort(
                    id=uid(f"cohort:semester:{semester}"),
                    programme_id=programme.id, academic_year_id=academic_year.id,
                    name=f"Semester {semester} - Demo",
                    graduation_year=2028 if semester == 3 else 2027,
                    is_active=True,
                )
                session.add(cohort)
                session.flush()
            cohorts[semester] = cohort

        faculty_account = account_for(
            session, "faculty.demo@gsfcuniversity.ac.in",
            "Dr. Aarya Mehta", faculty_role, institution.id
        )
        faculty = session.query(FacultyProfile).filter_by(
            account_id=faculty_account.id
        ).one_or_none()
        if faculty is None:
            faculty = FacultyProfile(
                account_id=faculty_account.id, employee_number="KAIROS-FAC-001",
                employee_code="FAC-DEMO-001", display_name="Dr. Aarya Mehta",
                employment_status="active", department_id=department.id,
                designation="Assistant Professor and Faculty Mentor",
            )
            session.add(faculty)
            session.flush()
        membership(session, institution.id, faculty_account.id, "FACULTY")

        industry_account = account_for(
            session, "mentor.demo@kairos-industry.example",
            "Rohan Shah", industry_role, institution.id
        )
        membership(session, institution.id, industry_account.id, "INDUSTRY_MENTOR")

        # One student in semester 7; the other 29 are semester 3.
        students = []
        for index in range(1, 31):
            is_target = index == 1
            serial = 7 if is_target else (index if index < 7 else index + 1)
            email = TARGET_EMAIL if is_target else f"23sc06{serial:03d}@gsfcuniversity.ac.in"
            name = "Dhruv Verma" if is_target else (
                ["Aarav Patel", "Ananya Shah", "Ishita Desai", "Reyansh Joshi",
                 "Mira Trivedi", "Vivaan Mehta", "Kavya Rao", "Arjun Nair",
                 "Diya Kulkarni", "Aditya Shah", "Saanvi Patel", "Kabir Desai",
                 "Myra Joshi", "Rudra Mehta", "Aanya Rao", "Dev Trivedi",
                 "Kiara Nair", "Veer Kulkarni", "Avni Shah", "Neil Patel",
                 "Riya Desai", "Yash Joshi", "Tara Mehta", "Atharv Rao",
                 "Navya Nair", "Krish Kulkarni", "Sara Shah", "Om Patel",
                 "Aditi Desai"][index - 2]
            )
            semester = 7 if is_target else 3
            account = account_for(session, email, name, student_role, institution.id,
                                  target=is_target)
            membership(session, institution.id, account.id, "STUDENT")

            student = session.query(Student).filter_by(account_id=account.id).one_or_none()
            if student is None:
                student = Student(
                    account_id=account.id,
                    student_number=f"23SC06{serial:03d}",
                    legal_name=name,
                )
                session.add(student)
                session.flush()

            profile = session.query(StudentProfile).filter_by(
                student_id=student.id
            ).one_or_none()
            if profile is None:
                profile = StudentProfile(
                    student_id=student.id, account_id=account.id,
                    enrollment_number=f"GSFC-KAIROS-{index:03d}",
                    bio=(
                        "Computer science student focused on applied data science, "
                        "software engineering and industry problem-solving."
                    ),
                    linkedin_url=f"https://www.linkedin.com/in/kairos-demo-{index:03d}",
                    github_url=f"https://github.com/kairos-demo/student-{index:03d}",
                    portfolio_url=f"https://portfolio.example.edu/student-{index:03d}",
                    profile_visibility="public", is_profile_complete=True,
                    department_id=department.id, programme_id=programme.id,
                    cohort_id=cohorts[semester].id, current_semester=semester,
                    cgpa=Decimal("9.82") if is_target else Decimal(str(round(rng.uniform(7.1, 9.2), 2))),
                )
                session.add(profile)
                session.flush()
            else:
                profile.current_semester = semester
                profile.cohort_id = cohorts[semester].id
                profile.department_id = profile.department_id or department.id
                profile.programme_id = profile.programme_id or programme.id
                profile.bio = profile.bio or (
                    "Computer science student focused on applied data science, "
                    "software engineering and industry problem-solving."
                )
                profile.linkedin_url = profile.linkedin_url or (
                    f"https://www.linkedin.com/in/kairos-demo-{index:03d}"
                )
                profile.github_url = profile.github_url or (
                    f"https://github.com/kairos-demo/student-{index:03d}"
                )
                profile.portfolio_url = profile.portfolio_url or (
                    f"https://portfolio.example.edu/student-{index:03d}"
                )
                profile.profile_visibility = "public"
                profile.is_profile_complete = True
                if is_target:
                    profile.cgpa = Decimal("9.82")
                elif profile.cgpa is None:
                    profile.cgpa = Decimal(str(round(rng.uniform(7.1, 9.2), 2)))

            enrollment = session.query(StudentEnrollment).filter_by(
                student_id=student.id, cohort_id=cohorts[semester].id
            ).one_or_none()
            if enrollment is None:
                session.add(StudentEnrollment(
                    student_id=student.id, cohort_id=cohorts[semester].id,
                    academic_year_id=academic_year.id,
                    starts_on=date(2026, 7, 1), enrollment_status="active",
                ))

            mentorship = session.query(FacultyStudentMentorship).filter_by(
                institution_id=institution.id, student_id=student.id,
                faculty_id=faculty.id, is_active=True,
            ).one_or_none()
            if mentorship is None:
                session.add(FacultyStudentMentorship(
                    institution_id=institution.id, student_id=student.id,
                    faculty_id=faculty.id, is_primary=True, is_active=True,
                    starts_on=date(2026, 7, 1),
                    status="active", assigned_by_account_id=admin.id,
                    notes="Deterministic KAIROS demo mentorship assignment",
                ))

            # Portfolio records create meaningful profile completeness and skill sections.
            portfolio_items = [
                ("skill", "Python and Data Analysis", "Advanced Python, pandas, NumPy and exploratory analysis.", "Advanced"),
                ("skill", "SQL and Database Design", "Relational modelling, query optimisation and reporting.", "Advanced"),
                ("project", "Applied Analytics Dashboard", "Built a dashboard with data cleaning, KPI tracking and visual reporting.", None),
                ("certification", "Foundations of Cloud and Software Engineering", "Demonstration certification record for the student portfolio.", None),
            ]
            for item_no, (kind, title, description, proficiency) in enumerate(portfolio_items, 1):
                entry_id = uid(f"portfolio:{index}:{item_no}")
                if session.get(StudentPortfolioEntry, entry_id) is None:
                    session.add(StudentPortfolioEntry(
                        id=entry_id, student_profile_id=profile.id,
                        kind=kind, title=title, description=description,
                        organization="KAIROS Demo Portfolio",
                        proficiency=proficiency,
                        start_date=today - timedelta(days=180),
                        end_date=today - timedelta(days=30) if kind != "skill" else None,
                        issued_date=today - timedelta(days=45) if kind == "certification" else None,
                    ))
            students.append((index, account, student, profile, semester, is_target))

        # A diverse catalogue of 100 real-world-style opportunities.
        companies = [
            ("Aster Digital Labs", "Software Development"),
            ("BlueOrbit Analytics", "Data Analytics"),
            ("Nexora Systems", "Information Technology"),
            ("Crestview AI", "Artificial Intelligence"),
            ("Vertex Fintech", "Financial Technology"),
            ("GreenGrid Energy", "Clean Energy"),
            ("Prism HealthTech", "Healthcare Technology"),
            ("CloudHarbor Technologies", "Cloud Computing"),
            ("PixelForge Studio", "Product Design"),
            ("Northstar Cyber", "Cybersecurity"),
            ("InnoRail Mobility", "Mobility Technology"),
            ("QuantLeaf Research", "Research"),
            ("Meridian Consulting", "Consulting"),
            ("Saffron Robotics", "Robotics"),
            ("DataSpring Solutions", "Data Engineering"),
            ("CivicStack", "GovTech"),
            ("AeroMetric", "Engineering"),
            ("FinSight Labs", "Business Analytics"),
            ("BrightPath EdTech", "Education Technology"),
            ("TerraNova Digital", "Digital Transformation"),
        ]
        providers = []
        for i, (company, sector) in enumerate(companies, 1):
            provider = session.query(InternshipProvider).filter_by(
                company_name=company, institution_id=institution.id
            ).one_or_none()
            if provider is None:
                provider = InternshipProvider(
                    id=uid(f"provider:{i}"), institution_id=institution.id,
                    company_name=company,
                    website=f"https://{company.lower().replace(' ', '')}.example",
                    industry_sector=sector,
                    contact_person_name=f"{['Neha','Rahul','Aditi','Karan'][i % 4]} Sharma",
                    contact_email=f"careers{i:02d}@{company.lower().replace(' ', '')}.example",
                )
                session.add(provider)
                session.flush()
            providers.append(provider)

        skill_sets = [
            ["Python", "SQL", "Pandas"], ["React", "TypeScript", "REST APIs"],
            ["Machine Learning", "Python", "Scikit-learn"],
            ["Power BI", "Excel", "Data Visualisation"],
            ["Java", "Spring Boot", "MySQL"], ["AWS", "Docker", "Linux"],
            ["Figma", "UI/UX", "Prototyping"], ["Cybersecurity", "Networking", "Python"],
            ["Computer Vision", "OpenCV", "Deep Learning"],
            ["Data Engineering", "ETL", "PostgreSQL"],
        ]
        titles = [
            "Data Analytics Intern", "Frontend Engineering Intern",
            "Machine Learning Intern", "Business Intelligence Intern",
            "Backend Developer Intern", "Cloud Engineering Intern",
            "Product Design Intern", "Cybersecurity Analyst Intern",
            "AI Research Intern", "Data Engineering Intern",
        ]
        opportunities = []
        for i in range(1, 101):
            existing = session.get(InternshipOpportunity, uid(f"opportunity:{i}"))
            if existing is None:
                provider = providers[(i - 1) % len(providers)]
                title = titles[(i - 1) % len(titles)]
                skills = skill_sets[(i - 1) % len(skill_sets)]
                opp = InternshipOpportunity(
                    id=uid(f"opportunity:{i}"),
                    institution_id=institution.id,
                    provider_id=provider.id,
                    title=title,
                    description=(
                        f"Work with {provider.company_name} on scoped {title.lower()} "
                        "deliverables, collaborate with a mentor, maintain engineering "
                        "documentation and present measurable outcomes."
                    ),
                    summary=f"{provider.industry_sector} internship with mentored project work.",
                    location=["Vadodara", "Ahmedabad", "Pune", "Bengaluru", "Remote"][i % 5],
                    stipend_amount=Decimal(str([8000, 10000, 12000, 15000, 18000, 20000][i % 6])),
                    application_deadline=today + timedelta(days=15 + (i % 60)),
                    starts_on=today - timedelta(days=21),
                    ends_on=today + timedelta(days=40),
                    is_active=True, lifecycle_status="PUBLISHED",
                    opportunity_type="INTERNSHIP", employment_type="INTERNSHIP",
                    work_mode=["REMOTE", "HYBRID", "ONSITE"][i % 3],
                    department="Computer Science",
                    compensation_min=Decimal("8000"),
                    compensation_max=Decimal("20000"),
                    compensation_currency="INR",
                    compensation_period="MONTH",
                    compensation_visible=True,
                    openings=2 + (i % 4),
                    required_skills=skills,
                    preferred_skills=skills[:2],
                    education_requirements="B.Tech / B.E. in Computer Science or related discipline",
                    public_application_url=f"https://careers.example/opportunities/{i:03d}",
                    created_by_account_id=admin.id,
                )
                session.add(opp)
                session.flush()
            opportunities.append(existing or opp)

        requirement = session.query(ReportRequirement).filter_by(
            institution_id=institution.id, title="Internship Final Evaluation Report"
        ).one_or_none()
        if requirement is None:
            requirement = ReportRequirement(
                id=uid("report-requirement:final"),
                institution_id=institution.id,
                title="Internship Final Evaluation Report",
                description="Final report covering objectives, deliverables, evidence and reflection.",
                due_date=today + timedelta(days=30),
                is_required=True, is_active=True,
                created_by_account_id=admin.id,
            )
            session.add(requirement)
            session.flush()

        completed_count = 0
        log_count = 0
        for index, account, student, profile, semester, is_target in students:
            # Exactly seven completed placements: the target plus six semester-3 students.
            completed = index <= 7
            if completed:
                completed_count += 1
                start_date, end_date = today - timedelta(days=75), today - timedelta(days=16)
            else:
                start_date, end_date = today - timedelta(days=21), today + timedelta(days=40)

            opportunity = opportunities[index - 1]
            app_id = uid(f"application:{index}")
            application = session.get(InternshipApplication, app_id)
            if application is None:
                application = InternshipApplication(
                    id=app_id, opportunity_id=opportunity.id,
                    student_id=profile.id, status="ACCEPTED",
                    recruitment_stage="ACCEPTED",
                    applied_at=datetime.combine(start_date - timedelta(days=14), datetime.min.time()),
                )
                session.add(application)
                session.flush()

            placement_id = uid(f"placement:{index}")
            placement = session.get(InternshipPlacement, placement_id)
            if placement is None:
                placement = InternshipPlacement(
                    id=placement_id, application_id=application.id,
                    student_id=profile.id, faculty_supervisor_id=faculty.id,
                    institution_id=institution.id,
                    industry_mentor_account_id=industry_account.id,
                    start_date=start_date, end_date=end_date,
                    status="COMPLETED" if completed else "ACTIVE",
                )
                session.add(placement)
                session.flush()

            participation = session.query(InternshipParticipation).filter_by(
                application_id=application.id
            ).one_or_none()
            if participation is None:
                participation = InternshipParticipation(
                    institution_id=institution.id, application_id=application.id,
                    placement_id=placement.id, student_id=profile.id,
                    provider_id=opportunity.provider_id, title=opportunity.title,
                    starts_on=start_date, ends_on=end_date,
                    status="completed" if completed else "active",
                )
                session.add(participation)
                session.flush()

            assignment = session.query(IndustryMentorAssignment).filter_by(
                participation_id=participation.id, mentor_account_id=industry_account.id
            ).one_or_none()
            if assignment is None:
                session.add(IndustryMentorAssignment(
                    institution_id=institution.id, participation_id=participation.id,
                    mentor_account_id=industry_account.id, is_active=not completed,
                    assigned_at=datetime.combine(start_date, datetime.min.time()),
                    ended_at=datetime.combine(end_date, datetime.min.time()) if completed else None,
                ))

            # Fourteen consecutive daily entries per student.
            log_end = end_date if completed else today
            for day_no in range(14):
                work_day = log_end - timedelta(days=13 - day_no)
                log_id = uid(f"daily-log:{index}:{work_day.isoformat()}")
                if session.get(InternshipWorkLog, log_id) is None:
                    session.add(InternshipWorkLog(
                        id=log_id, placement_id=placement.id,
                        participation_id=participation.id,
                        log_date=work_day, institution_id=institution.id,
                        student_id=profile.id, work_date=work_day,
                        summary=[
                            "Analysed requirements and prepared implementation plan",
                            "Built and tested a project component",
                            "Reviewed data quality and resolved edge cases",
                            "Documented findings and shared mentor update",
                            "Improved workflow and validated output",
                        ][day_no % 5],
                        tasks_completed=(
                            "Completed assigned sprint tasks, updated the project board, "
                            "reviewed implementation quality and recorded evidence."
                        ),
                        skills_used=", ".join(opportunity.required_skills or []),
                        challenges="Prioritising edge cases and validating assumptions.",
                        learning_outcomes="Improved technical execution, communication and documentation.",
                        next_steps="Continue implementation and review progress with the mentor.",
                        status="REVIEWED" if (completed or is_target) else "SUBMITTED",
                    ))
                    log_count += 1

            for week in (1, 2):
                feedback = session.query(InternshipWeeklyFeedback).filter_by(
                    participation_id=participation.id, week_number=week,
                    reviewer_type="faculty_mentor",
                ).one_or_none()
                if feedback is None:
                    rating = Decimal("4.95") if is_target else Decimal(str(round(rng.uniform(3.5, 4.7), 2)))
                    session.add(InternshipWeeklyFeedback(
                        institution_id=institution.id, participation_id=participation.id,
                        week_number=week,
                        week_start=start_date + timedelta(days=(week - 1) * 7),
                        reviewer_type="faculty_mentor", reviewer_account_id=faculty_account.id,
                        mentor_account_id=industry_account.id,
                        overall_rating=rating, attendance_rating=5 if is_target else rng.randint(4, 5),
                        technical_rating=5 if is_target else rng.randint(3, 5),
                        communication_rating=5 if is_target else rng.randint(3, 5),
                        strengths="Consistent delivery, thoughtful problem solving and clear updates.",
                        improvement_areas="Continue strengthening estimation and technical depth.",
                        feedback_text="Strong progress against the weekly learning objectives.",
                        status="submitted",
                        submitted_at=datetime.combine(today, datetime.min.time()),
                    ))

            # Portfolio-linked report evidence and Griffin evaluation snapshots.
            submission_id = uid(f"report-submission:{index}")
            submission = session.get(ReportSubmission, submission_id)
            if submission is None:
                submission = ReportSubmission(
                    id=submission_id, placement_id=placement.id,
                    requirement_id=requirement.id,
                    title=f"Internship Final Report - {account.full_name}",
                    latest_version_number=1, status="APPROVED",
                    review_feedback="Evidence is complete and learning outcomes are clearly demonstrated.",
                    reviewed_by_account_id=faculty_account.id,
                    reviewed_at=datetime.combine(today, datetime.min.time()),
                )
                session.add(submission)
                session.flush()

            file_id = uid(f"report-file:{index}")
            storage = session.get(StorageFile, file_id)
            if storage is None:
                report_text = (
                    f"Demo internship report for {account.full_name}. "
                    f"Opportunity: {opportunity.title}. "
                    "Includes objectives, methodology, deliverables, evidence and reflection."
                )
                storage = StorageFile(
                    id=file_id, original_name=f"internship-report-{index:02d}.txt",
                    file_path=f"demo://reports/internship-report-{index:02d}.txt",
                    file_size_bytes=len(report_text.encode("utf-8")),
                    mime_type="text/plain",
                    sha256_hash=hashlib.sha256(report_text.encode("utf-8")).hexdigest(),
                    uploaded_by_account_id=account.id,
                )
                session.add(storage)
                session.flush()

            version_id = uid(f"report-version:{index}")
            if session.get(ReportVersion, version_id) is None:
                session.add(ReportVersion(
                    id=version_id, submission_id=submission.id,
                    version_number=1, file_id=storage.id,
                    submission_notes="Final report submitted with project evidence and reflection.",
                    submitted_at=datetime.combine(today, datetime.min.time()),
                ))
                session.flush()

            score = Decimal("98.70") if is_target else Decimal(str(round(rng.uniform(72.0, 91.5), 2)))
            griffin_id = uid(f"griffin-evaluation:{index}")
            evaluation = session.get(GriffinEvaluation, griffin_id)
            if evaluation is None:
                evaluation = GriffinEvaluation(
                    id=griffin_id, report_version_id=version_id,
                    griffin_project_id=f"DEMO-PROJECT-{index:03d}",
                    griffin_report_id=f"DEMO-REPORT-{index:03d}",
                    griffin_job_id=f"DEMO-JOB-{index:03d}",
                    current_status="COMPLETED",
                )
                session.add(evaluation)
                session.flush()

            attempt_id = uid(f"griffin-attempt:{index}")
            if session.get(GriffinEvaluationAttempt, attempt_id) is None:
                session.add(GriffinEvaluationAttempt(
                    id=attempt_id, griffin_evaluation_id=evaluation.id,
                    attempt_number=1,
                    request_payload={"source": "DEMO_SEED", "report_version_id": version_id},
                    response_payload={
                        "overall_alignment": float(score),
                        "technical_depth": float(score - Decimal("0.8")),
                        "evidence_quality": float(score - Decimal("0.4")),
                        "communication": float(score - Decimal("1.1")),
                        "status": "COMPLETED",
                        "is_synthetic": True,
                    },
                    execution_status="SUCCESS",
                    started_at=datetime.combine(today, datetime.min.time()),
                    completed_at=datetime.combine(today, datetime.min.time()),
                ))

            snapshot = session.query(GriffinResultSnapshot).filter_by(
                griffin_evaluation_id=evaluation.id
            ).one_or_none()
            if snapshot is None:
                session.add(GriffinResultSnapshot(
                    id=uid(f"griffin-snapshot:{index}"),
                    griffin_evaluation_id=evaluation.id,
                    alignment_score=score,
                    topic_match_count=12 if is_target else rng.randint(7, 11),
                    extracted_evidence_summary={
                        "skills": opportunity.required_skills,
                        "deliverables": ["Implementation", "Testing", "Documentation"],
                        "learning_outcomes": ["Technical execution", "Problem solving", "Communication"],
                        "synthetic_demo_data": True,
                    },
                    raw_griffin_result={
                        "overall_score": float(score),
                        "rubric": {
                            "technical_competency": float(score - Decimal("0.5")),
                            "problem_solving": float(score - Decimal("0.2")),
                            "evidence": float(score),
                            "communication": float(score - Decimal("1.0")),
                        },
                        "synthetic_demo_data": True,
                    },
                ))

            outcome = session.query(FinalEvaluationOutcome).filter_by(
                report_submission_id=submission.id
            ).one_or_none()
            if outcome is None:
                grade = "A+" if is_target else ("A" if score >= 85 else "B+")
                session.add(FinalEvaluationOutcome(
                    id=uid(f"final-outcome:{index}"),
                    report_submission_id=submission.id,
                    final_grade=grade, total_score=score,
                    is_approved=True, signed_off_by_faculty_id=faculty.id,
                ))

        session.flush()

        print("\nKAIROS demo seed completed")
        print(f"Institution: {institution.name} ({institution.id})")
        print(f"Students: {len(students)} (semester 7: 1, semester 3: 29)")
        print(f"Opportunities: {len(opportunities)}")
        print(f"Completed internships: {completed_count}")
        print(f"Ongoing internships: {len(students) - completed_count}")
        print(f"Daily logs inserted this run: {log_count}")
        print(f"Target student: {TARGET_EMAIL}")
        print(f"Password for newly-created synthetic accounts: {DEMO_PASSWORD}")
        print("Existing accounts and unrelated records were not deleted or reset.")
        print("All Griffin evaluations are explicitly marked as synthetic demo data.")

    engine.dispose()


if __name__ == "__main__":
    main()
