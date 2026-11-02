"""
Async database connection for FastAPI + PostgreSQL/PostGIS.

Usage:
    from database import get_db, engine
    async with engine.begin() as conn: ...
"""

import asyncio
import logging
import socket
from contextlib import asynccontextmanager

from fastapi import HTTPException
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.config import settings

import re

logger = logging.getLogger("venflo.database")
DNS_CONNECT_ATTEMPTS = 3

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


@asynccontextmanager
async def connected_session():
    """Acquire a connection before endpoint work, retrying only DNS failures.

    Each failed connection attempt closes its session. Once the endpoint gets
    the session, its statements are never replayed, including writes/commits.
    """
    for attempt in range(DNS_CONNECT_ATTEMPTS):
        async with AsyncSessionLocal() as session:
            try:
                await session.connection()
            except (socket.gaierror, DBAPIError) as exc:
                cause = exc.orig if isinstance(exc, DBAPIError) else exc
                if not isinstance(cause, socket.gaierror):
                    raise
                # Log no connection strings or exception text: either can
                # contain credentials. The UI needs only the recovery action.
                logger.warning("Database DNS lookup failed (connection attempt %d/%d)",
                               attempt + 1, DNS_CONNECT_ATTEMPTS)
                if attempt + 1 == DNS_CONNECT_ATTEMPTS:
                    raise HTTPException(
                        status_code=503,
                        detail="Database temporarily unavailable: its address could not be resolved. Please try again shortly.",
                        headers={"Retry-After": "5"},
                    ) from None
            else:
                yield session
                return
        await asyncio.sleep(0.25 * (2 ** attempt))


async def get_db():
    async with connected_session() as session:
        yield session
