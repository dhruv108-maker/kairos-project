from app.models.base import Base
from app.models.naac import StudentSemesterPerformance, NaacStudentRecord, NaacSssResponse, NaacFacultyActivity
from app.models.auth_session import AuthSession
from app.models.identity_verification import IdentityVerification
from app.models.identity_details import IdentityDetails
from app.models.academic import School, Department, Programme, AcademicYear, Cohort, Account, Role, AccountRole, Student, StudentProfile, FacultyProfile
from app.models.storage import StorageFile
from app.models.internship import InternshipProvider, InternshipOpportunity, InternshipApplication, InternshipPlacement, InternshipParticipation, IndustryMentorAssignment, InternshipWeeklyFeedback, InternshipWorkLog, InternshipWorkLogReview, RecruitmentStageEvent, RecruitmentNote
from app.models.evaluation import ReportRequirement, ReportSubmission, ReportVersion, GriffinEvaluation, GriffinEvaluationAttempt, GriffinResultSnapshot, EvaluationWorkflow, EvaluationStageResult, FinalEvaluationOutcome
from app.models.organizations import Team, TeamMembership, AssessmentCampaign, FacultyAssessmentAssignment
from app.models.portfolio import StudentAcademicRecord, StudentPortfolioEntry, StudentResume
from app.models.institutions import Institution, InstitutionMembership, InstitutionInvitation
from app.models.institution_domains import InstitutionDomain
from app.models.mentorship import FacultyStudentMentorship
from app.models.student_application_tracker import StudentApplicationTracker
from app.models.faculty_tools import FacultyMentoringSession, FacultyStudentEvaluation, StudentRepositoryItem
from app.models.audit import AuditEvent
from app.models.employers import EmployerOrganization, EmployerMembership, EmployerInvitation, RecruitmentInterview, RecruitmentOffer
from app.models.recruitment import RecruitmentDrive, RecruitmentDriveProgrammeTarget, RecruitmentDriveCohortTarget, RecruitmentDriveGraduationYearTarget, RecruitmentDriveParticipation, RecruitmentDriveOpportunity
from app.models.user_preferences import UserPreferences
from app.models.saved_job import SavedJob
from app.models.curriculum import LearningOutcome, CurriculumMappingVersion, CurriculumMappingItem
from app.models.assessment import AssessmentRubric, AssessmentRubricCriterion, BlindAssessmentAssignment, BlindAssessmentScore, BlindAssessmentScoreRevision
from app.models.academic_result import InternshipGradingPolicy, OfficialInternshipResult, OfficialInternshipResultHistory
from app.models.griffin_workspace import GriffinWorkspaceRecord
from app.models.external_applications import StudentExternalApplication, StudentApplicationReminder

__all__ = [
    "Base", "AuthSession", "GriffinWorkspaceRecord", "IdentityVerification", "IdentityDetails", "School", "Department", "Programme", "AcademicYear", "Cohort",
    "Account", "Role", "AccountRole", "Student", "StudentProfile", "FacultyProfile",
    "StorageFile", "InternshipProvider", "InternshipOpportunity",
    "InternshipApplication", "InternshipPlacement", "InternshipParticipation", "IndustryMentorAssignment", "InternshipWeeklyFeedback", "InternshipWorkLog", "InternshipWorkLogReview", "RecruitmentStageEvent", "RecruitmentNote", "ReportRequirement", "ReportSubmission",
    "ReportVersion", "GriffinEvaluation", "GriffinEvaluationAttempt",
    "GriffinResultSnapshot", "EvaluationWorkflow", "EvaluationStageResult",
    "FinalEvaluationOutcome", "LearningOutcome", "CurriculumMappingVersion", "CurriculumMappingItem", "AssessmentRubric", "AssessmentRubricCriterion", "BlindAssessmentAssignment", "BlindAssessmentScore", "BlindAssessmentScoreRevision", "InternshipGradingPolicy", "OfficialInternshipResult", "OfficialInternshipResultHistory", "Team", "TeamMembership", "AssessmentCampaign",
    "FacultyAssessmentAssignment", "StudentAcademicRecord", "StudentPortfolioEntry",
    "StudentResume", "Institution", "InstitutionMembership", "InstitutionInvitation", "InstitutionDomain", "FacultyStudentMentorship", "StudentApplicationTracker", "AuditEvent",
    "EmployerOrganization", "EmployerMembership", "EmployerInvitation", "RecruitmentInterview", "RecruitmentOffer",
    "RecruitmentDrive", "RecruitmentDriveProgrammeTarget", "RecruitmentDriveCohortTarget",
    "RecruitmentDriveGraduationYearTarget", "RecruitmentDriveParticipation", "RecruitmentDriveOpportunity", "UserPreferences", "SavedJob",
    "StudentExternalApplication", "StudentApplicationReminder", "FacultyMentoringSession", "FacultyStudentEvaluation", "StudentRepositoryItem",
]
