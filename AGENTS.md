# AGENTS.md - Kairos Engineering Reference

This file describes the repository architecture. Verify source code before relying on this guide; update it when architecture or commands change.

## Product and architecture

Kairos is a full-stack institutional workflow platform. The repository contains:

- **Frontend:** React 19, TypeScript, Vite 8, React Router, Tailwind CSS v4, Base UI/shadcn-style primitives, SWR and Recharts.
- **Backend:** FastAPI, Pydantic Settings, SQLAlchemy 2 async sessions and Alembic migrations.
- **Database:** SQLite only, using aiosqlite for async API sessions and Alembic for schema versioning.
- **Storage and integrations:** Kairos-owned storage and backend service integrations. Secrets must remain server-side.

The frontend is not the system of record. It calls Kairos API routes under the configured `API_V1_PREFIX` (default `/api/v1`). Vite proxies `/api` to the backend in development. MSW is available for explicitly selected frontend mock scenarios, but the repository also contains a real FastAPI backend.

Kairos owns canonical student, institution, curriculum, report, job, recruitment, evaluation and audit records. External intelligence services may only receive authorised, purpose-limited snapshots and return advisory results to Kairos.

## Repository map

```text
backend/
  alembic/                  # Database migrations
  app/
    api/                    # API dependencies and router assembly
    core/                   # Settings, database and security
    models/                 # SQLAlchemy domain models
    modules/                # Domain services, schemas and routers
      curriculum/
      employers/
      evaluations/
      griffin/                 # Provider boundary and internal Griffin contracts
      reports/
      student_portfolio/
      storage/
    services/               # Shared application services
  tests/                    # Backend pytest suite
src/
  api/                      # Frontend API clients and MSW handlers
  components/               # Shared and feature components
  context/                  # React context providers
  layouts/                  # Authenticated and blank shells
  routes/                   # React Router route definitions
  views/                    # Page-level workflows
```

## Working rules

1. Inspect the current implementation and sibling modules before editing. Paths in plans are not proof that a module exists.
2. Preserve existing Kairos behaviour, API compatibility and the established design system.
3. Keep business rules, authorisation and persistence in backend domain services. Route handlers should remain thin.
4. Validate untrusted API inputs and provider responses at runtime. TypeScript annotations alone do not validate HTTP data.
5. Enforce tenant and role scope in the backend for reads, writes, retries, reviews and downloads.
6. Use Alembic for schema changes. Do not edit production schemas manually or create duplicate domain tables.
7. Never put secrets, service keys, signed file URLs or privileged credentials in `VITE_*` variables, frontend bundles, local storage, source control or logs.
8. Add focused regression tests for behaviour changes. Do not weaken or delete existing tests to make a change pass.
9. Do not claim tests, lint, builds or migrations passed unless they were actually run and their results were inspected.
10. Avoid unrelated formatting or broad refactors in bug fixes and integration work.

## Backend development

From the repository root:

```bash
cd backend
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
pytest
```

Backend settings are loaded from the repository-root `.env` and then `.env.local`; real process environment variables take precedence. Keep both local files untracked and use `.env.example` only as a placeholder reference.

SQLite database bootstrap and migrations:

```bash
cd backend
PYTHONPATH=. python -m scripts.bootstrap_sqlite
alembic current
```

The bootstrap creates the current ORM schema for a new empty SQLite file, stamps
the current Alembic head, and applies subsequent revisions on later runs. It
inserts no demo records. See `docs/SQLITE_DATABASE_ARCHITECTURE.md` before
changing database lifecycle or deployment storage.

## Frontend development

Use npm and the checked-in `package-lock.json`:

```bash
npm ci
npm run dev
npm run lint
npm run build
```

- Routes are registered in `src/routes/Router.tsx`; follow adjacent lazy-loading and layout patterns.
- Use the shared frontend API client and existing SWR/MSW conventions rather than creating a competing fetch layer.
- Match the icon package and component conventions used by nearby files.
- `npm run build` runs TypeScript checking before Vite bundling.
- `npm run lint` treats warnings as failures.

## Griffin integration boundaries

- Kairos is the system of record. Griffin is an advisory intelligence provider and must never write directly to the Kairos database.
- The browser calls Kairos only. Griffin credentials and provider-specific endpoints stay in the backend.
- Job eligibility and match ranking are separate. A score must never override a mandatory eligibility rule.
- Report evaluation output is an AI draft. Faculty review and approval remain authoritative for final marks and released feedback.
- Preserve input versions, provider/model/policy metadata, task status, evidence and audit provenance.
- Mock and live providers must share an internal interface. Mock output must be visibly labelled and must never be presented as live AI inference.
- Mock mode is development/test only and must be rejected in production.
- Do not invent Griffin endpoints or payloads. Generic text-generation endpoints are not a confirmed contract for specialised Kairos job matching or report evaluation. Keep live dispatch disabled until Griffin publishes and Kairos verifies those contracts.
- Kairos core workflows must remain usable when Griffin is disabled or unavailable.

## Current integration foundation

The `backend/app/modules/griffin/` package defines the internal task contract, provider protocol, disabled provider and deterministic development mock. The live provider intentionally fails closed pending Griffin's specialised API contract. Existing report-evaluation orchestration under `backend/app/modules/evaluations/` is a separate legacy boundary and must be integrated deliberately, not bypassed.

For this integration effort, commit directly to `release-v1`. Do not create a side branch or commit to `master` unless the repository owner explicitly changes that instruction.
