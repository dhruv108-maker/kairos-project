"""Repository-wide FastAPI endpoint inventory and opt-in smoke tests.

Run the deterministic contract checks:
    pytest -q tests/test_endpoint_inventory.py

Run safe GET smoke checks against the in-process ASGI app:
    KAIROS_RUN_ENDPOINT_SMOKE=1 pytest -q tests/test_endpoint_inventory.py

The smoke mode deliberately does not issue POST/PUT/PATCH/DELETE requests: those
operations may create, modify, or delete persistent data. Exercise write workflows
with their dedicated tests and valid domain fixtures instead.
"""
from __future__ import annotations

import os
import re
from collections import Counter
from typing import Any

import httpx
import pytest
from fastapi.routing import APIRoute

from app.main import app


HTTP_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"}
RUN_ENDPOINT_SMOKE = os.getenv("KAIROS_RUN_ENDPOINT_SMOKE", "").lower() in {
    "1", "true", "yes", "on"
}


def _registered_operations() -> list[tuple[str, str, APIRoute]]:
    """Return every concrete HTTP operation registered on the FastAPI app."""
    operations: list[tuple[str, str, APIRoute]] = []
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        for method in sorted((route.methods or set()) & HTTP_METHODS):
            operations.append((method, route.path, route))
    return operations


def _openapi_operations() -> dict[tuple[str, str], dict[str, Any]]:
    schema = app.openapi()
    return {
        (method.upper(), path): operation
        for path, path_item in schema.get("paths", {}).items()
        for method, operation in path_item.items()
        if method.upper() in HTTP_METHODS and isinstance(operation, dict)
    }


def _concrete_path(path: str) -> str:
    """Replace FastAPI path parameters with harmless placeholder values."""
    return re.sub(r"\{[^}/]+\}", "endpoint-smoke-value", path)


def test_every_registered_endpoint_operation_is_documented() -> None:
    """Catch routes omitted from OpenAPI, including mounted modular routers."""
    documented = _openapi_operations()
    missing = [
        f"{method} {path}"
        for method, path, _route in _registered_operations()
        if (method, path) not in documented
    ]
    assert not missing, "Registered endpoint operations missing from OpenAPI:\n" + "\n".join(missing)


def test_openapi_contains_at_least_one_application_endpoint() -> None:
    operations = _openapi_operations()
    assert operations, "FastAPI generated an empty endpoint schema"


def test_every_documented_operation_has_a_summary_or_operation_id() -> None:
    """Ensure every API operation has a usable identifier for reports/tooling."""
    incomplete = []
    for (method, path), operation in _openapi_operations().items():
        if not (operation.get("operationId") or operation.get("summary")):
            incomplete.append(f"{method} {path}")
    assert not incomplete, "Operations without summary/operationId:\n" + "\n".join(incomplete)


def test_no_duplicate_method_path_pairs_are_registered() -> None:
    """Duplicate routes can silently shadow handlers in Starlette routing."""
    pairs = [(method, path) for method, path, _route in _registered_operations()]
    duplicates = [pair for pair, count in Counter(pairs).items() if count > 1]
    assert not duplicates, "Duplicate HTTP route registrations found:\n" + "\n".join(
        f"{method} {path}" for method, path in duplicates
    )


@pytest.mark.asyncio
@pytest.mark.skipif(
    not RUN_ENDPOINT_SMOKE,
    reason="Set KAIROS_RUN_ENDPOINT_SMOKE=1 to dispatch safe GET requests",
)
async def test_all_get_endpoints_dispatch_without_server_errors() -> None:
    """Dispatch each GET route without credentials or guessed request data.

    2xx, 3xx, and client errors (401/403/404/405/422) are acceptable here:
    they prove the request reached application routing/validation. A 5xx is
    treated as an endpoint failure. This is a smoke test, not a business-flow
    test, because many routes require seeded records and role-specific tokens.
    """
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    failures: list[str] = []

    async with httpx.AsyncClient(
        transport=transport,
        base_url="http://kairos-test",
        follow_redirects=False,
        timeout=20.0,
    ) as client:
        get_routes = [
            (path, route)
            for method, path, route in _registered_operations()
            if method == "GET"
        ]
        for path, _route in get_routes:
            concrete_path = _concrete_path(path)
            try:
                response = await client.get(concrete_path)
            except Exception as exc:  # report the route rather than aborting early
                failures.append(f"GET {path}: request raised {type(exc).__name__}: {exc}")
                continue
            if response.status_code >= 500:
                failures.append(
                    f"GET {path}: HTTP {response.status_code}; "
                    f"body={response.text[:300]!r}"
                )

    assert not failures, "GET endpoint smoke failures:\n" + "\n".join(failures)


def test_health_endpoint_is_live() -> None:
    """Keep the service health route covered in the default, deterministic run."""
    from fastapi.testclient import TestClient

    response = TestClient(app).get("/health")
    assert response.status_code == 200
    assert response.json().get("status") == "ok"
