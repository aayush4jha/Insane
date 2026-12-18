from __future__ import annotations

import asyncpg
from contextlib import asynccontextmanager
from typing import AsyncIterator

from .config import settings


_pool: asyncpg.Pool | None = None


async def get_pool() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(
            settings.database_url,
            min_size=1,
            max_size=10,
            command_timeout=30,
        )
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


@asynccontextmanager
async def tenant_conn(organization_id: str, user_id: str | None = None) -> AsyncIterator[asyncpg.Connection]:
    """Acquire a connection with app.organization_id / app.user_id set for RLS."""
    pool = await get_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute("select set_config('app.organization_id', $1, true)", organization_id)
            if user_id:
                await conn.execute("select set_config('app.user_id', $1, true)", user_id)
            yield conn
