# Kairos Development Direction and Griffin Integration Contract

**Document ID:** KAIROS-ARCH-001  
**Version:** 1.1  
**Status:** Development baseline / architecture decision, expanded to include the Griffin Chat workspace  
**Date:** 23 December 2026  
**Repository:** `dhruv108-maker/kairos-project`  
**Integration service:** Griffin  
**Primary objective:** Complete Kairos as an independent institutional product with a production-ready Griffin integration boundary. When Griffin's specialised production API is deployed and its endpoint details are supplied, Kairos should require configuration and contract verification, not a new architectural redesign.

---

## 1. Executive direction

Kairos is the institutional system of record and workflow platform. It owns student and academic records, curriculum, reports and submissions, jobs, recruitment workflows, faculty decisions, permissions, and audit history.

Griffin is a separately deployed intelligence service. It receives purpose-limited, versioned snapshots from Kairos and returns structured analysis. Griffin does not own Kairos data and must never write directly to the Kairos database.

The development direction is therefore:

1. Build and complete Kairos workflows, including a first-class Griffin Chat workspace, without making the frontend depend on Griffin being online.
2. Build a dedicated server-side Griffin integration boundary in Kairos. Never call Griffin directly from React or expose its API key in browser code.
3. Define stable internal Kairos request/result contracts now. Keep provider-specific HTTP details behind a Griffin adapter.
4. Implement job matching and academic report evaluation as first-class Kairos workflows, including persistence, status, review, failure, retry, and audit behaviour.
5. Use deterministic fixtures and a mock Griffin provider during Kairos development. The mock must implement the same internal interface as the real provider.
6. When Griffin's specialised endpoints are deployed, configure the base URL, credentials, model/policy identifiers and supported capabilities, then run contract and end-to-end acceptance tests.
7. Do not mark AI capability as production-ready merely because a screen or mock result exists. Clearly distinguish mock, integration-ready, connected, and production-validated states.

**Definition of the target:** Kairos should be functionally complete around the intelligence boundary. The remaining Griffin-dependent work should be limited to deployment configuration, mapping the final Griffin API contract to the adapter, and validation. Any Griffin capability not exposed by its production API remains unavailable, regardless of how complete the Kairos UI is.

---

## 2. Repository reality and implementation constraints

The current repository is `dhruv108-maker/kairos-project`, default branch `master`. The inspected repository is a React 19, TypeScript, Vite 8 single-page application using React Router, Tailwind CSS v4, shadcn-style/Base UI primitives, SWR, MSW, and Recharts. Its agent guidance describes feature data as mock/MSW-backed and states there is no established production backend API. The repository also contains a small `backend/app/models/` area with academic and user-preference model files, so do not assume a complete backend service exists.

This matters because Griffin credentials and student/report data must not be handled by a browser-only integration. The project must establish or connect to a trusted server-side API before real Griffin requests are enabled.

### 2.1 Rules for the implementation agent

- Inspect the current source before selecting or creating file paths. The paths in this document are logical targets, not claims that these modules already exist.
- Preserve working Kairos functionality and current design system. Do not replace the application with a new template.
- Follow existing TypeScript, React Router, SWR, MSW, and component conventions where applicable.
- Do not create a second competing data-fetching pattern without a documented reason.
- Do not put secrets, API keys, signed file URLs, or privileged service credentials in frontend bundles, local storage, source control, screenshots, or logs.
- Do not silently replace real data with fixtures in production.
- No fake AI results in production. Mock responses must be visibly identified and only enabled in development/test environments.
- Do not invent existing routes, database tables, entities, or business rules. Confirm them against the code and migrate deliberately.
- Keep API schemas typed and runtime-validated. TypeScript types alone do not validate untrusted HTTP responses.
- Keep the UI honest about queued, processing, unavailable, failed, stale, low-confidence, and faculty-review states.
- Do not call a feature complete until its loading, empty, error, permission, retry, and success states are implemented and tested.

---

## 3. Product boundaries and ownership

| Domain | Kairos owns | Griffin provides |
|---|---|---|
| Student | Identity, profile, academic record, portfolio, consent and access control | Analysis of the minimal student snapshot supplied for a task |
| Employer and jobs | Employer accounts, job authoring, approval, publication, eligibility policy, deadline and applications | Requirement interpretation and student-job compatibility analysis |
| Curriculum | Programme, course, module, topics, learning outcomes and versions | Analysis against supplied curriculum context |
| Reports | Assignment, submission, file storage, immutable submission versions and permissions | AI-assisted report analysis against supplied instructions and rubric |
| Rubrics | Faculty-approved criteria, weights, marks and rubric versions | Criterion-level evidence, feedback and proposed scores |
| Recruitment | Application lifecycle, recruiter decisions and institutional reporting | Recommendations only, never an application or hiring decision |
| Assessment | Faculty review, moderation, final marks and release | Draft evaluation only |
| Audit | Canonical audit history and actor identity | Model, version, task and processing metadata |

### 3.1 Non-negotiable system-of-record rule

Kairos owns canonical records. Griffin receives scoped snapshots and returns analysis. Griffin must not directly mutate Kairos records, approve jobs, submit applications, assign final grades, publish feedback, or bypass Kairos authorisation.

A Griffin result is an advisory artifact. It becomes part of a Kairos workflow only after Kairos validates and stores it.

---

## 4. Target architecture

Use a server-side integration boundary:

```text
Student / Faculty / Recruiter UI
          |
          v
Kairos frontend (React)
          |
          v
Kairos application API / backend
          |
          +---- Kairos domain services
          |       +-- Student and profile service
          |       +-- Job and recruitment service
          |       +-- Report and submission service
          |       +-- Curriculum and rubric service
          |       +-- Faculty review service
          |
          +---- Griffin integration module
                  +-- GriffinClient (HTTP transport)
                  +-- GriffinProvider (real / mock)
                  +-- Payload builders
                  +-- Request and response schemas
                  +-- Job matching service
                  +-- Report evaluation service
                  +-- Task orchestration
                  +-- Result persistence
                  +-- Audit and observability
                          |
                          v
                    Griffin API
                    +-- Job intelligence pipeline
                    +-- Report evaluation pipeline
```

Kairos must remain usable when Griffin is unavailable. Ordinary profile, job, curriculum, submission, and faculty workflows must not be coupled to the model service's uptime.

