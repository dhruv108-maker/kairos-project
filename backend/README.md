# Kairos backend

## Local development (macOS)

Run commands from the repository root. The backend package lives in `backend/app`,
while the virtual environment is at the repository root.

1. Create your local environment file (never commit it):

   ```bash
   cp .env.example .env
   ```

2. Edit `.env` and replace the database placeholders with the credentials for
   your Kairos database. Set `JWT_SECRET_KEY` to a long random value. Do not
   use the example placeholders as real credentials.

   You may keep shared local settings in `.env` and put machine-specific
   overrides in `.env.local`. The backend loads `.env.local` after `.env`,
   so values in `.env.local` take precedence. Both files are ignored by Git.

3. Install backend dependencies if needed (the virtual environment is at the repository root, not inside `backend/`):

   ```bash
   cd <kairos-repository-root>
   source .venv/bin/activate
   pip install -r backend/requirements.txt
   ```

4. Run the backend tests from the backend directory. `pytest.ini` adds the backend directory to Python's import path, so imports such as `from app.main import app` resolve correctly:

   ```bash
   cd backend
   ../.venv/bin/python -m pytest -q
   ```

5. Start the API from the repository root:

   ```bash
   source .venv/bin/activate
   uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 9001
   ```

   Alternatively, run from `backend/` with the root virtual environment:

   ```bash
   cd backend
   ../.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 9001
   ```

6. Verify the service:

   - Health: http://127.0.0.1:9001/health
   - OpenAPI: http://127.0.0.1:9001/docs

## Required configuration

The API intentionally fails at startup when required settings are missing.
At minimum, configure:

- `DB_HOST`
- `DB_USER`
- `DB_PASSWORD`
- `JWT_SECRET_KEY`

Use the actual local MySQL/TiDB connection details for your environment.
Do not commit database passwords, JWT secrets, API keys, or production
environment files. Production should supply its secrets through the deployment
environment or the root-level `.env.production` file.
