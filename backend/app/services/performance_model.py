"""Deterministic four-pillar student performance quantification.

All source reads are scoped to one institution. Missing evidence contributes zero
to its specified weighted component and is surfaced in data_coverage; it is never
silently treated as a measured failure.
"""
from __future__ import annotations

import json
import math
from collections import defaultdict
from datetime import date, timedelta
from statistics import mean
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.academic import (
    Account, Cohort, Department, FacultyProfile, Programme, School, Student, StudentProfile,
)
from app.models.evaluation import (
    GriffinEvaluation, GriffinResultSnapshot, ReportSubmission, ReportVersion,
)
from app.models.external_applications import StudentExternalApplication
from app.models.student_application_tracker import StudentApplicationTracker
from app.models.identity_verification import IdentityVerification
from app.models.internship import (
    InternshipApplication, InternshipOpportunity, InternshipParticipation, InternshipPlacement,
    InternshipWeeklyFeedback, InternshipWorkLog,
)
from app.models.naac import NaacStudentRecord, StudentSemesterPerformance
from app.models.portfolio import StudentPortfolioEntry, StudentResume
from app.models.storage import StorageFile

PILLAR_WEIGHTS = {
    "skill_score": 0.25,
    "profile_score": 0.20,
    "internship_score": 0.35,
    "experience_score": 0.20,
}
TIERS = (
    (85.0, "Exemplary"),
    (70.0, "Proficient"),
    (50.0, "Developing"),
    (0.0, "Needs Focus"),
)
WEEK_COUNT = 12


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return min(high, max(low, value))


def _score(value: float) -> float:
    return round(_clamp(float(value)), 1)


def _tier(score: float) -> str:
    return next(label for floor, label in TIERS if score >= floor)


def _percentile(values: list[float], score: float) -> float:
    if not values:
        return 0.0
    below = sum(value < score for value in values)
    equal = sum(value == score for value in values)
    return round(100.0 * (below + 0.5 * equal) / len(values), 1)


def _p90(values: list[float]) -> float:
    ordered = sorted(values)
    if not ordered:
        return 10.0
    if len(ordered) == 1:
        return max(1.0, ordered[0])
    rank = 0.9 * (len(ordered) - 1)
    lower = math.floor(rank)
    upper = math.ceil(rank)
    fraction = rank - lower
    return max(1.0, ordered[lower] * (1 - fraction) + ordered[upper] * fraction)


def _json_list(value: Any) -> list:
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            decoded = json.loads(value)
        except (TypeError, ValueError):
            return []
        return decoded if isinstance(decoded, list) else []
    return []


def _skill_tokens(value: Any) -> set[str]:
    from app.services.job_recommender import normalize_skill

    tokens = set()
    for item in _json_list(value):
        if isinstance(item, str):
            token = normalize_skill(item)
        elif isinstance(item, dict):
            token = normalize_skill(item.get("name") or item.get("title") or "")
        else:
            token = ""
        if token:
            tokens.add(token)
    return tokens


def _normalise_feedback(value: float | None) -> float:
    if value is None:
        return 0.0
    numeric = float(value)
    # Weekly ratings in Kairos use a 1–5 scale. Ratings explicitly outside
    # that interval are treated as 0 rather than guessed at.
    if 1 <= numeric <= 5:
        return (numeric - 1) * 25
    if 0 <= numeric <= 100:
        return numeric
    return 0.0


def _week_start(value: date) -> date:
    return value - timedelta(days=value.weekday())


