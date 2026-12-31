"""Faculty dashboard authorization and immutable report contract tests."""
from app.models.mentorship import FacultyStudentMentorship
from app.models.evaluation import ReportVersion
from app.models.internship import InternshipWeeklyFeedback
from app.api.faculty_dashboard import router
from app.api.faculty import router as faculty_profile_router
from app.modules.audit.router import router as audit_router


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


def test_supervision_endpoints_enforce_a_global_role_boundary():
    expected = {
        "/faculty/dashboard",
        "/faculty/mentees",
        "/faculty/mentees/{student_id}/workspace",
        "/faculty/participations/{participation_id}/weekly-feedback",
    }
    routes = {route.path: route for route in router.routes}
    assert expected <= routes.keys()
    for path in expected:
        names = routes[path].endpoint.__code__.co_names
        assert "require_faculty_supervision_role" in names or "require_role" in names


def test_faculty_profile_routes_keep_their_active_tenant_role_boundary():
    import inspect
    from app.api.faculty import require_active_faculty

    faculty_paths = {"/faculty/me", "/faculty/me/affiliations", "/faculty/me/placements"}
    routes = {route.path: route for route in faculty_profile_router.routes}
    assert faculty_paths <= routes.keys()
    for path in faculty_paths:
        assert "require_active_faculty" in routes[path].endpoint.__code__.co_names
        assert "tenant" in routes[path].endpoint.__code__.co_varnames
    source = inspect.getsource(require_active_faculty)
    assert 'InstitutionMembership.status == "ACTIVE"' in source
    assert "InstitutionMembership.institution_id == tenant.institution_id" in source


def test_audit_listing_enforces_institute_admin_permission():
    audit_route = next(route for route in audit_router.routes if route.path.endswith("/audit-events"))
    code = audit_route.endpoint.__code__
    assert "require_tenant_permission" in code.co_names
    assert "INSTITUTE_ADMIN" in code.co_consts

def test_faculty_supervision_role_allowlist_excludes_students_and_admins():
    import inspect
    from app.api.faculty_dashboard import require_faculty_supervision_role

    source = inspect.getsource(require_faculty_supervision_role)
    assert '{"FACULTY", "FACULTY_MENTOR"}' in source
    assert '"STUDENT"' not in source
    assert '"INSTITUTION_ADMIN"' not in source
    assert '"PLATFORM_ADMIN"' not in source


def test_legacy_faculty_profile_routes_require_active_tenant_membership():
    import inspect
    from app.api.faculty import require_active_faculty
    source = inspect.getsource(require_active_faculty)
    assert 'InstitutionMembership.status == "ACTIVE"' in source
    assert "InstitutionMembership.institution_id == tenant.institution_id" in source


def test_blind_assessment_router_requires_explicit_tenant_role_boundary():
    from app.modules.assessment.router import router as blind_router
    routes = {route.path: route for route in blind_router.routes}
    for path in ("/assessment-rubrics", "/blind-assessments/me", "/blind-assessments/assignments/{assignment_id}/scores"):
        assert path in routes
        assert "tenant" in routes[path].endpoint.__code__.co_varnames


def test_legacy_faculty_routes_require_tenant_context_on_every_handler():
    from app.api.faculty import router as faculty_router

    routes = {route.path: route for route in faculty_router.routes}
    for path in ("/faculty/me", "/faculty/me/affiliations", "/faculty/me/placements"):
        assert "tenant" in routes[path].endpoint.__code__.co_varnames


def test_tenant_context_does_not_promote_global_faculty_role_into_tenant_role():
    import inspect
    from app.modules.shared.tenant_context import resolve_tenant_context

    source = inspect.getsource(resolve_tenant_context)
    assert "for role in (*memberships, *tenant_roles)" in source
    assert 'is_platform_admin = "PLATFORM_ADMIN" in' in source
