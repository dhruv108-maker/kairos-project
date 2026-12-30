"""
Kairos asynchronous database configuration.

Local development database:
    backend/data/kairos.sqlite3

The database path is resolved relative to this file, never the
terminal's current working directory.
"""

import os
from pathlib import Path
from typing import AsyncGenerator

from dotenv import load_dotenv
from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

BACKEND_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BACKEND_DIR / "data"
ENV_FILE = BACKEND_DIR / ".env"
SQLITE_DATABASE = DATA_DIR / "kairos.sqlite3"

load_dotenv(dotenv_path=ENV_FILE, override=False)

DEFAULT_DATABASE_URL = f"sqlite+aiosqlite:///{SQLITE_DATABASE.as_posix()}"
DATABASE_URL = os.getenv("DATABASE_URL", DEFAULT_DATABASE_URL).strip() or DEFAULT_DATABASE_URL

try:
    DATABASE_CONFIG = make_url(DATABASE_URL)
except Exception as exc:
    raise RuntimeError("Invalid DATABASE_URL configuration. Check backend/.env.") from exc

if DATABASE_CONFIG.drivername != "sqlite+aiosqlite":
    raise RuntimeError(
        f"Unsupported database driver: {DATABASE_CONFIG.drivername}. "
        "Kairos local development requires sqlite+aiosqlite."
    )

DATA_DIR.mkdir(parents=True, exist_ok=True)
configured_path = Path(DATABASE_CONFIG.database or "").expanduser()
if not configured_path.is_absolute():
    configured_path = (Path.cwd() / configured_path).resolve()
if configured_path != SQLITE_DATABASE.resolve():
    raise RuntimeError(
        "DATABASE_URL points to an unexpected SQLite database. "
        f"Expected: {SQLITE_DATABASE.resolve()}; received: {configured_path.resolve()}."
    )

engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    pool_pre_ping=True,
    connect_args={"timeout": 30},
)


@event.listens_for(engine.sync_engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    """Enable SQLite FK enforcement on every pooled connection."""
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=30000")
    finally:
        cursor.close()


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async for session in get_db_session():
        yield session


async def close_database() -> None:
    await engine.dispose()
