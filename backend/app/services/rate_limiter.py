"""
Sliding-window per-user rate limiter for real-time fan chat.
Default: max 5 messages per user within 10 seconds.

Supports distributed Redis-backed sliding windows (sorted sets) when `REDIS_URL`
is configured and reachable, with automatic zero-downtime fallback to an
in-memory sliding window when Redis is unset or unavailable.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict, deque
from typing import Any, Deque, Dict, Optional, Tuple
from uuid import uuid4

logger = logging.getLogger("cricketlive.rate_limiter")

REDIS_KEY_PREFIX = "krikbuzz:rl:chat:"


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 5, window_seconds: int = 10) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()
        self._redis: Any = None
        self._redis_enabled = False

    @property
    def redis_enabled(self) -> bool:
        return self._redis_enabled

    async def attach_redis(self, redis_url: str) -> None:
        """Connect to Redis for multi-instance distributed rate limiting."""
        url = (redis_url or "").strip()
        if not url:
            return
        try:
            import redis.asyncio as aioredis  # type: ignore
        except ImportError:
            logger.warning("REDIS_URL is set but 'redis' package is missing; using in-memory rate limiter.")
            return

        try:
            client = aioredis.from_url(url, decode_responses=True)
            await client.ping()
            self._redis = client
            self._redis_enabled = True
            logger.info("Redis distributed chat rate limiter active.")
        except Exception as exc:
            logger.warning("Redis rate limiter unavailable (%s); falling back to in-memory.", exc)
            await self.detach_redis()

    async def detach_redis(self) -> None:
        self._redis_enabled = False
        if self._redis is not None:
            try:
                await self._redis.close()
            except Exception:
                pass
            self._redis = None

    async def _check_redis(self, key: str) -> Tuple[bool, float]:
        rkey = f"{REDIS_KEY_PREFIX}{key}"
        now_ms = int(time.time() * 1000)
        window_ms = int(self.window_seconds * 1000)
        cutoff_ms = now_ms - window_ms
        member = f"{now_ms}:{uuid4().hex[:8]}"

        pipe = self._redis.pipeline(transaction=True)
        pipe.zremrangebyscore(rkey, "-inf", cutoff_ms)
        pipe.zcard(rkey)
        pipe.zrange(rkey, 0, 0, withscores=True)
        _removed, count, oldest = await pipe.execute()

        if int(count) >= self.max_requests:
            oldest_ms = float(oldest[0][1]) if oldest else float(now_ms)
            retry_after = max(0.1, (window_ms - (now_ms - oldest_ms)) / 1000.0)
            return False, round(retry_after, 1)

        write_pipe = self._redis.pipeline(transaction=True)
        write_pipe.zadd(rkey, {member: now_ms})
        write_pipe.pexpire(rkey, window_ms + 1000)
        await write_pipe.execute()
        return True, 0.0

    async def _check_memory(self, key: str) -> Tuple[bool, float]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        async with self._lock:
            dq = self._buckets[key]
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= self.max_requests:
                retry_after = max(0.1, self.window_seconds - (now - dq[0]))
                return False, round(retry_after, 1)
            dq.append(now)
            return True, 0.0

    async def check_and_record(self, key: str) -> Tuple[bool, float]:
        """
        Return (allowed, retry_after_seconds).
        If allowed, records the current timestamp against `key`.
        Uses Redis when connected, falling back safely to in-memory on failure.
        """
        if self._redis_enabled and self._redis is not None:
            try:
                return await self._check_redis(key)
            except Exception as exc:
                logger.warning("Redis rate-limit check failed (%s); falling back to in-memory.", exc)
        return await self._check_memory(key)

    async def reset(self, key: str | None = None) -> None:
        if self._redis_enabled and self._redis is not None:
            try:
                if key is None:
                    keys = [k async for k in self._redis.scan_iter(match=f"{REDIS_KEY_PREFIX}*")]
                    if keys:
                        await self._redis.delete(*keys)
                else:
                    await self._redis.delete(f"{REDIS_KEY_PREFIX}{key}")
            except Exception as exc:
                logger.debug("Redis rate-limit reset skipped: %s", exc)
        async with self._lock:
            if key is None:
                self._buckets.clear()
            else:
                self._buckets.pop(key, None)
