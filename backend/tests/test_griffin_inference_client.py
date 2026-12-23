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
async def test_document_parse_forwards_pdf_and_document_type():
    seen = {}

    async def handler(request):
        seen["key"] = request.headers.get("x-api-key")
        seen["body"] = await request.aread()
        seen["content_type"] = request.headers.get("content-type")
        return httpx.Response(202, json={"job_id": "job-123", "status": "QUEUED"})

    client = GriffinInferenceClient(
        "https://griffin.test", SecretStr("test-secret"),
        transport=httpx.MockTransport(handler),
    )
    result = await client.parse_document(
        filename="curriculum.pdf", content=b"%PDF-test", mime_type="application/pdf",
        document_type="curriculum", options={"extract_units": True},
    )
    assert result["job_id"] == "job-123"
    assert seen["key"] == "test-secret"
    assert "multipart/form-data" in seen["content_type"]
    assert b"curriculum.pdf" in seen["body"]
    assert b"document_type" in seen["body"]
    assert b"curriculum" in seen["body"]
    assert b"extract_units" in seen["body"]


@pytest.mark.asyncio
async def test_document_job_and_evidence_routes_are_forwarded():
    async def handler(request):
        if request.url.path.endswith("/job-123"):
            return httpx.Response(200, json={"job_id": "job-123", "status": "COMPLETED"})
        return httpx.Response(200, json={"document_id": "doc-123", "evidence": []})

    client = GriffinInferenceClient(
        "https://griffin.test", SecretStr("test-secret"),
        transport=httpx.MockTransport(handler),
    )
    assert (await client.parse_job("job-123"))["status"] == "COMPLETED"
    assert (await client.document_evidence("doc-123"))["document_id"] == "doc-123"
