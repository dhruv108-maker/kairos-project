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


## Griffin-owned document parsing proxy

Kairos exposes authenticated proxy routes and does not implement a second parser:

- `POST /api/v1/griffin/documents/parse` with `{"file_id":"...","document_type":"curriculum|report","options":{}}`. The file must already exist in Kairos private storage and pass the existing per-account/faculty download-authorization check. Kairos streams the stored PDF bytes to Griffin.
- `GET /api/v1/griffin/documents/parse/{job_id}` to read Griffin's parse-job state.
- `GET /api/v1/griffin/documents/{document_id}/evidence` to retrieve Griffin-produced evidence.

The upstream contract expected by this proxy is:

- `POST /v1/documents/parse` as multipart form data with `file`, `document_type`, and optional JSON `options`.
- `GET /v1/documents/parse/{job_id}`.
- `GET /v1/documents/{document_id}/evidence`.

These are Griffin service contract requirements, not a claim that the currently deployed Griffin runtime already implements them. The current runtime documented above only guarantees health, model discovery, version, generation and chat. Until Griffin ships these parser routes, Kairos parser requests will fail with an upstream error. Do not route reports to generic chat as a fallback.

The current Kairos storage allowlist and upload limit remain authoritative. The parser proxy currently forwards PDF only. Kairos does not perform PDF extraction, OCR, phrase tokenization, SentencePiece tokenization, page mapping or evidence reconstruction. Griffin owns those operations and returns the canonical parse artifacts and evidence. Kairos owns file authorization, student/report associations, persistence, audit, and faculty review.

The response is passed through without reinterpretation so Griffin can version its parser response contract. Before production use, Griffin must publish stable response schemas and implement page-aware source spans, parser/version metadata, explicit OCR status for scanned PDFs, and durable job/document access controls. Kairos must persist returned document/evidence artifacts and associate them with canonical student/report records in a subsequent workflow change.
