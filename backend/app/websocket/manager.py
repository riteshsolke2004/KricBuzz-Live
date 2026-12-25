"""
Race-free per-match WebSocket Real-Time Engine with strict sequence ordering
and guaranteed replay on reconnect.

Replay synchronization algorithm:
1. Acquire per-match asyncio.Lock.
2. Register client connection in `REPLAYING` state with an empty replay buffer.
3. Release lock. (Any concurrent `broadcast_sequenced` now appends to `conn.buffer`.)
4. Query MongoDB for all missed balls where `sequenceNumber > since`, ordered ASC.
5. Push all missed ball events into `conn.live_queue` in strict order, updating
   `conn.last_sent_seq`.
6. Acquire per-match asyncio.Lock again.
7. Drain `conn.buffer` in order, skipping any event with `sequenceNumber <= last_sent_seq`
   to guarantee zero duplicates and zero gaps; enqueue the rest to `conn.live_queue`.
8. Switch `conn.state = "LIVE"` and emit `replay_complete`.
9. Release lock. A dedicated writer task streams `conn.live_queue` over the socket.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Awaitable, Dict, List, Optional, Set

from fastapi import WebSocket
from fastapi.encoders import jsonable_encoder

from app.websocket.redis_bridge import RedisPubSubBridge

logger = logging.getLogger("cricketlive.ws")


@dataclass(eq=False)
class ClientConnection:
    websocket: WebSocket
    match_id: str
    user_id: Optional[str] = None
    username: Optional[str] = None
    state: str = "REPLAYING"  # REPLAYING | LIVE | CLOSED
    last_sent_seq: int = 0
    buffer: List[Dict[str, Any]] = field(default_factory=list)
    live_queue: asyncio.Queue = field(default_factory=asyncio.Queue)


class MatchHub:
    def __init__(self, match_id: str) -> None:
        self.match_id = match_id
        self.lock = asyncio.Lock()
        self.clients: Set[ClientConnection] = set()

    async def register_for_replay(
        self,
        websocket: WebSocket,
        since: int,
        user_id: Optional[str] = None,
        username: Optional[str] = None,
    ) -> ClientConnection:
        conn = ClientConnection(
            websocket=websocket,
            match_id=self.match_id,
            user_id=user_id,
            username=username,
            state="REPLAYING",
            last_sent_seq=max(0, since),
        )
        async with self.lock:
            self.clients.add(conn)
        return conn

    async def finish_replay(self, conn: ClientConnection, replayed_count: int) -> None:
        async with self.lock:
            if conn.state == "CLOSED":
                return
            buffered = sorted(
                conn.buffer,
                key=lambda evt: (
                    0 if (evt.get("seq") is not None or evt.get("sequenceNumber") is not None) else 1,
                    int(evt.get("seq") if evt.get("seq") is not None else (evt.get("sequenceNumber") or 0)),
                ),
            )
            conn.buffer.clear()
            for evt in buffered:
                seq = evt.get("seq") if evt.get("seq") is not None else evt.get("sequenceNumber")
                if seq is not None and evt.get("type") == "ball":
                    if int(seq) <= conn.last_sent_seq:
                        continue  # Deduplicate event already sent during replay
                    conn.last_sent_seq = int(seq)
                await conn.live_queue.put(evt)

            await conn.live_queue.put({
                "type": "replay_complete",
                "matchId": self.match_id,
                "replayedCount": replayed_count,
                "lastSequence": conn.last_sent_seq,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
            conn.state = "LIVE"

    async def unregister(self, conn: ClientConnection) -> None:
        async with self.lock:
            conn.state = "CLOSED"
            self.clients.discard(conn)

    async def broadcast(self, event: Dict[str, Any]) -> None:
        """Broadcast an event to all subscribers of this match, respecting replay buffers."""
        async with self.lock:
            seq = event.get("seq") if event.get("seq") is not None else event.get("sequenceNumber")
            is_ball = event.get("type") == "ball" and seq is not None
            for conn in list(self.clients):
                if conn.state == "CLOSED":
                    continue
                if conn.state == "REPLAYING":
                    conn.buffer.append(event)
                else:
                    if is_ball:
                        if int(seq) <= conn.last_sent_seq:
                            continue
                        conn.last_sent_seq = int(seq)
                    await conn.live_queue.put(event)


class WebSocketManager:
    def __init__(self) -> None:
        self._hubs: Dict[str, MatchHub] = {}
        self._global_lock = asyncio.Lock()
        self._redis_bridge: Optional[RedisPubSubBridge] = None

    async def attach_redis_bridge(self, redis_url: str) -> None:
        if not (redis_url or "").strip():
            return
        self._redis_bridge = RedisPubSubBridge(redis_url)
        await self._redis_bridge.start(self._broadcast_local_only)

    async def detach_redis_bridge(self) -> None:
        if self._redis_bridge is not None:
            await self._redis_bridge.stop()
            self._redis_bridge = None

    @property
    def redis_enabled(self) -> bool:
        return bool(self._redis_bridge and self._redis_bridge.enabled)

    async def get_hub(self, match_id: str) -> MatchHub:
        async with self._global_lock:
            hub = self._hubs.get(match_id)
            if hub is None:
                hub = MatchHub(match_id)
                self._hubs[match_id] = hub
            return hub

    async def _broadcast_local_only(self, match_id: str, event: Dict[str, Any]) -> None:
        hub = await self.get_hub(match_id)
        await hub.broadcast(event)

    async def broadcast_match_event(self, match_id: str, event: Dict[str, Any]) -> None:
        event = jsonable_encoder(event)
        await self._broadcast_local_only(match_id, event)
        if self._redis_bridge and self._redis_bridge.enabled:
            await self._redis_bridge.publish(match_id, event)

    async def active_connections_count(self, match_id: Optional[str] = None) -> int:
        if match_id:
            hub = self._hubs.get(match_id)
            return len(hub.clients) if hub else 0
        return sum(len(h.clients) for h in self._hubs.values())

    async def handle_connection(
        self,
        websocket: WebSocket,
        match_id: str,
        since: int,
        load_missed_events: Callable[[str, int], Awaitable[List[Dict[str, Any]]]],
        latest_snapshot_loader: Callable[[str], Awaitable[Optional[Dict[str, Any]]]],
        user_id: Optional[str] = None,
        username: Optional[str] = None,
    ) -> None:
        await websocket.accept()
        hub = await self.get_hub(match_id)
        conn = await hub.register_for_replay(websocket, since=since, user_id=user_id, username=username)

        writer_task: Optional[asyncio.Task] = None
        try:
            # Acknowledge connection immediately
            snapshot = await latest_snapshot_loader(match_id)
            latest_seq = snapshot.get("lastSequenceNumber", 0) if snapshot else 0
            await conn.live_queue.put({
                "type": "connected",
                "matchId": match_id,
                "since": max(0, since),
                "latestSequence": latest_seq,
                "authenticated": bool(user_id),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })

            # Start writer task early so replay frames stream smoothly
            async def _writer() -> None:
                while True:
                    msg = await conn.live_queue.get()
                    if msg is None:
                        break
                    await websocket.send_json(msg)

            writer_task = asyncio.create_task(_writer())

            # Replay every missed ball delivery strictly in sequence order
            missed_events = await load_missed_events(match_id, max(0, since))
            replayed_count = 0
            for evt in missed_events:
                seq_raw = evt.get("seq") if evt.get("seq") is not None else evt.get("sequenceNumber", 0)
                seq = int(seq_raw)
                if seq <= conn.last_sent_seq:
                    continue
                conn.last_sent_seq = seq
                await conn.live_queue.put(evt)
                replayed_count += 1

            # Drain any live events buffered during replay, deduplicating by sequenceNumber
            await hub.finish_replay(conn, replayed_count=replayed_count)

            # Listen for client heartbeats / control messages
            while True:
                data = await websocket.receive_json()
                msg_type = (data or {}).get("type")
                if msg_type == "ping":
                    await conn.live_queue.put({
                        "type": "pong",
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    })
        except Exception as exc:
            logger.debug("WebSocket closed for match %s: %s", match_id, exc)
        finally:
            await hub.unregister(conn)
            if writer_task is not None:
                await conn.live_queue.put(None)
                try:
                    await asyncio.wait_for(writer_task, timeout=2.0)
                except Exception:
                    writer_task.cancel()


ws_manager = WebSocketManager()
