"""Alembic environment with SQLite-first local migrations and explicit MySQL override."""
from __future__ import annotations

from logging.config import fileConfig
import os
from pathlib import Path

from alembic import context
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool

from app.models import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata
BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_SQLITE_URL = f"sqlite+pysqlite:///{(BACKEND_DIR / 'data' / 'kairos.sqlite3').as_posix()}"


def _database_url():
    raw = (
        os.getenv("ALEMBIC_DATABASE_URL")
        or os.getenv("DATABASE_URL")
        or DEFAULT_SQLITE_URL
    ).strip()
    url = make_url(raw)
    if url.drivername == "sqlite+aiosqlite":
        url = url.set(drivername="sqlite+pysqlite")
    return url


def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=30000")
    finally:
        cursor.close()


def run_migrations_offline() -> None:
    url = _database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        render_as_batch=url.get_backend_name() == "sqlite",
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    url = _database_url()
    connectable = create_engine(url, poolclass=NullPool)
    if url.get_backend_name() == "sqlite":
        event.listen(connectable, "connect", _enable_sqlite_foreign_keys)
    with connectable.connect() as connection:
        # Historical revisions assume the original Kairos core schema was
        # provisioned before Alembic adoption. A brand-new local SQLite file
        # has no such base schema, so materialize the current ORM contract and
        # stamp all existing migration heads as its baseline. Existing databases
        # are never bootstrapped or stamped by this path.
        if url.get_backend_name() == "sqlite" and not inspect(connection).get_table_names():
            Base.metadata.create_all(bind=connection)
            script = ScriptDirectory.from_config(config)
            MigrationContext.configure(connection).stamp(script, script.get_heads())
            return
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            render_as_batch=connection.dialect.name == "sqlite",
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