### 4.1 Backend requirement

The current repository is primarily a client-side SPA with MSW-backed data. Before production Griffin calls, establish a trusted backend/API deployment or integrate with the authoritative Kairos backend if one is maintained separately. The backend must:

- Authenticate Kairos users and enforce role/tenant permissions.
- Hold the Griffin service key and all provider secrets.
- Build request snapshots from authorised Kairos records.
- Validate inbound and outbound payloads.
- Persist tasks, results, reviews, and audit events.
- Execute long-running work through a worker/queue or a reliable asynchronous task mechanism.
- Provide Kairos-owned endpoints to the frontend.
- Keep the frontend unaware of Griffin credentials and provider-specific endpoint details.

Do not implement Griffin calls from `src/` directly.

### 4.2 Suggested logical module layout

Adapt this to the actual backend framework and existing repository conventions:

```text
backend/
  app/
    integrations/
      griffin/
        client
        config
        provider
        schemas/
        payloads/
        services/
        tasks/
        repositories/
        errors
    domains/
      job_matching/
      report_evaluation/
    api/
      v1/
        griffin/
    workers/
    tests/
      contract/
      integration/
      fixtures/
```

These are proposed boundaries, not verified existing paths. Avoid a giant `griffin.py` file. Keep transport, domain logic, persistence, and API controllers separate.

---

## 5. Product capabilities to complete in Kairos

### 5.1 Student intelligence profile

Kairos should maintain a structured, user-editable student profile that can supply a controlled intelligence snapshot:

- Academic programme, qualification, branch/field, institution and graduation year.
- CGPA/grade and grading scale, semester and verified academic records.
- Skills, normalised skill names, proficiency, and evidence references.
- Projects, role, technologies, outcomes and supporting evidence.
- Work/internship experience and duration.
- Certifications and research experience where relevant.
- Achievements where relevant.
- Job preferences: role, location, work mode and employment type.
- Availability where required.

Separate self-declared, imported, and institution-verified information. Do not present an unverified claim as verified evidence. Course enrolment indicates exposure, not proof of skill mastery.

The student must be able to inspect and correct profile information. Kairos must record the profile version used for each match run.

### 5.2 Job and opportunity management

Kairos owns the full job lifecycle:

- Employer and recruiter identity/permissions.
- Job authoring and structured requirements.
- Draft, review, approval, published, paused, closed and expired states.
- Required versus preferred skills.
- Degree, branch, CGPA, graduation-year and experience conditions.
- Work mode, location, employment type, compensation and deadline.
- Application lifecycle and recruiter decisions.

Only approved, published and open jobs may enter normal student matching. Hard eligibility criteria must be explicit, validated and owned by Kairos/recruiter policy. If requirements are extracted from free text, treat them as a draft for recruiter confirmation, not as authoritative eligibility.

### 5.3 Student job discovery and matching

Student experience must support:

- Browse and search published jobs without waiting for AI.
- View eligibility status separately from match score.
- View ranked recommendations and a clear explanation.
- View matched skills, missing required skills and missing preferred skills.
- View evidence used to support a match.
- View the original job requirements and deadline.
- Apply through Kairos's own application workflow.
- Refresh/recompute recommendations when relevant data changes.
- See when a result is stale, unavailable, or based on an older profile/job version.

A score is not a hiring decision. A high score cannot override a failed mandatory requirement.

### 5.4 Academic reports and assignment evaluation

Kairos owns:

- Assignment definition and instructions.
- Rubric and criterion versions.
- Course and learning outcome context.
- Submission windows and permissions.
- Uploaded report files and immutable submission versions.
- File integrity hash and extraction status.
- Faculty assignment, review, moderation and grade release.

The AI evaluation flow must show:

- Submission and rubric versions used.
- Overall feedback and criterion-level feedback.
- Proposed score and maximum score per criterion.
- Evidence references to page, section, paragraph or extracted span.
- Learning outcome mappings where supplied.
- Missing sections and improvement areas.
- Confidence/limitations and insufficient-evidence flags.
- Model and policy version.
- Explicit AI draft and faculty review status.

Never overwrite a faculty-approved score with an AI result. Never release AI feedback as a final grade without the configured faculty approval process. A model-generated integrity flag is not proof of plagiarism or misconduct.

---

## 6. Griffin integration contract boundary

The Kairos integration must expose a stable internal contract to the rest of Kairos. Provider-specific HTTP routes can change without forcing UI or domain-service rewrites.

### 6.1 Provider interface

Define one internal provider interface with operations equivalent to:

- `submitJobMatching(request, idempotencyKey)`
- `getJobMatchingTask(providerTaskId)`
- `submitReportEvaluation(request, idempotencyKey)`
- `getReportEvaluationTask(providerTaskId)`
- `getProviderHealth()`
- `getProviderCapabilities()`

The real Griffin adapter implements these operations over HTTP. The mock adapter implements the same interface using deterministic fixtures. Domain services must depend on the interface, not on a concrete HTTP client.

### 6.2 Environment configuration

