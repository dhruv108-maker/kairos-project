# Kairos Griffin API Integration Architecture

**Status:** API-consumer architecture proposal  
**Repository:** `dhruv108-maker/kairos-project`  
**Branch:** `feat/griffin-backend-plugin-foundation`  
**Date:** 23 December 2026

## 1. Core decision

Kairos must consume Griffin as a separately deployed AI service. Kairos must not embed Griffin weights, duplicate its model runtime, training pipeline, tokenizer, parser/semantic intelligence implementation, or MLOps stack.

**Griffin owns intelligence. Kairos owns institutional workflows and records.**

The intended Kairos-side Griffin integration is a thin, server-side API adapter with typed request/response contracts, authentication, error handling, capability discovery and workflow orchestration. The word "plugin" refers to an installable API integration package, not a copy of Griffin backend modules.

When Griffin exposes a capability through a stable, documented endpoint, Kairos calls that endpoint. Kairos should not reimplement the same capability locally.

## 2. Verified Kairos repository constraints

The inspected repository currently contains:
- React 19 + TypeScript + Vite 8 frontend.
- React Router, Tailwind CSS v4 and Base UI/shadcn-style primitives.
- SWR for fetching and MSW for mocked API responses.
- Static frontend deployment through Docker + Nginx or Netlify.
- A small `backend/app/models/` area with SQLAlchemy models.
- No established production backend API, according to the repository's `AGENTS.md`.

The current Dockerfile builds static frontend assets. It is not a trusted server for Griffin credentials. Therefore:
- React must call Kairos-owned API endpoints only.
- Griffin credentials must remain in a trusted server-side environment.
- If the authoritative Kairos backend is maintained elsewhere, integrate there rather than creating a competing backend in this repository.
- If no authoritative backend exists, establish a small independently deployed Kairos API service. Confirm framework, database and deployment conventions before creating entrypoints or migrations.

## 3. System ownership

### Griffin owns
- Model serving, tokenizer and inference runtime.
- Model weights, model versions and inference configuration.
- Training, fine-tuning, checkpoint selection and MLOps.
- Document intelligence and parsing when exposed through Griffin APIs.
- Curriculum extraction and normalization when exposed through Griffin APIs.
- Semantic mapping and report evaluation when exposed through validated Griffin APIs.
- Griffin-side request telemetry and model health.

### Kairos owns
- Authentication, tenant isolation and role permissions.
- Student, faculty, institution and academic records.
- Canonical curriculum, assignments and rubric versions.
- Uploaded file storage, immutable submissions and student/report association.
- Conversations and task history as Kairos application records.
- Faculty review, approval, final marks and audit history.
- Context selection and data minimisation before sending requests to Griffin.
- Validating, storing and displaying Griffin responses.

Kairos remains the system of record. Griffin must not connect directly to Kairos's database or mutate Kairos records.

## 4. Kairos Griffin integration packages

Only create thin API-consumer packages in Kairos:

1. **griffin-api-client**
   - Base URL and server-side API-key configuration.
   - HTTP transport, authentication, timeout and retry policy.
   - Health/readiness, model/version and capability discovery.
   - Typed errors and correlation/request IDs.

2. **griffin-chat-adapter**
   - Chat-completion request/response mapping.
   - Conversation context assembly from Kairos-owned messages and authorised records.
   - Streaming adapter only when both deployed ends support it.
   - Does not persist conversations inside Griffin as the sole source of truth.

3. **griffin-document-api-adapter**
   - Calls Griffin document parsing/extraction endpoints once they exist.
   - Sends secure file references or extracted text according to the agreed contract.
   - Validates returned structured data and provenance.
   - Does not copy Griffin's parser implementation into Kairos.

4. **griffin-curriculum-api-adapter**
   - Calls Griffin curriculum extraction/analysis endpoints once they exist.
   - Maps versioned requests/results to Kairos curriculum draft workflows.
   - Kairos controls approval and publication.

