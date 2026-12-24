# Krikbuzz Live (CricketLive) — System Architecture & Walkthrough Guide

This document answers the core system design decisions and the three evaluation walkthrough questions:
1. **How a reconnecting fan gets every missed ball in order without gaps or duplicates.**
2. **How we stop the AI from inventing statistics (hallucination guardrails).**
3. **What breaks first at 100,000 concurrent fans and how we scale past it.**

---

## 1. High-Level Architecture

```mermaid
flowchart LR
    Client["React + MUI PWA Client\n(WebSocket + Offline Scorecard Cache)"]
    LB["Load Balancer / Reverse Proxy"]
    API1["FastAPI Instance #1\n(REST + WS Hub + Demo Simulator)"]
    API2["FastAPI Instance #2\n(REST + WS Hub)"]
    Redis["Redis Pub/Sub\n(Optional: REDIS_URL)"]
    Mongo["MongoDB\n(users, matches, balls, predictions, chats, commentary, news)"]
    LLM["Groq / Gemini LLM API\n(Async Commentary, Grounded QA, Moderation)"]

    Client <-->|HTTPS + WS /ws?matchId=id&since=seq| LB
    LB <--> API1
    LB <--> API2
    API1 <-->|krikbuzz:match_events| Redis
    API2 <-->|krikbuzz:match_events| Redis
    API1 <--> Mongo
    API2 <--> Mongo
    API1 -.->|Async / Non-blocking| LLM
    API2 -.->|Async / Non-blocking| LLM
```

- **Source of truth**: Individual deliveries (`balls` collection) with a strictly monotonically increasing integer `sequenceNumber` (`seq`) allocated atomically via MongoDB `find_one_and_update(..., {"$inc": {"lastSequenceNumber": 1}})`. Scorecards are reconstructed from sorted deliveries by the pure cricket engine (`backend/app/services/cricket_engine.py`).
- **Always-live Demo Match (`id = "demo"`)**: Driven by `backend/app/services/demo_simulator.py` every `2.5s` (`<= 3s`). Loops indefinitely across `demoCycle`s while **never resetting `lastSequenceNumber`**, preserving replay invariants forever.
- **Zero-blocking AI**: Live ball persistence and WebSocket broadcast happen **before** spawning async background tasks for commentary (`generate_ball_commentary`) and end-of-innings highlights (`generate_innings_summary`).

---

## 2. Walkthrough Q1: How a Reconnecting Fan Gets Missed Balls (Race-Free Replay)

When a fan drops off the network after `seq = 15` and reconnects with:

```
WS /ws?matchId=<id>&since=15
```

A naive implementation ("query DB, then add socket to broadcast set") has a classic **race condition**: any ball delivered *between* the DB query and subscribing to live broadcasts is silently lost. Conversely, subscribing *before* querying can deliver duplicates or out-of-order frames.

**Our per-match `asyncio.Lock` replay algorithm (`backend/app/websocket/manager.py`):**

```mermaid
sequenceDiagram
    participant C as Reconnecting Client (since=15)
    participant H as MatchHub (per-match Lock)
    participant DB as MongoDB (balls)
    participant S as Live Simulator

    C->>H: Connect (since=15)
    H->>H: Acquire Lock -> Add client (state=REPLAYING, buffer=[]) -> Release Lock
    S->>H: Ball #17 arrives during replay
    H->>H: Lock -> Client is REPLAYING -> append #17 to buffer
    H->>DB: Query balls WHERE matchId=id AND seq > 15 ORDER BY seq ASC
    DB-->>H: Returns [Ball #16, Ball #17]
    H->>C: Enqueue #16, #17 (last_sent_seq = 17)
    H->>H: Acquire Lock -> Sort buffer -> Drop seq <= last_sent_seq (#17 deduped!)
    H->>C: Emit replay_complete (lastSequence=17) -> Set state=LIVE -> Release Lock
    S->>H: Ball #18 arrives
    H->>C: Directly enqueue #18 (seq=18 > 17)
```

**Three layers of safety:**
1. **Server replay buffer + lock**: Guarantees zero gap and zero out-of-order frames during the transition from historical DB replay to live streaming.
2. **Database uniqueness**: Compound unique index `(matchId, sequenceNumber)` on `balls` ensures sequence numbers never collide or duplicate.
3. **Client deduplication (`useMatchWebSocket.ts`)**: Maintains `seenSeqsRef` (`Set<number>`) and `lastSeqRef` so even a proxy retry or duplicate frame can never double-render or corrupt the scoreboard.

---

## 3. Walkthrough Q2: How We Stop the AI From Inventing Statistics

Our AI pipeline (`backend/app/services/ai_service.py`) uses **four defense-in-depth guardrails**:

