"""Authorization contract regression tests for faculty dashboard and audit routes."""

from app.api.faculty_dashboard import router as faculty_dashboard_router
from app.api.faculty import router as faculty_profile_router
from app.modules.audit.router import router as audit_router


def _route_methods(router):
    return {(route.path, method) for route in router.routes for method in route.methods}


def test_faculty_dashboard_supervision_routes_are_registered():
    paths = {route.path for route in faculty_dashboard_router.routes}
    assert "/faculty/dashboard" in paths
    assert "/faculty/mentees" in paths
    assert "/faculty/mentees/{student_id}/workspace" in paths
    assert "/faculty/participations/{participation_id}/weekly-feedback" in paths


def test_faculty_supervision_endpoints_require_faculty_mentor_role():
    expected = {
        "/faculty/dashboard",
        "/faculty/mentees",
        "/faculty/mentees/{student_id}/workspace",
        "/faculty/participations/{participation_id}/weekly-feedback",
    }
    for route in faculty_dashboard_router.routes:
        if route.path in expected:
            source = route.endpoint.__code__.co_names
            assert "require_role" in source
    assert expected <= {path for path, _ in _route_methods(faculty_dashboard_router)}


def test_faculty_profile_endpoints_require_faculty_role():
    for route in faculty_profile_router.routes:
        if route.path in {"/faculty/me", "/faculty/me/affiliations", "/faculty/me/placements"}:
            assert "require_role" in route.endpoint.__code__.co_names


def test_audit_event_listing_requires_institute_admin_role():
    audit_route = next(route for route in audit_router.routes if route.path.endswith("/audit-events"))
    names = audit_route.endpoint.__code__.co_names
    assert "require_tenant_permission" in names
    assert "INSTITUTE_ADMIN" in names
