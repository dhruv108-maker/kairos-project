# Kairos backend

## Local development (macOS)

Run commands from the repository root. The backend package lives in `backend/app`,
while the virtual environment is at the repository root.

1. Create your local environment file (never commit it):

   ```bash
   cp .env.example .env
   ```

2. Set `JWT_SECRET_KEY` to a long random value. Configure `SQLITE_DATABASE_PATH`
   only if you want the database file outside its default repository location.

   You may keep shared local settings in `.env` and put machine-specific
   overrides in `.env.local`. The backend loads `.env.local` after `.env`,
   so values in `.env.local` take precedence. Both files are ignored by Git.

3. Install backend dependencies if needed:

   ```bash
   source .venv/bin/activate
   pip install -r backend/requirements.txt
   ```

4. Start the API from the repository root:

   ```bash
   source .venv/bin/activate
   uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 9001
   ```

   Alternatively, run from `backend/` with the root virtual environment:

   ```bash
   cd backend
   ../.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 9001
   ```

5. Verify the service:

   - Health: http://127.0.0.1:9001/health
   - OpenAPI: http://127.0.0.1:9001/docs

## SQLite setup

Kairos uses SQLite only. Initialize a clean database without inserting sample
records:

```bash
cd backend
PYTHONPATH=. python -m scripts.bootstrap_sqlite
```

The default database is `backend/data/kairos.sqlite3`. Set
`SQLITE_DATABASE_PATH` to a persistent absolute or repository-relative path when
deploying. `SQLITE_BUSY_TIMEOUT_MS` defaults to 10000. Keep the database on a
persistent local filesystem and use the backup procedure in
`docs/SQLITE_DATABASE_ARCHITECTURE.md`.

`JWT_SECRET_KEY` remains required. Do not commit JWT secrets, API keys, database
files, or production environment files. Production should supply secrets via
the deployment environment or the root-level `.env.production` file.
