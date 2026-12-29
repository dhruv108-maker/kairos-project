from collections.abc import AsyncIterator
import ssl

from sqlalchemy.engine import URL
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.models.base import Base

DATABASE_URL = URL.create(
    drivername="mysql+aiomysql",
    username=settings.DB_USER,
    password=settings.DB_PASSWORD.get_secret_value(),
    host=settings.DB_HOST,
    port=settings.DB_PORT,
    database=settings.DB_NAME,
)

# TiDB Cloud requires TLS. Keep local MySQL development connections unchanged.
ssl_context = (
    ssl.create_default_context()
    if settings.DB_HOST and settings.DB_HOST.endswith("tidbcloud.com")
    else None
)

# aiomysql supports connect_timeout, but not read_timeout/write_timeout.
# Passing unsupported arguments prevents SQLAlchemy from opening any connection.
connect_args = {
    "connect_timeout": settings.DB_CONNECT_TIMEOUT_SECONDS,
}
if ssl_context is not None:
    connect_args["ssl"] = ssl_context

engine = create_async_engine(
    DATABASE_URL,
    connect_args=connect_args,
    echo=settings.SQL_ECHO,
    # SQLAlchemy's async aiomysql adapter in the currently pinned dependency
    # set exposes ping(reconnect=...), while the pre-ping dialect calls ping()
    # without that argument. Disable pre-ping to avoid a TypeError on reused
    # connections; pool_recycle still limits the lifetime of pooled connections.
    pool_pre_ping=False,
    pool_recycle=settings.DB_POOL_RECYCLE_SECONDS,
    pool_timeout=settings.DB_POOL_TIMEOUT_SECONDS,
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False, autoflush=False)


async def get_db_session() -> AsyncIterator[AsyncSession]:
    async with AsyncSessionLocal() as session:
        yield session


async def init_db() -> None:
    """Development/CI bootstrap only; production schema changes should use Alembic."""
    import app.models  # noqa: F401

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)


async def dispose_db() -> None:
    await engine.dispose()
