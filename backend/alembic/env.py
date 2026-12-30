from logging.config import fileConfig
import os

from alembic import context
from sqlalchemy import create_engine, event
from sqlalchemy.engine import URL, make_url
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.models import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def database_url(drivername: str) -> URL:
    override = os.getenv("ALEMBIC_DATABASE_URL")
    if override:
        url = make_url(override)
        # Alembic's online runner below is synchronous. Convert the app's
        # async SQLite URL to its synchronous DBAPI equivalent.
        if url.drivername == "sqlite+aiosqlite":
            url = url.set(drivername="sqlite+pysqlite")
        return url
    return URL.create(
        drivername=drivername,
        username=settings.DB_USER,
        password=settings.DB_PASSWORD.get_secret_value(),
        host=settings.DB_HOST,
        port=settings.DB_PORT,
        database=settings.DB_NAME,
    )


def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=30000")
    finally:
        cursor.close()


def run_migrations_offline() -> None:
    context.configure(
        url=database_url("mysql+pymysql"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    url = database_url("mysql+pymysql")
    connectable = create_engine(url, poolclass=NullPool)
    if url.get_backend_name() == "sqlite":
        event.listen(connectable, "connect", _enable_sqlite_foreign_keys)
    with connectable.connect() as connection:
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
