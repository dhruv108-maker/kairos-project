"""Deterministic, tenant-scoped student and mentor analytics.

All signals are derived from persisted Kairos records. Missing source fields remain
explicitly unavailable rather than being inferred from unrelated activity.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from math import sqrt
from statistics import median
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import account_roles, require_role
from app.models.academic import Account, FacultyProfile, Student, StudentProfile
from app.models.evaluation import (
    EvaluationStageResult, EvaluationWorkflow, FinalEvaluationOutcome,
    GriffinEvaluation, GriffinResultSnapshot, ReportSubmission, ReportVersion,
)
from app.models.external_applications import StudentExternalApplication
from app.models.institutions import InstitutionMembership
from app.models.internship import (
    InternshipApplication, InternshipOpportunity, InternshipParticipation,
    InternshipWorkLog, InternshipWeeklyFeedback, RecruitmentStageEvent,
    IndustryMentorAssignment,
)
from app.models.mentorship import FacultyStudentMentorship
from app.modules.shared.tenant_context import TenantContext


WEEKDAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
RUBRIC_ALIASES = {
    "methodology": "Methodology",
    "technicaldepth": "Technical Depth",
    "evidencedepth": "Evidence",
    "evidence": "Evidence",
    "reflection": "Reflection",
    "clarity": "Clarity",
}


def _number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def _median(values: list[float]) -> float | None:
    return round(float(median(values)), 2) if values else None


def _pearson(points: list[tuple[float, float]]) -> float | None:
    if len(points) < 2:
        return None
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    mean_x = sum(xs) / len(xs)
    mean_y = sum(ys) / len(ys)
    numerator = sum((x - mean_x) * (y - mean_y) for x, y in points)
    denominator = sqrt(sum((x - mean_x) ** 2 for x in xs) * sum((y - mean_y) ** 2 for y in ys))
    return round(numerator / denominator, 3) if denominator else None


def _normal_key(value: str) -> str:
    return "".join(character.lower() for character in value if character.isalnum())


def _rubric_scores(payload: Any) -> dict[str, float]:
    scores: dict[str, float] = {}

    def visit(value: Any) -> None:
        if isinstance(value, dict):
            for key, item in value.items():
                normalized = _normal_key(str(key))
                label = RUBRIC_ALIASES.get(normalized)
                score = _number(item)
                if label and score is not None and 0 <= score <= 100:
                    scores[label] = score
                if isinstance(item, dict):
                    title = item.get("title") or item.get("name") or item.get("dimension")
                    nested_score = _number(item.get("score") or item.get("value") or item.get("rating"))
                    if title and nested_score is not None:
                        mapped = RUBRIC_ALIASES.get(_normal_key(str(title)))
                        if mapped and 0 <= nested_score <= 100:
                            scores[mapped] = nested_score
                visit(item)
        elif isinstance(value, list):
            for item in value:
                visit(item)

    visit(payload)
    return scores


def _consistency(log_dates: list[date], today: date) -> dict[str, Any]:
    unique_dates = set(log_dates)
    recent_days = [today - timedelta(days=offset) for offset in range(14)]
    logged_days = sum(day in unique_dates for day in recent_days)
    ratio = logged_days / 14
    streak = 0
    cursor = today
    if cursor not in unique_dates and cursor - timedelta(days=1) in unique_dates:
        cursor -= timedelta(days=1)
    while cursor in unique_dates:
        streak += 1
        cursor -= timedelta(days=1)

    weekday_counts = Counter(day.weekday() for day in log_dates if day >= today - timedelta(days=55))
    maximum = max(weekday_counts.values(), default=0)
    weekday_distribution = [
        {"day": label, "count": weekday_counts.get(index, 0),
         "intensity": round(weekday_counts.get(index, 0) / maximum, 3) if maximum else 0.0}
        for index, label in enumerate(WEEKDAYS)
    ]
    # A transparent deterministic score: 80% recent-day coverage and 20% streak cap.
    score = round(ratio * 80 + min(streak, 7) / 7 * 20, 1)
    return {
        "consistency_score": score,
        "rolling_14_day_ratio": round(ratio, 3),
        "rolling_14_day_logged_days": logged_days,
        "current_streak_days": streak,
        "weekday_distribution": weekday_distribution,
    }


class DSInsightsService:
    def __init__(self, db: AsyncSession, tenant: TenantContext, now: datetime | None = None):
        self.db = db
        self.tenant = tenant
        self.now = now or datetime.utcnow()
        self.today = self.now.date()

    async def _student_profile(self, account: Account) -> StudentProfile:
        profile = await self.db.scalar(
            select(StudentProfile)
            .join(Student, Student.id == StudentProfile.student_id)
            .join(InstitutionMembership, InstitutionMembership.account_id == StudentProfile.account_id)
            .where(
                StudentProfile.account_id == str(account.id),
                InstitutionMembership.institution_id == self.tenant.institution_id,
                InstitutionMembership.status == "ACTIVE",
                InstitutionMembership.role == "STUDENT",
            )
        )
        if profile is None:
            from fastapi import HTTPException
            raise HTTPException(status_code=403, detail="Student profile is not active in this institution")
        return profile

    async def _participations(self, profile_id: int) -> list[InternshipParticipation]:
        return list((await self.db.scalars(
            select(InternshipParticipation).where(
                InternshipParticipation.institution_id == self.tenant.institution_id,
                InternshipParticipation.student_id == profile_id,
            )
        )).all())

    async def _logs(self, profile_id: int, participation_ids: list[int]) -> list[InternshipWorkLog]:
        query = select(InternshipWorkLog).where(
            InternshipWorkLog.student_id == profile_id,
            InternshipWorkLog.institution_id == self.tenant.institution_id,
        )
        if participation_ids:
            query = query.where(InternshipWorkLog.participation_id.in_(participation_ids))
        else:
            query = query.where(InternshipWorkLog.id == "__no_participation__")
        return list((await self.db.scalars(query.order_by(InternshipWorkLog.work_date.asc()))).all())

    async def _weekly_work(self, profile_id: int, participation_ids: list[int]) -> list[dict[str, Any]]:
        """Aggregate persisted work-log hours and review outcomes by ISO week."""
        if not participation_ids:
            return []
        logs = list((await self.db.scalars(
            select(InternshipWorkLog).where(
                InternshipWorkLog.institution_id == self.tenant.institution_id,
                InternshipWorkLog.student_id == profile_id,
                InternshipWorkLog.participation_id.in_(participation_ids),
            ).order_by(InternshipWorkLog.work_date.asc())
        )).all())
        weeks: dict[tuple[int, int], dict[str, Any]] = {}
        for log in logs:
            work_day = log.log_date or log.work_date
            if work_day is None:
                continue
            iso = work_day.isocalendar()
            key = (iso.year, iso.week)
            bucket = weeks.setdefault(key, {
                "week_label": f"Week {iso.week}",
                "week_start": (work_day - timedelta(days=work_day.weekday())).isoformat(),
                "hours_logged": 0.0,
                "approved_logs": 0,
                "pending_logs": 0,
                "revision_logs": 0,
                "total_logs": 0,
            })
            bucket["hours_logged"] += float(log.hours_worked or 0)
            bucket["total_logs"] += 1
            state = str(log.status).upper()
            if state in {"REVIEWED", "INDUSTRY_REVIEWED"}:
                bucket["approved_logs"] += 1
            elif state == "SUBMITTED":
                bucket["pending_logs"] += 1
        rows = list(weeks.values())
        for row in rows:
            row["hours_logged"] = round(row["hours_logged"], 2)
            resolved = row["approved_logs"] + row["revision_logs"]
            row["quality_pct"] = round(row["approved_logs"] / resolved * 100, 1) if resolved else None
            row["target_hours"] = 40
            row["target_basis"] = "illustrative_weekly_reference"
            row["pending_logs"] = max(0, row["total_logs"] - resolved)
        return rows[-12:]

    async def _griffin(self, profile_id: int, participation_ids: list[int]) -> list[dict[str, Any]]:
        if not participation_ids:
            return []
        rows = (await self.db.execute(
            select(ReportVersion, GriffinEvaluation, GriffinResultSnapshot, ReportSubmission)
            .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
            .join(InternshipParticipation, InternshipParticipation.placement_id == ReportSubmission.placement_id)
            .join(GriffinEvaluation, GriffinEvaluation.report_version_id == ReportVersion.id)
            .outerjoin(GriffinResultSnapshot, GriffinResultSnapshot.griffin_evaluation_id == GriffinEvaluation.id)
            .where(
                InternshipParticipation.institution_id == self.tenant.institution_id,
                InternshipParticipation.student_id == profile_id,
                InternshipParticipation.id.in_(participation_ids),
                GriffinEvaluation.current_status == "COMPLETED",
            )
            .order_by(ReportVersion.version_number.asc(), GriffinEvaluation.created_at.asc())
        )).all()
        results: list[dict[str, Any]] = []
        for version, evaluation, snapshot, submission in rows:
            score = float(snapshot.alignment_score) if snapshot else None
            dimensions = _rubric_scores(snapshot.raw_griffin_result if snapshot else None)
            if snapshot:
                dimensions.update(_rubric_scores(snapshot.extracted_evidence_summary))
            results.append({
                "version_number": version.version_number,
                "score": score,
                "dimensions": dimensions,
                "created_at": evaluation.created_at,
                "submission_id": submission.id,
            })
        return results

    async def _rubric_benchmark(self, profile: StudentProfile) -> dict[str, Any]:
        statement = (
            select(GriffinResultSnapshot)
            .join(GriffinEvaluation, GriffinEvaluation.id == GriffinResultSnapshot.griffin_evaluation_id)
            .join(ReportVersion, ReportVersion.id == GriffinEvaluation.report_version_id)
            .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
            .join(InternshipParticipation, InternshipParticipation.placement_id == ReportSubmission.placement_id)
            .join(StudentProfile, StudentProfile.id == InternshipParticipation.student_id)
            .where(
                InternshipParticipation.institution_id == self.tenant.institution_id,
                GriffinEvaluation.current_status == "COMPLETED",
            )
        )
        if profile.cohort_id:
            statement = statement.where(StudentProfile.cohort_id == profile.cohort_id)
            scope = "cohort"
        else:
            scope = "institution"
        snapshots = list((await self.db.scalars(statement)).all())
        values: dict[str, list[float]] = defaultdict(list)
        for snapshot in snapshots:
            dimensions = _rubric_scores(snapshot.raw_griffin_result)
            dimensions.update(_rubric_scores(snapshot.extracted_evidence_summary))
            for name, score in dimensions.items():
                values[name].append(score)
        return {
            "scope": scope,
            "sample_size": len(snapshots),
            "dimensions": {
                name: round(sum(scores) / len(scores), 2) if scores else None
                for name, scores in values.items()
            },
        }

    async def student(self, account: Account) -> dict[str, Any]:
        await require_role(self.db, account, "student")
        profile = await self._student_profile(account)
        participations = await self._participations(profile.id)
        participation_ids = [item.id for item in participations]
        logs = await self._logs(profile.id, participation_ids)
        submitted_logs = [
            item for item in logs
            if str(item.status).upper() in {"SUBMITTED", "INDUSTRY_REVIEWED", "REVIEWED"}
        ]
        log_dates = [item.log_date or item.work_date for item in submitted_logs]
        consistency = _consistency(log_dates, self.today)

        weekly_work = await self._weekly_work(profile.id, participation_ids)
        observed_hours = [item["hours_logged"] for item in weekly_work]
        log_days = len(set(log_dates))
        span_days = max(1, (self.today - min(log_dates)).days + 1) if log_dates else 0
        activity_run_rate = round(log_days / span_days * 7, 2) if span_days else 0.0
        average_hours = round(sum(observed_hours) / len(observed_hours), 2) if observed_hours else None
        hours_pace = {
            "available": bool(observed_hours),
            "avg_hours_per_week": average_hours,
            "projected_end_hours": None,
            "required_target_hours": None,
            "pace_status": "observed" if observed_hours else "unavailable",
            "recommended_daily_hours": None,
            "activity_logs_per_week": activity_run_rate,
            "reason": (
                "Hours are summed from saved daily work logs. No weekly target is stored, so target pace is not calculated."
                if observed_hours else
                "No persisted work-log hour values are available for this period."
            ),
        }

        official = (await self.db.execute(
            select(InternshipApplication, InternshipOpportunity)
            .join(InternshipOpportunity, InternshipOpportunity.id == InternshipApplication.opportunity_id)
            .where(
                InternshipApplication.student_id == profile.id,
                InternshipOpportunity.institution_id == self.tenant.institution_id,
            )
        )).all()
        external = list((await self.db.scalars(
            select(StudentExternalApplication).where(
                StudentExternalApplication.institution_id == self.tenant.institution_id,
                StudentExternalApplication.student_id == profile.student_id,
            )
        )).all())
        applied_count = 0
        interview_count = 0
        offer_count = 0
        for application, _ in official:
            stage = str(application.recruitment_stage or application.status).lower()
            if stage not in {"draft", "drafting"}:
                applied_count += 1
            if stage in {"interview", "interviewing", "shortlisted", "technical"}:
                interview_count += 1
            if stage in {"offer", "offered", "accepted", "selected"}:
                offer_count += 1
        external_applied = external_interview = external_offer = 0
        stale_followups: list[str] = []
        for application in external:
            stage = application.status.lower()
            if stage != "drafting":
                external_applied += 1
            if stage == "interview":
                external_interview += 1
            if stage == "offer":
                external_offer += 1
            if stage in {"applied", "follow_up_sent"} and application.applied_date:
                if (self.today - application.applied_date).days >= 10:
                    stale_followups.append(application.organization_name)

        application_ids = [application.id for application, _ in official]
        event_rows = []
        if application_ids:
            event_rows = list((await self.db.scalars(
                select(RecruitmentStageEvent).where(
                    RecruitmentStageEvent.application_id.in_(application_ids),
                    RecruitmentStageEvent.to_stage.in_({"INTERVIEW", "OFFER", "OFFERED", "ACCEPTED"}),
                )
            )).all())
        applied_by_id = {application.id: application.applied_at for application, _ in official}
        turnaround = [
            (event.created_at - applied_by_id[event.application_id]).total_seconds() / 86400
            for event in event_rows
            if event.application_id in applied_by_id and event.created_at >= applied_by_id[event.application_id]
        ]
        next_action = (
            f"{len(stale_followups)} external application(s) have passed 10 days without follow-up."
            if stale_followups else
            "Review the oldest open application and schedule a follow-up if its response window has passed."
        )
        funnel = {
            "kairos": {
                "applied": applied_count,
                "interviews": interview_count,
                "offers": offer_count,
                "applied_to_interview_rate": round(interview_count / applied_count * 100, 1) if applied_count else None,
                "interview_to_offer_rate": round(offer_count / interview_count * 100, 1) if interview_count else None,
            },
            "external": {
                "applied": external_applied,
                "interviews": external_interview,
                "offers": external_offer,
                "applied_to_interview_rate": round(external_interview / external_applied * 100, 1) if external_applied else None,
                "interview_to_offer_rate": round(external_offer / external_interview * 100, 1) if external_interview else None,
                "stale_follow_up_count": len(stale_followups),
            },
            "median_response_turnaround_days": _median(turnaround),
            "next_best_action": next_action,
        }

        griffin = await self._griffin(profile.id, participation_ids)
        score_rows = [item for item in griffin if item["score"] is not None]
        trajectory = [{
            "version": item["version_number"],
            "score": item["score"],
        } for item in score_rows]
        delta = round(score_rows[-1]["score"] - score_rows[0]["score"], 2) if len(score_rows) > 1 else None
        latest_dimensions = score_rows[-1]["dimensions"] if score_rows else {}
        benchmark = await self._rubric_benchmark(profile)
        resolved_logs = [item for item in logs if str(item.status).upper() in {"REVIEWED", "INDUSTRY_REVIEWED"}]
        reviewed_logs = [item for item in logs if str(item.status).upper() in {"REVIEWED", "INDUSTRY_REVIEWED"}]
        approval_pct = round(len(resolved_logs) / len(reviewed_logs) * 100, 1) if reviewed_logs else None
        mentor_rows = (await self.db.scalars(select(InternshipWeeklyFeedback).where(
            InternshipWeeklyFeedback.institution_id == self.tenant.institution_id,
            InternshipWeeklyFeedback.participation_id.in_(participation_ids or [-1]),
            InternshipWeeklyFeedback.reviewer_type == "industry_mentor",
            InternshipWeeklyFeedback.status == "submitted",
        ))).all()
        ratings = [float(item.overall_rating) for item in mentor_rows if item.overall_rating is not None]
        mentor_average = round(sum(ratings) / len(ratings), 2) if ratings else None
        mentor_score = round(mentor_average * 20, 1) if mentor_average is not None else None
        academic_score = round(float(profile.cgpa) * 10, 1) if profile.cgpa is not None else None
        skills_count = len({str(item).strip().lower() for item in (profile.skills or []) if str(item).strip()})
        skill_score = min(100.0, round(skills_count * 12.5, 1)) if skills_count else None
        quality_dimensions = [
            {"dimension": "Work Consistency", "score": consistency["consistency_score"],
             "cohort_avg": None, "improvement_tip": "Keep a steady submission rhythm across the week."},
            {"dimension": "Report Depth & Evidence", "score": latest_dimensions.get("Evidence"),
             "cohort_avg": benchmark["dimensions"].get("Evidence"), "improvement_tip": "Add traceable sources, results and evidence for each key claim."},
            {"dimension": "Industry Mentor Approval", "score": mentor_score, "source_rating": mentor_average,
             "cohort_avg": None, "improvement_tip": "Submit complete logs early and respond to mentor revision requests."},
            {"dimension": "Academic Standing", "score": academic_score, "source_cgpa": float(profile.cgpa) if profile.cgpa is not None else None,
             "cohort_avg": None, "improvement_tip": "Protect your semester CGPA and address weak subjects before examinations."},
            {"dimension": "Skill & Job Readiness", "score": skill_score, "evidence_skill_count": skills_count,
             "cohort_avg": None, "improvement_tip": "Add specific, evidence-backed skills and projects to your portfolio."},
        ]
        dimensions = [
            {"dimension": name, "score": latest_dimensions.get(name)}
            for name in ("Methodology", "Technical Depth", "Evidence", "Reflection", "Clarity")
        ]
        available_dimensions = [item for item in dimensions if item["score"] is not None]
        lowest = min(available_dimensions, key=lambda item: item["score"]) if available_dimensions else None

        composite_inputs = [
            (hours_pace["avg_hours_per_week"] / 40 * 100 if hours_pace["avg_hours_per_week"] is not None else None, 0.20),
            (approval_pct, 0.20),
            (score_rows[-1]["score"] if score_rows else None, 0.25),
            (round(sum(ratings) / len(ratings) * 20, 1) if ratings else None, 0.15),
            (academic_score, 0.20),
        ]
        available_composite = [(max(0.0, min(100.0, value)), weight) for value, weight in composite_inputs if value is not None]
        composite_score = round(sum(value * weight for value, weight in available_composite) / sum(weight for _, weight in available_composite), 1) if available_composite else None
        composite_tier = (
            "Strong & Ahead of Schedule" if composite_score is not None and composite_score >= 85 else
            "On Track" if composite_score is not None and composite_score >= 70 else
            "Building Momentum" if composite_score is not None and composite_score >= 55 else
            "Needs Focus" if composite_score is not None else "Insufficient data"
        )

        return {
            "institution_id": self.tenant.institution_id,
            "student_id": profile.student_id,
            "hours_pace": hours_pace,
            "weekly_work_and_quality": {
                "items": weekly_work,
                "plain_summary": (
                    f"You logged {sum(item['hours_logged'] for item in weekly_work):.1f} hours across "
                    f"{len(weekly_work)} recorded week(s). The 40-hour line is an illustrative reference, not an institution-set target."
                    if weekly_work else "No weekly work-log hours have been recorded yet."
                ),
                "weekly_target_available": False,
                "reference_hours": 40,
                "reference_basis": "illustrative_only",
            },
            "report_and_academic_growth": [
                {"stage": f"Report v{item['version']}", "academic_score": None,
                 "report_quality": item["score"], "note": "Griffin report quality"}
                for item in trajectory
            ],
            "quality_dimensions": quality_dimensions,
            "overall_performance_index": {
                "score": composite_score, "tier": composite_tier,
                "explanation": f"Weighted from {len(available_composite)} available source metrics: hours pace (20%), log approval (20%), Griffin (25%), industry mentor rating (15%) and CGPA (20%). Missing sources are excluded and remaining weights are renormalised."
            },
            "logging_consistency": consistency,
            "applications": funnel,
            "griffin": {
                "trajectory": trajectory,
                "version_delta": delta,
                "rubric_dimensions": dimensions,
                "lowest_dimension": lowest,
                "recommendation": (
                    f"Prioritise {lowest['dimension']} in the next report revision."
                    if lowest else "Rubric dimension scores are not present in the persisted Griffin result."
                ),
            },
            "data_quality": {
                "submitted_log_count": len(submitted_logs),
                "active_participation_count": len([item for item in participations if item.status.lower() == "active"]),
                "hours_forecast_available": False,
            },
        }

    async def faculty(self, account: Account) -> dict[str, Any]:
        roles = {role.upper() for role in await account_roles(self.db, str(account.id))}
        if not roles.intersection({"FACULTY", "FACULTY_MENTOR"}):
            from fastapi import HTTPException
            raise HTTPException(status_code=403, detail="Faculty mentor role required")
        faculty = await self.db.scalar(
            select(FacultyProfile)
            .join(InstitutionMembership, InstitutionMembership.account_id == FacultyProfile.account_id)
            .where(
                FacultyProfile.account_id == str(account.id),
                InstitutionMembership.institution_id == self.tenant.institution_id,
                InstitutionMembership.status == "ACTIVE",
                InstitutionMembership.role.in_({"FACULTY", "FACULTY_MENTOR"}),
            )
        )
        if faculty is None:
            from fastapi import HTTPException
            raise HTTPException(status_code=403, detail="Active faculty membership required")

        assignments = (await self.db.execute(
            select(FacultyStudentMentorship, Student, StudentProfile, Account)
            .join(Student, Student.id == FacultyStudentMentorship.student_id)
            .join(StudentProfile, StudentProfile.student_id == Student.id)
            .join(Account, Account.id == Student.account_id)
            .join(InstitutionMembership, InstitutionMembership.account_id == Student.account_id)
            .where(
                FacultyStudentMentorship.institution_id == self.tenant.institution_id,
                FacultyStudentMentorship.faculty_id == faculty.id,
                FacultyStudentMentorship.is_active.is_(True),
                InstitutionMembership.institution_id == self.tenant.institution_id,
                InstitutionMembership.status == "ACTIVE",
                InstitutionMembership.role == "STUDENT",
            )
            .order_by(Account.full_name.asc())
        )).all()

        risk_rows: list[dict[str, Any]] = []
        detailed_rows: list[dict[str, Any]] = []
        weekly_totals: dict[tuple[int, int], dict[str, float]] = defaultdict(lambda: {
            "hours_pct_total": 0.0, "hours_pct_count": 0.0, "approved": 0.0,
            "reviewed": 0.0, "griffin": 0.0, "griffin_count": 0.0,
            "faculty_submitted": 0.0, "faculty_expected": 0.0,
        })
        correlation_points: list[tuple[float, float]] = []
        divergence: list[dict[str, Any]] = []
        turnaround_hours: list[float] = []
        review_load = 0
        for _, student, profile, student_account in assignments:
            participations = await self._participations(profile.id)
            ids = [item.id for item in participations]
            logs = await self._logs(profile.id, ids)
            submitted_dates = [
                item.log_date or item.work_date for item in logs
                if str(item.status).upper() in {"SUBMITTED", "INDUSTRY_REVIEWED", "REVIEWED"}
            ]
            last_log = max(submitted_dates) if submitted_dates else None
            days_since_log = (self.today - last_log).days if last_log else None
            consistency = _consistency(submitted_dates, self.today)
            feedback_rows = list((await self.db.scalars(
                select(InternshipWeeklyFeedback).where(
                    InternshipWeeklyFeedback.institution_id == self.tenant.institution_id,
                    InternshipWeeklyFeedback.participation_id.in_(ids or [-1]),
                )
            )).all())
            latest_week_by_participation: dict[int, int] = {}
            for item in feedback_rows:
                latest_week_by_participation[item.participation_id] = max(
                    latest_week_by_participation.get(item.participation_id, 0), item.week_number
                )
                if item.submitted_at and item.created_at and item.submitted_at >= item.created_at:
                    turnaround_hours.append((item.submitted_at - item.created_at).total_seconds() / 3600)

            missing_reviews: list[str] = []
            for participation in participations:
                week = latest_week_by_participation.get(participation.id)
                if week is None:
                    missing_reviews.extend(["student self-review", "faculty mentor review"])
                    continue
                week_rows = [item for item in feedback_rows if item.participation_id == participation.id and item.week_number == week]
                submitted_types = {item.reviewer_type.lower() for item in week_rows if item.status.lower() == "submitted"}
                for reviewer_type, label in (("student_self", "student self-review"), ("faculty_mentor", "faculty mentor review")):
                    if reviewer_type not in submitted_types:
                        missing_reviews.append(label)
                active_industry = await self.db.scalar(select(IndustryMentorAssignment.id).where(
                    IndustryMentorAssignment.institution_id == self.tenant.institution_id,
                    IndustryMentorAssignment.participation_id == participation.id,
                    IndustryMentorAssignment.is_active.is_(True),
                ))
                if active_industry and "industry_mentor" not in submitted_types:
                    missing_reviews.append("industry mentor review")

            griffin = await self._griffin(profile.id, ids)
            scores = [item for item in griffin if item["score"] is not None]
            latest_score = scores[-1]["score"] if scores else None
            score_delta = round(scores[-1]["score"] - scores[-2]["score"], 2) if len(scores) > 1 else None
            review_by_week: dict[tuple[int, int], dict[str, Any]] = defaultdict(dict)
            for review in feedback_rows:
                if review.status.lower() == "submitted":
                    review_by_week[(review.week_start.isocalendar().year, review.week_start.isocalendar().week)][review.reviewer_type.lower()] = review
            hours_by_week: dict[tuple[int, int], dict[str, float]] = defaultdict(lambda: {"hours": 0.0, "approved": 0.0, "pending": 0.0, "revision": 0.0})
            for log in logs:
                day = log.log_date or log.work_date
                if day is None:
                    continue
                iso = day.isocalendar()
                bucket = hours_by_week[(iso.year, iso.week)]
                bucket["hours"] += float(log.hours_worked or 0)
                state = str(log.status).upper()
                if state in {"REVIEWED", "INDUSTRY_REVIEWED"}:
                    bucket["approved"] += 1
                elif state == "SUBMITTED":
                    bucket["pending"] += 1
            total_hours = sum(value["hours"] for value in hours_by_week.values())
            latest_week = max(hours_by_week, default=None)
            approved_count = sum(value["approved"] for value in hours_by_week.values())
            reviewed_count = sum(value["approved"] for value in hours_by_week.values())
            hours_target = None
            quality_pct = round(approved_count / reviewed_count * 100, 1) if reviewed_count else None
            log_risk = 35.0 if days_since_log is None else min(35.0, max(0.0, (days_since_log - 2) * 7.0))
            review_risk = 25.0 if missing_reviews else 0.0
            griffin_risk = 0.0
            if latest_score is not None:
                if latest_score < 65:
                    griffin_risk = 20.0
                elif score_delta is not None and score_delta < 0:
                    griffin_risk = min(20.0, abs(score_delta) / 2)
            available_weight = 35.0 + 25.0 + (20.0 if latest_score is not None else 0.0)
            weighted_risk = log_risk + review_risk + griffin_risk
            risk_score = round(weighted_risk / available_weight * 100, 1) if available_weight else 0.0
            for week_key, values in hours_by_week.items():
                bucket = weekly_totals[week_key]
                bucket["approved"] += values["approved"]
                bucket["reviewed"] += values["approved"]
                bucket["hours_pct_count"] += 1
                bucket["hours_pct_total"] += min(100.0, values["hours"] / 40 * 100)
                if latest_score is not None:
                    bucket["griffin"] += latest_score
                    bucket["griffin_count"] += 1
            for (year, week_number), reviewers in review_by_week.items():
                bucket = weekly_totals[(year, week_number)]
                bucket["faculty_expected"] += 1
                if "faculty_mentor" in reviewers:
                    bucket["faculty_submitted"] += 1

            drivers: list[str] = []
            if days_since_log is None:
                drivers.append("No submitted daily log recorded")
            elif days_since_log > 5:
                drivers.append(f"No daily log in {days_since_log} days")
            if missing_reviews:
                drivers.append(f"{len(missing_reviews)} weekly review(s) missing: {', '.join(sorted(set(missing_reviews)))}")
            if latest_score is not None and latest_score < 65:
                drivers.append(f"Latest Griffin score is {latest_score:.1f}, below 65")
            if score_delta is not None and score_delta < 0:
                drivers.append(f"Griffin score declined by {abs(score_delta):.1f} points")
            if latest_score is None:
                drivers.append("Griffin score unavailable; risk score uses available signals only")
            tier = "High Attention" if risk_score >= 65 else "Watchlist" if risk_score >= 35 else "Thriving"
            status_reason = "; ".join(filter(None, [
                f"No submitted daily log in {days_since_log} days" if days_since_log is not None and days_since_log > 5 else "",
                f"{len(missing_reviews)} weekly feedback item(s) awaiting completion" if missing_reviews else "",
                f"Latest Griffin quality is {latest_score:.1f}/100" if latest_score is not None else "Griffin score not yet available",
            ])) or "No elevated risk signal in currently available records."
            next_action = (
                "Contact the student and agree a short recovery plan." if risk_score >= 65 else
                "Check the missing review items at the next mentoring touchpoint." if missing_reviews else
                "Continue the current mentoring cadence."
            )
            detailed_rows.append({
                "student_id": student.id,
                "student_name": student_account.full_name,
                "student_number": student.student_number,
                "company_name": participations[0].title if participations else None,
                "hours_logged": round(total_hours, 2),
                "target_hours": None,
                "hours_pct": None,
                "approved_logs_pct": quality_pct,
                "latest_griffin_score": latest_score,
                "griffin_delta": score_delta,
                "student_self_rating": next((float(x.overall_rating) for x in reversed(feedback_rows) if x.reviewer_type.lower()=="student_self" and x.overall_rating is not None), None),
                "industry_mentor_rating": next((float(x.overall_rating) for x in reversed(feedback_rows) if x.reviewer_type.lower()=="industry_mentor" and x.overall_rating is not None), None),
                "faculty_rating": next((float(x.overall_rating) for x in reversed(feedback_rows) if x.reviewer_type.lower()=="faculty_mentor" and x.overall_rating is not None), None),
                "status_badge": tier,
                "plain_reason": status_reason or "No elevated risk signal in currently available records.",
                "next_recommended_action": next_action,
                "log_consistency_percent": round(consistency["rolling_14_day_ratio"] * 100, 1),
                "weekly_reviews_missing": len(missing_reviews),
            })
            if latest_week:
                week = weekly_totals[latest_week]
                week["hours_pct_count"] += 0
            risk_rows.append({
                "student_id": student.id,
                "student_name": student_account.full_name,
                "risk_score": risk_score,
                "risk_tier": tier,
                "risk_drivers": drivers or ["No elevated risk signal in available records"],
                "days_since_last_log": days_since_log,
                "weekly_reviews_missing": len(missing_reviews),
                "latest_griffin_score": latest_score,
                "griffin_version_delta": score_delta,
                "log_consistency_percent": round(consistency["rolling_14_day_ratio"] * 100, 1),
                "hours_deficit_percent": round(max(0.0, 40.0 - total_hours) / 40.0 * 100, 1) if total_hours else None,
                "hours_signal_available": bool(hours_by_week),
                "hours_reference_basis": "illustrative_40_hour_week",
            })
            if latest_score is not None:
                correlation_points.append((consistency["rolling_14_day_ratio"] * 100, latest_score))
            review_load += len(participations) * 2

            grouped: dict[tuple[int, int], dict[str, float]] = defaultdict(dict)
            for item in feedback_rows:
                if item.overall_rating is not None and item.status.lower() == "submitted":
                    grouped[(item.participation_id, item.week_number)][item.reviewer_type.lower()] = float(item.overall_rating)
            for (participation_id, week_number), ratings in grouped.items():
                self_rating = ratings.get("student_self")
                industry_rating = ratings.get("industry_mentor")
                if self_rating is not None and industry_rating is not None and abs(self_rating - industry_rating) >= 2:
                    divergence.append({
                        "student_id": student.id,
                        "student_name": student_account.full_name,
                        "participation_id": participation_id,
                        "week_number": week_number,
                        "student_self_rating": self_rating,
                        "faculty_mentor_rating": ratings.get("faculty_mentor"),
                        "industry_mentor_rating": industry_rating,
                        "difference": round(self_rating - industry_rating, 2),
                        "direction": "overestimates" if self_rating > industry_rating else "underestimates",
                    })

        weekly_cohort_progress = []
        for (year, week_number), values in sorted(weekly_totals.items()):
            weekly_cohort_progress.append({
                "week_label": f"W{week_number}",
                "avg_hours_pct": round(values["hours_pct_total"] / values["hours_pct_count"], 1) if values["hours_pct_count"] else None,
                "log_approval_pct": round(values["approved"] / values["reviewed"] * 100, 1) if values["reviewed"] else None,
                "avg_griffin_quality": round(values["griffin"] / values["griffin_count"], 1) if values["griffin_count"] else None,
                "mentor_review_completion_pct": round(values["faculty_submitted"] / values["faculty_expected"] * 100, 1) if values["faculty_expected"] else None,
            })
        weekly_cohort_progress = weekly_cohort_progress[-12:]

        risk_rows.sort(key=lambda item: (-item["risk_score"], item["student_name"].lower()))
        bins = []
        for lower, upper in ((0, 25), (25, 50), (50, 75), (75, 101)):
            values = [score for consistency, score in correlation_points if lower <= consistency < upper]
            bins.append({"consistency_band": f"{lower}-{min(100, upper)}%", "count": len(values),
                         "average_griffin_score": round(sum(values) / len(values), 2) if values else None})
        correlation = _pearson(correlation_points)
        return {
            "institution_id": self.tenant.institution_id,
            "faculty_id": faculty.id,
            "cohort_size": len(risk_rows),
            "cohort_health_summary": {
                "total_active_mentees": len(risk_rows),
                "thriving": sum(1 for row in risk_rows if row["risk_tier"] == "Thriving"),
                "needs_attention": sum(1 for row in risk_rows if row["risk_tier"] in {"Watchlist", "High Attention"}),
                "average_report_quality": round(sum(row["latest_griffin_score"] for row in risk_rows if row["latest_griffin_score"] is not None) / max(1, sum(1 for row in risk_rows if row["latest_griffin_score"] is not None)), 1) if any(row["latest_griffin_score"] is not None for row in risk_rows) else None,
                "weekly_log_approval_rate": round(sum(week["log_approval_pct"] for week in weekly_cohort_progress if week["log_approval_pct"] is not None) / max(1, sum(1 for week in weekly_cohort_progress if week["log_approval_pct"] is not None)), 1) if any(week["log_approval_pct"] is not None for week in weekly_cohort_progress) else None,
            },
            "mentee_detailed_matrix": detailed_rows,
            "weekly_cohort_progress": weekly_cohort_progress,
            "risk_matrix": risk_rows,
            "engagement_griffin_correlation": {
                "pearson_r": correlation,
                "sample_size": len(correlation_points),
                "bins": bins,
                "method": "Pearson correlation across active assigned mentees; requires at least two scored mentees.",
            },
            "feedback_divergence": divergence,
            "review_workload": {
                "average_turnaround_hours": round(sum(turnaround_hours) / len(turnaround_hours), 2) if turnaround_hours else None,
                "turnaround_sample_size": len(turnaround_hours),
                "weekly_review_load_next_14_days": review_load,
                "load_is_forecast": True,
                "forecast_method": "Two weekly review cycles per active participation across currently assigned mentees.",
            },
            "data_quality": {
                "hours_risk_signal_available": False,
                "hours_reason": "Persisted daily logs and participation rows do not contain duration or target-hour fields.",
            },
        }
