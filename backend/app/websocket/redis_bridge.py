"""
Optional Redis Pub/Sub bridge for horizontal WebSocket scaling across multiple
API instances (Requirement G1).

When `REDIS_URL` is configured and `redis.asyncio` is available:
- Every local broadcast publishes the event JSON to channel `krikbuzz:match_events`.
- Each instance subscribes to `krikbuzz:match_events` and forwards messages
  originating from *other* instances (filtered via `originInstanceId`) into its
  local `MatchHub`.

When `REDIS_URL` is empty or Redis is unreachable, the bridge cleanly no-ops and
the single-process hub continues delivering in-memory without interruption.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Awaitable, Callable, Dict, Optional
from uuid import uuid4

logger = logging.getLogger("cricketlive.redis_bridge")

CHANNEL_NAME = "krikbuzz:match_events"


class RedisPubSubBridge:
    def __init__(self, redis_url: str = "") -> None:
        self.redis_url = (redis_url or "").strip()
        self.instance_id = uuid4().hex
        self._client: Any = None
        self._pubsub: Any = None
        self._listener_task: Optional[asyncio.Task] = None
        self._enabled = False

    @property
    def enabled(self) -> bool:
        return self._enabled

    async def start(
        self,
        on_remote_event: Callable[[str, Dict[str, Any]], Awaitable[None]],
    ) -> None:
        if not self.redis_url:
            return
        try:
            import redis.asyncio as aioredis  # type: ignore
        except ImportError:
            logger.warning("REDIS_URL is set but 'redis' package is not installed; running single-instance WS hub.")
            return

        try:
            self._client = aioredis.from_url(self.redis_url, decode_responses=True)
            await self._client.ping()
            self._pubsub = self._client.pubsub()
            await self._pubsub.subscribe(CHANNEL_NAME)
            self._enabled = True
            self._listener_task = asyncio.create_task(self._listen(on_remote_event))
            logger.info("Redis Pub/Sub bridge active (instance=%s, channel=%s)", self.instance_id[:8], CHANNEL_NAME)
        except Exception as exc:
            logger.warning("Could not connect to Redis (%s); falling back to single-instance WS hub.", exc)
            await self.stop()

    async def _listen(
        self,
        on_remote_event: Callable[[str, Dict[str, Any]], Awaitable[None]],
    ) -> None:
        try:
            async for message in self._pubsub.listen():
                if not message or message.get("type") != "message":
                    continue
                try:
                    envelope = json.loads(message["data"])
                    if envelope.get("origin") == self.instance_id:
                        continue
                    match_id = envelope.get("matchId")
                    event = envelope.get("event")
                    if match_id and isinstance(event, dict):
                        await on_remote_event(match_id, event)
                except Exception as exc:
                    logger.debug("Ignoring malformed Redis Pub/Sub payload: %s", exc)
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.warning("Redis Pub/Sub listener stopped: %s", exc)

    async def publish(self, match_id: str, event: Dict[str, Any]) -> None:
        if not self._enabled or self._client is None:
            return
        try:
            envelope = json.dumps({
                "origin": self.instance_id,
                "matchId": match_id,
                "event": event,
            })
            await self._client.publish(CHANNEL_NAME, envelope)
        except Exception as exc:
            logger.warning("Redis publish failed for match %s: %s", match_id, exc)

    async def stop(self) -> None:
        self._enabled = False
        if self._listener_task is not None:
            self._listener_task.cancel()
            try:
                await self._listener_task
            except asyncio.CancelledError:
                pass
            self._listener_task = None
        if self._pubsub is not None:
            try:
                await self._pubsub.unsubscribe(CHANNEL_NAME)
                await self._pubsub.close()
            except Exception:
                pass
            self._pubsub = None
        if self._client is not None:
            try:
                await self._client.close()
            except Exception:
                pass
            self._client = None
