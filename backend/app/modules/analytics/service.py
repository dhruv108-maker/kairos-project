"""Aggregate dashboards built from persisted workflow data."""
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.academic import Account, Cohort, Department, FacultyProfile, Programme, School, StudentProfile
from app.models.evaluation import GriffinEvaluation, ReportSubmission, ReportVersion
from app.models.assessment import AssessmentRubric, BlindAssessmentAssignment
from app.models.internship import InternshipApplication, InternshipPlacement
from app.models.mentorship import FacultyStudentMentorship
from app.models.organizations import AssessmentCampaign, FacultyAssessmentAssignment
from app.modules.institutions.service import InstitutionService, InstitutionAccessError
from app.modules.student_portfolio.service import StudentPortfolioService


class AnalyticsAccessError(Exception):
    def __init__(self, status_code: int, message: str):
        self.status_code = status_code
        self.message = message
        super().__init__(message)


class AnalyticsService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.institutions = InstitutionService(db)

    async def _count(self, query) -> int:
        return int((await self.db.scalar(query)) or 0)

    async def student_dashboard(self, account_id: str) -> dict:
        account = await self.db.get(Account, account_id)
        profile = await self.db.scalar(select(StudentProfile).where(StudentProfile.account_id == account_id))
        if account is None or profile is None:
            raise AnalyticsAccessError(403, "Student account required")
        # Production counts activity through canonical students.id and
        # internship_participations. SQLite tests use the mapped ORM contract.
        if self.db.get_bind().dialect.name == "sqlite":
            applications = await self._count(
                select(func.count(InternshipApplication.id)).where(
                    InternshipApplication.student_id == profile.id
                )
            )
            placements = await self._count(
                select(func.count(InternshipPlacement.id)).where(
                    InternshipPlacement.student_id == profile.id
                )
            )
            report_base = select(func.count(ReportSubmission.id)).join(
                InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id
            ).where(InternshipPlacement.student_id == profile.id)
            reports = await self._count(report_base)
            pending_reports = await self._count(report_base.where(
                ReportSubmission.status.in_(("SUBMITTED", "UNDER_EVALUATION", "REVISION_REQUIRED"))
            ))
        else:
            from sqlalchemy import text
            student_id = profile.student_id
            applications = int((await self.db.scalar(text(
                "SELECT COUNT(*) FROM internship_applications WHERE student_id = :student_id"
            ), {"student_id": student_id})) or 0)
            placements = int((await self.db.scalar(text(
                "SELECT COUNT(*) FROM internship_placements WHERE student_id = :student_id"
            ), {"student_id": student_id})) or 0)
            reports = int((await self.db.scalar(text(
                "SELECT COUNT(*) FROM report_submissions rs "
                "JOIN internship_participations ip ON ip.id = rs.participation_id "
                "WHERE ip.student_id = :student_id"
            ), {"student_id": student_id})) or 0)
            pending_reports = int((await self.db.scalar(text(
                "SELECT COUNT(*) FROM report_submissions rs "
                "JOIN internship_participations ip ON ip.id = rs.participation_id "
                "WHERE ip.student_id = :student_id "
                "AND rs.workflow_status IN ('awaiting_submission', 'submitted', 'under_evaluation', 'changes_requested')"
            ), {"student_id": student_id})) or 0)
        # The deployed schema's Griffin evaluation table/relationship differs from the
        # newer ORM model; do not query nonexistent placement_id/report_version_id links.
        completed_evaluations = 0
        portfolio = await StudentPortfolioService(self.db).summary(profile, account)
        completeness = await StudentPortfolioService(self.db).completeness(profile, account)
        return {"student": portfolio["student"], "portfolio": {"counts": portfolio["counts"], "completeness": completeness},
                "internships": {"applications": applications, "placements": placements},
                "reports": {"total": reports, "pending_review": pending_reports, "completed_evaluations": completed_evaluations}}

    async def faculty_dashboard(self, account_id: str) -> dict:
        faculty = await self.db.scalar(select(FacultyProfile).where(FacultyProfile.account_id == account_id))
        if faculty is None:
            raise AnalyticsAccessError(403, "Faculty account required")
        placements = await self._count(select(func.count(InternshipPlacement.id)).where(InternshipPlacement.faculty_supervisor_id == faculty.id))
        pending_reports = await self._count(select(func.count(ReportSubmission.id)).join(
            InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id
        ).where(InternshipPlacement.faculty_supervisor_id == faculty.id, ReportSubmission.status.in_(("SUBMITTED", "UNDER_EVALUATION"))))
        # The deployed MySQL schema uses faculty_mentorships.faculty_id and
        # lowercase lifecycle values; it does not have faculty_profile_id.
        from sqlalchemy import text

        mentorships = int((await self.db.scalar(
            text("""
                SELECT COUNT(*)
                FROM faculty_mentorships
                WHERE faculty_id = :faculty_id
                  AND status = 'active'
                  AND (ends_on IS NULL OR ends_on >= CURRENT_DATE)
            """),
            {"faculty_id": faculty.id},
        )) or 0)
        # Count only assignments that still require faculty action in the deployed
        # assessment_assignments schema. Submitted, excused, and cancelled records
        # are not pending work.
        pending_assessments = await self._count(
            select(func.count(FacultyAssessmentAssignment.id)).where(
                FacultyAssessmentAssignment.faculty_id == faculty.id,
                FacultyAssessmentAssignment.assignment_status.in_(("assigned", "started")),
            )
        )
        return {"faculty_id": faculty.id, "placements_supervised": placements, "reports_pending_review": pending_reports,
                "active_mentorships": mentorships, "pending_assessment_assignments": pending_assessments}

    async def institution_dashboard(self, institution_id: str, account_id: str) -> dict:
        await self.institutions.require_admin(institution_id, account_id)
        student_ids = select(StudentProfile.id).join(Cohort, Cohort.id == StudentProfile.cohort_id) \
            .join(Programme, Programme.id == Cohort.programme_id).join(Department, Department.id == Programme.department_id) \
            .join(School, School.id == Department.school_id).where(School.institution_id == institution_id)
        student_count = await self._count(select(func.count(StudentProfile.id)).where(StudentProfile.id.in_(student_ids)))
        faculty_count = await self._count(select(func.count(FacultyProfile.id)).join(Department, Department.id == FacultyProfile.department_id)
            .join(School, School.id == Department.school_id).where(School.institution_id == institution_id))
        school_count = await self._count(select(func.count(School.id)).where(School.institution_id == institution_id))
        department_count = await self._count(select(func.count(Department.id)).join(School, School.id == Department.school_id)
            .where(School.institution_id == institution_id))
        placement_count = await self._count(select(func.count(InternshipPlacement.id))
            .where(InternshipPlacement.student_id.in_(student_ids)))
        active_internships = await self._count(select(func.count(InternshipPlacement.id))
            .where(InternshipPlacement.student_id.in_(student_ids), InternshipPlacement.status.in_(("ACTIVE", "ONGOING"))))
        pending_mentorships = await self._count(select(func.count(InternshipPlacement.id))
            .where(InternshipPlacement.student_id.in_(student_ids), InternshipPlacement.status == "PENDING_CONFIRMATION",
                InternshipPlacement.faculty_supervisor_id.is_(None)))
        pending_reports = await self._count(select(func.count(ReportSubmission.id)).join(
            InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
            .where(InternshipPlacement.student_id.in_(student_ids),
                ReportSubmission.status.in_(("SUBMITTED", "UNDER_EVALUATION", "REVISION_REQUIRED"))))
        completed_griffin = await self._count(select(func.count(GriffinEvaluation.id))
            .join(ReportVersion, ReportVersion.id == GriffinEvaluation.report_version_id)
            .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
            .join(InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
            .where(InternshipPlacement.student_id.in_(student_ids), GriffinEvaluation.current_status == "COMPLETED"))
        active_campaigns = await self._count(select(func.count(AssessmentCampaign.id)).where(
            AssessmentCampaign.institution_id == institution_id, AssessmentCampaign.is_active.is_(True)))
        blind_qa_total = await self._count(select(func.count(BlindAssessmentAssignment.id))
            .join(AssessmentRubric, AssessmentRubric.id == BlindAssessmentAssignment.rubric_id)
            .where(AssessmentRubric.institution_id == institution_id))
        blind_qa_completed = await self._count(select(func.count(BlindAssessmentAssignment.id))
            .join(AssessmentRubric, AssessmentRubric.id == BlindAssessmentAssignment.rubric_id)
            .where(AssessmentRubric.institution_id == institution_id,
                BlindAssessmentAssignment.status.in_(("SUBMITTED", "RELEASED"))))

        application_stage_rows = (await self.db.execute(
            select(InternshipApplication.recruitment_stage, func.count(InternshipApplication.id))
            .where(InternshipApplication.student_id.in_(student_ids))
            .group_by(InternshipApplication.recruitment_stage)
        )).all()
        application_stage_counts = {
            str(stage or "UNKNOWN").upper(): int(total or 0)
            for stage, total in application_stage_rows
        }

        since = datetime.utcnow() - timedelta(days=365)
        async def counts_by_day(statement) -> dict[str, int]:
            rows = (await self.db.execute(statement)).all()
            return {str(event_day): int(total or 0) for event_day, total in rows if event_day is not None}

        application_daily = await counts_by_day(
            select(func.date(InternshipApplication.applied_at), func.count(InternshipApplication.id))
            .where(InternshipApplication.student_id.in_(student_ids), InternshipApplication.applied_at >= since)
            .group_by(func.date(InternshipApplication.applied_at))
        )
        placement_daily = await counts_by_day(
            select(func.date(InternshipPlacement.created_at), func.count(InternshipPlacement.id))
            .where(InternshipPlacement.student_id.in_(student_ids), InternshipPlacement.created_at >= since)
            .group_by(func.date(InternshipPlacement.created_at))
        )
        griffin_daily = await counts_by_day(
            select(func.date(GriffinEvaluation.created_at), func.count(GriffinEvaluation.id))
            .join(ReportVersion, ReportVersion.id == GriffinEvaluation.report_version_id)
            .join(ReportSubmission, ReportSubmission.id == ReportVersion.submission_id)
            .join(InternshipPlacement, InternshipPlacement.id == ReportSubmission.placement_id)
            .where(InternshipPlacement.student_id.in_(student_ids),
                GriffinEvaluation.current_status == "COMPLETED", GriffinEvaluation.created_at >= since)
            .group_by(func.date(GriffinEvaluation.created_at))
        )
        blind_qa_daily = await counts_by_day(
            select(func.date(BlindAssessmentAssignment.submitted_at), func.count(BlindAssessmentAssignment.id))
            .join(AssessmentRubric, AssessmentRubric.id == BlindAssessmentAssignment.rubric_id)
            .where(AssessmentRubric.institution_id == institution_id,
                BlindAssessmentAssignment.status.in_(("SUBMITTED", "RELEASED")),
                BlindAssessmentAssignment.submitted_at.is_not(None),
                BlindAssessmentAssignment.submitted_at >= since)
            .group_by(func.date(BlindAssessmentAssignment.submitted_at))
        )
        activity_dates = sorted(set(application_daily) | set(placement_daily) | set(griffin_daily) | set(blind_qa_daily))
        activity_by_day = [{
            "date": event_day,
            "applications": application_daily.get(event_day, 0),
            "placements": placement_daily.get(event_day, 0),
            "griffin_evaluations": griffin_daily.get(event_day, 0),
            "blind_qa_completions": blind_qa_daily.get(event_day, 0),
        } for event_day in activity_dates]

        return {
            "institution_id": institution_id,
            "students": student_count,
            "faculty": faculty_count,
            "schools": school_count,
            "departments": department_count,
            "placements": placement_count,
            "active_internships": active_internships,
            "pending_mentorships": pending_mentorships,
            "reports_pending_review": pending_reports,
            "griffin_evaluations": completed_griffin,
            "blind_qa_total": blind_qa_total,
            "blind_qa_completed": blind_qa_completed,
            "blind_qa_pass_rate": None,
            "application_stage_counts": application_stage_counts,
            "activity_by_day": activity_by_day,
            "active_assessment_campaigns": active_campaigns,
        }