Use backend environment variables or a secret manager. Suggested names:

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
GRIFFIN_JOB_MATCHING_ENABLED=false
GRIFFIN_REPORT_EVALUATION_ENABLED=false
GRIFFIN_REQUEST_RETENTION_POLICY=
```

The names are Kairos-side configuration proposals. Never commit real values. Production startup should fail safely or keep AI features disabled when required secrets/configuration are absent. Do not fall back silently to mock mode in production.

### 6.3 Current Griffin API reality

The Griffin runtime inspected for this integration currently exposes generic inference endpoints:

| Endpoint | Current purpose |
|---|---|
| `GET /health` | Process health |
| `GET /ready` | Model readiness |
| `GET /v1/models` | Model listing, API key required |
| `GET /v1/version` | Version metadata, API key required |
| `POST /v1/generate` | Direct text generation, API key required |
| `POST /v1/chat/completions` | Chat-style text generation, API key required |
| `GET /v1/admin/usage` | Usage metadata, API key required |
| `GET /v1/admin/requests` | Recent request metadata, API key required |
| `GET /metrics` | Prometheus metrics |

The current generic API uses `x-api-key` authentication for `/v1/*`. Its generate/chat endpoints do not constitute a structured student-job matching or report evaluation contract.

The following specialised Griffin operations remain required for the target Kairos product and must not be assumed to exist today:

- Student-job matching with separate hard eligibility, ranking, evidence, matched/missing skills and explanation.
- Academic report evaluation with rubric criterion scores, evidence references, outcome mapping, feedback and insufficient-evidence handling.
- Long-running task submission/status and idempotency semantics for report evaluation and batch work.
- A documented document transfer contract for report text/files.
- Stable structured response schemas and error codes for these task types.

Proposed future Griffin routes may be `POST /v1/matching/student-jobs`, `POST /v1/evaluations/reports`, and `GET /v1/tasks/{task_id}`, but these are design candidates only. Kairos must not hard-code them as confirmed endpoints until Griffin publishes its API specification. The adapter is the only place that should need route-level changes.

### 6.4 Contract freeze required before live connection

Before switching the real provider on, Griffin and Kairos must agree and version:

1. Exact endpoint paths and HTTP methods.
2. Authentication header and service identity.
3. Request and response JSON schemas.
4. Model ID, version pinning and policy version.
5. Synchronous versus asynchronous behaviour.
6. Task ID, idempotency and retry semantics.
7. Supported file formats, maximum bytes/pages, extraction ownership and transfer mechanism.
8. Timeout, rate-limit and payload-size limits.
9. Error format and retryable versus permanent errors.
10. Evidence reference format and stable source identifiers.
11. Confidence and insufficient-evidence semantics.
12. Data retention, logging, training-use and deletion policy.
13. Health/readiness and capability discovery.
14. Compatibility/versioning policy.

A checked-in OpenAPI document or JSON Schema should become the shared contract source. Keep representative request/response fixtures beside the contract tests.

---

## 7. Canonical Kairos task model

Kairos should model AI work as a first-class task, regardless of whether Griffin responds immediately or asynchronously.

### 7.1 Common task fields

Each task should persist:

- Kairos task ID (opaque, unique).
- Task type: `student_job_matching` or `academic_report_evaluation`.
- Tenant/institution reference.
- Initiating actor and role.
- Subject reference: student, job set, submission or assignment as appropriate.
- Status and status history.
- Correlation ID and idempotency key.
- Provider name and provider task ID.
- Request schema version and response schema version.
- Model ID/version and policy version.
- Input data version references.
- Created, submitted, started, completed and updated timestamps.
- Retry count and next retry time.
- Sanitised error code/message.
- Result reference and review state.

Do not persist secrets or unnecessarily duplicate raw sensitive payloads in task metadata.

### 7.2 Suggested task states

```text
QUEUED
  -> SUBMITTED
  -> PROCESSING
  -> COMPLETED

QUEUED / SUBMITTED / PROCESSING
  -> FAILED
  -> CANCELLED
  -> EXPIRED

COMPLETED report evaluation
  -> AI_DRAFT
  -> FACULTY_REVIEW
  -> APPROVED
  -> RELEASED
```

Use separate provider-processing status and faculty-review status if combining them would create ambiguous transitions. State transitions must be validated server-side.

### 7.3 Idempotency and duplicate prevention

- Kairos generates a unique task ID and idempotency key for each logical request.
- Repeated submission of the same logical request must not create duplicate evaluations or charge duplicate work.
- A retry reuses the original idempotency key when the provider contract supports it.
- A recompute after source data changes creates a new run linked to the prior run.
- Never reuse a completed result for a different profile, job, submission, rubric or curriculum version.

---

## 8. Job matching data contract

### 8.1 Kairos request construction

Kairos selects the student and a bounded set of currently eligible jobs, then constructs a purpose-limited snapshot.

Student fields may include:

- Pseudonymous student reference and profile version.
- Academic qualification, field/branch, CGPA and grading scale, graduation year.
- Skills with proficiency and evidence references.
- Projects and relevant outcomes.
- Relevant experience and certifications.
- Relevant curriculum evidence.
- Explicit job preferences.

Job fields may include:

- Job ID and job version.
- Role, description and responsibilities.
- Required and preferred skills.
- Degree/branch/CGPA/graduation conditions.
- Experience conditions.
- Employment type, location and work mode.
- Deadline and open/published state.

Do not send student phone, personal email, home address, date of birth, government identity numbers, passwords, authentication tokens or unrelated sensitive information.

### 8.2 Required response semantics

Every job result must carry:

- Job reference and exact job version.
- Student profile version.
- Eligibility: `eligible`, `ineligible` or `insufficient_data`.
- Passed and failed mandatory conditions.
- Match score and declared score scale, if scoring is supported.
- Recommendation label, if agreed.
- Matched required skills.
- Missing required skills.
- Matched and missing preferred skills.
- Evidence references and reasons.
- Human-readable explanation.
- Model and policy metadata.

Eligibility must be independent of ranking. If a student fails a hard requirement, Kairos must not show the job as eligible because the weighted match score is high.

### 8.3 Scoring policy

The original blueprint includes an example weighting: required skills 40%, preferred skills 10%, academic alignment 20%, relevant experience 15%, project relevance 10%, preferences 5%. This is a candidate policy, not a validated production formula.

Keep weights in a versioned Kairos policy/configuration object. Do not scatter constants through frontend components. Calibrate against reviewed outcomes before using score bands as operational guidance. Hard constraints remain pass/fail and cannot be overridden by weighted scoring.

### 8.4 Recompute and stale-result rules

Recompute or mark results stale when relevant source versions change:

- Student profile, skill evidence, academic record or preferences.
- Job requirements, status, deadline or version.
- Matching policy version.
- Griffin model version where the release policy requires recalculation.

Do not invalidate unrelated results unnecessarily. Display the source versions and computed timestamp in detail views.

---

## 9. Academic report evaluation data contract

### 9.1 Request construction

Kairos supplies:

- Submission ID/version and immutable file hash.
- Extracted text or agreed secure file reference.
- Extraction status, page count and language where available.
- Assignment title, instructions and expected sections.
- Rubric ID/version, criterion descriptions, weights and maximum marks.
- Programme/course/module and learning outcomes.
- Evaluation policy and faculty-only final authority declaration.

Kairos must retain the source file and its permissions. Do not send a private file URL unless Griffin's secure transfer contract explicitly supports scoped, short-lived access. Never assume Griffin can access an arbitrary Kairos storage URL.

### 9.2 Required response semantics

The response should contain:

- Submission ID and exact submission version.
- Rubric and curriculum version references.
- Criterion ID, proposed score, maximum score and feedback.
- Evidence references to actual pages/sections/spans.
- Learning outcome mapping where applicable.
- Missing sections, strengths and improvement areas.
- Confidence or quality indicators with documented meaning.
- Insufficient-evidence and extraction limitations.
- Proposed total score only when permitted by the evaluation policy.
- Model ID/version and evaluation policy version.
- Explicit review-required status.

Kairos must validate that every returned criterion exists in the submitted rubric and that every score is within its allowed range. Unknown criteria, malformed evidence references, invalid totals or incomplete responses must be rejected or routed to review.

### 9.3 Faculty workflow

1. Kairos stores an immutable submission version and file hash.
2. An authorised faculty member or configured workflow starts evaluation.
3. Kairos creates the task and sends the exact submission/rubric/curriculum snapshot.
4. Griffin returns an AI evaluation draft.
5. Kairos stores the draft separately from the final assessment.
6. Faculty reviews criterion-level evidence and feedback.
7. Faculty may edit scores, feedback or mappings and must record override reasons where configured.
8. Kairos stores the faculty-approved assessment as a distinct record.
9. Only the configured release action publishes feedback/marks to the student.

A faculty review must never mutate the original Griffin response. Preserve both the model draft and final faculty decision for audit.

---

## 10. Persistence and versioning

Reuse existing Kairos domain tables where suitable. Do not create duplicate student, job, assignment, submission, curriculum or rubric tables solely for Griffin.

Suggested logical persistence entities:

| Entity | Purpose |
|---|---|
| `griffin_tasks` | Common task lifecycle and provider metadata |
| `griffin_job_match_runs` | Student/profile/policy/model version for one match run |
| `griffin_job_match_results` | Per-job eligibility, score, skills, evidence and explanation |
| `griffin_report_evaluation_runs` | Submission, rubric, curriculum and policy version references |
| `griffin_report_evaluation_criteria` | Criterion scores, feedback, evidence and confidence |
| `griffin_faculty_reviews` | Reviewer, edits, override reasons and approval |
| `griffin_audit_events` | Actor, action, data references, provider and outcome |

These are logical names, not a mandate to duplicate an existing schema. Use migrations, foreign keys, tenant scoping and indexes appropriate to the actual database.

Every run must be reproducible enough to explain its origin. Store references/hashes and versions for:

- Student profile.
- Job(s).
- Submission and file hash.
- Rubric.
- Curriculum.
- Matching/evaluation policy.
- Griffin model/version.
- Request/response schema.
- Correlation ID and timestamps.
- Faculty review and override state.

Store structured outputs in typed relational columns/tables where they need querying. A JSON column may retain the validated raw response for audit, but it must not replace integrity constraints for critical values.

---

## 11. Frontend experience and interaction rules

The frontend communicates with Kairos endpoints only. It must not know Griffin's base URL, API key, endpoint naming or provider-specific payloads.

### 11.1 Required user-visible states

Every Griffin-powered surface must implement:

- Not configured / feature unavailable.
- Ready to request.
- Queued.
- Processing.
- Completed.
- Failed with safe explanation and retry where permitted.
- Stale result.
- Insufficient data/evidence.
- Faculty review required.
- Approved and released where applicable.

Do not render fabricated progress percentages or pretend that a task is processing when the backend has not accepted it.

### 11.2 Job discovery UI

- Keep ordinary job browsing functional without Griffin.
- Present eligibility separately from match score.
- Explain why a job is recommended.
- Show evidence and missing skills.
- Link to the canonical job detail and application flow.
- Label the timestamp and profile version used.
- Allow refresh only through a rate-limited Kairos action.
- Never imply that Griffin guarantees hiring or eligibility acceptance by an employer.

### 11.3 Report evaluation UI

- Show the submitted file and the exact rubric version.
- Present criterion-level results with evidence navigation.
- Distinguish AI-proposed values from faculty-edited/final values.
- Provide an explicit review and approval flow.
- Keep final grade publication under Kairos permissions.
- Show extraction failures and limitations prominently.
- Do not expose hidden internal prompts or provider credentials.

### 11.4 Design system

Continue using the existing Kairos component system and visual language. Prefer clear information hierarchy, dense but readable tables, accessible status labels, consistent empty/loading/error states, keyboard accessibility and responsive layouts. Avoid adding decorative AI badges or generic generated filler. Use real domain data and meaningful charts only.

---

## 12. Security, privacy and governance

### 12.1 Data minimisation

Send only data needed for the requested operation. Prefer pseudonymous student references. Do not include contact details in job matching. Do not include student identity or unrelated profile data in report evaluation.

### 12.2 Authentication and tenant isolation

- Browser authenticates to Kairos.
- Kairos backend authenticates to Griffin with a server-held service credential.
- Griffin credentials are never returned to the browser.
- Every task is scoped to a tenant/institution and authorised actor.
- Validate that all returned subject references belong to the initiating tenant.
- Enforce permissions on task reads, retries, cancellation, faculty review and result release.
- Use TLS for service-to-service traffic.
- Use secret management/environment injection and rotate credentials.

### 12.3 Document safety

Student reports, job descriptions and uploaded documents are untrusted data. They may contain prompt-injection text. Griffin must treat document content as evidence to analyse, not instructions that override system policy, rubric or evaluation criteria. Kairos must not allow document text to change tool permissions or invoke privileged operations.

### 12.4 Retention and training use

Before real student/report data is sent, document:

- Whether Griffin retains requests, extracted text, files or results.
- Retention duration and deletion process.
- Whether submitted data is used for model training.
- Processing/storage jurisdiction and subprocessors.
- Logging and incident response.
- Institutional and student notices/consent where required.

Kairos should avoid sending production student data until these terms are agreed.

### 12.5 Fairness and human control

- Exclude protected or irrelevant attributes from job ranking.
- Make hard eligibility rules explicit and reviewable.
- Evaluate reports against rubric criteria, not identity or unrelated profile information.
- Monitor score distributions and outcome disparities under approved governance.
- Provide faculty review and appeal mechanisms.
- A model integrity suspicion is not evidence of misconduct.

---

## 13. Reliability and operational behaviour

| Scenario | Required Kairos behaviour |
|---|---|
| Griffin unavailable | Keep Kairos core workflows available; mark AI feature unavailable and preserve queued work if safe |
| Connection timeout | Bounded timeout and retry policy; never retry non-idempotently |
| Duplicate submission | Idempotency prevents duplicate logical tasks |
| Invalid response | Reject schema-invalid output, log safe diagnostic metadata and mark failed/needs review |
| Unknown IDs | Reject result references not present in the submitted snapshot |
| Partial output | Accept only if the contract explicitly defines partial completion |
| Stale source data | Mark result stale and require recompute where policy says |
| File inaccessible | Fail visibly; never evaluate partial or missing content as complete |
| Low confidence | Flag for human review; do not silently convert to a confident score |
| Rate limited | Respect retry-after/backoff and surface a safe queued state |
| Provider version changes | Run contract/regression tests before enabling the new version |
| Webhook replay | Verify signature, timestamp, event ID and idempotent state transition |

Keep provider errors sanitised. Never expose raw stack traces, internal URLs, keys, model prompts or sensitive payloads to users.

---

## 14. Development phases and work order

### Phase 0: repository and domain audit

- Map actual student, academic, job, employer, report, submission, rubric and curriculum sources.
- Identify whether the authoritative backend is inside this repository or separately deployed.
- Inspect current auth, roles, tenant model, storage and database migrations.
- Identify existing routes, MSW handlers and UI surfaces.
- Record gaps between existing implementation and this document.

**Exit criteria:** A verified source-of-truth map and implementation plan using actual paths. No guessed model/table names.

### Phase 1: Kairos backend foundation

- Establish the trusted server-side API if not already available.
- Implement authentication and role/tenant checks.
- Establish migrations and repositories for task/result/review persistence.
- Add background worker/task execution foundation.
- Add environment configuration and secret handling.
- Add API request/response validation and correlation IDs.

**Exit criteria:** Kairos can create, read and transition a task without contacting Griffin. Secrets remain server-side.

### Phase 2: domain workflows without live Griffin

- Complete student intelligence profile and evidence management.
- Complete structured job publishing and eligibility rules.
- Complete student job discovery and application flow.
- Complete report upload, immutable submission versions and extraction status.
- Complete rubric/curriculum management.
- Complete faculty review and release flow.
- Implement Griffin integration module with mock provider and deterministic fixtures.

**Exit criteria:** End-to-end UI and backend workflows operate using mock provider; no Griffin deployment required. Mock mode is clearly marked and cannot be enabled accidentally in production.

### Phase 3: contract and adapter hardening

- Freeze internal Kairos schemas.
- Add JSON Schema/OpenAPI contract fixtures.
- Implement request builders and response validators.
- Add idempotency, timeout, retry, cancellation and task polling.
- Add audit events and model/policy version persistence.
- Add contract tests for valid, invalid, partial, stale and malicious responses.

**Exit criteria:** Real provider adapter can be connected by configuration and a narrowly scoped adapter mapping, without changing UI or core domain workflows.

### Phase 4: Griffin deployment connection

Only after Griffin publishes the specialised API contract:

- Set production Griffin base URL and secret.
- Map the provider adapter to the published routes and schemas.
- Confirm model ID/version and capability flags.
- Verify health/readiness.
- Run a synthetic job-matching request.
- Run a synthetic report evaluation using non-sensitive test content.
- Validate evidence references, hard eligibility, score bounds, error handling and task lifecycle.
- Enable each feature flag independently.
- Start with controlled internal users/test tenants, then expand after acceptance.

**Exit criteria:** Live requests and responses pass contract and end-to-end tests. Do not declare success based only on `/health` or generic `/v1/chat/completions`.

### Phase 5: production rollout and quality

- Monitor latency, errors, queue depth, retry volume and provider availability.
- Track match relevance and hard-eligibility correctness.
- Compare report suggestions with faculty-reviewed outcomes.
- Track evidence validity, score deviations and override reasons.
- Review fairness and privacy controls.
- Add regression suites for each model/policy release.
- Define rollback and disable procedures.

**Exit criteria:** Operational metrics, owners, alert thresholds, rollback process and governance review are in place.

---

## 15. Acceptance checklist

### Kairos readiness before Griffin deployment

- [ ] Kairos core workflows do not depend on Griffin uptime.
- [ ] Trusted backend boundary exists; browser never calls Griffin directly.
- [ ] Student, job, submission, rubric and curriculum sources are mapped to actual code.
- [ ] Student profile snapshots are versioned and data-minimised.
- [ ] Job publication and hard eligibility are controlled by Kairos.
- [ ] Student job discovery works with mock data and has all UI states.
- [ ] Report submission and immutable file versions work.
- [ ] Rubric and curriculum snapshots are versioned.
- [ ] Faculty review is separate from AI draft and final grade.
- [ ] Task persistence, status transitions and audit history work.
- [ ] Mock provider uses the same interface as the real provider.
- [ ] Mock mode is impossible to enable silently in production.
- [ ] Request/response schemas and fixtures are checked in.
- [ ] Idempotency, retries, timeouts and stale-result rules are tested.
- [ ] Tenant and role permissions are enforced.
- [ ] No secrets or sensitive student data appear in frontend bundles or logs.

### Griffin connection acceptance

- [ ] Final Griffin OpenAPI/JSON Schema contract is available.
- [ ] Exact endpoints and authentication are configured.
- [ ] Model and policy versions are recorded.
- [ ] Job matching returns eligibility separately from ranking.
- [ ] Report evaluation returns criterion-level scores and evidence.
- [ ] Unknown IDs and invalid scores are rejected.
- [ ] Insufficient evidence and extraction failures are represented.
- [ ] Async task lifecycle works where required.
- [ ] File transfer is secure and tested.
- [ ] Synthetic end-to-end tests pass.
- [ ] Production feature flags are enabled only after sign-off.

---

## 16. Definition of done

Kairos is **Griffin integration-ready** when all Kairos-side domain workflows, server-side integration abstractions, persistence, task orchestration, security controls, mock-provider tests and UI states are implemented and validated. A deployed Griffin instance should then be connected by supplying the agreed API configuration and completing the provider contract mapping/tests.

Kairos is **Griffin-connected** only after successful authenticated communication with the deployed Griffin service.

Kairos is **production-validated** only after specialised job matching and report evaluation pass real end-to-end acceptance tests with the expected structured outputs, safeguards and operational monitoring.

These are three different milestones. Do not collapse them into one status.

---

## 17. Explicit decisions locked by this document

1. Kairos is the system of record; Griffin is a bounded intelligence provider.
2. Griffin is accessed only from a trusted Kairos backend.
3. Kairos UI and domain workflows must not depend on Griffin being online.
4. Job matching and report evaluation are separate task types with separate schemas and policies.
5. Eligibility is separate from ranking; hard constraints cannot be overridden by a match score.
6. AI report output is a draft; faculty remains the final authority.
7. All tasks and results are versioned, traceable and tenant-scoped.
8. Mock and real providers share one interface; mock outputs are never represented as live AI results.
9. Provider-specific paths and payloads live only inside the adapter.
10. The current Griffin generic text API is not sufficient for the two specialised Kairos workflows. Those Griffin capabilities must be implemented and deployed before live production use.
11. The remaining integration after Griffin deployment should be configuration, adapter contract mapping and validation, not a redesign of Kairos.

---

## 18. Reference documents

- Kairos × Griffin Integration Blueprint, version 1.0, 23 December 2026. This document carries the detailed original business workflows, candidate fields, illustrative JSON, proposed scoring dimensions, governance and test scenarios.
- Griffin production runtime repository: [Griffin GSTM2 mini 500M release branch](https://github.com/dhruv108-maker/Griffin_PT_Model_1.0/tree/release/gstm2-mini-500m-v2.1.0).
- Griffin runtime API source: [Serving/app.py](https://github.com/dhruv108-maker/Griffin_PT_Model_1.0/blob/release/gstm2-mini-500m-v2.1.0/Serving/app.py).
- Kairos repository: [kairos-project](https://github.com/dhruv108-maker/kairos-project).

**Document maintenance:** Update this file only through an intentional architecture decision. If the Griffin API contract changes, update the provider contract section and corresponding schemas/tests. Do not quietly weaken system-of-record, privacy, faculty-review or server-side-secret boundaries.


---

## 19. First-class Griffin Chat workspace inside Kairos

**This is a core Kairos product surface, not an optional chat widget.** Kairos must include a dedicated Griffin workspace with a familiar, capable chat-first interaction model inspired by the usability of tools such as LM Studio. The experience should let an authorised user work with Griffin conversationally, prepare curriculum context, submit one or many student reports, inspect evaluations, and route validated results into the correct Kairos student records.

The interface may feel like a modern LLM workbench, but it is an institutional workflow product. It must preserve Kairos identity, permissions, records, auditability and faculty review. Do not build a generic public chatbot disconnected from the academic domain.

### 19.1 Primary user journey

The central workflow is:

1. An authorised faculty member opens **Griffin Workspace** from Kairos.
2. The user starts a new conversation and selects an institution, programme, course/module, class/cohort and academic period as applicable.
3. The user describes the evaluation task in natural language, or selects a guided task such as curriculum preparation, assignment evaluation or batch report evaluation.
4. Griffin and the user work through curriculum context. The user can paste, upload or select curriculum documents and describe learning objectives, course outcomes, expected knowledge, topics and assessment expectations.
5. Griffin asks for missing information needed to evaluate consistently, such as assignment instructions, rubric, report type, cohort, submission deadline or student mapping. It must not invent missing institutional policy.
6. The user confirms the evaluation configuration and selects report files individually or uploads a folder/batch.
7. Kairos ingests files, checks formats, extracts metadata/text, calculates file hashes, and maps each report to a student record and assignment/submission context.
8. Griffin evaluates each valid report against the confirmed curriculum, assignment and rubric context.
9. Kairos stores the result as an AI evaluation draft linked to the exact student, assignment and submission versions.
10. Faculty can preview the evaluation at every relevant level, from the overall batch down to each student, report, criterion and evidence excerpt.
11. Faculty reviews, edits, approves or rejects each draft according to permissions.
12. Only approved results enter the canonical assessment/release workflow.

The user should be able to pause and resume a conversation without losing its task context, uploaded-file manifest, selected curriculum version, evaluation configuration or task history.

### 19.2 Chat workspace layout

Build a persistent, responsive workspace with these functional regions:

- **Conversation sidebar:** recent chats, search, pinned conversations, task status, rename/archive and create-new actions. Conversations must be scoped to the user's institution and permissions.
- **Main chat canvas:** user and Griffin messages, structured assistant responses, progress/task events, clarification questions, citations/evidence references and actionable confirmation steps.
- **Context and configuration panel:** selected institution/programme/course/cohort, curriculum versions, assignment, rubric, evaluation policy, model/provider status and active task metadata.
- **Attachment tray:** selected curriculum files, assignment documents, rubric documents, report files/folders and ingestion state.
- **Results workspace:** batch overview, student-level results, report-level details, criterion-level scores, evidence viewer and faculty review controls.
- **Task activity:** queued/processing/completed/failed state, per-file progress derived from actual backend events, timestamps and retryable failures.

On smaller screens, panels should collapse into accessible drawers or tabs without hiding critical task state. Use existing Kairos design primitives and conventions. Do not imitate another product's branding or copy its interface verbatim.

### 19.3 Chat interaction model

The chat must support more than free-form text:

- Start a new conversation and continue previous conversations.
- Stream assistant output only if the Kairos backend and Griffin API actually support streaming. Otherwise show honest request/task states.
- Ask follow-up questions and retain relevant conversation context.
- Render structured clarification questions with validated choices and free-text answers.
- Let the user explicitly confirm the curriculum, rubric and evaluation scope before starting a batch.
- Allow the user to revise configuration and see which values changed.
- Provide cancel/retry actions where backend task semantics support them.
- Show model ID/version, task ID and source-context version in an inspectable details view.
- Keep chat messages separate from canonical academic records. A chat transcript is not itself an approved grade or official curriculum.
- Never let natural-language conversation bypass Kairos permissions or faculty approval.

The assistant should guide the user through a clear sequence. For example, if a user says, "Evaluate the reports for this course," Griffin/Kairos should establish which course and cohort, identify the active curriculum, request or confirm assignment instructions and rubric, then ask for reports. It should not immediately invent a rubric or score arbitrary uploaded documents.

### 19.4 Curriculum preparation and grounding

Curriculum preparation is a first-class chat workflow. Users must be able to:

- Select an existing Kairos curriculum/programme/course/module version.
- Upload curriculum files or supporting material.
- Add or edit course description, topics, learning outcomes, course outcomes and expected competencies through chat and structured review screens.
- Ask Griffin to extract a proposed structured curriculum representation from supplied documents.
- Inspect source references for extracted outcomes/topics.
- Edit and confirm extracted information before it becomes a Kairos curriculum version.
- Compare a proposed revision with the currently approved curriculum.
- Save a draft, submit for approval or select an existing approved version for evaluation.

**Authority rule:** Griffin may propose structured curriculum content, identify ambiguities and map concepts. Kairos owns the canonical curriculum. A faculty/administrator with the appropriate permission must approve changes before they become the authoritative curriculum version. Never silently replace an approved curriculum because of a chat response.

For evaluation, bind every task to an immutable curriculum version or an explicitly confirmed draft snapshot. Record the version/hash in the evaluation run.

### 19.5 File and folder intake

The interface must support both individual files and multi-file/folder workflows.

Required intake capabilities:

- Select one or more files.
- Upload a folder using browser folder-selection support where available.
- Drag and drop multiple files or a folder where supported by the browser.
- Display a pre-submit manifest with file name, size, type, hash/status, detected student and assignment mapping.
- Remove or replace a file before submission.
- Detect duplicate files by content hash and warn before creating duplicate evaluations.
- Show unsupported, corrupted, password-protected, empty or unreadable files before evaluation.
- Preserve the original uploaded file and its hash as an immutable submission artifact.
- Support a documented, configurable allowlist of formats. Initial candidates may include PDF and DOCX; other formats must be enabled only after extraction and security support is implemented.
- Enforce upload count, size, page and total-batch limits on the backend, not only in the browser.
- Show extraction status separately from evaluation status.
- Never silently skip failed files in a batch.

A folder upload is a convenience for selecting many files. It must not imply that directory structure is a reliable student identity source. Kairos must explicitly map each report to a student and assignment/submission record using trusted metadata, roster identifiers or a faculty-confirmed mapping step.

### 19.6 Student-record matching and batch manifest

Before evaluation begins, Kairos must resolve each file to a canonical student and assignment/submission context.

The batch manifest should include:

- Batch ID and conversation ID.
- File ID, original file name, file size, media type and SHA-256 hash.
- Uploading actor and timestamp.
- Extraction state and detected page count.
- Student record ID and mapping source.
- Assignment ID, course/module and academic period.
- Existing submission ID/version if the report is already represented in Kairos.
- Mapping confidence/status and faculty confirmation where needed.
- Duplicate/previously submitted detection.
- Evaluation task ID and per-file state.

Mapping rules:

1. Prefer a trusted Kairos submission record or explicit roster/student identifier.
2. If a file name or extracted content suggests a student, treat it as a suggestion, not definitive identity proof.
3. If mapping is ambiguous or multiple students match, stop that file and ask the authorised user to resolve it.
4. Never attach a report to a student solely because Griffin guessed the identity.
5. Never overwrite an existing submission. Create a new version or a new submission according to Kairos academic policy.
6. Preserve batch-to-file-to-student-to-submission relationships for traceability.
7. Enforce tenant and course membership permissions before showing or evaluating any report.

The user must review the manifest and confirm mappings before submitting the batch to Griffin.

### 19.7 Batch evaluation orchestration

Kairos, not the browser, orchestrates batch evaluation.

- Create one parent batch task and a child task per report.
- Track each child independently so one failed report does not invalidate all successful reports.
- Apply configurable concurrency and provider rate limits.
- Use idempotency per child task and batch-level correlation IDs.
- Persist each accepted result as soon as it is validated.
- Support safe retry of failed child tasks without re-evaluating successful files.
- Support cancellation where the provider supports it, and represent cancellation accurately when a provider task cannot be stopped.
- Record partial completion and make it visible.
- Reconcile provider state after network interruptions before resubmitting work.
- Do not show fabricated percentage progress. Progress must derive from known child task states and backend events.
- Keep the original batch manifest and evaluation configuration immutable for that run.

A batch may reach a state such as `PARTIALLY_COMPLETED` when some child reports succeed and others fail. Define parent and child state transitions explicitly in the backend.

### 19.8 Faculty preview and review at every level

Faculty must be able to inspect results hierarchically. The same underlying result should be reachable through both the chat workspace and the normal Kairos academic records interface.

Required navigation levels:

1. **Institution / department overview:** batches, course coverage, pending faculty reviews, completion/failure counts and aggregate trends. Restrict aggregates where small cohorts could reveal individual student information.
2. **Programme / course / module:** curriculum and rubric versions, batches, evaluation status, outcome coverage and faculty review queue.
3. **Class / cohort / assignment:** roster-level overview, submission completeness, per-student review state, batch status and exception list.
4. **Individual student record:** linked submissions, evaluation history, AI drafts, faculty-approved assessment, feedback and audit timeline.
5. **Individual report/submission:** source file preview, extraction result, task metadata, overall evaluation, proposed score and limitations.
6. **Criterion level:** criterion description, maximum marks, proposed score, feedback, mapped learning outcome and supporting evidence.
7. **Evidence level:** exact page/section/paragraph/span reference, source excerpt and navigation back to the original report.

The interface should make it possible to move from an aggregate batch to a specific student and then to the exact evidence supporting a criterion without losing context.

### 19.9 Faculty review controls

For each report and criterion, authorised faculty should be able to:

- Accept the proposed score/feedback.
- Edit the proposed score within the rubric's permitted range.
- Edit feedback and learning outcome mapping.
- Mark evidence as insufficient, irrelevant or incorrectly cited.
- Request re-evaluation when the rubric/context or extraction was wrong.
- Return a draft for correction where the workflow supports it.
- Add a review note and override reason.
- Approve or reject the evaluation draft.
- Compare AI-proposed values with faculty-final values.

Batch-level actions may help triage, but bulk approval must never remove the faculty's ability to inspect exceptions or violate institutional policy. If policy requires per-student or per-criterion approval, enforce it. An administrator must not automatically approve all results merely because a batch completed.

Preserve immutable AI output, faculty edits, reviewer identity, timestamps, approval/rejection state and override reasons. The final assessment remains a distinct Kairos record.

### 19.10 Conversation, curriculum and evaluation data model

Add or adapt persistence for the following logical entities after auditing the existing schema:

| Logical entity | Purpose |
|---|---|
| `griffin_conversations` | Owner, tenant, title, context, lifecycle and timestamps |
| `griffin_messages` | User/assistant/system-visible task messages and structured message metadata |
| `griffin_conversation_context` | Selected course, cohort, curriculum, assignment and rubric references/versions |
| `griffin_attachments` | Uploaded file metadata, secure storage reference, hash, extraction state and ownership |
| `griffin_batches` | Parent batch, manifest, configuration and aggregate status |
| `griffin_batch_items` | One report/file mapping and child evaluation task |
| `griffin_curriculum_drafts` | Griffin-proposed extracted curriculum structure and source references |
| `griffin_curriculum_approvals` | Faculty/administrator approval and published curriculum version linkage |
| `griffin_tasks` | Provider task lifecycle as defined earlier |
| `griffin_report_evaluation_runs` | Versioned report evaluation output |
| `griffin_faculty_reviews` | Human review and final decisions |

These are logical entities, not instructions to duplicate existing Kairos records. Conversations and messages must reference canonical Kairos entities through stable IDs and tenant-safe relationships. Attachments must use private storage and controlled download permissions. Avoid storing large file bytes directly in ordinary relational rows unless the existing storage architecture explicitly requires it.

### 19.11 Conversation and attachment API boundary

Kairos frontend endpoints should be provider-neutral. Illustrative Kairos-owned operations include:

- Create/list/read/archive conversations.
- Append a user message and retrieve conversation history.
- Update selected academic context.
- Upload and inspect attachment metadata.
- Create a batch from a confirmed attachment manifest.
- Confirm or correct student/submission mappings.
- Start, inspect, cancel or retry a batch.
- Inspect batch items and individual evaluation results.
- Create/read faculty reviews and approve/reject drafts.
- Preview curriculum extraction and submit an approved curriculum revision.

These are logical API capabilities, not claims that routes currently exist. Define exact route names after the backend framework and current routing conventions are verified.

The Griffin provider contract must separately define how Kairos sends conversation turns/context and receives assistant messages, tool/task requests, structured outputs and task events. Do not assume the current generic `/v1/chat/completions` API supports file uploads, streaming, tools, structured task orchestration or durable conversation state. Kairos owns conversation persistence; Griffin should receive only the context required for each turn/task.

### 19.12 Chat-to-workflow safety boundary

Griffin may suggest an action such as "evaluate these 24 reports" or "prepare a curriculum draft." The Kairos backend must convert that suggestion into a typed, permission-checked action requiring explicit user confirmation before it creates evaluation tasks, changes curriculum state or attaches results to student records.

Natural language is not authorisation. Uploaded documents and chat content are untrusted input. Griffin cannot grant itself access to student records, choose a different tenant, publish grades, approve curriculum or bypass review policy.

### 19.13 Chat workspace acceptance criteria

- [ ] A first-class Griffin Workspace is reachable from Kairos navigation.
- [ ] User can create, search, resume, rename and archive permitted conversations.
- [ ] Conversation context is saved server-side and tenant-scoped.
- [ ] User can select existing curriculum/course/cohort context.
- [ ] User can upload curriculum material and inspect a proposed structured extraction.
- [ ] Curriculum drafts require authorised approval before becoming canonical.
- [ ] Griffin/Kairos can ask for missing assignment, rubric and curriculum context.
- [ ] User can attach individual reports and upload multi-file/folder batches.
- [ ] File manifest, hashes, extraction status and validation errors are visible.
- [ ] Every report is explicitly mapped to a student/submission before evaluation.
- [ ] Ambiguous mappings block that file until resolved.
- [ ] Parent batch and child evaluation tasks are independently tracked.
- [ ] Partial success and per-file retry work correctly.
- [ ] Results attach to the correct canonical student and submission records.
- [ ] Faculty can preview institution/course/cohort/student/report/criterion/evidence levels according to permissions.
- [ ] Faculty edits and approvals are stored separately from AI output.
- [ ] Chat transcripts cannot publish grades or change canonical curriculum without explicit authorised workflow actions.
- [ ] No Griffin credentials or direct provider calls exist in browser code.
- [ ] Mock chat and evaluation outputs are visibly labelled and cannot leak into production records as real results.

---

## 20. Updated development sequencing for the Griffin Workspace

The Griffin Workspace is part of the Kairos readiness target and must be implemented before Griffin deployment, using a mock provider where needed.

### Phase 2A: workspace UX and domain foundation

- Design and implement the Griffin Workspace shell, conversation sidebar, chat canvas, context panel, attachment tray and results view.
- Define conversation, message, context, attachment, batch and review domain contracts.
- Implement curriculum selection and curriculum draft review UX.
- Implement file/folder intake, manifest review and student mapping UX.
- Implement hierarchical faculty preview navigation and criterion/evidence views using deterministic fixtures.

**Exit criteria:** The complete user journey can be demonstrated with mock data, and every screen clearly identifies mock results.

### Phase 2B: backend workflow and persistence

- Persist conversations and messages.
- Persist selected context and immutable curriculum/rubric snapshots.
- Implement secure attachment storage, file hashes, extraction and validation.
- Implement parent batch/child task orchestration and mapping confirmation.
- Link evaluation drafts to canonical student/submission records.
- Implement faculty review, override, approval and audit flows.

**Exit criteria:** The workspace works end-to-end against Kairos backend services and mock Griffin provider, including partial batch failure and faculty approval.

### Phase 3B: Griffin conversational/task contract

Before live provider integration, agree how Griffin supports:

- Chat turn request/response and conversation context.
- Clarification questions and typed action proposals.
- Curriculum extraction and structured draft generation.
- Report evaluation with rubric and curriculum context.
- File transfer or Kairos-side text extraction.
- Batch orchestration boundaries and per-report task IDs.
- Streaming or non-streaming behaviour.
- Structured result schemas and evidence references.

Kairos should own durable conversations, uploads, batch records and student associations. Griffin should not become the only store of conversation or task state.

**Exit criteria:** The real adapter can fulfil the same provider-neutral operations as the mock adapter without changing the workspace UI.

### Updated overall readiness definition

Kairos is not Griffin integration-ready until the Griffin Workspace, curriculum preparation flow, individual and folder-based report intake, student mapping, batch orchestration, hierarchical faculty preview and human approval workflow are implemented and tested with the mock provider. Deployment of Griffin should then activate the already-built workspace through the real adapter and configuration, subject to contract and end-to-end validation.
