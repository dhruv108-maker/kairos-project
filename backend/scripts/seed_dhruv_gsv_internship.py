"""Idempotently seed Dhruv's verified GSV internship into the local Kairos demo DB.

Run from backend/: ../.venv/bin/python scripts/seed_dhruv_gsv_internship.py
The script only touches the matching student's GSV internship records. It does
not delete data, create a fake recruitment event, or invent mentor approvals.
"""
import asyncio
from datetime import date
from uuid import uuid4

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models.academic import Account, StudentProfile
from app.models.internship import (
    InternshipApplication,
    InternshipOpportunity,
    InternshipPlacement,
    InternshipProvider,
    InternshipWorkLog,
)

STUDENT_EMAIL = "23sc06007@gsfcuniversity.ac.in"
PROVIDER_NAME = "Gati Shakti Vishwavidyalaya"
PROJECT_TITLE = (
    "Multi-Modal and Multi-Objective Optimization of the Convoy Movement "
    "Problem Using Hybrid Ant Colony Optimization"
)
START = date(2025, 12, 2)
END = date(2026, 1, 2)

# Entries transcribed from the submitted GSV internship report logbook.
LOGS = [
    ("2025-12-02", "Internship orientation and project discussion", "Met Dr. Vipul Kumar Mishra at Gati Shakti Vishwavidyalaya and discussed ongoing project options and research directions."),
    ("2025-12-03", "Research topic finalized", "Discussed and finalized the research direction on Swarm Intelligence and the Convoy Movement Problem (CMP)."),
    ("2025-12-04", "Literature review: convoy movement", "Studied the research material provided for the Convoy Movement Problem, including the paper on hybridised ant colony optimisation for CMP."),
    ("2025-12-05", "Literature review: swarm intelligence", "Continued the literature study on Swarm Intelligence and its relevance to constrained convoy routing."),
    ("2025-12-08", "Literature analysis and problem definition", "Presented the literature analysis and reviewed Swarm Intelligence models. Defined the task of constructing a multi-modal graph for CMP with multiple objective constraints."),
    ("2025-12-09", "Multi-graph network formulation", "Designed the CMP network as a directed multi-graph. Represented road, rail and air as distinct parallel edges between locations where multiple modes are available."),
    ("2025-12-10", "Transportation edge attributes", "Added mode-specific travel time, transportation cost and CO2-emission attributes to graph edges to support heterogeneous route decisions."),
    ("2025-12-11", "Ant Colony Optimization study", "Studied pheromone-based learning, probabilistic state transitions, heuristic visibility and evaporation, and their application to constrained routing."),
    ("2025-12-12", "Hybrid ACO literature comparison", "Reviewed Hybrid Ant Colony Optimization for convoy routing and compared it with Genetic Algorithms and Particle Swarm Optimization for constrained multi-objective problems."),
    ("2025-12-15", "Multi-objective function design", "Designed a weighted objective combining travel time, operational cost and CO2 emissions, and examined trade-offs between the objectives."),
    ("2025-12-16", "CMP operational constraints", "Formalized hard feasibility constraints: maximum total travel time, prevention of node revisits, and a maximum number of air-mode usages."),
    ("2025-12-17", "GIS data exploration and baseline ACO", "Attempted integration of Gujarat state GIS data using cities as nodes and routes as arcs. Tested a simple Ant Colony Optimization baseline."),
    ("2025-12-18", "Core HACO optimization milestone", "Integrated the multi-objective function and operational constraints into the HACO framework and validated feasible routes optimizing time, cost and emissions."),
    ("2025-12-19", "Python implementation and performance testing", "Implemented and tested the constrained HACO model using Python, pandas, NumPy, Matplotlib and NetworkX. Tuned maximum travel time using brute force, adjusted air pheromone influence, and documented performance. The report records an approximate 4.99-second run for a network of 55 nodes, 900 arcs and 20 ants."),
    ("2025-12-22", "Research milestone presentation", "Presented the internship milestone to Dr. Vipul Kumar Mishra, received corrections and discussed integration of real Gujarat GIS data."),
    ("2025-12-23", "Survey of India dataset research", "Explored the Survey of India website for an authentic Gujarat GIS road-network dataset."),
    ("2025-12-24", "GIS data access registration", "Continued Survey of India dataset exploration and registered for authenticated access to the GIS data."),
    ("2025-12-26", "GIS data access follow-up", "Followed up on Survey of India authenticated access; the report notes that HOD verification was required."),
    ("2025-12-29", "Internship report documentation", "Structured and documented the research report and presentation."),
    ("2025-12-30", "Report review with industry mentor", "Presented the internship report to Dr. Vipul Kumar Mishra and recorded suggestions and remarks for revision."),
    ("2026-01-01", "Report and presentation revisions", "Corrected and modified the internship report and presentation based on the mentor's remarks."),
    ("2026-01-02", "Final internship report presentation", "Presented the updated internship report and presentation to Dr. Vipul Kumar Mishra."),
]


