# Kairos API service

This repository is currently a React/Vite SPA. This directory introduces a separately deployable Python API service so browser code never receives the Griffin API key.

## Run locally

```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Set a strong `KAIROS_API_KEY`. Set `GRIFFIN_ENABLED=true`, `GRIFFIN_BASE_URL` and `GRIFFIN_API_KEY` only after the Griffin inference service is deployed and reachable.

```bash
uvicorn app.main:app --reload --port 8000
pytest -q
```

## Routes

- `GET /health` process health.
- `GET /ready` readiness/configuration.
- `GET /api/v1/griffin/status` Griffin health/readiness/version.
- `GET /api/v1/griffin/models` model discovery.
- `GET /api/v1/griffin/capabilities` explicit generic/specialised capability declaration.
- `POST /api/v1/griffin/chat` generic chat completion.

All `/api/v1/griffin/*` routes require `X-Kairos-API-Key`. This is an initial service-to-service gate, not a replacement for Kairos user authentication, tenant isolation or role-based authorisation. Before exposing it to real users, integrate the dependency with Kairos's real identity/session system or put it behind a trusted authenticated BFF. Never put this shared key in a Vite variable or browser bundle.

Only generic Griffin inference is wired. Curriculum extraction, report evaluation and semantic mapping remain disabled until Griffin publishes and deploys their dedicated, versioned contracts. The current Griffin model artifact also needs independent production approval before student data is sent to it.