class StudentPerformanceModel:
    """Deep module: load one tenant cohort and compute all four-pillar scores."""

    def __init__(self, db: AsyncSession, institution_id: str):
        if not institution_id or not institution_id.strip():
            raise ValueError("institution_id is required")
        self.db = db
        self.institution_id = institution_id.strip()

    async def _student_scope(self):
        return (
            select(StudentProfile, Student, Account)
            .join(Student, Student.id == StudentProfile.student_id)
            .join(Account, Account.id == StudentProfile.account_id)
            .join(Department, Department.id == StudentProfile.department_id)
            .join(School, School.id == Department.school_id)
            .where(School.institution_id == self.institution_id)
            .order_by(StudentProfile.id.asc())
        )

    async def _load_rows(self, visible_profile_ids: set[int] | None = None) -> list[dict[str, Any]]:
        statement = await self._student_scope()
        if visible_profile_ids is not None:
            if not visible_profile_ids:
                return []
            statement = statement.where(StudentProfile.id.in_(visible_profile_ids))
        result = (await self.db.execute(statement)).all()
        students = []
        for profile, student, account in result:
            students.append({
                "profile": profile,
                "student": student,
                "account": account,
                "id": int(profile.id),
                "canonical_student_id": int(student.id),
                "name": account.full_name or student.legal_name,
                "skills": _skill_tokens(profile.skills),
            })
        return students

    async def _load_evidence(self, students: list[dict]) -> dict[int, dict]:
        profile_ids = [row["id"] for row in students]
        canonical_ids = [row["canonical_student_id"] for row in students]
        if not profile_ids:
            return {}
        evidence = {student_id: {
            "logs": [], "participations": [], "placements": [], "applications": [],
            "feedback": [], "griffin": [], "portfolio": [], "naac": [], "semester_performance": [],
            "resumes": [], "identity_verified": False, "external_applications": [], "tracker_applications": [],
        } for student_id in profile_ids}

        async def rows(statement):
            return (await self.db.execute(statement)).all()

        log_rows = await rows(
            select(InternshipWorkLog)
            .where(
                InternshipWorkLog.student_id.in_(profile_ids),
                InternshipWorkLog.institution_id == self.institution_id,
            )
        )
        for item, in log_rows:
            evidence[item.student_id]["logs"].append(item)

        participation_rows = await rows(
            select(InternshipParticipation).where(
                InternshipParticipation.institution_id == self.institution_id,
                InternshipParticipation.student_id.in_(profile_ids),
            )
        )
        for item, in participation_rows:
            evidence[item.student_id]["participations"].append(item)

        placement_rows = await rows(
            select(InternshipPlacement).where(
                InternshipPlacement.institution_id == self.institution_id,
                InternshipPlacement.student_id.in_(profile_ids),
            )
        )
        for item, in placement_rows:
            evidence[item.student_id]["placements"].append(item)

        application_rows = await rows(
            select(InternshipApplication)
            .join(InternshipOpportunity, InternshipOpportunity.id == InternshipApplication.opportunity_id)
            .where(
                InternshipApplication.student_id.in_(profile_ids),
                InternshipOpportunity.institution_id == self.institution_id,
            )
        )
        for item, in application_rows:
            evidence[item.student_id]["applications"].append(item)

        participation_ids = [item.id for group in evidence.values() for item in group["participations"]]
        if participation_ids:
            feedback_rows = await rows(
                select(InternshipWeeklyFeedback).where(
                    InternshipWeeklyFeedback.institution_id == self.institution_id,
                    InternshipWeeklyFeedback.participation_id.in_(participation_ids),
                    InternshipWeeklyFeedback.status == "submitted",
                )
            )
            participation_owner = {
                item.id: student_id
                for student_id, group in evidence.items()
                for item in group["participations"]
            }
            for item, in feedback_rows:
                owner = participation_owner.get(item.participation_id)
                if owner is not None:
                    evidence[owner]["feedback"].append(item)

        profile_for_canonical = {row["canonical_student_id"]: row["id"] for row in students}
        external_rows = await rows(
            select(StudentExternalApplication).where(
                StudentExternalApplication.institution_id == self.institution_id,
                StudentExternalApplication.student_id.in_(canonical_ids),
            )
        )
        for application, in external_rows:
            owner = profile_for_canonical.get(application.student_id)
            if owner is not None:
                evidence[owner]["external_applications"].append(application)

        tracker_rows = await rows(
            select(StudentApplicationTracker).where(
                StudentApplicationTracker.student_profile_id.in_(profile_ids)
            )
        )
        for application, in tracker_rows:
            evidence[application.student_profile_id]["tracker_applications"].append(application)

        portfolio_rows = await rows(
            select(StudentPortfolioEntry).where(StudentPortfolioEntry.student_profile_id.in_(profile_ids))
        )
        for item, in portfolio_rows:
            evidence[item.student_profile_id]["portfolio"].append(item)

        semester_rows = await rows(
            select(StudentSemesterPerformance).where(
                StudentSemesterPerformance.institution_id == self.institution_id,
                StudentSemesterPerformance.student_id.in_(canonical_ids),
            ).order_by(
                StudentSemesterPerformance.student_id.asc(),
                StudentSemesterPerformance.semester_number.asc(),
            )
        )
        for item, in semester_rows:
            owner = profile_for_canonical.get(item.student_id)
            if owner is not None:
                evidence[owner]["semester_performance"].append(item)

        verified_naac_rows = await rows(
            select(NaacStudentRecord).where(
                NaacStudentRecord.institution_id == self.institution_id,
                NaacStudentRecord.student_id.in_(canonical_ids),
                NaacStudentRecord.dvv_status.in_(("mentor_verified", "iqac_approved")),
            )
        )
        profile_for_canonical = {row["canonical_student_id"]: row["id"] for row in students}
        for item, in verified_naac_rows:
            owner = profile_for_canonical.get(item.student_id)
            if owner is not None:
                evidence[owner]["naac"].append(item)

        resume_rows = await rows(
            select(StudentResume, StorageFile)
            .join(StorageFile, StorageFile.id == StudentResume.storage_file_id)
            .where(
                StudentResume.student_profile_id.in_(profile_ids),
                StorageFile.sha256_hash.is_not(None),
            )
        )
        for resume, storage in resume_rows:
            if storage.sha256_hash and len(storage.sha256_hash) == 64:
                evidence[resume.student_profile_id]["resumes"].append((resume, storage))

        identity_rows = await rows(
            select(IdentityVerification.account_id)
            .where(
                IdentityVerification.status == "verified",
                IdentityVerification.account_id.in_([row["account"].id for row in students]),
            )
            .distinct()
        )
        verified_accounts = {str(account_id) for (account_id,) in identity_rows}
        for row in students:
            evidence[row["id"]]["identity_verified"] = str(row["account"].id) in verified_accounts

        griffin_rows = await rows(
            select(GriffinResultSnapshot, GriffinEvaluation, ReportVersion, ReportSubmission, InternshipPlacement)
            .join(GriffinEvaluation, GriffinEvaluation.id == GriffinResultSnapshot.griffin_evaluation_id)
            .join(ReportVersion, ReportVersion.id == GriffinEvaluation.report_version_id)
            .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
            .join(InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
            .where(
                InternshipPlacement.institution_id == self.institution_id,
                InternshipPlacement.student_id.in_(profile_ids),
                GriffinEvaluation.current_status == "COMPLETED",
            )
            .order_by(GriffinResultSnapshot.created_at.desc())
        )
        for snapshot, evaluation, version, submission, placement in griffin_rows:
            evidence[placement.student_id]["griffin"].append((snapshot, evaluation))
        return evidence

    async def _attendance_by_student(self, profile_ids: list[int]) -> dict[int, tuple[float, int]]:
        """Use recorded attendance ratings only; zero rows means no attendance evidence."""
        participations = (await self.db.scalars(
            select(InternshipParticipation).where(
                InternshipParticipation.institution_id == self.institution_id,
                InternshipParticipation.student_id.in_(profile_ids),
            )
        )).all() if profile_ids else []
        participation_ids = [item.id for item in participations]
        if not participation_ids:
            return {}
        rows = (await self.db.execute(
            select(InternshipWeeklyFeedback.participation_id, func.avg(InternshipWeeklyFeedback.attendance_rating),
                   func.count(InternshipWeeklyFeedback.attendance_rating))
            .where(
                InternshipWeeklyFeedback.institution_id == self.institution_id,
                InternshipWeeklyFeedback.participation_id.in_(participation_ids),
                InternshipWeeklyFeedback.status == "submitted",
                InternshipWeeklyFeedback.attendance_rating.is_not(None),
            )
            .group_by(InternshipWeeklyFeedback.participation_id)
        )).all()
        totals: dict[int, list[float]] = defaultdict(list)
        profile_for_participation = {item.id: item.student_id for item in participations}
        for participation_id, average_rating, _count in rows:
            if participation_id in profile_for_participation and average_rating is not None:
                totals[profile_for_participation[participation_id]].append(float(average_rating))
        return {
            profile_id: (mean(ratings), len(ratings))
            for profile_id, ratings in totals.items()
        }

    async def _job_match_scores(self, students: list[dict]) -> dict[int, list[float]]:
        """Reuse the tenant-aware production recommender for each eligible student."""
        from fastapi import HTTPException
        from app.services.job_recommender import JobRecommendationService
        from app.modules.shared.tenant_context import TenantContext

        results: dict[int, list[float]] = {}
        for row in students:
            context = TenantContext(
                institution_id=self.institution_id,
                account_id=str(row["account"].id),
                role="STUDENT",
            )
            try:
                recommendations = await JobRecommendationService(self.db, context).recommend(
                    str(row["account"].id), limit=5, include_applied=True
                )
            except HTTPException:
                recommendations = {"top_recommendations": []}
            results[row["id"]] = [
                _clamp(float(item.get("match_percentage") or 0))
                for item in recommendations.get("top_recommendations", [])[:5]
            ]
        return results

    def _raw_metrics(self, row: dict, evidence: dict, skill_cap: float, attendance: dict) -> dict:
        profile = row["profile"]
        skills = row["skills"]
        declared_count = len(skills)
        log_skills = set()
        log_rows = evidence["logs"]
        for item in log_rows:
            if item.skills_used:
                log_skills.update(_skill_tokens([part.strip() for part in item.skills_used.split(",") if part.strip()]))
        project_skills = set()
        projects = _json_list(profile.projects_json)
        for project in projects:
            if isinstance(project, dict):
                project_skills.update(_skill_tokens(project.get("tech_stack") or project.get("skills") or []))
        if profile.skills:
            applied_count = len(skills.intersection(log_skills | project_skills))
        else:
            applied_count = 0
        applied_pct = 100.0 * applied_count / declared_count if declared_count else 0.0
        # Job matching is deliberately neutral when the recommender has no persisted
        # score field. Recommendation payloads are loaded from the existing service below.
        match_scores = row.get("job_match_scores") or []
        demand_pct = mean(match_scores) if match_scores else 0.0

        verified_skill_count = sum(
            1 for item in evidence["portfolio"]
            if item.kind == "skill" and item.is_verified and item.title.strip().casefold() in skills
        )
        # StudentProfile.skills is the declared canonical skill set. The verified
        # breadth component uses only verified portfolio skill rows, not declarations.
        breadth_score = _clamp(verified_skill_count / skill_cap * 100.0)
        skill_score = _score(0.45 * breadth_score + 0.35 * applied_pct + 0.20 * demand_pct)

        completeness = float(profile.profile_completeness_pct or 0)
        identity_evidence = 1.0 if evidence["identity_verified"] else 0.0
        profile_evidence_count = sum((
            bool(profile.abc_id),
            bool(evidence["identity_verified"]),
            bool(evidence["resumes"]),
            bool(profile.bio),
            bool(profile.portfolio_url or profile.github_url),
        ))
        profile_evidence = profile_evidence_count / 5.0 * 100.0
        completeness_score = 0.5 * completeness + 0.5 * profile_evidence
        semester_history = evidence["semester_performance"]
        valid_semesters = [
            item for item in semester_history
            if item.sgpa is not None and 0 <= float(item.sgpa) <= 10
        ]
        semester_sgpa = mean(float(item.sgpa) for item in valid_semesters) if valid_semesters else None
        semester_attendance = mean(
            float(item.attendance_pct) for item in semester_history
            if item.attendance_pct is not None
        ) if any(item.attendance_pct is not None for item in semester_history) else None
        backlog_count = sum(int(item.backlog_count or 0) for item in semester_history)
        cgpa_value = float(profile.cgpa) if profile.cgpa is not None else semester_sgpa
        cgpa_score = _clamp((cgpa_value or 0) * 10.0)
        attendance_rating = attendance.get(row["id"])
        attendance_score = (
            _normalise_feedback(attendance_rating[0]) if attendance_rating
            else _clamp(float(semester_attendance or 0))
        )
        academic_evidence_available = (
            profile.cgpa is not None or bool(semester_history) or attendance_rating is not None
        )
        backlog_penalty = min(20.0, backlog_count * 2.5)
        academic_score = _score(
            max(0.0, 0.75 * cgpa_score + 0.25 * attendance_score - backlog_penalty)
        ) if academic_evidence_available else 0.0
        profile_source_available = bool(
            profile.profile_completeness_pct is not None
            or profile_evidence_count
            or academic_evidence_available
        )
        profile_score = _score(
            0.5 * completeness_score + 0.5 * academic_score
        ) if profile_source_available else 0.0

        placements = evidence["placements"]
        participations = evidence["participations"]
        target_hours = sum(
            float(getattr(item, "target_hours", 0) or 0)
            for item in participations
        )
        logged_hours = sum(
            float(item.hours_worked or 0)
            for item in log_rows
            if item.status.upper() in {"SUBMITTED", "REVIEWED", "INDUSTRY_REVIEWED"}
        )
        hours_score = _clamp(logged_hours / target_hours * 100.0) if target_hours > 0 else 0.0
        submitted_logs = [
            item for item in log_rows
            if item.status.upper() in {"SUBMITTED", "REVIEWED", "INDUSTRY_REVIEWED"}
        ]
        approved_logs = [item for item in log_rows if item.status.upper() == "INDUSTRY_REVIEWED"]
        approval_score = 100.0 * len(approved_logs) / len(submitted_logs) if submitted_logs else 0.0
        griffin = evidence["griffin"]
        latest_griffin = _clamp(float(griffin[0][0].alignment_score)) if griffin else 0.0
        feedback_groups: dict[str, list[float]] = defaultdict(list)
        for item in evidence["feedback"]:
            reviewer = item.reviewer_type.strip().casefold()
            if reviewer in {"student_self", "faculty_mentor", "industry_mentor"} and item.overall_rating is not None:
                feedback_groups[reviewer].append(_normalise_feedback(float(item.overall_rating)))
        three_way = [
            mean(feedback_groups[key])
            for key in ("student_self", "faculty_mentor", "industry_mentor")
            if feedback_groups.get(key)
        ]
        feedback_score = mean(three_way) if three_way else 0.0
        internship_evidence_available = bool(
            participations or log_rows or griffin or evidence["feedback"]
        )
        internship_score = _score(
            0.35 * hours_score + 0.25 * approval_score + 0.25 * latest_griffin + 0.15 * feedback_score
        ) if internship_evidence_available else 0.0

        verified_items = [
            item for item in evidence["portfolio"]
            if item.is_verified and item.kind in {"project", "certification"}
        ]
        verified_volume = _clamp(len(verified_items) / 5.0 * 100.0)
        verified_naac = len(evidence["naac"])
        naac_score = _clamp(verified_naac / 3.0 * 100.0)
        progressed_apps = sum(
            1 for item in evidence["applications"]
            if str(item.recruitment_stage or "").strip().casefold() not in {"drafting", "draft", ""}
        )
        external = sum(
            1 for application in evidence["external_applications"]
            if str(application.status or "").strip().casefold() not in {"drafting", "draft", ""}
        ) + sum(
            1 for application in evidence["tracker_applications"]
            if str(application.status or "").strip().casefold() not in {"drafting", "draft", ""}
        )
        external_progressed = external
        app_score = _clamp((progressed_apps + external_progressed) / 3.0 * 100.0)
        experience_evidence_available = bool(
            profile.projects_json
            or profile.certifications_json
            or evidence["portfolio"]
            or evidence["naac"]
            or evidence["applications"]
            or evidence["external_applications"]
            or evidence["tracker_applications"]
        )
        experience_score = _score(
            0.40 * verified_volume + 0.35 * naac_score + 0.25 * app_score
        ) if experience_evidence_available else 0.0

        evidence_flags = {
            "skill": bool(declared_count or verified_skill_count or applied_count or match_scores),
            "profile": profile_source_available,
            "internship": internship_evidence_available,
            "experience": experience_evidence_available,
        }
        active_weight = sum(
            weight for key, weight in zip(
                ("skill", "profile", "internship", "experience"),
                PILLAR_WEIGHTS.values(),
            ) if evidence_flags[key]
        )
        weighted_total = sum(
            score * weight
            for key, score, weight in (
                ("skill", skill_score, 0.25),
                ("profile", profile_score, 0.20),
                ("internship", internship_score, 0.35),
                ("experience", experience_score, 0.20),
            )
            if evidence_flags[key]
        )
        total = _score(weighted_total / active_weight) if active_weight else 0.0
        tier = _tier(total) if active_weight else "Needs Focus"
        coverage = {
            "declared_skills": declared_count,
            "verified_skills": verified_skill_count,
            "applied_skills": applied_count,
            "job_matches": len(match_scores),
            "top_job_match_average": round(demand_pct, 1),
            "profile_completeness_available": profile.profile_completeness_pct is not None,
            "pillar_evidence": evidence_flags,
            "active_pillar_count": sum(evidence_flags.values()),
            "partial_score_basis": [name for name, active in evidence_flags.items() if active],
            "has_performance_evidence": active_weight > 0,
            "attendance_proxy": "submitted internship weekly feedback attendance_rating (1-5)" if attendance_rating else None,
            "aadhaar_verified": evidence["identity_verified"],
            "resume_sha256_count": len(evidence["resumes"]),
            "academic_cgpa_available": profile.cgpa is not None or bool(semester_history),
            "semester_history_count": len(semester_history),
            "attendance_available": bool(attendance_rating),
            "target_hours_available": target_hours > 0,
            "zero_backlog_available": False,
            "internship_hours_target_source": "InternshipParticipation.target_hours" if target_hours > 0 else None,
            "work_logs_available": len(log_rows),
            "approved_logs_available": len(submitted_logs),
            "griffin_available": bool(griffin),
            "three_way_feedback_reviewers": sorted(feedback_groups),
            "verified_portfolio_items": len(verified_items),
            "verified_naac_records": verified_naac,
            "progressed_applications": progressed_apps + external,
            "kairos_progressed_applications": progressed_apps,
            "external_progressed_applications": external_progressed,
        }
        return {
            "skill_score": skill_score,
            "profile_score": profile_score,
            "internship_score": internship_score,
            "experience_score": experience_score,
            "overall_performance_score": total,
            "tier": tier,
            "has_performance_evidence": active_weight > 0,
            "score_basis": [name for name, active in evidence_flags.items() if active],
            "weakest_pillar": min(
                (("Skills", skill_score), ("Profile & Academics", profile_score),
                 ("Internship Execution", internship_score), ("Experience & Portfolio", experience_score)),
                key=lambda item: item[1],
            )[0],
            "data_coverage": coverage,
            "metrics": {
                "verified_skill_count": verified_skill_count,
                "applied_skill_count": applied_count,
                "declared_skill_count": declared_count,
                "profile_completeness_pct": completeness,
                "cgpa": float(profile.cgpa) if profile.cgpa is not None else (round(semester_sgpa, 2) if semester_sgpa is not None else None),
                "semester_performance_history": [
                    {"semester": int(item.semester_number), "sgpa": round(float(item.sgpa), 2) if item.sgpa is not None else None, "credits_earned": float(item.credits_earned or 0), "attendance_pct": float(item.attendance_pct) if item.attendance_pct is not None else None, "backlog_count": int(item.backlog_count or 0)}
                    for item in semester_history
                ],
                "logged_hours": round(logged_hours, 1),
                "hours_completed": round(logged_hours, 1),
                "total_logged_hours": round(logged_hours, 1),
                "target_hours": round(target_hours, 1),
                "approved_logs": len(approved_logs),
                "total_submitted_logs": len(submitted_logs),
                "griffin_quality_score": _score(latest_griffin),
                "verified_portfolio_items": len(verified_items),
                "verified_naac_records": verified_naac,
                "progressed_applications": progressed_apps + external,
            },
        }

    async def _batch(self, visible_profile_ids: set[int] | None = None) -> tuple[list[dict], list[dict], dict[int, dict]]:
        students = await self._load_rows(visible_profile_ids)
        evidence = await self._load_evidence(students)
        profile_ids = [row["id"] for row in students]
        attendance = await self._attendance_by_student(profile_ids)
        # Cohort P90 is calculated once from each student's verified breadth.
        verified_counts = [
            sum(1 for item in evidence[row["id"]]["portfolio"]
                if item.kind == "skill" and item.is_verified and item.title.strip().casefold() in row["skills"])
            for row in students
        ]
        cap = _p90(verified_counts)
        job_scores = await self._job_match_scores(students)
        for row in students:
            row["job_match_scores"] = job_scores.get(row["id"], [])
        metrics = [
            self._raw_metrics(row, evidence[row["id"]], cap, attendance)
            for row in students
        ]
        return students, metrics, evidence

    async def _load_report_progress(self, student_profile_id: int) -> dict:
        """Return persisted report-version scores and daily work-log observations."""
        report_rows = (await self.db.execute(
            select(
                ReportVersion.version_number,
                ReportVersion.submitted_at,
                GriffinResultSnapshot.alignment_score,
            )
            .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
            .join(InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
            .outerjoin(GriffinEvaluation, GriffinEvaluation.report_version_id == ReportVersion.id)
            .outerjoin(GriffinResultSnapshot, GriffinResultSnapshot.griffin_evaluation_id == GriffinEvaluation.id)
            .where(
                InternshipPlacement.institution_id == self.institution_id,
                InternshipPlacement.student_id == student_profile_id,
                GriffinEvaluation.current_status == "COMPLETED",
                GriffinResultSnapshot.alignment_score.is_not(None),
            )
            .order_by(ReportVersion.submitted_at.asc(), ReportVersion.version_number.asc())
        )).all()
        versions = [
            {
                "version": int(version_number),
                "label": f"v{int(version_number)}",
                "date": submitted_at.date().isoformat() if submitted_at else None,
                "score": round(_clamp(float(alignment_score)), 1),
                "sort_timestamp": submitted_at.timestamp() if submitted_at else int(version_number),
            }
            for version_number, submitted_at, alignment_score in report_rows
        ]
        log_rows = (await self.db.execute(
            select(InternshipWorkLog.work_date, InternshipWorkLog.hours_worked)
            .join(InternshipPlacement, InternshipPlacement.id == InternshipWorkLog.placement_id)
            .where(
                InternshipWorkLog.student_id == student_profile_id,
                InternshipPlacement.institution_id == self.institution_id,
                InternshipWorkLog.institution_id == self.institution_id,
                InternshipWorkLog.status.in_(("SUBMITTED", "REVIEWED", "INDUSTRY_REVIEWED")),
            )
            .order_by(InternshipWorkLog.work_date.asc())
        )).all()
        weekly_hours: dict[date, float] = defaultdict(float)
        for work_date, hours in log_rows:
            weekly_hours[_week_start(work_date)] += float(hours or 0)
        return {
            "report_versions": versions,
            "weekly_logs": [
                {"week": week.isoformat(), "hours": round(hours, 1)}
                for week, hours in sorted(weekly_hours.items())
            ],
            "hours_completed": round(sum(hours for _, hours in log_rows), 1),
        }

    async def compute_student_performance(
        self, student_profile_id: int, visible_profile_ids: set[int] | None = None
    ) -> dict:
        students, metrics, _ = await self._batch(visible_profile_ids)
        index = next((i for i, row in enumerate(students) if row["id"] == int(student_profile_id)), None)
        if index is None:
            raise LookupError("Student not found in this institution")
        selected = students[index]
        metric = metrics[index]
        cohort_avg = {
            key: round(mean(item[key] for item in metrics), 1) if metrics else 0.0
            for key in PILLAR_WEIGHTS
        }
        overall_values = [item["overall_performance_score"] for item in metrics]
        percentile = _percentile(overall_values, metric["overall_performance_score"])
        tip_map = {
            "Skills": "Ask a mentor to verify your demonstrated skills, then tag them in reviewed project or internship work logs.",
            "Profile & Academics": "Complete missing profile fields, add a SHA-256 archived resume, and keep academic records current.",
            "Internship Execution": "Submit weekly work logs on time and complete all three reviewer feedback cycles.",
            "Experience & Portfolio": "Add verifiable projects/certifications and submit experiential evidence for NAAC mentor verification.",
        }
        timeline, collective = await self._weekly_trends(students, metrics)
        report_progress = await self._load_report_progress(selected["id"])
        return {
            "student_id": selected["canonical_student_id"],
            "student_profile_id": selected["id"],
            "student_name": selected["name"],
            "overall_performance_score": metric["overall_performance_score"],
            "tier": metric["tier"],
            "pillars": {key: metric[key] for key in PILLAR_WEIGHTS},
            "cohort_avg_pillars": cohort_avg,
            "percentile_rank": percentile,
            "weekly_performance_timeline": timeline.get(selected["id"], []),
            "report_versions": report_progress["report_versions"],
            "weekly_logs": report_progress["weekly_logs"],
            "hours_completed": report_progress["hours_completed"],
            "weakest_pillar": metric["weakest_pillar"],
            "actionable_boost_tip": tip_map[metric["weakest_pillar"]],
            "data_coverage": metric["data_coverage"],
            "metrics": metric["metrics"],
            "cohort_collective": collective,
        }

    async def compute_collective_performance(self, *, names_visible: bool = False, visible_profile_ids: set[int] | None = None) -> dict:
        students, metrics, _ = await self._batch(visible_profile_ids)
        if not students:
            return {
                "collective_kpis": {
                    "cohort_avg_performance": 0.0, "avg_skill_score": 0.0,
                    "avg_profile_score": 0.0, "avg_internship_score": 0.0,
                    "avg_experience_score": 0.0, "total_students_evaluated": 0,
                },
                "score_distribution_histogram": [
                    {"bucket": bucket, "count": 0}
                    for bucket in ("0-49", "50-69", "70-84", "85-100")
                ],
                "collective_weekly_trend": [],
                "pillar_scatter_correlation": [],
            }
        overall = [item["overall_performance_score"] for item in metrics]
        kpis = {
            "cohort_avg_performance": round(mean(overall), 1),
            "avg_skill_score": round(mean(item["skill_score"] for item in metrics), 1),
            "avg_profile_score": round(mean(item["profile_score"] for item in metrics), 1),
            "avg_internship_score": round(mean(item["internship_score"] for item in metrics), 1),
            "avg_experience_score": round(mean(item["experience_score"] for item in metrics), 1),
            "total_students_evaluated": len(students),
        }
        buckets = (
            ("0-49", lambda score: 0 <= score < 50),
            ("50-69", lambda score: 50 <= score < 70),
            ("70-84", lambda score: 70 <= score < 85),
            ("85-100", lambda score: 85 <= score <= 100),
        )
        histogram = [
            {"bucket": bucket, "count": sum(1 for score in overall if predicate(score))}
            for bucket, predicate in buckets
        ]
        scatter = []
        visible = visible_profile_ids if visible_profile_ids is not None else {row["id"] for row in students}
        for index, (student, metric) in enumerate(zip(students, metrics), start=1):
            if student["id"] not in visible:
                continue
            scatter.append({
                "student_label": student["name"] if names_visible else f"Student #{index}",
                "skill_score": metric["skill_score"],
                "internship_score": metric["internship_score"],
                "experience_score": metric["experience_score"],
                "overall_score": metric["overall_performance_score"],
            })
        timeline = await self._weekly_trends(students, metrics)
        return {
            "collective_kpis": kpis,
            "score_distribution_histogram": histogram,
            "collective_weekly_trend": timeline[1],
            "pillar_scatter_correlation": scatter,
        }

    async def _weekly_trends(self, students: list[dict], metrics: list[dict]) -> tuple[dict[int, list[dict]], list[dict]]:
        if not students:
            return {}, []
        now = date.today()
        first_week = _week_start(now - timedelta(weeks=WEEK_COUNT - 1))
        weeks = [first_week + timedelta(weeks=index) for index in range(WEEK_COUNT)]
        profile_ids = [row["id"] for row in students]
        weekly_logs = (await self.db.execute(
            select(InternshipWorkLog.student_id, InternshipWorkLog.work_date, InternshipWorkLog.hours_worked)
            .where(
                InternshipWorkLog.student_id.in_(profile_ids),
                (InternshipWorkLog.institution_id == self.institution_id) | InternshipWorkLog.institution_id.is_(None),
                InternshipWorkLog.status.in_(("SUBMITTED", "REVIEWED", "INDUSTRY_REVIEWED")),
                InternshipWorkLog.work_date >= first_week,
            )
        )).all()
        weekly_counts = defaultdict(float)
        for student_id, work_date, hours in weekly_logs:
            weekly_counts[(int(student_id), _week_start(work_date))] += float(hours or 0)
        weekly_p90: dict[date, float] = {}
        for week in weeks:
            weekly_values = [weekly_counts.get((row["id"], week), 0.0) for row in students]
            weekly_p90[week] = _p90(weekly_values) if any(weekly_values) else 0.0

        individual: dict[int, list[dict]] = {}
        collective = []
        for row, metric in zip(students, metrics):
            entries = []
            for week in weeks:
                hours = weekly_counts.get((row["id"], week), 0.0)
                # Weekly time-series score is based on observed work/portfolio progress.
                # Static dimensions are held as-of-current until history is persisted.
                execution = _clamp(hours / weekly_p90[week] * 100.0) if weekly_p90[week] > 0 else 0.0
                internship_idx = round(0.35 * execution + 0.65 * metric["internship_score"], 1)
                entries.append({
                    "week": week.isoformat(),
                    "overall_index": round(
                        0.25 * metric["skill_score"] + 0.20 * metric["profile_score"]
                        + 0.35 * internship_idx + 0.20 * metric["experience_score"], 1,
                    ),
                    "skill_idx": metric["skill_score"],
                    "internship_idx": internship_idx,
                    "experience_idx": metric["experience_score"],
                })
            individual[row["id"]] = entries
        for index, week in enumerate(weeks):
            collective.append({
                "week": week.isoformat(),
                "avg_overall": round(mean(individual[row["id"]][index]["overall_index"] for row in students), 1),
                "avg_skill": round(mean(metric["skill_score"] for metric in metrics), 1),
                "avg_profile": round(mean(metric["profile_score"] for metric in metrics), 1),
                "avg_internship": round(mean(individual[row["id"]][index]["internship_idx"] for row in students), 1),
                "avg_experience": round(mean(metric["experience_score"] for metric in metrics), 1),
            })
        for row in students:
            for item in individual[row["id"]]:
                item["cohort_avg_index"] = next(
                    trend["avg_overall"] for trend in collective if trend["week"] == item["week"]
                )
        return individual, collective


async def compute_student_performance(
    db: AsyncSession, institution_id: str, student_profile_id: int,
    *, visible_profile_ids: set[int] | None = None,
) -> dict:
    return await StudentPerformanceModel(db, institution_id).compute_student_performance(
        student_profile_id, visible_profile_ids=visible_profile_ids
    )


async def compute_collective_performance(
    db: AsyncSession, institution_id: str, *, names_visible: bool = False,
    visible_profile_ids: set[int] | None = None,
) -> dict:
    return await StudentPerformanceModel(db, institution_id).compute_collective_performance(
        names_visible=names_visible, visible_profile_ids=visible_profile_ids,
    )


# Unified student metrics interface. The existing four-pillar model remains the sole
# computation engine; this adapter enriches its canonical payload without introducing
# a second set of scoring rules.
async def compute_student_comprehensive_metrics(
    db: AsyncSession, institution_id: str, student_profile_id: int, *,
    visible_profile_ids: set[int] | None = None,
) -> dict[str, Any]:
    """Build the canonical student view from one tenant-scoped cohort snapshot."""
    from app.models.academic import Account, Department, Programme, School, Student, StudentProfile
    from app.models.external_applications import StudentExternalApplication
    from app.models.faculty_tools import StudentRepositoryItem
    from app.models.internship import InternshipApplication, InternshipOpportunity, InternshipParticipation, InternshipProvider
    from app.models.naac import NaacStudentRecord
    from app.models.portfolio import StudentPortfolioEntry, StudentResume
    from app.models.storage import StorageFile

    engine = StudentPerformanceModel(db, institution_id)
    students, metrics, evidence_by_profile = await engine._batch(visible_profile_ids)
    index = next((i for i, row in enumerate(students) if int(row["id"]) == int(student_profile_id)), None)
    if index is None:
        raise LookupError("Student not found in this institution or mentorship scope")
    selected = students[index]
    metric = metrics[index]
    evidence = evidence_by_profile[int(student_profile_id)]
    profile, student, account = selected["profile"], selected["student"], selected["account"]
    record = (await db.execute(
        select(Department.name, Programme.name)
        .outerjoin(Department, Department.id == profile.department_id)
        .outerjoin(Programme, Programme.id == profile.programme_id)
        .outerjoin(School, School.id == Department.school_id)
        .where((Department.id.is_(None)) | (School.institution_id == institution_id))
    )).first()
    department_name = record[0] if record else None
    programme_name = record[1] if record else None

    portfolio = evidence["portfolio"]
    projects = _json_list(profile.projects_json)
    certifications = _json_list(profile.certifications_json)
    projects_count = max(len(projects), sum(1 for item in portfolio if item.kind == "project"))
    certifications_count = max(len(certifications), sum(1 for item in portfolio if item.kind == "certification"))
    verified_projects = sum(1 for item in portfolio if item.kind == "project" and item.is_verified)
    verified_certifications = sum(1 for item in portfolio if item.kind == "certification" and item.is_verified)
    verified_naac = list(evidence["naac"])
    participations = list(evidence["participations"])
    resume_hashes = [storage.sha256_hash for _, storage in evidence["resumes"]
                     if storage.sha256_hash and len(storage.sha256_hash) == 64
                     and all(ch in "0123456789abcdefABCDEF" for ch in storage.sha256_hash)]
    repository_items = (await db.scalars(select(StudentRepositoryItem).where(
        StudentRepositoryItem.institution_id == institution_id,
        StudentRepositoryItem.student_id == student.id,
    ))).all()
    resume_hashes.extend(item.sha256_hash for item in repository_items
                         if item.folder_category == "resumes_cv" and item.sha256_hash
                         and len(item.sha256_hash) == 64
                         and all(ch in "0123456789abcdefABCDEF" for ch in item.sha256_hash))
    resume_verified = bool(resume_hashes)

    internal_rows = (await db.execute(
        select(InternshipApplication, InternshipOpportunity, InternshipProvider)
        .join(InternshipOpportunity, InternshipOpportunity.id == InternshipApplication.opportunity_id)
        .join(InternshipProvider, InternshipProvider.id == InternshipOpportunity.provider_id)
        .where(InternshipApplication.student_id == profile.id,
               InternshipOpportunity.institution_id == institution_id)
        .order_by(InternshipApplication.applied_at.desc())
    )).all()
    external_rows = list(evidence["external_applications"])
    tracker_rows = list(evidence["tracker_applications"])
    def normalize_status(value: str | None) -> str:
        status = (value or "").strip().upper().replace("-", "_").replace(" ", "_")
        if status in {"SHORTLISTED", "UNDER_REVIEW"}: return "Shortlisted"
        if status in {"INTERVIEW", "INTERVIEW_SCHEDULED", "INTERVIEWING"}: return "Interview"
        if status in {"OFFER", "OFFERED", "ACCEPTED", "SELECTED"}: return "Offer"
        if status in {"REJECTED", "DECLINED"}: return "Rejected"
        return "Applied"
    applications: list[dict[str, Any]] = []
    for application, opportunity, provider in internal_rows:
        applications.append({"id": str(application.id), "source": "kairos",
            "company": provider.company_name, "role": opportunity.title, "country": None,
            "status": normalize_status(application.status),
            "applied_date": application.applied_at.date().isoformat() if application.applied_at else None,
            "deadline": opportunity.application_deadline.isoformat() if opportunity.application_deadline else None})
    for application in external_rows:
        applications.append({"id": str(application.id), "source": "external",
            "company": application.organization_name, "role": application.program_or_role_title,
            "country": application.country_or_location, "status": normalize_status(application.status),
            "applied_date": application.applied_date.isoformat() if application.applied_date else None,
            "deadline": application.deadline_date.isoformat() if application.deadline_date else None})
    for application in tracker_rows:
        applications.append({"id": str(application.id), "source": "external",
            "company": application.organization, "role": application.role_title,
            "country": application.location, "status": normalize_status(application.status),
            "applied_date": application.application_date.isoformat() if application.application_date else None,
            "deadline": None})
    status_counts = {status: sum(1 for item in applications if item["status"] == status)
                     for status in ("Applied", "Shortlisted", "Interview", "Offer", "Rejected")}

    overall = float(metric["overall_performance_score"] or 0)
    level = 1 if overall < 45 else 2 if overall < 65 else 3 if overall < 85 else 4
    level_labels = {1: "Foundation", 2: "Developing", 3: "Proficient", 4: "Industry Ready"}
    level_thresholds = {1: 45, 2: 65, 3: 85, 4: 100}
    xp = min(1000, verified_projects * 40 + verified_certifications * 25 + len(participations) * 60
             + len(verified_naac) * 30 + sum(1 for item in applications if item["status"] != "Applied") * 10
             + float(metric["metrics"].get("logged_hours", 0) or 0) * 2)
    naac_tier = "advanced" if overall >= 85 else "standard" if overall >= 55 else "remedial_support"
    weekly, trend = await engine._weekly_trends(students, metrics)
    latest_weekly = weekly.get(int(student_profile_id), [])
    benchmark = [{"week": item["week"], "avg_overall": item["avg_overall"],
                  "avg_internship": item["avg_internship"], "avg_experience": item["avg_experience"]} for item in trend]
    completeness = int(profile.profile_completeness_pct or 0)
    profile_summary = {
        "student_number": student.student_number, "department": department_name, "programme": programme_name,
        "semester": int(profile.current_semester or 1),
        "cgpa": float(profile.cgpa) if profile.cgpa is not None else metric["metrics"].get("cgpa"),
        "abc_id": profile.abc_id, "aadhaar_verified": bool(account.identity_verified),
        "skills": sorted(_skill_tokens(profile.skills)), "projects_count": projects_count,
        "certifications_count": certifications_count, "resume_verified": resume_verified,
        "resume_sha256": resume_hashes[0] if resume_hashes else None,
        "linkedin_url": profile.linkedin_url, "github_url": profile.github_url,
        "portfolio_url": profile.portfolio_url, "bio": profile.bio,
        "profile_completeness_pct": completeness, "complete": bool(profile.is_profile_complete),
    }
    coverage = dict(metric["data_coverage"])
    coverage["hours_completed"] = float(metric["metrics"].get("logged_hours", 0) or 0)
    return {
        "student_id": selected["canonical_student_id"], "student_profile_id": int(student_profile_id),
        "student_name": selected["name"], "overall_performance_score": overall, "tier": metric["tier"],
        "pillars": {key: metric[key] for key in PILLAR_WEIGHTS}, "cohort_avg_pillars": {
            key: round(mean(item[key] for item in metrics), 1) if metrics else 0.0 for key in PILLAR_WEIGHTS},
        "percentile_rank": _percentile([item["overall_performance_score"] for item in metrics], overall),
        "weekly_performance_timeline": latest_weekly, "weekly_performance_series": latest_weekly,
        "report_versions": (await engine._load_report_progress(int(student_profile_id)))["report_versions"],
        "weekly_logs": (await engine._load_report_progress(int(student_profile_id)))["weekly_logs"],
        "hours_completed": coverage["hours_completed"], "weakest_pillar": metric["weakest_pillar"],
        "actionable_boost_tip": "Review the lowest pillar and complete its recommended evidence actions.",
        "data_coverage": coverage, "metrics": metric["metrics"],
        "student_level": {"level": level, "label": f"Level {level} • {level_labels[level]}",
            "xp_points": int(xp), "next_level_threshold": level_thresholds[level],
            "progress_pct": round(min(100, overall / level_thresholds[level] * 100), 1)},
        "experience_score": float(metric["experience_score"]),
        "experience_breakdown": {"projects": projects_count, "certifications": certifications_count,
            "verified_projects": verified_projects, "verified_certifications": verified_certifications,
            "internship_participations": len(participations), "verified_naac_records": len(verified_naac),
            "naac_criteria": sorted({item.naac_criterion for item in verified_naac})},
        "experience_evidence": {"projects": projects_count, "certifications": certifications_count,
            "internship_participations": len(participations), "verified_naac_records": len(verified_naac),
            "verified_repository_items": sum(1 for item in repository_items if item.is_verified_by_faculty)},
        "learner_tier": naac_tier, "complete_profile": profile_summary,
        "all_applications": applications, "application_status_counts": status_counts,
        "cohort_avg_series": benchmark, "cohort_avg_pillars": {
            key: round(mean(item[key] for item in metrics), 1) if metrics else 0.0 for key in PILLAR_WEIGHTS},
    }

    async def _weekly_trends(self, students: list[dict], metrics: list[dict]) -> tuple[dict[int, list[dict]], list[dict]]:
        if not students:
            return {}, []
        now = date.today()
        first_week = _week_start(now - timedelta(weeks=WEEK_COUNT - 1))
        weeks = [first_week + timedelta(weeks=index) for index in range(WEEK_COUNT)]
        profile_ids = [row["id"] for row in students]
        weekly_logs = (await self.db.execute(
            select(InternshipWorkLog.student_id, InternshipWorkLog.work_date, InternshipWorkLog.hours_worked)
            .where(
                InternshipWorkLog.student_id.in_(profile_ids),
                (InternshipWorkLog.institution_id == self.institution_id) | InternshipWorkLog.institution_id.is_(None),
                InternshipWorkLog.status.in_(("SUBMITTED", "REVIEWED", "INDUSTRY_REVIEWED")),
                InternshipWorkLog.work_date >= first_week,
            )
        )).all()
        weekly_counts = defaultdict(float)
        for student_id, work_date, hours in weekly_logs:
            weekly_counts[(int(student_id), _week_start(work_date))] += float(hours or 0)
        weekly_p90: dict[date, float] = {}
        for week in weeks:
            weekly_values = [weekly_counts.get((row["id"], week), 0.0) for row in students]
            weekly_p90[week] = _p90(weekly_values) if any(weekly_values) else 0.0

        individual: dict[int, list[dict]] = {}
        collective = []
        for row, metric in zip(students, metrics):
            entries = []
            for week in weeks:
                hours = weekly_counts.get((row["id"], week), 0.0)
                # Weekly time-series score is based on observed work/portfolio progress.
                # Static dimensions are held as-of-current until history is persisted.
                execution = _clamp(hours / weekly_p90[week] * 100.0) if weekly_p90[week] > 0 else 0.0
                internship_idx = round(0.35 * execution + 0.65 * metric["internship_score"], 1)
                entries.append({
                    "week": week.isoformat(),
                    "overall_index": round(
                        0.25 * metric["skill_score"] + 0.20 * metric["profile_score"]
                        + 0.35 * internship_idx + 0.20 * metric["experience_score"], 1,
                    ),
                    "skill_idx": metric["skill_score"],
                    "internship_idx": internship_idx,
                    "experience_idx": metric["experience_score"],
                })
            individual[row["id"]] = entries
        for index, week in enumerate(weeks):
            collective.append({
                "week": week.isoformat(),
                "avg_overall": round(mean(individual[row["id"]][index]["overall_index"] for row in students), 1),
                "avg_skill": round(mean(metric["skill_score"] for metric in metrics), 1),
                "avg_profile": round(mean(metric["profile_score"] for metric in metrics), 1),
                "avg_internship": round(mean(individual[row["id"]][index]["internship_idx"] for row in students), 1),
                "avg_experience": round(mean(metric["experience_score"] for metric in metrics), 1),
            })
        for row in students:
            for item in individual[row["id"]]:
                item["cohort_avg_index"] = next(
                    trend["avg_overall"] for trend in collective if trend["week"] == item["week"]
                )
        return individual, collective


async def compute_student_performance(
    db: AsyncSession, institution_id: str, student_profile_id: int,
    *, visible_profile_ids: set[int] | None = None,
) -> dict:
    return await StudentPerformanceModel(db, institution_id).compute_student_performance(
        student_profile_id, visible_profile_ids=visible_profile_ids
    )


async def compute_collective_performance(
    db: AsyncSession, institution_id: str, *, names_visible: bool = False,
    visible_profile_ids: set[int] | None = None,
) -> dict:
    return await StudentPerformanceModel(db, institution_id).compute_collective_performance(
        names_visible=names_visible, visible_profile_ids=visible_profile_ids,
    )


# Unified student metrics interface. The existing four-pillar model remains the sole
# computation engine; this adapter enriches its canonical payload without introducing
# a second set of scoring rules.
async def compute_student_comprehensive_metrics(
    db: AsyncSession,
    institution_id: str,
    student_profile_id: int,
    *,
    visible_profile_ids: set[int] | None = None,
) -> dict[str, Any]:
    from app.models.academic import Department, Programme, School, Student, StudentProfile, Account
    from app.models.external_applications import StudentExternalApplication
    from app.models.internship import InternshipApplication, InternshipOpportunity, InternshipProvider
    from app.models.portfolio import StudentPortfolioEntry, StudentResume
    from app.models.faculty_tools import StudentRepositoryItem
    from app.models.storage import StorageFile
    from app.models.naac import NaacStudentRecord

    engine = StudentPerformanceModel(db, institution_id)
    students, raw_metrics, evidence_map = await engine._batch(visible_profile_ids)
    selected_index = next((i for i, row in enumerate(students) if row["id"] == int(student_profile_id)), None)
    if selected_index is None:
        raise LookupError("Student not found in this institution")
    selected_row = students[selected_index]
    selected_metric = raw_metrics[selected_index]
    cohort_avg = {key: round(mean(item[key] for item in raw_metrics), 1) if raw_metrics else 0.0 for key in PILLAR_WEIGHTS}
    timeline_map, collective_trend = await engine._weekly_trends(students, raw_metrics)
    report_progress = await engine._load_report_progress(int(student_profile_id))
    tip_map = {
        "Skills": "Verify demonstrated skills and link them to reviewed work.",
        "Profile & Academics": "Complete profile fields and keep academic records current.",
        "Internship Execution": "Submit work logs and weekly reviews on time.",
        "Experience & Portfolio": "Add verifiable projects, certifications and NAAC evidence.",
    }
    weakest = selected_metric["weakest_pillar"]
    base = {
        "student_id": selected_row["canonical_student_id"],
        "student_profile_id": int(student_profile_id),
        "student_name": selected_row["name"],
        "overall_performance_score": selected_metric["overall_performance_score"],
        "tier": selected_metric["tier"],
        "pillars": {key: selected_metric[key] for key in PILLAR_WEIGHTS},
        "cohort_avg_pillars": cohort_avg,
        "percentile_rank": _percentile([item["overall_performance_score"] for item in raw_metrics], selected_metric["overall_performance_score"]),
        "weekly_performance_timeline": timeline_map.get(int(student_profile_id), []),
        "report_versions": report_progress["report_versions"], "weekly_logs": report_progress["weekly_logs"],
        "hours_completed": report_progress["hours_completed"], "weakest_pillar": weakest,
        "actionable_boost_tip": tip_map[weakest], "data_coverage": selected_metric["data_coverage"],
        "metrics": selected_metric["metrics"],
    }
    record = (await db.execute(
        select(StudentProfile, Student, Account, Department, Programme)
        .join(Student, Student.id == StudentProfile.student_id)
        .join(Account, Account.id == StudentProfile.account_id)
        .outerjoin(Department, Department.id == StudentProfile.department_id)
        .outerjoin(Programme, Programme.id == StudentProfile.programme_id)
        .join(School, School.id == Department.school_id)
        .where(StudentProfile.id == int(student_profile_id), School.institution_id == institution_id)
    )).first()
    if record is None:
        raise LookupError("Student not found in this institution")
    profile, student, account, department, programme = record
    if visible_profile_ids is not None and int(profile.id) not in visible_profile_ids:
        raise LookupError("Student is not visible in this mentorship scope")

    skills = _skill_tokens(profile.skills)
    projects = _json_list(profile.projects_json)
    certifications = _json_list(profile.certifications_json)
    portfolio_rows = (await db.scalars(select(StudentPortfolioEntry).where(
        StudentPortfolioEntry.student_profile_id == profile.id
    ))).all()
    repository_rows = (await db.scalars(select(StudentRepositoryItem).where(
        StudentRepositoryItem.institution_id == institution_id,
        StudentRepositoryItem.student_id == student.id,
    ))).all()
    projects_count = max(len(projects), sum(1 for item in portfolio_rows if item.kind == "project"))
    certifications_count = max(len(certifications), sum(1 for item in portfolio_rows if item.kind == "certification"))
    resume_rows = (await db.execute(
        select(StorageFile.sha256_hash).join(StudentResume, StudentResume.storage_file_id == StorageFile.id)
        .where(StudentResume.student_profile_id == profile.id)
    )).all()
    resume_hashes = [
        value for (value,) in resume_rows
        if value and len(value) == 64 and all(ch in "0123456789abcdefABCDEF" for ch in value)
    ]
    repository_resume_hashes = [
        item.sha256_hash for item in repository_rows
        if item.folder_category == "resumes_cv" and item.sha256_hash
        and len(item.sha256_hash) == 64
        and all(ch in "0123456789abcdefABCDEF" for ch in item.sha256_hash)
    ]
    resume_hashes.extend(repository_resume_hashes)
    resume_verified = bool(resume_hashes)

