from fastapi.testclient import TestClient

from app import main
from app.config import Settings


def test_health_is_public(monkeypatch):
    monkeypatch.setattr(main, "get_settings", lambda: Settings(kairos_api_key="local-test-key"))
    client = TestClient(main.create_app())
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "kairos-api"


def test_griffin_routes_require_kairos_key(monkeypatch):
    monkeypatch.setattr(main, "get_settings", lambda: Settings(kairos_api_key="local-test-key"))
    client = TestClient(main.create_app())
    response = client.get("/api/v1/griffin/status")
    assert response.status_code == 401


def test_disabled_griffin_is_not_reported_as_connected(monkeypatch):
    monkeypatch.setattr(
        main,
        "get_settings",
        lambda: Settings(kairos_api_key="local-test-key", griffin_enabled=False),
    )
    client = TestClient(main.create_app())
    response = client.get(
        "/api/v1/griffin/status",
        headers={"X-Kairos-API-Key": "local-test-key"},
    )
    assert response.status_code == 503
    assert response.json()["detail"] == "Griffin integration is disabled"
