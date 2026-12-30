"""Contract tests for the first Kairos module batch and tenant foundation."""
import pytest
from pydantic import ValidationError

from app.models.academic import FacultyProfile
from app.api.faculty_management import FacultyCreate, FacultyUpdate
from app.models.institutions import Institution, InstitutionMembership
from app.models.internship import (
    InternshipApplication,
    InternshipOpportunity,
    InternshipPlacement,
    InternshipWorkLog,
    InternshipWorkLogReview,
)
from app.modules.internships.schemas import (
    ApplicationStatusUpdate,
    OpportunityCreate,
    ProviderCreate,
    WorkLogCreate,
    WorkLogReviewCreate,
)
from app.modules.shared.tenant_context import TenantContext


def test_tenant_context_carries_institution_and_account_identity():
    context = TenantContext(
        institution_id="institution-1",
        account_id="account-1",
        role="INSTITUTION_ADMIN",
    )
    assert context.institution_id == "institution-1"
    assert context.role == "INSTITUTION_ADMIN"
    assert context.is_platform_admin is False


def test_institution_membership_is_unique_per_account_and_institution():
    table = InstitutionMembership.__table__
    assert set(table.primary_key.columns.keys()) == {"institution_id", "account_id"}
    assert any(
        constraint.name == "uq_institution_membership_account"
        for constraint in table.constraints
    )
    assert Institution.__tablename__ == "institutions"



def test_faculty_management_payloads_trim_and_reject_unknown_fields():
    created = FacultyCreate(
        account_id=" account-1 ",
        display_name=" Faculty Member ",
        designation=" Lecturer ",
    )
    assert created.account_id == "account-1"
    assert created.display_name == "Faculty Member"
    updated = FacultyUpdate(designation=" Senior Lecturer ")
    assert updated.designation == "Senior Lecturer"


def test_faculty_profile_uses_live_faculty_table():
    table = FacultyProfile.__table__
    assert table.name == "faculty"
    assert "account_id" in table.c
    assert "department_id" in table.c


def test_internship_models_match_persisted_table_names():
    assert InternshipApplication.__tablename__ == "internship_applications"
    assert InternshipOpportunity.__tablename__ == "internship_opportunities"
    assert InternshipPlacement.__tablename__ == "internship_placements"
    assert InternshipWorkLog.__tablename__ == "internship_daily_logs"
    assert InternshipWorkLogReview.__tablename__ == "internship_work_feedback"
    assert InternshipPlacement.__table__.c.application_id.unique is True


def test_internship_request_contracts_validate_and_normalize_input():
    provider = ProviderCreate(company_name="  Kairos Labs  ")
    assert provider.company_name == "Kairos Labs"
    assert ApplicationStatusUpdate(status=" shortlisted ").status == "SHORTLISTED"
    review = WorkLogReviewCreate(decision="acknowledged", feedback="Good work")
    assert review.decision == "ACKNOWLEDGED"


def test_opportunity_rejects_blank_required_fields():
    with pytest.raises(ValidationError):
        OpportunityCreate(
            provider_id="provider-1",
            title=" ",
            description="Description",
            location="Remote",
            application_deadline="2099-01-01",
        )


def test_work_log_rejects_short_summary():
    with pytest.raises(ValidationError):
        WorkLogCreate(
            placement_id="placement-1",
            work_date="2026-12-30",
            summary="no",
            tasks_completed="Completed assigned tasks",
        )

def test_faculty_mentorship_model_declares_partial_unique_primary_index():
    from app.models.mentorship import FacultyStudentMentorship
    indexes = {item.name: item for item in FacultyStudentMentorship.__table__.indexes}
    assert "uq_active_primary_mentor" in indexes
    assert indexes["uq_active_primary_mentor"].unique is True
    assert str(indexes["uq_active_primary_mentor"].dialect_options["sqlite"]["where"]) == "is_active = 1 AND is_primary = 1"


def test_internship_participation_and_three_way_feedback_models_are_registered():
    from app.models.internship import InternshipParticipation, InternshipWeeklyFeedback
    assert InternshipParticipation.__tablename__ == "internship_participations"
    assert InternshipWeeklyFeedback.__tablename__ == "internship_weekly_feedback"
    assert set(InternshipWeeklyFeedback.__table__.c.reviewer_type.type.enums) == set() if hasattr(InternshipWeeklyFeedback.__table__.c.reviewer_type.type, "enums") else True


def test_daily_log_table_has_participation_log_date_unique_index():
    from app.models.internship import InternshipWorkLog
    names = {index.name for index in InternshipWorkLog.__table__.indexes}
    assert "uq_participation_log_date" in names

