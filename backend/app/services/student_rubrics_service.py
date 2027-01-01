"""Tenant-scoped aggregation of student report, faculty, and blind rubric scores."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.academic import Account, FacultyProfile, Student, StudentProfile, Department, School
from app.models.assessment import (
    AssessmentRubric, AssessmentRubricCriterion, BlindAssessmentAssignment,
    BlindAssessmentScore,
)
from app.models.evaluation import (
    GriffinEvaluation, GriffinEvaluationAttempt, GriffinResultSnapshot,
    ReportSubmission, ReportVersion,
)
from app.models.faculty_tools import FacultyStudentEvaluation
from app.models.institutions import InstitutionMembership
from app.models.internship import InternshipParticipation, InternshipPlacement
from app.models.mentorship import FacultyStudentMentorship
from app.modules.shared.tenant_context import TenantContext

DEFAULT_CRITERIA = (
    {"criterion_key": "problem_formulation_methodology", "criterion_name": "Problem Formulation & Methodology", "weight_pct": 20.0, "description": "Define a clear problem, justify the approach, and explain the methodology."},
    {"criterion_key": "technical_implementation_evidence", "criterion_name": "Technical Implementation & Evidence", "weight_pct": 25.0, "description": "Demonstrate a sound implementation supported by traceable evidence."},
    {"criterion_key": "data_analysis_validation", "criterion_name": "Data Analysis & Validation", "weight_pct": 20.0, "description": "Interpret results accurately and validate outcomes using appropriate methods."},
    {"criterion_key": "documentation_clarity", "criterion_name": "Documentation & Clarity", "weight_pct": 15.0, "description": "Communicate the work clearly with complete, structured documentation."},
    {"criterion_key": "self_reflection_outcomes", "criterion_name": "Self-Reflection & Outcomes", "weight_pct": 20.0, "description": "Reflect on learning, limitations, outcomes, and next steps."},
)


def _normal(value: Any) -> str:
    return "".join(char.lower() for char in str(value or "") if char.isalnum())


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if 0 <= number <= 10000 else None


def _band(value: float | None) -> str:
    if value is None:
        return "Pending"
    if value >= 85:
        return "Exemplary"
    if value >= 70:
        return "Proficient"
    if value >= 50:
        return "Developing"
    return "Needs Improvement"


def _payload_scores(payload: Any) -> dict[str, tuple[float, str | None]]:
    """Read named criterion scores and optional notes from nested Griffin JSON."""
    found: dict[str, tuple[float, str | None]] = {}

    def visit(value: Any) -> None:
        if isinstance(value, dict):
            name = value.get("criterion_name") or value.get("criterion") or value.get("title") or value.get("name") or value.get("dimension")
            score = _number(value.get("score") if "score" in value else value.get("value"))
            if name and score is not None:
                note = value.get("feedback") or value.get("remark") or value.get("comment") or value.get("notes")
                found[_normal(name)] = (score, str(note) if note else None)
            for key, item in value.items():
                scalar = _number(item)
                if scalar is not None:
                    found[_normal(key)] = (scalar, None)
                elif isinstance(item, (dict, list)):
                    visit(item)
        elif isinstance(value, list):
            for item in value:
                visit(item)

    visit(payload)
    return found


def _normalized_score(score: float, minimum: float, maximum: float) -> float:
    if maximum <= minimum:
        return 0.0
    return round(max(0.0, min(100.0, (score - minimum) * 100.0 / (maximum - minimum))), 2)


class StudentRubricsService:
    def __init__(self, db: AsyncSession, tenant: TenantContext):
        self.db = db
        self.tenant = tenant
        self.institution_id = tenant.institution_id

    async def _student_identity(self, account: Account) -> tuple[Student, StudentProfile]:
        row = (await self.db.execute(
            select(Student, StudentProfile)
            .join(StudentProfile, StudentProfile.student_id == Student.id)
            .join(InstitutionMembership, InstitutionMembership.account_id == StudentProfile.account_id)
            .join(Department, Department.id == StudentProfile.department_id)
            .join(School, School.id == Department.school_id)
            .where(
                StudentProfile.account_id == str(account.id),
                InstitutionMembership.institution_id == self.institution_id,
                InstitutionMembership.status == "ACTIVE",
                InstitutionMembership.role == "STUDENT",
                School.institution_id == self.institution_id,
            )
        )).first()
        if row is None:
            from fastapi import HTTPException
            raise HTTPException(status_code=403, detail="Student profile is not active in this institution")
        return row

    async def _faculty_identity(self, account: Account) -> FacultyProfile:
        from fastapi import HTTPException
        row = await self.db.scalar(
            select(FacultyProfile)
            .join(InstitutionMembership, InstitutionMembership.account_id == FacultyProfile.account_id)
            .where(
                FacultyProfile.account_id == str(account.id),
                InstitutionMembership.institution_id == self.institution_id,
                InstitutionMembership.status == "ACTIVE",
                InstitutionMembership.role.in_({"FACULTY", "FACULTY_MENTOR"}),
            )
        )
        if row is None:
            raise HTTPException(status_code=403, detail="Active faculty membership required")
        return row

    async def _approved_rubric(self) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        rubric = await self.db.scalar(
            select(AssessmentRubric)
            .where(
                AssessmentRubric.institution_id == self.institution_id,
                AssessmentRubric.status == "APPROVED",
            )
            .order_by(AssessmentRubric.version_number.desc(), AssessmentRubric.created_at.desc())
            .limit(1)
        )
        if rubric is None:
            return {
                "id": None, "name": "Kairos Standard Evaluation Rubric",
                "version_number": 1, "version_label": "Standard v1", "status": "STANDARD",
            }, [dict(item) for item in DEFAULT_CRITERIA]

        rows = (await self.db.scalars(
            select(AssessmentRubricCriterion)
            .where(AssessmentRubricCriterion.rubric_id == rubric.id)
            .order_by(AssessmentRubricCriterion.position, AssessmentRubricCriterion.code)
        )).all()
        criteria = [{
            "criterion_key": _normal(item.code) or _normal(item.title),
            "criterion_name": item.title,
            "weight_pct": float(item.weight),
            "description": item.description,
            "minimum_score": float(item.minimum_score),
            "max_score": float(item.maximum_score),
        } for item in rows]
        return {
            "id": rubric.id, "name": rubric.name, "version_number": rubric.version_number,
            "version_label": f"{rubric.name} v{rubric.version_number}", "status": rubric.status,
        }, criteria

    async def _student_scores(
        self, student: Student, profile: StudentProfile, criteria: list[dict[str, Any]]
    ) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]], int]:
        scores: dict[str, dict[str, Any]] = {}
        report_history_by_key: dict[tuple[str, int], dict[str, Any]] = {}
        participations = list((await self.db.scalars(
            select(InternshipParticipation).where(
                InternshipParticipation.institution_id == self.institution_id,
                InternshipParticipation.student_id == profile.id,
            )
        )).all())
        participation_ids = [item.id for item in participations]

        evaluations = list((await self.db.scalars(
            select(FacultyStudentEvaluation)
            .where(
                FacultyStudentEvaluation.institution_id == self.institution_id,
                FacultyStudentEvaluation.student_id == student.id,
            )
            .order_by(FacultyStudentEvaluation.evaluated_at.asc())
        )).all())
        faculty_history = []
        for evaluation in evaluations:
            values = (
                ("technical_competency", "Technical Competency", evaluation.technical_competency_score, 40.0),
                ("communication", "Communication", evaluation.communication_score, 20.0),
                ("punctuality_consistency", "Punctuality & Consistency", evaluation.punctuality_consistency_score, 15.0),
                ("problem_solving", "Problem Solving", evaluation.problem_solving_score, 25.0),
            )
            parts = []
            for key, name, raw, weight in values:
                if raw is None:
                    continue
                value = float(raw)
                parts.append({
                    "criterion_key": key, "criterion_name": name, "score": value,
                    "max_score": 100.0, "normalized_pct": value, "weight_pct": weight,
                })
                scores[key] = {
                    "score": value, "max_score": 100.0, "normalized_pct": value,
                    "weight_pct": weight, "achievement_band": _band(value),
                    "evaluator_remark": evaluation.strengths_notes or evaluation.improvement_plan,
                    "source_type": "faculty", "evaluated_at": evaluation.evaluated_at,
                }
            if parts or evaluation.overall_weighted_score is not None:
                faculty_history.append({
                    "type": "faculty_assessment",
                    "evaluated_at": evaluation.evaluated_at.isoformat() if evaluation.evaluated_at else None,
                    "period_label": evaluation.period_label,
                    "overall_score": float(evaluation.overall_weighted_score) if evaluation.overall_weighted_score is not None else None,
                    "grade_recommendation": evaluation.grade_recommendation,
                    "strengths": evaluation.strengths_notes,
                    "improvement_plan": evaluation.improvement_plan,
                    "criteria": parts,
                })

        if participation_ids:
            report_rows = (await self.db.execute(
                select(ReportVersion, GriffinEvaluation, GriffinResultSnapshot, ReportSubmission)
                .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
                .join(InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
                .join(InternshipParticipation, InternshipParticipation.placement_id == InternshipPlacement.id)
                .outerjoin(GriffinEvaluation, GriffinEvaluation.report_version_id == ReportVersion.id)
                .outerjoin(GriffinResultSnapshot, GriffinResultSnapshot.griffin_evaluation_id == GriffinEvaluation.id)
                .where(
                    InternshipParticipation.institution_id == self.institution_id,
                    InternshipParticipation.student_id == profile.id,
                    InternshipParticipation.id.in_(participation_ids),
                )
                .order_by(ReportVersion.version_number.asc(), ReportVersion.submitted_at.asc())
            )).all()
        else:
            report_rows = []

        for version, evaluation, snapshot, submission in report_rows:
            dimensions = _payload_scores(snapshot.raw_griffin_result if snapshot else None)
            if snapshot:
                dimensions.update(_payload_scores(snapshot.extracted_evidence_summary))
            if evaluation is not None and evaluation.current_status == "COMPLETED":
                attempts = (await self.db.scalars(
                    select(GriffinEvaluationAttempt)
                    .where(GriffinEvaluationAttempt.griffin_evaluation_id == evaluation.id)
                    .order_by(GriffinEvaluationAttempt.attempt_number)
                )).all()
                for attempt in attempts:
                    dimensions.update(_payload_scores(attempt.response_payload))

            criterion_results = {}
            for criterion in criteria:
                names = {_normal(criterion["criterion_name"]), _normal(criterion["criterion_key"])}
                matched = next((value for key, value in dimensions.items() if key in names), None)
                if matched is None:
                    continue
                raw_score, remark = matched
                maximum = float(criterion.get("max_score", 100))
                minimum = float(criterion.get("minimum_score", 0))
                pct = _normalized_score(raw_score, minimum, maximum)
                key = _normal(criterion["criterion_key"])
                scores[key] = {
                    "score": raw_score, "max_score": maximum, "normalized_pct": pct,
                    "weight_pct": float(criterion["weight_pct"]),
                    "achievement_band": _band(pct), "evaluator_remark": remark,
                    "source_type": "griffin", "evaluated_at": evaluation.created_at if evaluation else version.submitted_at,
                }
                criterion_results[key] = {
                    "criterion_key": criterion["criterion_key"], "criterion_name": criterion["criterion_name"],
                    "score": raw_score, "max_score": maximum, "normalized_pct": pct,
                    "evaluator_remark": remark,
                }

            history_key = (version.submission_id, version.version_number)
            history = report_history_by_key.setdefault(history_key, {
                "type": "report_version", "version_number": version.version_number,
                "version_label": f"v{version.version_number}", "submission_id": version.submission_id,
                "submitted_at": version.submitted_at.isoformat() if version.submitted_at else None,
                "criteria": {},
            })
            history["criteria"].update(criterion_results)

        report_history = []
        previous: dict[str, float] = {}
        for _, item in sorted(report_history_by_key.items(), key=lambda pair: (pair[0][1], pair[1]["submitted_at"] or "")):
            values = []
            for key, criterion_item in item["criteria"].items():
                delta = round(criterion_item["normalized_pct"] - previous[key], 2) if key in previous else None
                values.append({**criterion_item, "delta_from_previous_pct": delta})
                previous[key] = criterion_item["normalized_pct"]
            item["criteria"] = values
            report_history.append(item)

        if participation_ids:
            blind_rows = (await self.db.execute(
                select(BlindAssessmentAssignment, AssessmentRubricCriterion, BlindAssessmentScore)
                .join(ReportVersion, ReportVersion.id == BlindAssessmentAssignment.report_version_id)
                .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
                .join(InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
                .join(InternshipParticipation, InternshipParticipation.placement_id == InternshipPlacement.id)
                .join(AssessmentRubricCriterion, AssessmentRubricCriterion.rubric_id == BlindAssessmentAssignment.rubric_id)
                .outerjoin(BlindAssessmentScore, (BlindAssessmentScore.assignment_id == BlindAssessmentAssignment.id) & (BlindAssessmentScore.criterion_id == AssessmentRubricCriterion.id))
                .where(
                    InternshipParticipation.institution_id == self.institution_id,
                    InternshipParticipation.student_id == profile.id,
                    InternshipParticipation.id.in_(participation_ids),
                    BlindAssessmentAssignment.status == "SUBMITTED",
                    BlindAssessmentAssignment.released_at.is_not(None),
                )
                .order_by(BlindAssessmentAssignment.created_at.asc())
            )).all()
            blind_accumulator: dict[str, list[tuple[float, str | None]]] = defaultdict(list)
            for assignment, criterion, score in blind_rows:
                if score is None:
                    continue
                pct = _normalized_score(float(score.score), float(criterion.minimum_score), float(criterion.maximum_score))
                blind_accumulator[_normal(criterion.code)].append((pct, score.feedback))
            for key, values in blind_accumulator.items():
                average = round(sum(value[0] for value in values) / len(values), 2)
                if scores.get(key, {}).get("source_type") not in {"griffin"}:
                    scores[key] = {
                        "score": average, "max_score": 100.0, "normalized_pct": average,
                        "weight_pct": float(next((item["weight_pct"] for item in criteria if _normal(item["criterion_key"]) == key), 0)),
                        "achievement_band": _band(average),
                        "evaluator_remark": " · ".join(sorted({note for _, note in values if note})) or None,
                        "source_type": "blind_consensus", "evaluated_at": None,
                    }

        return scores, report_history + faculty_history, sum(
            1 for item in criteria if _normal(item["criterion_key"]) not in scores
        )

    async def student_profile(self, account: Account) -> dict[str, Any]:
        student, profile = await self._student_identity(account)
        rubric, criteria = await self._approved_rubric()
        scores, history, _ = await self._student_scores(student, profile, criteria)
        cohort_averages = await self._cohort_averages_for_student(profile, criteria)
        breakdown = []
        normalized_values = []
        for criterion in criteria:
            key = _normal(criterion["criterion_key"])
            result = scores.get(key)
            pct = result.get("normalized_pct") if result else None
            if pct is not None:
                normalized_values.append((criterion, pct))
            breakdown.append({
                "criterion_key": criterion["criterion_key"], "criterion_name": criterion["criterion_name"],
                "weight_pct": float(criterion["weight_pct"]),
                "score": result.get("score", 0.0) if result else 0.0,
                "max_score": result.get("max_score", criterion.get("max_score", 100.0)) if result else criterion.get("max_score", 100.0),
                "normalized_pct": pct, "cohort_avg_pct": cohort_averages.get(key),
                "achievement_band": result.get("achievement_band", "Pending"),
                "evaluator_remark": result.get("evaluator_remark") if result else criterion.get("description"),
                "source_type": result.get("source_type", "pending") if result else "pending",
                "status": "evaluated" if result else "pending_evaluation",
            })
        weight_total = sum(float(item["weight_pct"]) for item, _ in normalized_values)
        overall = round(sum(value * float(item["weight_pct"]) for item, value in normalized_values) / weight_total, 2) if weight_total else None
        highest = max(normalized_values, key=lambda item: item[1])[0]["criterion_name"] if normalized_values else None
        lowest = min(normalized_values, key=lambda item: item[1])[0]["criterion_name"] if normalized_values else None
        return {
            "active_rubric_summary": {
                "overall_rubric_score": overall, "total_criteria_count": len(criteria),
                "highest_criterion": highest, "lowest_criterion": lowest,
                "rubric_version_label": rubric["version_label"],
            },
            "rubric": rubric, "criteria_breakdown": breakdown,
            "evaluation_history": history,
        }

    async def _cohort_averages_for_student(
        self, profile: StudentProfile, criteria: list[dict[str, Any]]
    ) -> dict[str, float | None]:
        statement = (
            select(Student, StudentProfile)
            .join(StudentProfile, StudentProfile.student_id == Student.id)
            .join(Department, Department.id == StudentProfile.department_id)
            .join(School, School.id == Department.school_id)
            .where(School.institution_id == self.institution_id)
        )
        if profile.cohort_id:
            statement = statement.where(StudentProfile.cohort_id == profile.cohort_id)
        peers = (await self.db.execute(statement)).all()
        if not peers:
            return {}
        totals: dict[str, list[float]] = defaultdict(list)
        for peer, peer_profile in peers:
            peer_scores, _, _ = await self._student_scores(peer, peer_profile, criteria)
            for key, value in peer_scores.items():
                if value.get("normalized_pct") is not None:
                    totals[key].append(float(value["normalized_pct"]))
        return {key: round(sum(values) / len(values), 2) for key, values in totals.items()}

    async def faculty_overview(self, account: Account) -> dict[str, Any]:
        from fastapi import HTTPException
        if self.tenant.role != "FACULTY_MENTOR":
            raise HTTPException(status_code=403, detail="Faculty mentor access required")
        roles = {str(role).upper() for role in await self.db.scalars(
            select(__import__("app.models.academic", fromlist=["Role"]).Role.name)
            .join(__import__("app.models.academic", fromlist=["AccountRole"]).AccountRole,
                  __import__("app.models.academic", fromlist=["AccountRole"]).AccountRole.role_id == __import__("app.models.academic", fromlist=["Role"]).Role.id)
            .where(__import__("app.models.academic", fromlist=["AccountRole"]).AccountRole.account_id == str(account.id))
        )}
        if not roles.intersection({"FACULTY", "FACULTY_MENTOR"}):
            raise HTTPException(status_code=403, detail="Faculty mentor role required")
        faculty = await self._faculty_identity(account)
        assignments = (await self.db.execute(
            select(Student, StudentProfile, Account)
            .join(StudentProfile, StudentProfile.student_id == Student.id)
            .join(Account, Account.id == Student.account_id)
            .join(FacultyStudentMentorship, FacultyStudentMentorship.student_id == Student.id)
            .join(Department, Department.id == StudentProfile.department_id)
            .join(School, School.id == Department.school_id)
            .where(
                FacultyStudentMentorship.institution_id == self.institution_id,
                FacultyStudentMentorship.faculty_id == faculty.id,
                FacultyStudentMentorship.is_active.is_(True),
                School.institution_id == self.institution_id,
            )
            .distinct()
        )).all()
        rubric, criteria = await self._approved_rubric()
        entries = []
        all_values: dict[str, list[float]] = defaultdict(list)
        for student, profile, owner in assignments:
            scores, _, pending = await self._student_scores(student, profile, criteria)
            score_items = []
            weighted = []
            for criterion in criteria:
                key = _normal(criterion["criterion_key"])
                result = scores.get(key)
                pct = result.get("normalized_pct") if result else None
                score_items.append({
                    "criterion_key": criterion["criterion_key"], "criterion_name": criterion["criterion_name"],
                    "score": result.get("score", 0.0) if result else 0.0,
                    "max_score": result.get("max_score", criterion.get("max_score", 100.0)) if result else criterion.get("max_score", 100.0),
                    "normalized_pct": pct, "achievement_band": result.get("achievement_band", "Pending") if result else "Pending",
                })
                if pct is not None:
                    weighted.append((pct, float(criterion["weight_pct"])))
                    all_values[key].append(float(pct))
            total_weight = sum(weight for _, weight in weighted)
            overall = round(sum(value * weight for value, weight in weighted) / total_weight, 2) if total_weight else None
            entries.append({
                "student_id": student.id, "student_name": owner.full_name,
                "student_number": student.student_number,
                "overall_rubric_score": overall, "grade_band": _band(overall),
                "criteria_scores": score_items, "pending_rubric_reviews_count": pending,
            })
        averages = [{
            "criterion_key": criterion["criterion_key"], "criterion_name": criterion["criterion_name"],
            "average_pct": round(sum(all_values[_normal(criterion["criterion_key"])]) / len(all_values[_normal(criterion["criterion_key"])]), 2) if all_values[_normal(criterion["criterion_key"])] else None,
            "scored_mentees_count": len(all_values[_normal(criterion["criterion_key"])]),
        } for criterion in criteria]
        return {"rubric": rubric, "cohort_criterion_averages": averages, "mentees_rubrics": entries}
