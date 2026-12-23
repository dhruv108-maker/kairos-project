# Griffin integration on release-v1

This change extends the existing Kairos FastAPI application and authenticated frontend API client. It does not create a parallel backend.

## Added

- Server-side Griffin HTTP client using existing Griffin URL, API key and timeout settings.
- Authenticated routes under the existing `/api/v1/griffin` API:
  - `GET /status`
  - `GET /models`
  - `POST /chat`
- Typed React API functions calling Kairos via the existing `apiRequest` session client.
- Tests for server-side key forwarding, public health probing and sanitised upstream errors.

## Backend environment

Configure only in the Kairos backend environment:

- `GRIFFIN_ENABLED=true`
- `GRIFFIN_PROVIDER=griffin`
- `GRIFFIN_BASE_URL=https://<deployed-griffin-host>`
- `GRIFFIN_API_KEY=<server-secret>`
- `GRIFFIN_MODEL_ID=griffin-gstm2-mini-500m` (optional default model)

Do not expose Griffin credentials as Vite variables.

## Capability boundary

The deployed Griffin API supports generic generation/chat and health, model and version discovery. This integration enables generic chat only. It does not enable Kairos student-job-matching or academic-report-evaluation task workflows. Those remain fail-closed until Griffin publishes dedicated, versioned task endpoints and response schemas. Never send real student reports to a generic chat endpoint as a substitute.

## Next

Build durable conversation storage and the Griffin Chat workspace on top of the authenticated routes. Add report upload, student association, background task persistence, evidence mapping and faculty review as Kairos domain workflows, with dedicated Griffin contracts before dispatching evaluations.
