"""Faculty dashboard authorization and immutable report contract tests."""
from app.models.mentorship import FacultyStudentMentorship
from app.models.evaluation import ReportVersion
from app.models.internship import InternshipWeeklyFeedback
from app.api.faculty_dashboard import router


def test_faculty_dashboard_routes_are_registered():
    paths={route.path for route in router.routes}
    assert "/faculty/dashboard" in paths
    assert "/faculty/mentees" in paths
    assert "/faculty/mentees/{student_id}/workspace" in paths
    assert "/faculty/participations/{participation_id}/weekly-feedback" in paths


def test_primary_mentorship_has_sqlite_partial_unique_index():
    indexes={item.name:item for item in FacultyStudentMentorship.__table__.indexes}
    index=indexes["uq_active_primary_mentor"]
    assert index.unique
    assert "is_active = 1" in str(index.dialect_options["sqlite"]["where"])
    assert "is_primary = 1" in str(index.dialect_options["sqlite"]["where"])


def test_weekly_feedback_model_supports_three_independent_reviewers():
    assert InternshipWeeklyFeedback.__table__.c.reviewer_type.type.length >= 20
    assert {"participation_id","week_number","reviewer_type","reviewer_account_id"} <= set(InternshipWeeklyFeedback.__table__.c.keys())


def test_report_versions_are_versioned_and_not_exposed_with_mutation_routes():
    assert ReportVersion.__table__.c.version_number is not None
    assert ReportVersion.__table__.c.submission_id is not None
    methods={method for route in router.routes for method in route.methods}
    assert "DELETE" not in methods
    assert "PUT" not in methods
