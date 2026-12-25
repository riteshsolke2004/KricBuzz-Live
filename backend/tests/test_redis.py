"""
Unit tests for Redis integration:
- RedisPubSubBridge skips empty REDIS_URL, ignores self-originated envelopes,
  and forwards remote match events into local WebSocket hubs.
- SlidingWindowRateLimiter enforces 5/10s via Redis sorted-set pipelines
  and falls back cleanly to in-memory limiting when Redis raises.
"""

from __future__ import annotations

import asyncio
import json

from app.services.rate_limiter import SlidingWindowRateLimiter
from app.websocket.redis_bridge import RedisPubSubBridge


class _FakePipeline:
    def __init__(self, store: dict[str, dict[str, float]], fail: bool = False):
        self._store = store
        self._fail = fail
        self._ops: list[tuple] = []

    def zremrangebyscore(self, key, _min_s, max_s):
        self._ops.append(("zrem", key, max_s))
        return self

    def zcard(self, key):
        self._ops.append(("zcard", key))
        return self

    def zrange(self, key, start, stop, withscores=False):
        self._ops.append(("zrange", key, start, stop, withscores))
        return self

    def zadd(self, key, mapping):
        self._ops.append(("zadd", key, mapping))
        return self

    def pexpire(self, key, _ms):
        self._ops.append(("pexpire", key))
        return self

    async def execute(self):
        if self._fail:
            raise ConnectionError("Simulated Redis outage")
        results = []
        for op in self._ops:
            if op[0] == "zrem":
                _, key, max_s = op
                bucket = self._store.setdefault(key, {})
                to_del = [m for m, sc in bucket.items() if sc <= max_s]
                for m in to_del:
                    del bucket[m]
                results.append(len(to_del))
            elif op[0] == "zcard":
                results.append(len(self._store.get(op[1], {})))
            elif op[0] == "zrange":
                _, key, start, stop, withscores = op
                items = sorted(self._store.get(key, {}).items(), key=lambda kv: kv[1])
                sliced = items[start : (None if stop == -1 else stop + 1)]
                results.append(sliced if withscores else [k for k, _ in sliced])
            elif op[0] == "zadd":
                _, key, mapping = op
                self._store.setdefault(key, {}).update(mapping)
                results.append(len(mapping))
            elif op[0] == "pexpire":
                results.append(True)
        return results


class _FakeRedisClient:
    def __init__(self, fail: bool = False):
        self.store: dict[str, dict[str, float]] = {}
        self.fail = fail
        self.published: list[tuple[str, str]] = []

    def pipeline(self, transaction: bool = True):
        return _FakePipeline(self.store, fail=self.fail)

    async def publish(self, channel: str, data: str):
        self.published.append((channel, data))

    async def delete(self, *keys):
        for k in keys:
            self.store.pop(k, None)

    async def close(self):
        pass


def test_redis_rate_limiter_enforces_limit_and_reset():
    async def _run():
        rl = SlidingWindowRateLimiter(max_requests=5, window_seconds=10)
        rl._redis = _FakeRedisClient()
        rl._redis_enabled = True

        for _ in range(5):
            allowed, retry = await rl.check_and_record("user-1")
            assert allowed is True
            assert retry == 0.0

        blocked, retry_after = await rl.check_and_record("user-1")
        assert blocked is False
        assert retry_after > 0

        # Different user is unaffected
        allowed_other, _ = await rl.check_and_record("user-2")
        assert allowed_other is True

        # Reset restores quota
        await rl.reset("user-1")
        allowed_after_reset, _ = await rl.check_and_record("user-1")
        assert allowed_after_reset is True

    asyncio.run(_run())


def test_redis_rate_limiter_falls_back_to_memory_on_outage():
    async def _run():
        rl = SlidingWindowRateLimiter(max_requests=2, window_seconds=10)
        rl._redis = _FakeRedisClient(fail=True)
        rl._redis_enabled = True

        assert (await rl.check_and_record("u-fallback"))[0] is True
        assert (await rl.check_and_record("u-fallback"))[0] is True
        assert (await rl.check_and_record("u-fallback"))[0] is False

    asyncio.run(_run())


def test_redis_pubsub_bridge_noop_and_remote_filtering():
    async def _run():
        # Empty URL cleanly stays disabled
        empty = RedisPubSubBridge("")
        await empty.start(lambda _m, _e: asyncio.sleep(0))
        assert empty.enabled is False

        # Publish sends envelope with origin instance id
        bridge = RedisPubSubBridge("redis://example:6379/0")
        fake_client = _FakeRedisClient()
        bridge._client = fake_client
        bridge._enabled = True

        await bridge.publish("demo", {"type": "ball", "seq": 7})
        assert len(fake_client.published) == 1
        channel, raw = fake_client.published[0]
        assert channel == "krikbuzz:match_events"
        env = json.loads(raw)
        assert env["origin"] == bridge.instance_id
        assert env["matchId"] == "demo"
        assert env["event"]["seq"] == 7

        # Listener ignores self-origin messages and forwards remote ones
        received = []

        class _FakePubSub:
            async def listen(self):
                yield {"type": "message", "data": raw}  # self -> ignored
                yield {
                    "type": "message",
                    "data": json.dumps({
                        "origin": "other-instance",
                        "matchId": "demo",
                        "event": {"type": "ball", "seq": 8},
                    }),
                }

        async def _on_remote(mid, evt):
            received.append((mid, evt))

        bridge._pubsub = _FakePubSub()
        await bridge._listen(_on_remote)
        assert received == [("demo", {"type": "ball", "seq": 8})]

    asyncio.run(_run())
