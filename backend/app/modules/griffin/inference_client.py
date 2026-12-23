"""HTTP client for Griffin's deployed generic inference API."""
from __future__ import annotations
from typing import Any, AsyncIterator
import httpx
from pydantic import SecretStr

class GriffinInferenceError(RuntimeError):
    """Sanitised upstream failure; never includes provider response bodies or secrets."""

class GriffinInferenceClient:
    def __init__(self, base_url: str, api_key: SecretStr, *, connect_timeout: float = 5.0,
                 read_timeout: float = 120.0, transport: httpx.AsyncBaseTransport | None = None) -> None:
        if not base_url.strip() or not api_key.get_secret_value():
            raise ValueError("Griffin URL and API key are required")
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key.get_secret_value()
        self.timeout = httpx.Timeout(read_timeout, connect=connect_timeout)
        self.transport = transport

    async def _request(self, method: str, path: str, *, authenticated: bool = True, **kwargs: Any) -> Any:
        headers = {"Accept": "application/json"}
        if authenticated:
            headers["x-api-key"] = self.api_key
        try:
            async with httpx.AsyncClient(base_url=self.base_url, timeout=self.timeout,
                                         transport=self.transport, headers=headers) as client:
                response = await client.request(method, path, **kwargs)
                response.raise_for_status()
                return response.json() if response.content else {}
        except httpx.TimeoutException as exc:
            raise GriffinInferenceError("Griffin request timed out") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            message = "Griffin authentication failed" if code in (401, 403) else (
                "Griffin rate limit reached" if code == 429 else f"Griffin returned HTTP {code}"
            )
            raise GriffinInferenceError(message) from exc
        except httpx.RequestError as exc:
            raise GriffinInferenceError("Griffin service is unreachable") from exc
        except ValueError as exc:
            raise GriffinInferenceError("Griffin returned invalid JSON") from exc

    async def health(self) -> dict[str, Any]:
        return await self._request("GET", "/health", authenticated=False)

    async def readiness(self) -> dict[str, Any]:
        return await self._request("GET", "/ready", authenticated=False)

    async def models(self) -> dict[str, Any]:
        return await self._request("GET", "/v1/models")

    async def version(self) -> dict[str, Any]:
        return await self._request("GET", "/v1/version")

    async def upload_report(self, filename: str, content_type: str, content: bytes) -> dict[str, Any]:
        headers = {"Accept": "application/json", "x-api-key": self.api_key}
        try:
            async with httpx.AsyncClient(base_url=self.base_url, timeout=self.timeout,
                                         transport=self.transport, headers=headers) as client:
                response = await client.post(
                    "/api/v1/reports",
                    files={"file": (filename, content, content_type or "application/pdf")},
                )
                response.raise_for_status()
                return response.json()
        except httpx.TimeoutException as exc:
            raise GriffinInferenceError("Griffin report upload timed out") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            if code in (401, 403):
                message = "Griffin authentication failed"
            elif code == 404 or code == 405:
                message = "Griffin report-evaluation API is not available on this deployment"
            elif code == 429:
                message = "Griffin rate limit reached"
            else:
                message = f"Griffin returned HTTP {code}"
            raise GriffinInferenceError(message) from exc
        except httpx.RequestError as exc:
            raise GriffinInferenceError("Griffin service is unreachable") from exc
        except ValueError as exc:
            raise GriffinInferenceError("Griffin returned invalid JSON") from exc

    async def start_evaluation(self, job_id: str) -> dict[str, Any]:
        return await self._request("POST", f"/api/v1/evaluate/{job_id}")

    async def results(self, job_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/api/v1/results/{job_id}")

    async def evaluation_events(self, job_id: str) -> AsyncIterator[bytes]:
        try:
            async with httpx.AsyncClient(base_url=self.base_url, timeout=self.timeout,
                                         transport=self.transport,
                                         headers={"Accept": "text/event-stream", "x-api-key": self.api_key}) as client:
                async with client.stream("GET", f"/api/v1/evaluate/{job_id}/events") as response:
                    response.raise_for_status()
                    async for chunk in response.aiter_bytes():
                        yield chunk
        except httpx.TimeoutException as exc:
            raise GriffinInferenceError("Griffin evaluation event stream timed out") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            message = "Griffin evaluation API is not available on this deployment" if code in (404, 405) else f"Griffin returned HTTP {code}"
            raise GriffinInferenceError(message) from exc
        except httpx.RequestError as exc:
            raise GriffinInferenceError("Griffin service is unreachable") from exc

    async def chat(self, payload: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/v1/chat/completions", json=payload)
