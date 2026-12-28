"""HTTP client for Griffin inference and academic-evaluation APIs."""
from __future__ import annotations

from typing import Any, AsyncIterator
from urllib.parse import quote

import httpx
from pydantic import SecretStr


class GriffinInferenceError(RuntimeError):
    """Sanitised upstream failure; never includes provider response bodies or secrets."""


class GriffinInferenceClient:
    def __init__(
        self,
        base_url: str,
        api_key: SecretStr | None = None,
        *,
        connect_timeout: float = 5.0,
        read_timeout: float = 120.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not base_url.strip():
            raise ValueError("Griffin URL is required")
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key.get_secret_value() if api_key else None
        self.timeout = httpx.Timeout(read_timeout, connect=connect_timeout)
        self.transport = transport

    def _headers(
        self, *, user_token: str | None = None,
        accept: str = "application/json", include_api_key: bool = True,
    ) -> dict[str, str]:
        headers = {"Accept": accept}
        if include_api_key and self.api_key:
            headers["x-api-key"] = self.api_key
        if user_token:
            headers["Authorization"] = f"Bearer {user_token}"
        return headers

    async def _request(
        self,
        method: str,
        path: str,
        *,
        user_token: str | None = None,
        include_api_key: bool = True,
        **kwargs: Any,
    ) -> Any:
        try:
            async with httpx.AsyncClient(
                base_url=self.base_url,
                timeout=self.timeout,
                transport=self.transport,
                headers=self._headers(user_token=user_token, include_api_key=include_api_key),
            ) as client:
                response = await client.request(method, path, **kwargs)
                response.raise_for_status()
                return response.json() if response.content else {}
        except httpx.TimeoutException as exc:
            raise GriffinInferenceError("Griffin request timed out") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            if code in (401, 403):
                message = "Griffin authentication failed"
            elif code == 404 or code == 405:
                message = "Griffin academic-evaluation API is not available on this deployment"
            elif code == 413:
                message = "Griffin rejected the document because it is too large"
            elif code == 415 or code == 422:
                message = "Griffin could not process the submitted document or request"
            elif code == 429:
                message = "Griffin rate limit reached"
            else:
                message = f"Griffin returned HTTP {code}"
            raise GriffinInferenceError(message) from exc
        except httpx.RequestError as exc:
            raise GriffinInferenceError("Griffin service is unreachable") from exc
        except ValueError as exc:
            raise GriffinInferenceError("Griffin returned invalid JSON") from exc

    async def health(self) -> dict[str, Any]:
        return await self._request("GET", "/health", include_api_key=False)

    async def readiness(self) -> dict[str, Any]:
        return await self._request("GET", "/ready", include_api_key=False)

    async def models(self) -> dict[str, Any]:
        return await self._request("GET", "/v1/models")

    async def version(self) -> dict[str, Any]:
        return await self._request("GET", "/v1/version")

    async def chat(self, payload: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/v1/chat/completions", json=payload)

    async def create_workspace(self, title: str, *, user_token: str) -> dict[str, Any]:
        return await self._request(
            "POST", "/api/v1/workspaces", user_token=user_token,
            json={"title": title},
        )

    async def upload_curriculum(
        self, workspace_id: str, title: str, filename: str, content: bytes,
        *, user_token: str,
    ) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(
                base_url=self.base_url, timeout=self.timeout, transport=self.transport,
                headers=self._headers(user_token=user_token),
            ) as client:
                response = await client.post(
                    "/api/v1/curriculum/upload",
                    data={"workspace_id": workspace_id, "title": title},
                    files={"file": (filename, content, "application/pdf")},
                )
                response.raise_for_status()
                return response.json()
        except httpx.TimeoutException as exc:
            raise GriffinInferenceError("Griffin curriculum upload timed out") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            message = "Griffin academic-evaluation API is not available on this deployment" if code in (404, 405) else f"Griffin curriculum upload failed with HTTP {code}"
            raise GriffinInferenceError(message) from exc
        except httpx.RequestError as exc:
            raise GriffinInferenceError("Griffin service is unreachable") from exc
        except ValueError as exc:
            raise GriffinInferenceError("Griffin returned invalid curriculum metadata") from exc

    async def curriculum_preview(self, curriculum_id: str, *, user_token: str) -> dict[str, Any]:
        return await self._request(
            "GET", f"/api/v1/curriculum/{quote(curriculum_id, safe='')}/preview",
            user_token=user_token,
        )

    async def upload_reports(
        self, workspace_id: str, files: list[tuple[str, bytes]], *,
        student_name: str | None, user_token: str,
    ) -> list[dict[str, Any]]:
        try:
            multipart = [("reports", (name, content, "application/pdf")) for name, content in files]
            data = {"workspace_id": workspace_id}
            if student_name:
                data["student_name"] = student_name
            async with httpx.AsyncClient(
                base_url=self.base_url, timeout=self.timeout, transport=self.transport,
                headers=self._headers(user_token=user_token),
            ) as client:
                response = await client.post("/api/v1/reports/upload", data=data, files=multipart)
                response.raise_for_status()
                payload = response.json()
                return payload if isinstance(payload, list) else [payload]
        except httpx.TimeoutException as exc:
            raise GriffinInferenceError("Griffin report upload timed out") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            message = "Griffin academic-evaluation API is not available on this deployment" if code in (404, 405) else f"Griffin report upload failed with HTTP {code}"
            raise GriffinInferenceError(message) from exc
        except httpx.RequestError as exc:
            raise GriffinInferenceError("Griffin service is unreachable") from exc
        except ValueError as exc:
            raise GriffinInferenceError("Griffin returned invalid report metadata") from exc

    async def start_workspace_evaluation(
        self, workspace_id: str, report_ids: list[str], *, user_token: str,
    ) -> dict[str, Any]:
        return await self._request(
            "POST", "/api/v1/evaluations", user_token=user_token,
            json={"workspace_id": workspace_id, "report_ids": report_ids},
        )

    async def evaluation_status(self, job_id: str, *, user_token: str) -> dict[str, Any]:
        return await self._request(
            "GET", f"/api/v1/evaluations/{quote(job_id, safe='')}/status",
            user_token=user_token,
        )

    async def evaluation_logs(self, job_id: str, *, user_token: str) -> dict[str, Any]:
        return await self._request(
            "GET", f"/api/v1/evaluations/{quote(job_id, safe='')}/logs",
            user_token=user_token,
        )

    async def evaluation_results(self, job_id: str, *, user_token: str) -> dict[str, Any]:
        return await self._request(
            "GET", f"/api/v1/evaluations/{quote(job_id, safe='')}/results",
            user_token=user_token,
        )

    async def evaluation_events(self, job_id: str, *, user_token: str) -> AsyncIterator[bytes]:
        try:
            async with httpx.AsyncClient(
                base_url=self.base_url, timeout=self.timeout, transport=self.transport,
                headers=self._headers(user_token=user_token, accept="text/event-stream"),
            ) as client:
                async with client.stream(
                    "GET", f"/api/v1/evaluations/{quote(job_id, safe='')}/stream"
                ) as response:
                    response.raise_for_status()
                    async for chunk in response.aiter_bytes():
                        yield chunk
        except httpx.TimeoutException as exc:
            raise GriffinInferenceError("Griffin evaluation event stream timed out") from exc
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            message = "Griffin evaluation stream is not available on this deployment" if code in (404, 405) else f"Griffin returned HTTP {code}"
            raise GriffinInferenceError(message) from exc
        except httpx.RequestError as exc:
            raise GriffinInferenceError("Griffin service is unreachable") from exc
