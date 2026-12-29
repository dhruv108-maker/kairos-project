from collections.abc import AsyncIterator
from pathlib import Path

from sqlalchemy import event
from sqlalchemy.engine import URL
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import REPOSITORY_ROOT, settings
from app.models.base import Base


def _database_path() -> Path:
    path = settings.SQLITE_DATABASE_PATH
    if not path.is_absolute():
        path = REPOSITORY_ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


DATABASE_PATH = _database_path()
DATABASE_URL = URL.create(drivername="sqlite+aiosqlite", database=str(DATABASE_PATH))
engine = create_async_engine(
    DATABASE_URL,
    echo=settings.SQL_ECHO,
    connect_args={"timeout": settings.SQLITE_BUSY_TIMEOUT_MS / 1000},
)


@event.listens_for(engine.sync_engine, "connect")
def _configure_sqlite_connection(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute(f"PRAGMA busy_timeout={int(settings.SQLITE_BUSY_TIMEOUT_MS)}")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA journal_mode=WAL")
    finally:
        cursor.close()


AsyncSessionLocal = async_sessionmaker(
    engine, class_=AsyncSession, expire_on_commit=False, autoflush=False
)


async def get_db_session() -> AsyncIterator[AsyncSession]:
    async with AsyncSessionLocal() as session:
        yield session


async def init_db() -> None:
    """Create ORM tables for tests and explicit local bootstrap only."""
    import app.models  # noqa: F401

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)


async def dispose_db() -> None:
    await engine.dispose()