async def main() -> None:
    async with AsyncSessionLocal() as db:
        account = await db.scalar(
            select(Account).where(Account.email.ilike(STUDENT_EMAIL))
        )
        if account is None:
            raise SystemExit(f"Student account not found: {STUDENT_EMAIL}")

        student = await db.scalar(
            select(StudentProfile).where(StudentProfile.account_id == account.id)
        )
        if student is None:
            raise SystemExit(
                "StudentProfile not found for the account. Create/repair the "
                "student profile first; no internship rows were inserted."
            )

        provider = await db.scalar(
            select(InternshipProvider).where(
                InternshipProvider.company_name == PROVIDER_NAME
            )
        )
        if provider is None:
            provider = InternshipProvider(
                id=str(uuid4()),
                company_name=PROVIDER_NAME,
                industry_sector="Higher Education and Transportation Research",
                website="https://www.gsv.ac.in/",
            )
            db.add(provider)
            await db.flush()

        opportunity = await db.scalar(
            select(InternshipOpportunity).where(
                InternshipOpportunity.provider_id == provider.id,
                InternshipOpportunity.title == PROJECT_TITLE,
            )
        )
        if opportunity is None:
            opportunity = InternshipOpportunity(
                id=str(uuid4()),
                provider_id=provider.id,
                title=PROJECT_TITLE,
                description=(
                    "Research internship at Gati Shakti Vishwavidyalaya on "
                    "multi-modal, multi-objective Convoy Movement Problem "
                    "optimization using a constraint-aware Hybrid Ant Colony "
                    "Optimization framework. Objectives: travel time, "
                    "operational cost and CO2 emissions. Modes modelled: road, "
                    "rail and air."
                ),
                location="Gati Shakti Vishwavidyalaya, Lalbaug, Vadodara, Gujarat, India",
                stipend_amount=0,
                application_deadline=END,
                starts_on=START,
                ends_on=END,
                is_active=False,
                lifecycle_status="CLOSED",
                opportunity_type="INTERNSHIP",
                employment_type="INTERNSHIP",
                work_mode="ONSITE",
                department="Research / Computer Science and Engineering",
                required_skills=["Python", "Graph Theory", "Optimization", "Ant Colony Optimization", "Data Analysis", "NetworkX"],
            )
            db.add(opportunity)
            await db.flush()

        application = await db.scalar(
            select(InternshipApplication).where(
                InternshipApplication.opportunity_id == opportunity.id,
                InternshipApplication.student_id == student.id,
            )
        )
        if application is None:
            application = InternshipApplication(
                id=str(uuid4()),
                opportunity_id=opportunity.id,
                student_id=student.id,
                status="ACCEPTED",
                recruitment_stage="ACCEPTED",
            )
            db.add(application)
            await db.flush()
        else:
            # This is a completed, report-documented internship, not a pending application.
            application.status = "ACCEPTED"
            application.recruitment_stage = "ACCEPTED"

        placement = await db.scalar(
            select(InternshipPlacement).where(
                InternshipPlacement.application_id == application.id
            )
        )
        if placement is None:
            placement = InternshipPlacement(
                id=str(uuid4()),
                application_id=application.id,
                student_id=student.id,
                start_date=START,
                end_date=END,
                status="COMPLETED",
            )
            db.add(placement)
            await db.flush()
        else:
            placement.start_date = START
            placement.end_date = END
            placement.status = "COMPLETED"

        inserted = 0
        existing = 0
        for day_text, summary, tasks in LOGS:
            work_day = date.fromisoformat(day_text)
            found = await db.scalar(
                select(InternshipWorkLog).where(
                    InternshipWorkLog.placement_id == placement.id,
                    InternshipWorkLog.work_date == work_day,
                )
            )
            if found:
                # Keep any existing user edits/reviews intact.
                existing += 1
                continue
            db.add(
                InternshipWorkLog(
                    id=str(uuid4()),
                    placement_id=placement.id,
                    student_id=student.id,
                    work_date=work_day,
                    summary=summary,
                    tasks_completed=tasks,
                    skills_used=(
                        "Python, pandas, NumPy, Matplotlib, NetworkX, graph "
                        "modelling, literature review, multi-objective "
                        "optimization, Hybrid Ant Colony Optimization"
                    ),
                    learning_outcomes=(
                        "Applied graph theory, swarm intelligence and "
                        "constraint-aware multi-objective optimization to a "
                        "multi-modal convoy routing research problem."
                    ),
                    status="SUBMITTED",
                )
            )
            inserted += 1

        await db.commit()
        print("GSV internship seed completed.")
        print(f"Student: {account.email}")
        print(f"Provider: {provider.company_name}")
        print(f"Internship: {opportunity.title}")
        print(f"Period: {START.isoformat()} to {END.isoformat()}")
        print(f"Placement: {placement.id} ({placement.status})")
        print(f"Daily logs inserted: {inserted}; already present: {existing}")
        print("No existing daily-log content was overwritten.")


if __name__ == "__main__":
    asyncio.run(main())
