# Kairos SQLite Database Architecture

## Runtime decision

Kairos uses one SQLite database file as its only runtime database. The async API
uses SQLAlchemy's `sqlite+aiosqlite` driver. Alembic uses the synchronous SQLite
driver against the same file. MySQL, TiDB, `aiomysql`, and `PyMySQL` are not
runtime dependencies or supported deployment targets on this branch.

The default file is `backend/data/kairos.sqlite3`, resolved relative to the
repository root. Set `SQLITE_DATABASE_PATH` to an absolute or repository-relative
path to place it on a persistent volume. Do not put the database in an ephemeral
container filesystem.

## Connection and concurrency policy

Every API and migration connection enables `PRAGMA foreign_keys=ON`, sets the
configured `SQLITE_BUSY_TIMEOUT_MS` (10 seconds by default), uses WAL journaling,
and sets `synchronous=NORMAL`. SQLite permits multiple readers and one writer;
WAL improves reader/writer coexistence but does not turn SQLite into a
multi-writer server database. Keep write transactions short and deploy the file
on a local persistent filesystem shared only by processes on the same host.

## Schema and migration lifecycle

For a new empty database, run `cd backend && PYTHONPATH=. python -m scripts.bootstrap_sqlite`.
The bootstrap creates the complete registered SQLAlchemy metadata, imports any
existing profile-picture rows from the retired secondary SQLite file when their
account IDs already exist, verifies foreign-key integrity, and stamps the current
Alembic head. The legacy image file is retained as a recovery copy and is no
longer opened by application code. No demo or seed records are inserted.

For an already bootstrapped database, the same command applies subsequent Alembic
revisions and repeats the idempotent legacy profile-picture import. An unversioned
non-empty SQLite database is rejected rather than silently stamped.

The historical Alembic chain originated against a pre-existing MySQL identity
schema and contains legacy MySQL/TiDB compatibility operations. It is retained
for audit history, but is not a clean-from-empty SQLite bootstrap. Existing
MySQL/TiDB data is not automatically converted. A separately designed,
validated export/import process is required before moving production records.

## Backup and restore

Use SQLite's online backup API or `sqlite3`'s `.backup` command. Do not copy only
the main `.sqlite3` file while WAL writes may be active. Keep the database and
its WAL sidecars on the same persistent volume. Test restores by opening the
copied database and running `PRAGMA integrity_check` and
`PRAGMA foreign_key_check`.

```bash
sqlite3 backend/data/kairos.sqlite3 ".backup 'backend/data/kairos-backup.sqlite3'"
```

## Validation

The SQLite contract tests create the complete ORM schema in a temporary file,
verify that all declared tables and foreign-key targets exist, and check that
foreign keys, WAL, and busy timeout are active. Run the full backend suite with
`cd backend && PYTHONPATH=. pytest -q`.

## Deployment boundary

SQLite is appropriate for a single-host demo or small deployment with modest
write concurrency. It is not a horizontally shared database for multiple
application hosts. Do not mount one SQLite file over a network filesystem or
run independent writers from multiple machines. If Kairos later needs
multi-host write scaling, that would require a deliberate database architecture
change, not a silent runtime fallback.
