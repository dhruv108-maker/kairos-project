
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
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

# ---------------------------------------------------------
# Paths and environment
# ---------------------------------------------------------

BACKEND_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BACKEND_DIR / "data"
ENV_FILE = BACKEND_DIR / ".env"
SQLITE_DATABASE = DATA_DIR / "kairos.sqlite3"

# Load backend/.env without overriding explicitly supplied environment variables.
load_dotenv(dotenv_path=ENV_FILE, override=False)

# ---------------------------------------------------------
# Database URL
# ---------------------------------------------------------

DEFAULT_DATABASE_URL = (
    f"sqlite+aiosqlite:///{SQLITE_DATABASE.as_posix()}"
)

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    DEFAULT_DATABASE_URL,
).strip()

if not DATABASE_URL:
    DATABASE_URL = DEFAULT_DATABASE_URL

try:
    DATABASE_CONFIG = make_url(DATABASE_URL)
except Exception as exc:
    raise RuntimeError(
        "Invalid DATABASE_URL configuration. "
        "Check backend/.env."
    ) from exc

# Kairos local development must use SQLite.
if DATABASE_CONFIG.drivername != "sqlite+aiosqlite":
    raise RuntimeError(
        f"Unsupported database driver: {DATABASE_CONFIG.drivername}. "
        "Kairos local development requires "
        "sqlite+aiosqlite:///backend/data/kairos.sqlite3. "
        "Check backend/.env and exported environment variables."
    )

# ---------------------------------------------------------
# SQLite directory and connection configuration
# ---------------------------------------------------------

DATA_DIR.mkdir(parents=True, exist_ok=True)

# Ensure SQLite points to the canonical Kairos database.
# Do not create or overwrite a different database silently.
configured_path = Path(DATABASE_CONFIG.database or "").expanduser()

if not configured_path.is_absolute():
    configured_path = (Path.cwd() / configured_path).resolve()

if configured_path != SQLITE_DATABASE.resolve():
    raise RuntimeError(
        "DATABASE_URL points to an unexpected SQLite database.\n"
        f"Expected: {SQLITE_DATABASE.resolve()}\n"
        f"Received: {configured_path.resolve()}\n"
        "Correct DATABASE_URL in backend/.env."
    )

# ---------------------------------------------------------
# Async SQLAlchemy engine
# ---------------------------------------------------------

engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    pool_pre_ping=True,
    connect_args={
        "timeout": 30,
    },
)

# ---------------------------------------------------------
# Session factory
# ---------------------------------------------------------

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)

# ---------------------------------------------------------
# FastAPI database dependencies
# ---------------------------------------------------------

async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """
    Provide an asynchronous database session to FastAPI dependencies.
    """
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    Backward-compatible database dependency.
    """
    async for session in get_db_session():
        yield session


# ---------------------------------------------------------
# Database lifecycle
# ---------------------------------------------------------

async def close_database() -> None:
    """
    Dispose of the asynchronous SQLAlchemy connection pool.
    """
    await engine.dispose()
