"""Faculty mentoring, evaluation, repository and RBAC contract tests."""
from app.api.faculty_tools import router, PERIODS, GRADES, FOLDERS
from app.models.faculty_tools import FacultyMentoringSession, FacultyStudentEvaluation, StudentRepositoryItem


def test_faculty_tools_routes_are_registered():
    paths = {route.path for route in router.routes}
    assert {
        "/faculty/mentees/{student_id}/complete-profile",
        "/faculty/mentees/{student_id}/mentoring-sessions",
        "/faculty/mentoring-sessions/{session_id}/action-items",
        "/faculty/mentees/{student_id}/evaluations",
        "/students/{student_id}/repository",
        "/students/{student_id}/repository/{item_id}/verify",
        "/student/mentoring-sessions",
        "/student/evaluations",
    } <= paths


def test_faculty_tools_schema_has_tenant_scope_and_indexes():
    for model in (FacultyMentoringSession, FacultyStudentEvaluation, StudentRepositoryItem):
        columns = model.__table__.c
        assert "institution_id" in columns
        assert not columns["institution_id"].nullable
    assert any(index.name == "ix_faculty_mentoring_tenant_faculty_student_date" for index in FacultyMentoringSession.__table__.indexes)
    assert any(index.name == "ix_faculty_eval_tenant_student_evaluated" for index in FacultyStudentEvaluation.__table__.indexes)
    assert any(index.name == "ix_student_repository_tenant_student_folder" for index in StudentRepositoryItem.__table__.indexes)


def test_supported_enum_contracts():
    assert PERIODS == {"week_check", "mid_term", "final_viva", "milestone"}
    assert GRADES == {"O", "A+", "A", "B+", "B", "C", "NEEDS_IMPROVEMENT"}
    assert FOLDERS == {"resumes_cv", "internship_reports", "certificates_offers", "mentoring_notes", "project_artifacts"}


def test_evaluation_score_fields_are_range_constrained():
    constraints = {constraint.name for constraint in FacultyStudentEvaluation.__table__.constraints}
    assert "ck_faculty_eval_period" in constraints
    assert "ck_faculty_eval_grade" in constraints
    assert "ck_faculty_eval_technical_competency_score" in constraints
    assert "ck_faculty_eval_overall_weighted_score" in constraints
