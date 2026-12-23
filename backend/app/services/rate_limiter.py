"""
Sliding-window per-user rate limiter for real-time fan chat.
Default: max 5 messages per user within 10 seconds.
"""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque
from typing import Deque, Dict, Tuple


class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 5, window_seconds: int = 10) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    async def check_and_record(self, key: str) -> Tuple[bool, float]:
        """
        Return (allowed, retry_after_seconds).
        If allowed, records the current timestamp against `key`.
        """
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

    async def reset(self, key: str | None = None) -> None:
        async with self._lock:
            if key is None:
                self._buckets.clear()
            else:
                self._buckets.pop(key, None)
