import httpx
import pytest

from app.integrations.griffin.client import GriffinClient, GriffinError


@pytest.mark.asyncio
async def test_chat_sends_server_side_api_key():
    seen = {}

    async def handler(request: httpx.Request):
        seen["key"] = request.headers.get("x-api-key")
        seen["body"] = await request.aread()
        return httpx.Response(200, json={"choices": []})

    client = GriffinClient("https://griffin.test", "test-secret", transport=httpx.MockTransport(handler))
    result = await client.chat({"messages": [{"role": "user", "content": "hello"}]})
    assert result == {"choices": []}
    assert seen["key"] == "test-secret"
    assert b'"content":"hello"' in seen["body"]


@pytest.mark.asyncio
async def test_provider_auth_error_is_sanitized():
    async def handler(request: httpx.Request):
        return httpx.Response(401, json={"detail": "secret internals"})

    client = GriffinClient("https://griffin.test", "test-secret", transport=httpx.MockTransport(handler))
    with pytest.raises(GriffinError, match="authentication failed"):
        await client.health()
