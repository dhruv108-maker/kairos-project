import httpx
import pytest
from pydantic import SecretStr
from app.modules.griffin.inference_client import GriffinInferenceClient, GriffinInferenceError

@pytest.mark.asyncio
async def test_chat_forwards_api_key_server_side():
    seen = {}
    async def handler(request):
        seen["key"] = request.headers.get("x-api-key")
        seen["body"] = await request.aread()
        return httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": "Hi"}}]})
    client = GriffinInferenceClient("https://griffin.test", SecretStr("test-secret"), transport=httpx.MockTransport(handler))
    result = await client.chat({"messages": [{"role": "user", "content": "hello"}]})
    assert result["choices"][0]["message"]["content"] == "Hi"
    assert seen["key"] == "test-secret"
    assert b'"content":"hello"' in seen["body"]

@pytest.mark.asyncio
async def test_health_probe_does_not_send_api_key():
    async def handler(request):
        assert request.url.path == "/health"
        assert request.headers.get("x-api-key") is None
        return httpx.Response(200, json={"status": "ok"})
    client = GriffinInferenceClient("https://griffin.test", SecretStr("test-secret"), transport=httpx.MockTransport(handler))
    assert await client.health() == {"status": "ok"}

@pytest.mark.asyncio
async def test_upstream_auth_error_is_sanitised():
    async def handler(request):
        return httpx.Response(401, json={"detail": "secret provider internals"})
    client = GriffinInferenceClient("https://griffin.test", SecretStr("test-secret"), transport=httpx.MockTransport(handler))
    with pytest.raises(GriffinInferenceError, match="authentication failed") as error:
        await client.models()
    assert "secret provider internals" not in str(error.value)


@pytest.mark.asyncio
async def test_academic_workspace_curriculum_reports_and_evaluation_contract():
    seen = []

    async def handler(request):
        seen.append((request.method, request.url.path, request.headers.get("x-user-id"), request.headers.get("x-api-key"), request.headers.get("authorization")))
        if request.url.path == "/api/v1/workspaces":
            return httpx.Response(201, json={"id": "ws-1", "title": "BSc Data Science"})
        if request.url.path == "/api/v1/curriculum/upload":
            body = await request.aread()
            assert b"curriculum.pdf" in body
            assert b"workspace_id" in body
            return httpx.Response(201, json={"id": "curr-1", "total_units": 4, "total_topics": 18})
        if request.url.path == "/api/v1/reports/upload":
            body = await request.aread()
            assert b"reports" in body
            return httpx.Response(201, json=[{"id": "rep-1", "filename": "report.pdf"}])
        if request.url.path == "/api/v1/evaluations":
            return httpx.Response(202, json={"success": True, "job_id": "job-1"})
        if request.url.path.endswith("/status"):
            return httpx.Response(200, json={"job_id": "job-1", "status": "PROCESSING", "progress_percentage": 25})
        if request.url.path.endswith("/logs"):
            return httpx.Response(200, json={"events": []})
        if request.url.path.endswith("/results"):
            return httpx.Response(200, json={"job_id": "job-1", "results": []})
        return httpx.Response(404)

    client = GriffinInferenceClient(
        "https://griffin.test",
        SecretStr("test-secret"),
        transport=httpx.MockTransport(handler),
    )
    workspace = await client.create_workspace("BSc Data Science", user_id="kairos-account-123")
    curriculum = await client.upload_curriculum(
        workspace["id"], "BSc Data Science", "curriculum.pdf", b"%PDF-curriculum",
        user_id="kairos-account-123",
    )
    reports = await client.upload_reports(
        workspace["id"], [("report.pdf", b"%PDF-report")],
        student_name="Student A", user_id="kairos-account-123",
    )
    job = await client.start_workspace_evaluation(
        workspace["id"], [reports[0]["id"]], user_id="kairos-account-123",
    )
    status = await client.evaluation_status(job["job_id"], user_id="kairos-account-123")
    logs = await client.evaluation_logs(job["job_id"], user_id="kairos-account-123")
    results = await client.evaluation_results(job["job_id"], user_id="kairos-account-123")

    assert curriculum["id"] == "curr-1"
    assert reports[0]["id"] == "rep-1"
    assert status["progress_percentage"] == 25
    assert logs["events"] == []
    assert results["results"] == []
    assert all(user_id == "kairos-account-123" for _, _, user_id, _, _ in seen)
    assert all(api_key == "test-secret" for _, _, _, api_key, _ in seen)
    assert all(auth is None for _, _, _, _, auth in seen)
    assert [path for _, path, _, _, _ in seen] == [
        "/api/v1/workspaces",
        "/api/v1/curriculum/upload",
        "/api/v1/reports/upload",
        "/api/v1/evaluations",
        "/api/v1/evaluations/job-1/status",
        "/api/v1/evaluations/job-1/logs",
        "/api/v1/evaluations/job-1/results",
    ]
