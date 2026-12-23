from __future__ import annotations

from typing import Any

import httpx


class GriffinError(RuntimeError):
    """Safe, provider-neutral Griffin integration error."""


class GriffinClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        connect_timeout: float = 5.0,
        read_timeout: float = 120.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not base_url:
            raise ValueError("GRIFFIN_BASE_URL is required")
        if not api_key:
            raise ValueError("GRIFFIN_API_KEY is required")
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout = httpx.Timeout(read_timeout, connect=connect_timeout)
        self.transport = transport

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            async with httpx.AsyncClient(
                base_url=self.base_url,
                timeout=self.timeout,
                transport=self.transport,
                headers={"x-api-key": self.api_key, "accept": "application/json"},
            ) as client:
                response = await client.request(method, path, **kwargs)
                response.raise_for_status()
                return response.json() if response.content else {}
        except httpx.TimeoutException as exc:
            raise GriffinError("Griffin request timed out") from exc
        except httpx.HTTPStatusError as exc:
            status = exc.response.status_code
            if status in (401, 403):
                raise GriffinError("Griffin authentication failed") from exc
            if status == 429:
                raise GriffinError("Griffin rate limit reached") from exc
            raise GriffinError(f"Griffin returned HTTP {status}") from exc
        except httpx.RequestError as exc:
            raise GriffinError("Griffin service is unreachable") from exc
        except ValueError as exc:
            raise GriffinError("Griffin returned invalid JSON") from exc

    async def health(self) -> dict[str, Any]:
        return await self._request("GET", "/health")

    async def readiness(self) -> dict[str, Any]:
        return await self._request("GET", "/ready")

    async def models(self) -> dict[str, Any]:
        return await self._request("GET", "/v1/models")

    async def version(self) -> dict[str, Any]:
        return await self._request("GET", "/v1/version")

    async def chat(self, payload: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/v1/chat/completions", json=payload)