5. **griffin-evaluation-api-adapter**
   - Calls Griffin report evaluation and outcome-mapping endpoints once they exist.
   - Sends a scoped report, rubric and curriculum snapshot.
   - Receives structured draft results and evidence references.
   - Kairos controls faculty review and final approval.

6. **griffin-ops-adapter**
   - Reads model/version, readiness, usage and health endpoints.
   - Exposes safe operational status to authorised Kairos administrators.
   - Does not host or operate Griffin training/MLOps.

These can initially be one Python distribution, `kairos-griffin-client`, with optional feature modules. Split into separately published packages only if independent release/dependency needs justify it. Avoid a plugin marketplace or arbitrary runtime code loader.

## 5. Suggested Kairos-side layout

Adapt paths to the actual authoritative backend framework:

```text
kairos backend service/
  integrations/
    griffin/
      client.py
      config.py
      errors.py
      capabilities.py
      contracts/
        common.py
        chat.py
        documents.py
        curriculum.py
        evaluation.py
      adapters/
        chat.py
        documents.py
        curriculum.py
        evaluation.py
        operations.py
  domains/
    conversations/
    submissions/
    curriculum/
    faculty_review/
  workers/
  tests/
    unit/
    contract/
    integration/
```

This is a proposed layout, not a claim that these directories or routes already exist. Do not put server secrets in `src/` or Vite environment variables prefixed with `VITE_`.

## 6. Current Griffin API endpoints

The inspected Griffin inference runtime exposes these generic endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Process health |
| GET | `/ready` | Model readiness |
| GET | `/v1/models` | Model discovery |
| GET | `/v1/version` | Runtime/model version |
| POST | `/v1/generate` | Text generation |
| POST | `/v1/chat/completions` | Conversational inference |
| GET | `/v1/admin/usage` | Usage metadata |
| GET | `/v1/admin/requests` | Request metadata |
| GET | `/metrics` | Prometheus metrics |

The inspected runtime requires the configured API key for `/v1/*`. Health/readiness are separate.

**Important:** these are generic inference/operations endpoints. They do not currently establish dedicated document parsing, curriculum extraction, report evaluation, semantic mapping, durable task submission/status, or file upload contracts. Do not pretend those specialised capabilities are available through generic chat.

## 7. Future Griffin endpoints to agree and implement

The following are proposed Griffin API endpoints, not currently confirmed or deployed:

| Proposed endpoint | Responsibility |
|---|---|
| `POST /v1/documents/parse` | Parse supported curriculum/report documents |
| `POST /v1/curriculum/extract` | Extract structured curriculum |
| `POST /v1/curriculum/analyze` | Analyze supplied curriculum context |
| `POST /v1/reports/evaluate` | Evaluate a report against supplied rubric/context |
| `POST /v1/reports/map-outcomes` | Map report evidence to learning outcomes |
| `POST /v1/students/analyze` | Analyze a purpose-limited student snapshot |
| `GET /v1/tasks/{task_id}` | Retrieve asynchronous task status, if tasks are asynchronous |
| `GET /v1/capabilities` | Discover supported task types and schema versions |

Griffin should publish OpenAPI or JSON Schema contracts, versioning rules, authentication, limits, error codes, idempotency semantics, evidence-reference format, retention policy and capability discovery before Kairos enables each specialised adapter.

## 8. Request/response flow

1. User acts in Kairos UI.
2. React calls a Kairos-owned endpoint.
3. Kairos authenticates the user and checks tenant/role permissions.
4. Kairos builds a minimal, versioned context snapshot from records the user is allowed to access.
5. Kairos backend calls the appropriate Griffin endpoint using a server-held credential.
6. Kairos validates the response against a versioned schema.
7. Kairos persists the response as an AI draft/task result with model and input-version metadata.
8. Kairos displays the result and evidence to the user/faculty.
9. An authorised faculty member reviews and approves any academic outcome.
10. Kairos writes canonical records and audit events.

Griffin never writes to Kairos database. Natural-language chat is not authorisation to create tasks, change curriculum or release marks.

## 9. API client configuration

