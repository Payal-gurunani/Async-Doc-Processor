import redis.asyncio as aioredis
import redis as sync_redis
from app.core.config import settings

# Async Redis client for FastAPI
_async_redis: aioredis.Redis | None = None

# Sync Redis client for Celery workers
_sync_redis: sync_redis.Redis | None = None


def get_sync_redis() -> sync_redis.Redis:
    global _sync_redis
    if _sync_redis is None:
        _sync_redis = sync_redis.from_url(settings.REDIS_URL, decode_responses=True)
    return _sync_redis


async def get_async_redis() -> aioredis.Redis:
    global _async_redis
    if _async_redis is None:
        _async_redis = await aioredis.from_url(
            settings.REDIS_URL, decode_responses=True
        )
    return _async_redis


async def close_async_redis():
    global _async_redis
    if _async_redis:
        await _async_redis.close()
        _async_redis = None
