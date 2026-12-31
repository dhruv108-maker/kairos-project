import pytest
from datetime import date
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.main import app
from app.models import (
    Account, Base, Institution, InstitutionMembership, InternshipApplication,
    InternshipOpportunity, InternshipProvider, StudentProfile,
)
from app.modules.shared.tenant_context import TenantContext
from app.services.job_recommender import (
    JobRecommendationService, expand_student_skills, normalize_skill, score_opportunity,
)


def _student(skills=None, **values):
    return StudentProfile(
        id=1, student_id=1001, account_id="student-a", enrollment_number="ENR-A",
        skills=skills or [], **values,
    )


def _opportunity(identifier, required, preferred=None):
    return InternshipOpportunity(
        id=identifier, provider_id=f"provider-{identifier}", title=f"{identifier} developer",
        description="Build backend services and data workflows", summary="Engineering role",
        location="Remote", application_deadline=date(2099, 12, 31), is_active=True,
        lifecycle_status="PUBLISHED", required_skills=required, preferred_skills=preferred or [],
    )


def test_skill_aliases_and_ontology_expansion_are_deterministic():
    assert normalize_skill("Postgres") == "postgresql"
    assert normalize_skill("TS") == "typescript"
    vector = expand_student_skills(["SQL", "Python", "React"])
    assert vector["sql"] == 1.0
    assert vector["mysql"] == pytest.approx(0.88)
    assert vector["postgresql"] == pytest.approx(0.88)
    assert vector["fastapi"] == pytest.approx(0.82)
    assert vector["typescript"] == pytest.approx(0.86)


def test_sql_semantically_matches_mysql_and_surfaces_skill_bridge():
    student = _student(["SQL", "Python"])
    mysql_job = _opportunity("mysql-role", ["MySQL", "Python"])
    unrelated = _opportunity("frontend-role", ["React", "Next.js", "CSS"])
    semantic = score_opportunity(student, mysql_job, "Data Co", {"SQL", "Python"}, "SQL Python backend")
    frontend = score_opportunity(student, unrelated, "Web Co", {"SQL", "Python"}, "SQL Python backend")
    assert semantic["match_percentage"] >= 80
    assert semantic["semantic_matched_skills"] == [{
        "required": "mysql", "matched_via": "sql", "similarity": 0.88, "match_type": "semantic",
    }]
    assert semantic["match_percentage"] > frontend["match_percentage"]
    assert 0 <= semantic["match_percentage"] <= 100


@pytest.mark.asyncio
async def test_recommendations_are_ranked_top_five_and_exclude_applied_by_default():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        account = Account(id="student-a", email="student-a@example.test", password_hash="unused",
                          full_name="Student A", is_active=True, is_verified=True)
        institution = Institution(id="inst-a", name="Institute A", slug="inst-a",
                                  created_by_account_id=account.id, status="ACTIVE")
        membership = InstitutionMembership(institution_id=institution.id, account_id=account.id,
                                           role="STUDENT", status="ACTIVE")
        student = _student(["SQL", "Python"])
        providers = [InternshipProvider(id=f"provider-{n}", company_name=f"Company {n}") for n in range(8)]
        jobs = [
            _opportunity(f"job-{n}", ["MySQL", "Python"] if n < 6 else ["React", "Next.js"])
            for n in range(8)
        ]
        for job, provider in zip(jobs, providers):
            job.provider_id = provider.id
            job.institution_id = institution.id if job.id != "job-7" else "inst-other"
        session.add_all([account, institution, membership, student, *providers, *jobs])
        session.add(InternshipApplication(id="applied-job", opportunity_id="job-0",
                                          student_id=student.id, status="APPLIED"))
        await session.commit()
        context = TenantContext(institution_id="inst-a", account_id=account.id, role="STUDENT")
        default = await JobRecommendationService(session, context).recommend(account.id, limit=5)
        with_applied = await JobRecommendationService(session, context).recommend(
            account.id, limit=20, include_applied=True
        )
        assert len(default["top_recommendations"]) <= 5
        assert "job-0" not in {row["opportunity_id"] for row in default["top_recommendations"]}
        scores = [row["match_percentage"] for row in default["top_recommendations"]]
        assert scores == sorted(scores, reverse=True)
        assert "job-0" in {row["opportunity_id"] for row in with_applied["top_recommendations"]}
        assert "job-7" not in {row["opportunity_id"] for row in with_applied["top_recommendations"]}
    await engine.dispose()


def test_recommendation_route_is_registered_and_requires_authentication():
    paths = app.openapi()["paths"]
    route = paths["/api/v1/student/recommendations/jobs"]["get"]
    assert route.get("security")
    params = {item["name"]: item for item in route["parameters"]}
    assert params["limit"]["schema"]["default"] == 5
    assert params["limit"]["schema"]["maximum"] == 20
    assert params["include_applied"]["schema"]["default"] is False
