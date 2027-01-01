from fastapi import APIRouter

from app.api.auth import router as auth_router
from app.api.profile_picture import router as profile_picture_router
from app.api.student_rubrics import router as student_rubrics_router
from app.api.faculty import router as faculty_router
from app.api.faculty_dashboard import router as faculty_dashboard_router
from app.api.faculty_tools import router as faculty_tools_router
from app.api.faculty_management import router as faculty_management_router
from app.api.batch1_modules import router as batch1_modules_router
from app.api.internships import router as internships_router
from app.api.students import router as students_router, resume_router
from app.api.user_preferences import router as user_preferences_router
from app.api.settings import router as settings_router
from app.api.internship_feedback import router as internship_feedback_router
from app.api.student_external_applications import router as student_external_applications_router
from app.api.student_recommendations import router as student_recommendations_router
from app.modules.internships.router import router as modular_internships_router
from app.modules.internships.application_tracker import router as application_tracker_router
from app.modules.institutions.router import router as institutions_router
from app.modules.institutions.invitation_router import admin_router as institution_invitation_router, accept_router as institution_invitation_accept_router
from app.modules.reports.router import router as reports_router, requirement_router as report_requirement_router
from app.modules.evaluations.router import router as evaluations_router
from app.modules.curriculum.router import router as curriculum_router
from app.modules.assessment.router import router as assessment_router
from app.modules.assessment.results_router import router as results_router
from app.modules.organizations.router import router as organizations_router
from app.modules.storage.router import router as storage_router
from app.modules.academics.admin_router import router as academic_admin_router
from app.modules.audit.router import router as audit_router
from app.modules.analytics.router import router as analytics_router
from app.modules.employers.router import router as employers_router, public_router as public_jobs_router
from app.modules.employers.recruitment_router import router as recruitment_workflow_router
from app.modules.employers.student_offer_router import router as student_offer_router
from app.modules.griffin.router import router as griffin_router
from app.modules.griffin.core_router import router as griffin_core_router
from app.modules.identity_verification.router import router as identity_verification_router
from app.modules.employers.campus_recruitment_router import router as campus_recruitment_router
from app.modules.employers.saved_jobs_router import router as saved_jobs_router
from app.modules.employers.hiringcafe_router import router as hiringcafe_router

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(profile_picture_router)
api_router.include_router(student_rubrics_router)
api_router.include_router(griffin_router)
api_router.include_router(griffin_core_router)
api_router.include_router(user_preferences_router)
api_router.include_router(settings_router)
api_router.include_router(internship_feedback_router)
api_router.include_router(student_external_applications_router)
api_router.include_router(student_recommendations_router)
api_router.include_router(analytics_router)
api_router.include_router(students_router)
api_router.include_router(resume_router)
api_router.include_router(faculty_router)
api_router.include_router(faculty_dashboard_router)
api_router.include_router(faculty_tools_router)
api_router.include_router(faculty_management_router)
api_router.include_router(batch1_modules_router)
api_router.include_router(institutions_router)
api_router.include_router(institution_invitation_router)
api_router.include_router(institution_invitation_accept_router)
api_router.include_router(reports_router)
api_router.include_router(report_requirement_router)
api_router.include_router(evaluations_router)
api_router.include_router(curriculum_router)
api_router.include_router(assessment_router)
api_router.include_router(results_router)
api_router.include_router(organizations_router)
api_router.include_router(storage_router)
api_router.include_router(academic_admin_router)
api_router.include_router(audit_router)
api_router.include_router(internships_router)
api_router.include_router(employers_router)
api_router.include_router(recruitment_workflow_router)
api_router.include_router(student_offer_router)
api_router.include_router(identity_verification_router)
api_router.include_router(campus_recruitment_router)
api_router.include_router(saved_jobs_router)
api_router.include_router(hiringcafe_router)
api_router.include_router(public_jobs_router)

# Opt-in modular endpoints live under /api/v1/modules/* while legacy routes remain unchanged.
api_router.include_router(modular_internships_router, prefix="/modules")
api_router.include_router(application_tracker_router, prefix="/modules")
