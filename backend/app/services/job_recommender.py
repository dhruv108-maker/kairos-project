"""Deterministic, explainable semantic job recommendations for a student's tenant."""
from __future__ import annotations

import json
import math
import re
from collections import Counter
from datetime import date
from typing import Any, Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.academic import Department, Programme, School, StudentProfile
from app.models.institutions import InstitutionMembership
from app.models.internship import InternshipApplication, InternshipOpportunity, InternshipProvider, InternshipWorkLog
from app.models.portfolio import StudentPortfolioEntry
from app.modules.shared.tenant_context import TenantContext

SKILL_ONTOLOGY: dict[str, dict[str, float]] = {
    "sql": {"mysql": .88, "postgresql": .88, "sqlite": .88, "mssql": .85, "oracle sql": .85, "mariadb": .86},
    "mysql": {"sql": .88, "postgresql": .82, "sqlite": .82, "mariadb": .84},
    "postgresql": {"sql": .88, "mysql": .82, "sqlite": .82, "mariadb": .82},
    "sqlite": {"sql": .88, "mysql": .82, "postgresql": .82},
    "mssql": {"sql": .85, "oracle sql": .8},
    "oracle sql": {"sql": .85, "mssql": .8},
    "mariadb": {"sql": .86, "mysql": .84, "postgresql": .82},
    "nosql": {"mongodb": .85, "redis": .78},
    "mongodb": {"nosql": .85, "redis": .7},
    "redis": {"nosql": .78, "mongodb": .7},
    "python": {"fastapi": .82, "django": .82, "flask": .82, "pandas": .78},
    "fastapi": {"python": .82, "django": .65, "flask": .65},
    "django": {"python": .82, "fastapi": .65, "flask": .65},
    "flask": {"python": .82, "fastapi": .65, "django": .65},
    "pandas": {"python": .78, "data science": .82},
    "java": {"spring boot": .84, "kotlin": .75},
    "spring boot": {"java": .84, "kotlin": .7},
    "kotlin": {"java": .75, "spring boot": .7},
    "javascript": {"typescript": .88, "node.js": .82, "react": .82, "next.js": .78},
    "typescript": {"javascript": .88, "react": .86, "next.js": .84, "node.js": .82},
    "node.js": {"javascript": .82, "typescript": .82, "express": .78},
    "react": {"javascript": .82, "typescript": .86, "next.js": .82},
    "next.js": {"javascript": .78, "typescript": .84, "react": .82},
    "data science": {"machine learning": .85, "statistics": .84, "pandas": .82, "scikit-learn": .82, "sql": .72},
    "machine learning": {"data science": .85, "statistics": .8, "scikit-learn": .9, "python": .78},
    "statistics": {"data science": .84, "machine learning": .8, "python": .72},
    "scikit-learn": {"data science": .82, "machine learning": .9, "python": .82},
    "docker": {"kubernetes": .78, "ci/cd": .76, "linux": .75},
    "kubernetes": {"docker": .78, "linux": .78, "ci/cd": .72},
    "ci/cd": {"docker": .76, "kubernetes": .72, "linux": .72},
    "linux": {"docker": .75, "kubernetes": .78, "ci/cd": .72},
    "cloud": {"aws": .84, "gcp": .84, "azure": .84},
    "aws": {"cloud": .84, "gcp": .75, "azure": .75},
    "gcp": {"cloud": .84, "aws": .75, "azure": .75},
    "azure": {"cloud": .84, "aws": .75, "gcp": .75},
}
ALIASES = {
    "postgres": "postgresql", "postgre sql": "postgresql", "js": "javascript",
    "ts": "typescript", "springboot": "spring boot", "node": "node.js",
    "nodejs": "node.js", "scikit learn": "scikit-learn", "sklearn": "scikit-learn",
    "mongo": "mongodb", "ms sql": "mssql", "mssql server": "mssql",
}
TOKEN_RE = re.compile(r"[a-z0-9+#.]+")
STOP_WORDS = {"and", "the", "for", "with", "from", "this", "that", "you", "our", "are", "will", "to", "in", "of", "a", "an", "is", "on", "or", "as", "by", "be", "your", "we", "have"}


