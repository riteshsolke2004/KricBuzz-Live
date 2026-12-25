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

## How a delivery reaches fans

The simulator and admin delivery endpoint use the same scoring function. One API writer owns the match. An asynchronous lock per match serializes prediction submissions and ball writes. The writer calculates the next sequence from the highest stored ball and the cached match counter. MongoDB enforces a unique match and sequence pair. The writer stores the ball before publishing. Wides and no-balls add runs without consuming a legal ball. Scorecard reconstruction reads the current demo cycle. Every new cycle retains the global sequence.

## How reconnect works

A fan who last saw 15 reconnects with /ws?matchId=demo&since=15. The hub registers the socket as replaying before querying MongoDB. A writer task sends missed balls in ascending order. Concurrent broadcasts go into a per-client buffer. Under the hub lock the server drains the buffer, skipping any ball at or below the last queued sequence, sends replay_complete and switches to live. For example, if delivery 17 arrived both in the database query and the buffer, only one copy is sent. The React hook ignores duplicates and reconnects from the last contiguous sequence on a gap. The REST history endpoint supports the same exclusive cursor. The UI adds active=true on initial load to avoid downloading previous demo rounds.

## Predictions and chat

Overs are one-based. The UI suggests the next unstarted over. A delivery locks its over even if the delivery is illegal. MongoDB enforces one entry per user, match, demo cycle, innings and over. Scoring sums total runs including extras. Exact, adjacent and distant picks earn 10, 3 and 0 points. A conditional update prevents repeat scoring. The match leaderboard aggregates scored picks across rounds. The account total is a separate write, so a crash between writes could require reconciliation.

Chat permits five attempts per rolling ten seconds per user on the writer. Local abuse checks run before optional model moderation. A rejected message returns 422. Only approved messages are stored and published. During a provider outage only the local policy applies.

## Why Q&A cannot print model-generated statistics

The provider returns an intent key such as batting_leader. The server resolves that key against stored batting rows and formats the answer. Unrecognized model output is discarded. Local matching handles supported questions during outages and returns an unavailable response for unknown topics. Classification can still misunderstand ambiguous questions. A separate background task asks the model to compose a commentary line using a restricted vocabulary and three placeholders. A validator checks the line before inserting delivery facts. Invalid output uses a deterministic line. Innings highlights use a separate three-item JSON prompt with a local fallback. That free-text summary has weaker guarantees than Q&A.

## What changes at 100,000 viewers

The first likely limits are open sockets, event-loop CPU, queue memory and network egress. A 10 KB scorecard broadcast to 100,000 clients costs roughly 1 GB before compression per ball. Pre-encode once per gateway, send compact deltas, bound queues and disconnect slow readers with replay. Cache recent deliveries and snapshots for reconnect bursts. The current server materializes missed history in memory. Large backlogs should use a paginated cursor and backpressure. Move large prediction settlements to durable workers and batch database writes.

For two gateways, configure the same MongoDB and REDIS_URL on both, and set DEMO_SIMULATOR_ENABLED=false on the second. Route all HTTP writes to the primary. Route WebSockets to either. The Redis bridge discards self-origin events. Redis Pub/Sub is transient and MongoDB provides replay. Use docker compose --profile with-redis up -d redis for local Redis. Set REDIS_URL=redis://127.0.0.1:6379 for host processes or redis://redis:6379 inside Compose. Check /health on both for redisPubSub. The current lock and chat limiter are process-local. Multiple independent writers would need distributed coordination, a shared limiter and a durable outbox.