Server-side configuration only:

```env
GRIFFIN_ENABLED=false
GRIFFIN_BASE_URL=
GRIFFIN_API_KEY=
GRIFFIN_MODEL_ID=griffin-gstm2-mini-500m
GRIFFIN_MODEL_VERSION=
GRIFFIN_CONNECT_TIMEOUT_SECONDS=5
GRIFFIN_READ_TIMEOUT_SECONDS=120
GRIFFIN_MAX_RETRIES=2
GRIFFIN_CHAT_ENABLED=false
GRIFFIN_DOCUMENTS_ENABLED=false
GRIFFIN_CURRICULUM_ENABLED=false
GRIFFIN_EVALUATION_ENABLED=false
```

Never commit real values. Production must not silently fall back to a mock. Keep features disabled when configuration or provider capabilities are missing.

## 10. Reliability and security

- Use server-side credentials and TLS.
- Apply connect/read timeouts and bounded retries only for safe/retryable failures.
- Use idempotency keys for task submission when supported by Griffin.
- Do not retry non-idempotent work blindly after a timeout; reconcile provider task state first.
- Validate payload and response size, schema and content.
- Enforce tenant and role checks before building the context.
- Minimise personal/student data sent to Griffin.
- Treat uploaded documents and extracted text as untrusted.
- Do not log credentials, report contents or sensitive student data.
- Preserve input versions, hashes, model version and provenance.
- Keep AI output separate from faculty-approved records.
- A model-generated integrity flag is not proof of misconduct.

## 11. Kairos workflows remain Kairos-owned

Kairos still needs its own application workflows, because these are not inference responsibilities:
- Conversation history and permissions.
- Upload manifests and secure file storage.
- Mapping each report to the correct student/submission.
- Batch tracking, partial failures and retries.
- Saving AI drafts against student/submission records.
- Faculty preview and approval.
- Audit history and final academic record changes.

These are application orchestration and system-of-record responsibilities, not duplicated Griffin intelligence modules.

## 12. Delivery plan

### Phase A: Thin API client
- Implement typed HTTP client for confirmed generic Griffin endpoints.
- Implement API-key auth, health/readiness, version/model discovery.
- Add contract tests using mocked HTTP responses.
- Keep all calls server-side.

### Phase B: Kairos backend boundary
- Confirm authoritative backend and database.
- Implement authenticated Kairos-owned routes that call the client.
- Persist conversation/task/result state in Kairos.
- Add queue/worker only for long-running tasks that require it.

### Phase C: Specialised endpoint adapters
- Add document, curriculum, evaluation and mapping adapters only when Griffin endpoints and schemas are available.
- Do not implement duplicate parser/model logic in Kairos.
- Validate evidence references and versioned result contracts.

### Phase D: UI connection
- Replace selected MSW fixtures with Kairos API fetchers behind environment-controlled configuration.
- Keep MSW for tests/development.
- Clearly label mock, connected, unavailable and production-validated states.
- Do not expose Griffin keys or call Griffin directly from the browser.

## 13. Acceptance criteria

- Kairos contains no Griffin model weights or inference runtime.
- Griffin API credentials are never shipped to the browser.
- Kairos has a single provider-neutral client boundary.
- Only confirmed Griffin endpoints are called.
- Unsupported capabilities are reported as unavailable, not simulated as real.
- Request and response contracts are versioned and validated.
- Tenant/role permissions are enforced before context construction.
- AI outputs are persisted as drafts and require human approval where appropriate.
- Normal Kairos workflows continue when Griffin is unavailable.
- Unit, API contract and integration tests pass.

## 14. Explicit non-goals

- Do not duplicate Griffin parsers, semantic models, evaluation engines or training code in Kairos when those capabilities are provided by Griffin APIs.
- Do not embed model weights or load PyTorch in Kairos.
- Do not train or fine-tune Griffin from Kairos.
- Do not connect Griffin directly to Kairos databases.
- Do not call Griffin directly from React.
- Do not treat proposed specialised endpoints as already deployed.