1. **Strict grounded context injection**: Every `/api/matches/:id/ask` call fetches the authoritative scorecard and recent deliveries directly from MongoDB and serializes them into compact JSON inside the system prompt. No ungrounded memory or web search is allowed.
2. **Hard prompt constraints & explicit refusal**: The system prompt forbids inventing numbers, career records, weather, odds, or future results. Both the LLM prompt and the deterministic fallback explicitly refuse out-of-scope markers (`weather`, `salary`, `age`, `career`, `icc ranking`, `who will win`, `odds`, etc.) with *"That information is not available in the stored match data."*
3. **Ball-only commentary**: `generate_ball_commentary()` receives **only** that single ball's exact JSON facts (`runsOffBat`, `extras`, `wicket`, `bowler`, `batsman`, `scoreAfterBall`) and is capped at one concise line (`<= 28 words`).
4. **Deterministic grounded fallback**: If the LLM API key is missing, times out, or returns malformed JSON, answers fall back to `_answer_from_data_deterministic()` and commentary falls back to `_TEMPLATES` computed directly from the stored ball fields — **zero hallucination risk and 100% availability**.

For chat moderation (`moderate_chat_message`), local regex/spam policy **always** runs first, followed by AI moderation when configured. Abuse returns **HTTP 422**, rate limits (`5 msgs / 10s`) return **HTTP 429**, and moderation is **never** silently bypassed.

---

## 4. Walkthrough Q3: What Breaks First at 100,000 Concurrent Fans (and How to Scale)

At **100,000 simultaneous WebSocket viewers** watching the same marquee match (e.g., India vs Pakistan final), here is the exact order in which bottlenecks appear and the concrete mitigation for each:

| Order | What Breaks First | Why It Breaks | Production Mitigation |
|---|---|---|---|
| **1st** | **Single-process WS Hub & Memory / File Descriptors** | One FastAPI/uvicorn worker hits OS FD limits (`ulimit -n`), GIL/event-loop saturation iterating `100k` `ClientConnection` queues, and ~1.5–3 GB RAM in per-socket buffers. | Horizontally scale **20–40 WS gateway instances** (each holding 2.5k–5k conns) connected via **Redis Pub/Sub** (`backend/app/websocket/redis_bridge.py`, already implemented for `G1`). Pre-serialize each ball JSON **once** per hub before fanning out to sockets instead of serializing 100k times. |
| **2nd** | **MongoDB Replay Thundering Herd** | When a cellular tower hiccups and 20,000 fans reconnect at once with `since=<seq>`, `get_match_balls()` and `build_and_sync_scorecard()` fire 20,000 identical MongoDB queries. | Cache the **last N balls (e.g., 120)** and latest rendered **scorecard snapshot** in **Redis** (keyed by `match:{id}:balls` sorted set + `match:{id}:scorecard`). Only fall back to MongoDB for deeply stale clients (`since` older than cache window). Add jittered exponential backoff on client reconnects (already in `useMatchWebSocket.ts`). |
| **3rd** | **Broadcast Payload Size & Network Egress** | Broadcasting the full `scorecard` object on every ball (~4–8 KB × 100,000 = **400–800 MB per delivery!**). | Send compact **delta ball events** (~250 bytes each) over WS and let clients update locally or fetch full scorecard from a CDN-cached HTTP endpoint (`Cache-Control: s-maxage=1`). That cuts egress by **~20–30×**. |
| **4th** | **Unbounded Fan Chat & Rate Limiter State** | In-memory `SlidingWindowRateLimiter` drifts across multiple replicas; 100k fans sending messages into one global chat room floods every socket. | Move rate limiting to **Redis atomic Lua / sorted-set counter**, shard fan chat into **rooms** (e.g., 500–2,000 fans per room), and batch/throttle chat broadcasts (`100ms` window). |
| **5th** | **LLM API Quotas & Latency** | Calling Groq/Gemini per fan question (`ask`) or per chat message hits token/RPM limits immediately. | Cache common AI Q&A intents per `(matchId, seq, normalizedQuestion)`, move chat moderation to a fast local toxicity classifier + async LLM escalation, and keep AI commentary strictly **one generation per ball** (shared across all 100k fans). |

---

## 5. Required Evaluation Contract Verification

All contract routes are implemented and covered by `backend/tests/test_contract_and_load.py`:

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{email, password, name}` → `{ "token", "user" }` (`role: "fan"`)
- `POST /api/auth/login` `{email, password}` → `{ "token", "user" }`
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }` (increasing `seq`)
- `WS /ws?matchId=<id>&since=<seq>` → `"type": "ball"` with top-level integer `"seq"`
- `POST /api/matches/:id/predictions` `{innings, over, bucket}` (`0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{text}` (5/10s → HTTP 429; abuse → HTTP 422)
- `POST /api/matches/:id/ask` `{question}` → `{ "answer": "..." }`
- `POST /api/matches/:id/simulate` (admin only → HTTP 403 for fans)
- Always-live demo match `id = "demo"` (ball every `2.5s`, loops forever, monotonic `seq`)
- Bonus features: **Browser push notifications for wickets**, **PWA offline scorecard**, **Voice "Ask the match"**, **G1 Redis Pub/Sub bridge**, **G2 AI 3-highlight innings summary**
