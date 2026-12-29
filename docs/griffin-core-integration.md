# Griffin Core curriculum and report evaluation

## User workflow

Kairos provides the authenticated workspace and document workflow. Griffin remains the document parser, evidence extractor, curriculum aligner and evaluation engine.

1. Create a Griffin evaluation workspace.
2. Upload one curriculum PDF. Griffin stores the curriculum PDF. Workspace-specific curriculum parsing and indexing are not currently implemented.
3. Upload between 1 and 30 student report PDFs.
4. Start a batch evaluation for the uploaded report IDs.
5. Read the authoritative job status and progress stream.
6. Retrieve per-report result payloads, including coverage, confidence, verdict and evidence mapping.
7. Inspect the extracted curriculum outline and raw evidence payload in Kairos.

No sample scores, synthetic report records or local fallback evaluations are returned by these API routes.

## Kairos API

All endpoints are mounted below `/api/v1` and require an authenticated Kairos session plus an allowed Griffin Core role.

| Endpoint | Purpose |
| --- | --- |
| `GET /griffin/core/status` | Verify the full Griffin Academic API and its database are ready |
| `POST /griffin/core/workspaces` | Create an evaluation workspace |
| `POST /griffin/core/curriculum` | Upload and parse one curriculum PDF |
| `GET /griffin/core/curriculum/{curriculum_id}/preview` | Retrieve extracted units and topics |
| `POST /griffin/core/reports` | Upload a batch of report PDFs |
| `POST /griffin/core/evaluations` | Start evaluation for selected report IDs |
| `GET /griffin/core/evaluations/{job_id}/status` | Read authoritative job state and progress |
| `GET /griffin/core/evaluations/{job_id}/logs` | Read pipeline events |
| `GET /griffin/core/evaluations/{job_id}/stream` | Stream job updates using SSE |
| `GET /griffin/core/evaluations/{job_id}/results` | Retrieve evidence and report results |

## Griffin upstream contract

The proxy targets the Griffin Academic API routes implemented by the `Griffin_Model_1.2` backend:

- `POST /api/v1/workspaces`
- `POST /api/v1/curriculum/upload`
- `GET /api/v1/curriculum/{id}/preview`
- `POST /api/v1/reports/upload`
- `POST /api/v1/evaluations`
- `GET /api/v1/evaluations/{job_id}/status`
- `GET /api/v1/evaluations/{job_id}/logs`
- `GET /api/v1/evaluations/{job_id}/stream`
- `GET /api/v1/evaluations/{job_id}/results`

The Kairos service sends its provider API key in the server-side `x-api-key` header and forwards the authenticated Kairos bearer token for Griffin user identity. Provider credentials are never sent to the browser.

## Deployment configuration

Keep the generic inference host and full academic-evaluation API host separate when they are deployed as different services:

```env
GRIFFIN_ENABLED=true
GRIFFIN_BASE_URL=https://griffin.sagiros.com
GRIFFIN_EVALUATION_BASE_URL=https://<your-griffin-academic-api-host>
GRIFFIN_MODEL_ID=griffin-gstm2-mini-500m
GRIFFIN_API_KEY=<server-side-provider-key>
```

`GRIFFIN_EVALUATION_BASE_URL` is required for Griffin Core and must explicitly point to the host serving the academic routes listed above. It may equal `GRIFFIN_BASE_URL` only when that host also serves those routes. Kairos no longer silently falls back to the generic inference URL, which previously could send evaluation requests to a host that returned 404. Kairos returns an explicit upstream-unavailable error rather than pretending a curriculum evaluation succeeded.

## Document constraints

- Curriculum: one PDF, maximum 25 MiB.
- Reports: 1 to 30 PDFs, maximum 25 MiB each and 100 MiB combined.
- PDF extension, MIME type and file signature are checked before forwarding.
- Griffin performs report parsing and evidence alignment using its configured curriculum index. The uploaded curriculum PDF is stored but is not yet parsed or indexed per workspace. Kairos does not infer page counts, topics, scores or evidence from filenames.
- Evaluation results are only shown after Griffin returns a completed job and result payload.

## Role-aware submission rules

- Students can submit only one report, and Kairos supplies the authenticated student's name rather than accepting an arbitrary candidate label.
- Faculty, institution administrators and platform administrators can submit batch reports (up to 30).
- Batch uploads do not apply one candidate name to every report; Griffin identifies each report independently.
- These rules are enforced in the Kairos API as well as reflected in the interface.
