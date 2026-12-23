# Griffin integration implementation status

**Branch:** `feat/griffin-backend-plugin-foundation`  
**Updated:** 23 December 2026

## Implemented in this branch

- Added a separately deployable FastAPI service under `backend/`.
- Added a server-side Griffin HTTP client using httpx.
- Added API-key handling, bounded connect/read timeouts and sanitised provider errors.
- Added Kairos endpoints for Griffin status, model discovery, capability discovery and generic chat.
- Added typed frontend request/response contracts. A browser API client is intentionally deferred until a real authenticated BFF/session boundary exists.
- Added backend unit/API tests and a GitHub Actions workflow.
- Added environment template and backend Dockerfile.

## API routes implemented

| Route | Status | Notes |
|---|---|---|
| `GET /health` | Implemented | Kairos process health |
| `GET /ready` | Implemented | Requires server API key configuration |
| `GET /api/v1/griffin/status` | Implemented | Proxies Griffin health/readiness/version |
| `GET /api/v1/griffin/models` | Implemented | Proxies Griffin model discovery |
| `GET /api/v1/griffin/capabilities` | Implemented | Explicitly reports specialised capabilities as unavailable |
| `POST /api/v1/griffin/chat` | Implemented | Generic chat-completion proxy |

All Griffin routes require `X-Kairos-API-Key`. The key is intended for trusted server-to-server use. **Do not put this key in React, localStorage, a Vite variable, or a browser request.**

## Integration limitations and remaining work

1. **Identity boundary:** the current repository has no production user-authentication/session backend. The service API key is not a user-authentication system. Before browser access is enabled, connect these routes to Kairos's real session/identity/tenant/role authorisation or place them behind an authenticated BFF that injects server credentials. Do not expose the service directly to untrusted browsers.
2. **Griffin deployment:** set the server-side Griffin URL/key only after the Griffin service and approved model artifact are deployed and verified. This branch does not deploy Griffin.
3. **Specialised capabilities:** document parsing, curriculum extraction, semantic mapping and report evaluation are explicitly unavailable in the capability response until Griffin ships dedicated, versioned endpoints and schemas.
4. **Academic workflows:** durable submissions, report-to-student association, background task queue, result persistence, evidence validation and faculty approval still need to be implemented against the actual Kairos data model and identity service.
5. **Frontend workspace:** typed client contracts exist, but no user-facing Griffin chat/workspace is enabled yet. Wire the UI only after the authentication/BFF boundary is resolved.
6. **Validation:** the GitHub Actions workflow is configured. Treat tests as unverified until the workflow reports a successful run. No production deployment or live Griffin request is claimed.

## Local verification

From repository root:

```bash
cd backend
python -m venv .venv
# Activate the virtual environment
pip install -r requirements.txt
pytest -q
```

Run the API with `uvicorn app.main:app --reload --port 8000`. Copy `.env.example` to `.env`, configure a strong `KAIROS_API_KEY`, then configure Griffin credentials only in the backend environment.

## Security release gate

Do not send real student submissions, reports or personal data to Griffin until:
- Kairos identity and tenant/role checks are integrated;
- data minimisation, retention and deletion policies are approved;
- the Griffin artifact is independently evaluated and approved;
- the provider's specialised schemas and evidence contract are tested;
- faculty review and audit persistence are available.
