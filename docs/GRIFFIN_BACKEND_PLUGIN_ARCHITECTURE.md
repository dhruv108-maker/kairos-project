# Griffin Backend Plugin Architecture for Kairos

**Status:** Architecture foundation proposal
**Target:** dhruv108-maker/kairos-project
**Branch:** feat/griffin-backend-plugin-foundation
**Base:** master
**Date:** 23 December 2026

## 1. Purpose

Define a reusable, independently installable Griffin backend plugin suite for Kairos. Integrate Griffin capabilities without copying Griffin's complete backend into Kairos, coupling Kairos domain records to Griffin internals, or exposing Griffin credentials to the browser.

This document is a design contract. It does not claim that proposed plugins, API routes, model capabilities, or persistence tables already exist.

## 2. Verified repository constraints

The inspected Kairos repository currently has React 19 + TypeScript + Vite 8, React Router, Tailwind CSS v4, Base UI/shadcn-style primitives, SWR, MSW, and a static frontend deployment via Docker + Nginx or Netlify. A small backend/app/models area contains SQLAlchemy models. The repository's AGENTS.md says there is no established production backend API.

The frontend Dockerfile builds static Vite assets and serves them with Nginx. Do not put Griffin API credentials or direct Griffin calls into React code. Establish a separately deployed Python API service, or connect to an authoritative Kairos backend maintained outside this repository.

## 3. System ownership

Kairos remains the system of record for student/faculty/institution identities, academic records, curriculum versions, assignments, rubrics, report uploads, submissions, jobs, applications, recruiter decisions, faculty reviews, final grades, audit history and permissions.

Griffin is an intelligence provider. It receives purpose-limited snapshots and returns analysis, proposed structured outputs, model/version/task metadata and evidence references. Griffin must not directly access or mutate the Kairos database.

AI outputs remain drafts until validated, persisted and approved through Kairos workflows.

## 4. Plugin suite

### P0: Required foundation

1. **griffin-core**: shared Pydantic contracts, error taxonomy, versioned interfaces, plugin metadata/lifecycle, typed configuration, capability representation and correlation IDs.
2. **griffin-inference**: authenticated HTTP client, health/readiness, model/version discovery, chat/generation, streaming only when supported, timeout/retry/idempotency and safe errors.
3. **griffin-context**: bounded context assembly from Kairos-authorised data, source IDs/versions/checksums/provenance, selection and token-budget policies. Distinguish semantic concepts from model token IDs. Griffin applies its own tokenizer internally.

### P1: Academic intelligence

4. **griffin-document-intelligence**: document adapters, validation, metadata, checksums, extraction state, report-family detection and curriculum hierarchy extraction. Add evidence location fields; never fabricate page locations.
5. **griffin-curriculum**: normalize programmes, courses, semesters, units, topics and learning outcomes; produce versioned drafts with source provenance. Kairos approval is required before a draft becomes canonical.
6. **griffin-semantic-mapping**: map extracted report evidence to supplied curriculum topics/outcomes; return matches, gaps, rationale and source references. Confidence is not correctness.
7. **griffin-evaluation**: task orchestration, rubric/criterion snapshots, criterion feedback and proposed marks only where supported by a validated provider schema; preserve insufficient-evidence and limitations. Faculty approval remains mandatory.

### P2: Operations

8. **griffin-model-management**: model ID/version, capability/deployment metadata, readiness and artifact approval. No model training or checkpoint mutation inside Kairos.
9. **griffin-observability**: request IDs, latency, errors, usage and provider health. Do not store raw student/report content in operational logs.

## 5. Python package layout

Each module is an installable Python distribution, initially developed in a monorepo under plugins/griffin and later publishable independently.

```text
plugins/griffin/
  core/pyproject.toml + src/griffin_core/{contracts,errors,plugin,capabilities,config}.py
  inference/pyproject.toml + src/griffin_inference/{client,provider,config}.py
  context/pyproject.toml + src/griffin_context/{builder,provenance,budget}.py
  document_intelligence/pyproject.toml + src/griffin_document_intelligence/
  curriculum/pyproject.toml + src/griffin_curriculum/
  semantic_mapping/pyproject.toml + src/griffin_semantic_mapping/
  evaluation/pyproject.toml + src/griffin_evaluation/
  model_management/pyproject.toml + src/griffin_model_management/
  observability/pyproject.toml + src/griffin_observability/
```

Dependency rules:
- griffin-core has no model-runtime dependency.
- Inference client uses a standard HTTP transport such as httpx.
- Parser dependencies belong only to document-intelligence.
- Parser plugins must not import PyTorch or load Griffin weights.
- Optional dependencies are declared as extras and versions are compatibility-tested.

## 6. Plugin interface

Use a small lifecycle protocol, not dynamic arbitrary-code loading:

```python
from typing import Protocol, Any

class GriffinPlugin(Protocol):
    name: str
    version: str

    def initialize(self, config: dict[str, Any], context: Any) -> None: ...
    def health_check(self) -> dict[str, Any]: ...
    def shutdown(self) -> None: ...
```

Domain capabilities use dedicated typed protocols such as DocumentParser, ContextBuilder, InferenceProvider, CurriculumNormalizer and EvaluationProvider. Avoid a generic execute(dict) interface.

Registry rules: explicit installed-plugin allowlist; startup configuration validation; dependency/version checks; disabled plugins do not block core Kairos workflows; no import path from HTTP input; isolated/observable failures; server-side secret injection.

## 7. Kairos backend boundary

Proposed logical structure, subject to backend framework confirmation:

```text
backend/app/
  core/
  api/v1/
  integrations/griffin/{client,provider,config,registry,schemas,adapters}/
  domains/{conversations,curriculum,document_intelligence,report_evaluation,job_matching,faculty_review}/
  workers/
  repositories/
  models/
  tests/{contract,integration,unit}/
```

