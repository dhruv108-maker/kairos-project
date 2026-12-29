# SQLite database lifecycle

Kairos uses SQLite as its only runtime database. The async API and synchronous
Alembic commands target the same file, configured by `SQLITE_DATABASE_PATH`.
The default is `backend/data/kairos.sqlite3` relative to the repository root.

## New database

From the repository root:

```bash
cd backend
PYTHONPATH=. python -m scripts.bootstrap_sqlite
```

The bootstrap creates the complete current ORM schema, imports existing profile
pictures from the retired secondary SQLite file when their account IDs already
exist, checks foreign-key integrity, and stamps Alembic at the current head.
It does not insert demo or seed records. The legacy image file is retained as a
recovery copy and is no longer opened by application code.

## Existing bootstrapped database

Run the same bootstrap command. It executes `alembic upgrade head` and repeats
the idempotent legacy profile-picture import. Keep the database on a persistent
local filesystem. The bootstrap refuses to stamp an unversioned non-empty
SQLite file because that could conceal schema drift.

## Runtime settings

- `SQLITE_DATABASE_PATH`: absolute or repository-relative database file path.
- `SQLITE_BUSY_TIMEOUT_MS`: lock wait timeout, default 10000 milliseconds.
- `SQL_ECHO`: SQLAlchemy statement logging, default false.

Every SQLAlchemy connection enables foreign keys, WAL journaling, a busy
timeout, and `synchronous=NORMAL`. SQLite supports concurrent readers and one
writer. Keep write transactions short and do not share one file between hosts
or over a network filesystem.

## Historical migration chain

The historical revisions predate the SQLite-only branch and contain compatibility
logic for former MySQL/TiDB installations. They are retained for audit history,
but they are not a clean-from-empty SQLite bootstrap. New empty SQLite databases
are created from current SQLAlchemy metadata and stamped at the current head.
New revisions must be SQLite-compatible. Existing MySQL/TiDB databases and their
records are not automatically converted. A data-preserving export/import plan
must be designed and validated separately before moving any live records.

## Integrity and backup

```bash
sqlite3 backend/data/kairos.sqlite3 'PRAGMA integrity_check;'
sqlite3 backend/data/kairos.sqlite3 'PRAGMA foreign_key_check;'
sqlite3 backend/data/kairos.sqlite3 ".backup 'backend/data/kairos-backup.sqlite3'"
```

Use SQLite's online backup operation rather than copying only the main database
file while WAL writes may be active. Restore into a separate file first and run
both integrity checks before switching the application to it.
