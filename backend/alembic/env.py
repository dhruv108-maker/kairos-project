from logging.config import fileConfig
import os
from pathlib import Path

from alembic import context
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool

from app.core.config import REPOSITORY_ROOT, settings
from app.models import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def database_url():
    override = os.getenv("ALEMBIC_DATABASE_URL")
    if override:
        url = make_url(override)
        if url.get_backend_name() != "sqlite":
            raise RuntimeError("Kairos supports SQLite only; ALEMBIC_DATABASE_URL must use sqlite")
        return url
    path = settings.SQLITE_DATABASE_PATH
    if not path.is_absolute():
        path = REPOSITORY_ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    return make_url(f"sqlite:///{path}")


def _configure_sqlite(connection, _record):
    cursor = connection.cursor()
    try:
        # Alembic may rebuild referenced tables for SQLite schema changes.
        # Disable FK enforcement only on this migration connection, then run
        # foreign_key_check before the migration process exits.
        cursor.execute("PRAGMA foreign_keys=OFF")
        cursor.execute(f"PRAGMA busy_timeout={int(settings.SQLITE_BUSY_TIMEOUT_MS)}")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA journal_mode=WAL")
    finally:
        cursor.close()


def run_migrations_offline() -> None:
    context.configure(
        url=database_url(), target_metadata=target_metadata, literal_binds=True,
        dialect_opts={"paramstyle": "named"}, compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = create_engine(database_url(), poolclass=NullPool)
    event.listen(connectable, "connect", _configure_sqlite)
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()
        violations = connection.exec_driver_sql("PRAGMA foreign_key_check").all()
        if violations:
            raise RuntimeError(f"SQLite foreign-key check failed after migrations: {violations[:10]}")
    connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