Do not treat the existing backend/app/models folder as proof of an established FastAPI application. Confirm the authoritative backend framework and database deployment before creating application entrypoints or migrations.

## 8. Provider abstraction

Kairos domain services depend on a provider protocol. Implement MockGriffinProvider with deterministic fixtures and HttpGriffinProvider as the authenticated HTTP adapter. Both implement the same interface.

Provider operations should cover health/capability discovery and chat/generation. Job matching and report-evaluation submission/status operations are capability-gated until Griffin exposes documented schemas. Cancellation is exposed only if the remote provider supports it.

Do not assume generic chat supports file uploads, durable conversations, task queues, rubric evaluation, structured semantic mapping or streaming.

## 9. Current Griffin API boundary

The inspected Griffin inference runtime exposes generic endpoints: GET /health, GET /ready, GET /v1/models, GET /v1/version, POST /v1/generate, POST /v1/chat/completions, GET /v1/admin/usage, GET /v1/admin/requests and GET /metrics. The /v1/* routes require the configured API key.

Generic generation does not itself constitute validated job-matching, semantic-alignment or academic-evaluation services. Specialised capabilities remain unavailable until Griffin provides documented schemas, tests and measured quality.

## 10. Task and persistence principles

Kairos owns durable task lifecycle and persistence. For batch report evaluation, use a parent batch and child task per report. Tasks include Kairos task ID, tenant, actor, type, subject, correlation/idempotency keys, provider/task ID, schema versions, model/policy versions, input record/document/rubric/curriculum versions, state history, timestamps, retry count, safe error metadata, result reference and review state.

Suggested states: QUEUED, SUBMITTED, PROCESSING, COMPLETED, PARTIALLY_COMPLETED, FAILED, CANCELLED, EXPIRED. Never fabricate progress. Reconcile remote state after network interruption before resubmission.

## 11. Security and governance

- Griffin key remains server-side.
- Enforce tenant/role permission checks before building context.
- Minimise transmitted data and use private file storage.
- Validate content type, size, page count and archive expansion limits.
- Treat uploaded files and extracted text as untrusted input.
- Preserve provenance and checksums.
- Do not log report/student content or credentials.
- Define retention/deletion policies and training-use restrictions.
- AI cannot approve curriculum, publish feedback, release marks or make hiring decisions.

## 12. Configuration

```env
GRIFFIN_ENABLED=false
GRIFFIN_PROVIDER=mock
GRIFFIN_BASE_URL=
GRIFFIN_API_KEY=
GRIFFIN_MODEL_ID=griffin-gstm2-mini-500m
GRIFFIN_MODEL_VERSION=
GRIFFIN_CONNECT_TIMEOUT_SECONDS=5
GRIFFIN_READ_TIMEOUT_SECONDS=120
GRIFFIN_MAX_RETRIES=2
GRIFFIN_DOCUMENT_INTELLIGENCE_ENABLED=false
GRIFFIN_CURRICULUM_ENABLED=false
GRIFFIN_SEMANTIC_MAPPING_ENABLED=false
GRIFFIN_EVALUATION_ENABLED=false
```

Never commit real values. Production must never silently fall back to mock. Missing secrets keep AI features unavailable.

## 13. Frontend boundary

React calls only Kairos-owned endpoints. It never calls Griffin directly. Retain SWR/MSW for frontend development while backend services are built. Mock states must be visibly identified and restricted to development/test.

Show honest integration, connection, queue, processing, partial, failure, extraction, mapping and faculty-review states. Require explicit confirmation before a proposed workflow action creates evaluation tasks or changes canonical records.

## 14. Delivery sequence

### Phase A: Core SDK
- Shared contracts, errors, plugin metadata and capability model.
- Explicit plugin registry and contract tests.

### Phase B: Inference and context
- Mock and HTTP provider.
- Health/readiness/capabilities.
- Bounded context with provenance.
- Test auth, timeout, retry, malformed responses and provider unavailable states.

### Phase C: Document intelligence and curriculum
- Adapt inspected Griffin parser source rather than substitute implementations.
- Add representative curriculum/report fixtures.
- Implement reliable page/span provenance and scanned-PDF support before claiming evidence-level citations.
- Normalize and preview curriculum drafts.

### Phase D: Semantic mapping and evaluation
- Versioned schemas and test fixtures.
- Gate unsupported capabilities.
- Preserve evidence and insufficient-evidence outputs.
- Keep outputs as drafts pending faculty approval.

### Phase E: Kairos backend and workspace
- Confirm backend framework and database authority.
- Implement auth, persistence, task worker and APIs.
- Connect React workspace through Kairos-owned endpoints.
- Test batch partial failures, retries, permissions and faculty approval.

## 15. Acceptance criteria

- Each plugin installs independently and declares dependencies.
- Core imports without PyTorch or document-parser extras.
- Mock and HTTP providers implement the same protocols.
- No Griffin credential in browser bundle, source control or logs.
- Registry uses explicit allowlisting and lifecycle handling.
- Disabled/unavailable Griffin does not break ordinary Kairos workflows.
- Context retains provenance and version identifiers.
- Parser never claims page accuracy when unavailable.
- Unsupported provider capabilities are reported as unavailable.
- Kairos tasks are idempotent and persisted.
- Faculty approval is required before results become canonical.
- Unit, contract and integration tests pass.

## 16. Non-goals

- Do not embed Griffin weights in Kairos.
- Do not train/fine-tune Griffin inside Kairos.
- Do not let Griffin write directly to Kairos tables.
- Do not let chat bypass permissions.
- Do not represent generic language generation as validated grading or matching.
- Do not build a plugin marketplace or arbitrary third-party code loader in the first release.