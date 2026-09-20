"""
Async database connection for FastAPI + PostgreSQL/PostGIS.

Usage:
    from database import get_db, engine
    async with engine.begin() as conn: ...
"""

from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.config import settings

import re

db_url = settings.DATABASE_URL.replace("postgresql://", "postgresql+asyncpg://")
# asyncpg expects 'ssl' parameter instead of psycopg2's 'sslmode'
db_url = re.sub(r"[?&]sslmode=[^&]+", "", db_url)
if "ssl=" not in db_url:
    delimiter = "&" if "?" in db_url else "?"
    db_url += f"{delimiter}ssl=require"
DATABASE_URL = db_url

engine = create_async_engine(
    DATABASE_URL,
    echo=settings.DB_ECHO,
    pool_size=10,
    # Supabase/PgBouncer closes idle pooled connections; without a liveness
    # check the next request after a quiet spell dies with "connection is
    # closed" (seen live: a preferences save 500s). pool_pre_ping discards
    # dead connections before handing them out, and the recycle window keeps
    # them younger than the pooler's idle timeout.
    pool_pre_ping=True,
    pool_recycle=300,
    connect_args={"statement_cache_size": 0},
)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db():
    """Dependency that yields an async DB session per request."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