def normalize_skill(value: Any) -> str:
    text = str(value or "").strip().lower()
    text = re.sub(r"[_-]+", " ", text)
    text = re.sub(r"[^a-z0-9+#. ]+", " ", text)
    text = " ".join(text.split())
    return ALIASES.get(text, text)


def _strings(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except (TypeError, ValueError):
            return [value] if value.strip() else []
        return _strings(parsed)
    if isinstance(value, dict):
        for key in ("name", "title", "skill", "technology", "label"):
            if isinstance(value.get(key), str):
                return [value[key]]
        return []
    if isinstance(value, Iterable):
        result: list[str] = []
        for item in value:
            result.extend(_strings(item))
        return result
    return []


def expand_student_skills(values: Iterable[str]) -> dict[str, float]:
    expanded: dict[str, float] = {}
    for raw in values:
        skill = normalize_skill(raw)
        if not skill:
            continue
        expanded[skill] = 1.0
        for related, weight in SKILL_ONTOLOGY.get(skill, {}).items():
            expanded[related] = max(expanded.get(related, 0.0), weight)
    return expanded


def _tokens(value: str) -> list[str]:
    return [token for token in TOKEN_RE.findall(value.lower()) if token not in STOP_WORDS and len(token) > 1]


def _tfidf_cosine(left: str, right: str) -> float:
    """Two-document TF-IDF cosine with smoothed inverse document frequency."""
    left_counts, right_counts = Counter(_tokens(left)), Counter(_tokens(right))
    if not left_counts or not right_counts:
        return 0.0
    vocabulary = set(left_counts) | set(right_counts)
    left_vector: dict[str, float] = {}
    right_vector: dict[str, float] = {}
    for token in vocabulary:
        document_frequency = int(token in left_counts) + int(token in right_counts)
        inverse_frequency = math.log(3.0 / (1.0 + document_frequency)) + 1.0
        left_vector[token] = (1.0 + math.log(left_counts[token])) * inverse_frequency if token in left_counts else 0.0
        right_vector[token] = (1.0 + math.log(right_counts[token])) * inverse_frequency if token in right_counts else 0.0
    dot = sum(left_vector[token] * right_vector[token] for token in vocabulary)
    norm_left = math.sqrt(sum(value * value for value in left_vector.values()))
    norm_right = math.sqrt(sum(value * value for value in right_vector.values()))
    return dot / (norm_left * norm_right) if norm_left and norm_right else 0.0


def _entry_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return " ".join(str(value.get(k, "")) for k in ("title", "name", "description", "summary", "skills", "technologies"))
    return ""


def score_opportunity(student: StudentProfile, opportunity: InternshipOpportunity, company_name: str,
                      evidence_skills: set[str], profile_text: str,
                      programme_name: str | None = None, department_name: str | None = None) -> dict[str, Any]:
    student_vector = expand_student_skills(evidence_skills)
    required = [normalize_skill(x) for x in _strings(opportunity.required_skills)]
    preferred = [normalize_skill(x) for x in _strings(opportunity.preferred_skills)]
    exact, semantic, missing = [], [], []
    weighted_required = 0.0
    for skill in dict.fromkeys(x for x in required if x):
        if student_vector.get(skill, 0.0) >= 1.0:
            exact.append({"required": skill, "matched_via": skill, "similarity": 1.0, "match_type": "exact"})
            weighted_required += 1.0
            continue
        candidates = [(normalize_skill(source), SKILL_ONTOLOGY.get(normalize_skill(source), {}).get(skill, 0.0))
                      for source in evidence_skills]
        best_source, best_weight = max(candidates, key=lambda pair: pair[1], default=("", 0.0))
        if best_weight > 0:
            semantic.append({"required": skill, "matched_via": best_source, "similarity": round(best_weight, 2), "match_type": "semantic"})
            weighted_required += best_weight
        else:
            missing.append(skill)
    required_score = weighted_required / len(required) if required else 0.0
    preferred_values = [x for x in dict.fromkeys(preferred) if x]
    preferred_score = (sum(student_vector.get(x, 0.0) for x in preferred_values) / len(preferred_values)) if preferred_values else 0.0
    text = " ".join([opportunity.title or "", opportunity.summary or "", opportunity.description or "",
                     " ".join(preferred_values)])
    text_score = _tfidf_cosine(profile_text, text)
    relevance_score = min(1.0, .55 * min(1.0, preferred_score) + .45 * text_score)

    requirements = (opportunity.education_requirements or "").lower()
    normalized_requirements = normalize_skill(requirements)
    programme_match = 0.5
    if programme_name and requirements:
        programme_match = 1.0 if normalize_skill(programme_name) in normalized_requirements else (
            0.0 if any(term in requirements for term in ("programme must", "degree required", "only ")) else 0.5
        )
    department_match = 0.5
    if department_name and opportunity.department:
        department_match = 1.0 if normalize_skill(department_name) == normalize_skill(opportunity.department) else 0.5
    cgpa_match = 0.5
    threshold = re.search(r"(?:cgpa|gpa)\s*(?:of|:|>=|>)?\s*(\d+(?:\.\d+)?)", requirements)
    if threshold:
        cgpa_match = 1.0 if student.cgpa is not None and float(student.cgpa) >= float(threshold.group(1)) else 0.0
    career = normalize_skill(student.career_track or "")
    career_tokens = set(_tokens(career))
    job_tokens = set(_tokens(" ".join([opportunity.title or "", opportunity.summary or "", opportunity.description or "", opportunity.department or ""])))
    career_match = 1.0 if career_tokens and career_tokens.intersection(job_tokens) else 0.5
    academic_score = .35 * programme_match + .25 * department_match + .25 * cgpa_match + .15 * career_match

    raw = 55 * required_score + 25 * relevance_score + 20 * academic_score
    score = round(max(0.0, min(100.0, raw)), 2)
    reasons = []
    if exact:
        reasons.append(f"{len(exact)} exact required skill match(es)")
    if semantic:
        reasons.append(f"{len(semantic)} related skill bridge(s)")
    if missing:
        reasons.append(f"{len(missing)} required skill gap(s)")
    if text_score > 0:
        reasons.append(f"{round(text_score * 100)}% project/profile text relevance")
    if career_tokens.intersection(job_tokens):
        reasons.append("career track aligns with role content")
    return {
        "match_percentage": score,
        "match_breakdown": {
            "required_skills": round(required_score * 100, 2),
            "preferred_and_text": round(relevance_score * 100, 2),
            "academic_and_career_fit": round(academic_score * 100, 2),
            "weights": {"required_skills": 55, "preferred_and_text": 25, "academic_and_career_fit": 20},
        },
        "exact_matched_skills": exact,
        "semantic_matched_skills": semantic,
        "missing_skills": missing,
        "match_reason_summary": "; ".join(reasons) or "General programme and career relevance",
    }


class JobRecommendationService:
    def __init__(self, db: AsyncSession, tenant: TenantContext):
        self.db, self.tenant = db, tenant

    async def recommend(self, account_id: str, limit: int = 5, include_applied: bool = False) -> dict[str, Any]:
        membership = await self.db.scalar(select(InstitutionMembership).where(
            InstitutionMembership.institution_id == self.tenant.institution_id,
            InstitutionMembership.account_id == account_id,
            InstitutionMembership.status == "ACTIVE",
            InstitutionMembership.role == "STUDENT",
        ))
        if membership is None:
            from fastapi import HTTPException
            raise HTTPException(status_code=403, detail="Active student membership required")
        student = await self.db.scalar(select(StudentProfile).where(
            StudentProfile.account_id == account_id,
        ))
        if student is None:
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Student profile not found")
        evidence: set[str] = set(_strings(student.skills))
        evidence.update(_strings(student.certifications_json))
        project_texts = [_entry_text(item) for item in (student.projects_json or [])]
        certification_texts = [_entry_text(item) for item in (student.certifications_json or [])]
        profile_text = " ".join([student.bio or "", student.headline or "", " ".join(evidence),
                                 " ".join(certification_texts), " ".join(project_texts)])
        for project in project_texts:
            evidence.update(_strings(project))

        # Institution-scoped portfolio items only belong to the student profile; do not join cross-tenant records.
        portfolio = (await self.db.scalars(select(StudentPortfolioEntry).where(
            StudentPortfolioEntry.student_profile_id == student.id
        ))).all()
        for entry in portfolio:
            if entry.kind in {"skill", "certification", "project", "experience", "research"}:
                    evidence.update(_strings(entry.title))
                profile_text += " " + (entry.title or "") + " " + (entry.description or "")
        logs = (await self.db.scalars(select(InternshipWorkLog).where(
            InternshipWorkLog.student_id == student.id,
            InternshipWorkLog.institution_id == self.tenant.institution_id,
            InternshipWorkLog.status.in_({"SUBMITTED", "INDUSTRY_REVIEWED", "REVIEWED"}),
        ))).all()
        for log in logs:
            evidence.update(_strings(log.skills_used))
            profile_text += " " + (log.summary or "") + " " + (log.tasks_completed or "") + " " + (log.skills_used or "") + " " + (log.learning_outcomes or "")

        applied = set()
        if not include_applied:
            applied = set((await self.db.scalars(select(InternshipApplication.opportunity_id).where(
                InternshipApplication.student_id == student.id
            ))).all())
        opportunities = (await self.db.execute(
            select(InternshipOpportunity, InternshipProvider.company_name)
            .join(InternshipProvider, InternshipProvider.id == InternshipOpportunity.provider_id)
            .join(InstitutionMembership, InstitutionMembership.account_id == self.tenant.account_id)
            .where(InstitutionMembership.institution_id == self.tenant.institution_id, InstitutionMembership.status == "ACTIVE", InstitutionMembership.role == "STUDENT")
            .where(
                InternshipOpportunity.is_active.is_(True),
                InternshipOpportunity.lifecycle_status == "PUBLISHED",
                (InternshipOpportunity.institution_id == self.tenant.institution_id) | (InternshipOpportunity.institution_id.is_(None)),
                InternshipOpportunity.application_deadline >= date.today(),
                InternshipOpportunity.id.not_in(applied) if applied else True,
            )
            .order_by(InternshipOpportunity.application_deadline.asc())
            .limit(200)
        )).all()
        department_name = await self.db.scalar(select(Department.name).where(Department.id == student.department_id)) if student.department_id else None
        programme_name = await self.db.scalar(select(Programme.name).where(Programme.id == student.programme_id)) if student.programme_id else None
        # Feed canonical names into the text evidence without a second scoring pass in the route.
        profile_text += " " + (department_name or "") + " " + (programme_name or "")
        ranked = []
        for opportunity, company_name in opportunities:
            scored = score_opportunity(student, opportunity, company_name, evidence, profile_text, programme_name, department_name)
            ranked.append({
                "opportunity_id": opportunity.id,
                "title": opportunity.title,
                "company_name": company_name,
                "location": opportunity.location,
                "workplace_mode": opportunity.work_mode,
                "stipend_display": str(opportunity.stipend_amount),
                "deadline_date": opportunity.application_deadline.isoformat() if opportunity.application_deadline else None,
                **scored,
            })
        ranked.sort(key=lambda item: (-item["match_percentage"], item["deadline_date"] or "9999-12-31", item["opportunity_id"]))
        return {
            "top_recommendations": ranked[:limit],
            "student_skill_count": len({normalize_skill(x) for x in evidence if normalize_skill(x)}),
            "ontology_expansions_applied": sum(max(0, len(SKILL_ONTOLOGY.get(normalize_skill(x), {}))) for x in evidence),
        }
