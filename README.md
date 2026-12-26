<div align="center">

# 🏏 Krikbuzz Live (CricketLive)

**A Real-Time Cricket Match Centre with Sequence-Safe WebSockets, Over Predictions, Moderated Fan Chat & Grounded AI**


</div>

---

## 🏏 Project Overview

**Krikbuzz Live** is a full-stack, real-time cricket engagement platform that combines a broadcast-style match centre, interactive over predictions, moderated fan conversations, and a match-aware AI assistant in a single application.

Unlike a conventional score viewer, the platform treats live cricket as an event-driven system. Deliveries are persisted and sequenced before being distributed to connected clients, allowing viewers to recover missed updates after reconnecting. The application also provides an always-running simulated match so its core workflows can be evaluated without relying on an external live fixture.

## 📑 Table of Contents

- [Problem Statement](#-problem-statement)
- [Proposed Solution](#-proposed-solution)
- [Live Links](#-live-links)
- [Key Features](#-key-features)
- [Technology Stack](#-technology-stack)
- [System Architecture](#-system-architecture)
- [Core Engineering Workflows](#-core-engineering-workflows)
- [Project Structure](#-project-structure)
- [Quick Start](#-quick-start-local-development)
- [Environment Variables](#-environment-variables)
- [Redis Integration](#-redis-integration-multi-instance-scaling)
- [API Contract](#-api--evaluation-contract)
- [Testing & Verification](#-testing--verification)
- [Production Deployment](#-production-deployment-stack)
- [Evaluation Walkthrough](#-evaluation-walkthrough)
- [Limitations & Roadmap](#-limitations--roadmap)
- [Security & Responsible Deployment](#-security--responsible-deployment)
- [Author](#-author)

## 🎯 Problem Statement

Building a live cricket platform involves more than displaying a periodically refreshed score. Thousands of viewers may consume the same rapidly changing match state, while network interruptions, concurrent interactions, and unreliable external services introduce consistency and availability challenges.

The objective of this project is to build an interactive cricket match centre that delivers ordered ball-by-ball updates, supports reliable reconnection, enables fair fan predictions, provides safe community interaction, and answers match-related questions using available match data rather than fabricated statistics.

### 🔍 Problems Addressed

| Engineering challenge | Why it matters | Implemented approach |
| --- | --- | --- |
| Delayed score updates | Repeated polling can introduce latency and unnecessary requests. | Native WebSocket event delivery. |
| Missed or duplicate deliveries | Reconnecting viewers may otherwise see inconsistent scores. | Persistent sequence numbers and replay from the last received sequence. |
| Unfair prediction submissions | Fans could submit predictions after an over has started. | Server-side locking and exactly-once scoring design. |
| Abusive messages and spam | Uncontrolled chat reduces the quality of fan interaction. | Policy/AI moderation and sliding-window rate limiting. |
| AI hallucinations | Unsupported statistics can mislead viewers. | Match-data grounding, scope restrictions and fallback responses. |
| External API dependency | Live fixtures and free API quotas may be unavailable. | Continuous simulated demo and optional external live-score integration. |
| Multi-instance communication | Clients connected to different API replicas need shared events. | Optional Redis Pub/Sub and distributed rate limiting. |
| Unauthorized match manipulation | Ordinary fans must not be able to change official application state. | Server-side role-based access control. |

## 💡 Proposed Solution

The solution separates the React presentation layer, FastAPI application services, MongoDB persistence, WebSocket delivery, and optional external integrations. REST endpoints provide initial match state and historical data, while WebSockets deliver incremental updates. Prediction scoring and administration remain server-controlled; AI enrichment runs outside the critical scoring path.

### 👥 User Roles

| Capability | Visitor | Fan | Admin |
| --- | :---: | :---: | :---: |
| View matches, scorecards and leaderboards | Yes | Yes | Yes |
| Ask match-related AI questions | Yes | Yes | Yes |
| Read fan chat | Yes | Yes | Yes |
| Submit predictions and chat messages | No | Yes | Yes |
| Manage and simulate matches | No | No | Yes |

---

## 🌐 Live Links

| Resource | URL | Description |
| :--- | :--- | :--- |
| 🚀 **Web App (Vercel)** | [kric-buzz-live-im59.vercel.app](https://kric-buzz-live-im59.vercel.app) | Landing page, auth, live scores, predictions, chat & AI |
| 🏏 **Always-Live Demo Match** | [/matches/demo](https://kric-buzz-live-im59.vercel.app/matches/demo) | Looping 5-over IND vs AUS simulation (`2.5s`/ball) |
| ⚙️ **Backend API (Render)** | [kricbuzz-live-2.onrender.com](https://kricbuzz-live-2.onrender.com) | FastAPI REST & WebSocket service (`Dockerfile`) |
| 📚 **Interactive API Docs** | [/docs](https://kricbuzz-live-2.onrender.com/docs) | OpenAPI / Swagger UI explorer |
| ❤️ **Health Check** | [/api/health](https://kricbuzz-live-2.onrender.com/api/health) | Returns `{"status": "ok"}` when DB is reachable |
| 🧭 **Architecture Guide** | [ARCHITECTURE.md](./ARCHITECTURE.md) | Replay sync, AI guardrails & 100k-fan scaling notes |

> **Note:** Demo and admin-simulated match scores are clearly labeled as **SIM** (simulated). Live external fixtures fetched via **CricketData.org** are labeled **LIVE API**.

---

## ✨ Key Features

- **⚡ Real-Time Scoreboard (Native WebSockets)**
  - Every delivery persisted in MongoDB with a strictly increasing integer `seq` before fan-out.
  - Sequence-aware reconnect replay (`WS /ws?matchId=<id>&since=<seq>`) delivers every missed ball in order with a design intended to avoid gaps and duplicates.
  - Live `WS LIVE` status indicator with debounced reconnect handling and sequence badge.
- **♾️ Always-Live Looping Demo Match (`id = "demo"`)**
  - 5-over India vs Australia match simulated every `2.5s`, looping across innings and cycles forever while keeping `seq` strictly monotonic.
- **📊 Full Broadcast Match Centre**
  - Toss winner/decision, active batters (`*` striker, `R (B)`, `4s`, `6s`, `SR`), side-by-side bowler spell (`O-M-R-W-EC`), last 6 legal deliveries, end-of-over banners, squads, Recharts Manhattan/Worm analytics, and fall of wickets.
- **🎯 Over Prediction System & Live Leaderboard**
  - Predict upcoming over runs (`0–5`, `6–10`, `11+`) before the over starts.
  - Automatically locked on ball 1, scored exactly once when the over finishes (**`+10`** exact, **`+3`** adjacent, **`0`** otherwise).
  - Overall and match-specific leaderboards with tie-aware rankings and top-3 podium cards.
- **💬 Real-Time Moderated Fan Chat**
  - Stored in MongoDB and broadcast over WebSockets.
  - Sliding-window rate limit (**5 messages / 10s** → `HTTP 429`) + AI/policy abuse moderation (`HTTP 422`).
- **🤖 Grounded AI Assistant & Commentary**
  - **Ask the Match** answers strictly from stored MongoDB match data — refuses out-of-scope stats (weather, ages, career records, odds) instead of hallucinating.
  - **Async AI Commentary** & **3-Highlight Innings Summaries (G2)** run off the critical scoring path.
  - Routine `demo` ball commentary uses instant built-in templates to preserve free LLM quota for **Ask AI**, **moderation**, and **admin matches**.
- **📰 Real-Time Cricket News**
  - Live cricket-only RSS aggregation pushed to connected clients over `/ws/news`, with optional AI Quick Briefs.
- **🛡️ Admin Console & Ball Simulator**
  - Manage matches, set toss/players, simulate any legal/illegal delivery (`Wide`, `No-Ball`, `Bye`, `Leg-Bye`), and declare any wicket type (`BOWLED`, `CAUGHT`, `LBW`, `RUN_OUT`, `STUMPED`, `HIT_WICKET`).
  - Role-based authorization (`fan` / `admin`) enforced strictly on the server.
- **📱 Responsive PWA + Bonus Features**
  - Installable **PWA** with offline scorecard caching (`manifest.webmanifest`, `sw.js`).
  - **Voice "Ask the match"** microphone input (Web Speech API).
  - **Wicket Push Alerts** toggle using the browser `Notification` API.

---

## 🛠️ Technology Stack

<div align="center">

### Built with

<img src="https://skillicons.dev/icons?i=react,ts,vite,materialui,py,fastapi,mongodb,redis,docker,vercel,github&perline=11" alt="React, TypeScript, Vite, Material UI, Python, FastAPI, MongoDB, Redis, Docker, Vercel and GitHub" />

</div>

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | ![React](https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) <br> React 19, TypeScript 5.8 | Component-based, typed user interface |
| Build tooling | ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white) <br> Vite | Development server and production bundling |
| UI | ![Material UI](https://img.shields.io/badge/Material%20UI-007FFF?style=flat-square&logo=mui&logoColor=white) <br> Material UI v6 | Responsive broadcast-style interface |
| Visualization | ![Recharts](https://img.shields.io/badge/Recharts-22B5BF?style=flat-square) <br> Recharts | Manhattan and worm charts |
| Navigation / HTTP | ![React Router](https://img.shields.io/badge/React%20Router-CA4245?style=flat-square&logo=reactrouter&logoColor=white) ![Axios](https://img.shields.io/badge/Axios-5A29E4?style=flat-square&logo=axios&logoColor=white) <br> React Router, Axios | Client routing and REST communication |
| Backend | ![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white) ![Uvicorn](https://img.shields.io/badge/Uvicorn-34495E?style=flat-square) <br> Python 3.11, FastAPI, Uvicorn | Async REST and WebSocket services |
| Validation | ![Pydantic](https://img.shields.io/badge/Pydantic-E92063?style=flat-square&logo=pydantic&logoColor=white) <br> Pydantic v2 | Request and response contracts |
| Persistence | ![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white) ![Motor](https://img.shields.io/badge/Motor-47A248?style=flat-square) <br> MongoDB / Atlas, Motor | Asynchronous document storage |
| Real-time transport | ![WebSockets](https://img.shields.io/badge/WebSockets-FF6B35?style=flat-square) <br> Native WebSockets | Live events and reconnect replay |
| Distributed services | ![Redis](https://img.shields.io/badge/Redis-DC382D?style=flat-square&logo=redis&logoColor=white) <br> Redis (optional) | Cross-instance fan-out and rate limiting |
| Authentication | ![JWT](https://img.shields.io/badge/JWT-000000?style=flat-square&logo=jsonwebtokens&logoColor=white) ![bcrypt](https://img.shields.io/badge/bcrypt-555555?style=flat-square) <br> JWT, bcrypt | Token authentication and password hashing |
| AI | ![Groq](https://img.shields.io/badge/Groq-F55036?style=flat-square) ![Google Gemini](https://img.shields.io/badge/Google%20Gemini-4285F4?style=flat-square&logo=googlegemini&logoColor=white) <br> Groq / Google Gemini | Grounded QA, commentary and moderation |
| External data | CricketData.org, RSS | Optional live fixtures and cricket news |
| Browser capabilities | Service Worker, Web Speech, Notification API | Offline scorecards, voice input and wicket alerts |
| Testing | ![pytest](https://img.shields.io/badge/pytest-0A9EDC?style=flat-square&logo=pytest&logoColor=white) <br> pytest, WebSocket test clients | Unit, integration and contract checks |
| Infrastructure | ![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white) ![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white) ![Render](https://img.shields.io/badge/Render-46E3B7?style=flat-square&logo=render&logoColor=black) <br> Docker, Docker Compose, Vercel, Render | Packaging and deployment |

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    UI["React + Vite + MUI PWA\n(Vercel)"]
    API["FastAPI + Uvicorn\nREST & Native WS (Render)"]
    DB[("MongoDB Atlas\n(users, matches, balls,\npredictions, chats, news)")]
    R[("Redis Pub/Sub\n(Optional: REDIS_URL)")]
    LLM["Groq / Gemini API\n(Grounded QA & Moderation)"]
    CD["CricketData.org API\n(Optional Live Sync)"]

    UI <-->|"HTTPS + WSS /ws"| API
    API <--> DB
    API <-.->|"G1 Multi-Instance Fan-out"| R
    API -.->|"Async + Safe Fallback"| LLM
    API -.->|"Quota-Safe /cricScore"| CD
```

For deep dives on **reconnect replay synchronization**, **AI hallucination prevention**, and **scaling to 100,000 fans**, read **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

---

## ⚙️ Core Engineering Workflows

### 🔄 1. Sequence-safe live scoring and reconnect recovery

```mermaid
sequenceDiagram
    participant A as Admin / Simulator
    participant B as FastAPI
    participant D as MongoDB
    participant F as Fan client
    A->>B: Submit delivery
    B->>D: Persist delivery with increasing seq
    B-->>F: Broadcast ball event
    Note over F: Connection interrupted
    F->>B: Reconnect with last received seq
    B->>D: Retrieve missed deliveries
    D-->>B: Ordered events
    B-->>F: Replay missed events
    B-->>F: Resume live stream
```

The persistent delivery sequence acts as a recovery cursor. A reconnecting client requests events after its last received sequence instead of depending solely on transient broadcasts. The design targets gap-free, duplicate-free recovery; the replay and fan-out tests are the appropriate way to verify this behavior.

### 🎯 2. Over prediction lifecycle

```mermaid
flowchart LR
    A[Prediction open] --> B[Fan selects runs bucket]
    B --> C[First ball locks submissions]
    C --> D[Over completes]
    D --> E[Evaluate prediction]
    E --> F[Update leaderboard]
```

| Prediction result | Points |
| --- | ---: |
| Exact bucket | +10 |
| Adjacent bucket | +3 |
| Other bucket | 0 |

Available buckets are `0-5`, `6-10`, and `11+`. Locking and scoring are handled by the backend rather than trusting the browser.

### 🤖 3. Grounded AI and moderation

The AI assistant uses stored match context to answer supported cricket questions. Requests for unavailable information, such as career statistics or weather, are outside its documented scope. Commentary and innings highlights are generated asynchronously, while routine demo commentary uses templates to conserve provider quota. Chat moderation and rate limiting provide separate controls for abusive content and excessive message frequency.

### 🗃️ 4. Data model overview

| Collection / domain | Responsibility |
| --- | --- |
| Users | Identity, authentication and roles |
| Matches | Fixture metadata and match state |
| Balls | Persisted delivery events and sequence history |
| Predictions | Fan selections and scoring |
| Chats | Stored fan messages |
| News | Cricket news content |

This is a conceptual overview, not a complete database schema. See the backend schemas, database indexes and services for implementation details.

### 📈 5. Scalability and reliability

MongoDB provides persistent event history, while optional Redis distributes live events between API instances. Redis also coordinates chat limits across replicas. The simulator must remain a single writer per database to avoid competing demo updates. The architecture guide discusses scaling toward 100,000 fans; this is a design target, not a verified production capacity claim.

---

## 📁 Project Structure

```text
KricBuzz-Live/
├── backend/
│   ├── app/
│   │   ├── api/            # auth, matches, simulator, predictions, chat, ai, news, live_feed
│   │   ├── core/           # config, JWT & bcrypt security, custom exceptions
│   │   ├── database/       # Motor async client & unique/partial MongoDB indexes
│   │   ├── schemas/        # Pydantic v2 request/response contracts
│   │   ├── services/       # cricket_engine, demo_simulator, ai_service, live_sync_service, news_service
│   │   └── websocket/      # Race-free MatchHub replay manager, news_hub & optional Redis bridge
│   ├── scripts/            # seed.py, promote_admin.py, check_live.py
│   ├── tests/              # Unit, integration, contract & 50-client WS fan-out tests
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/             # favicon.svg, manifest.webmanifest, sw.js, hero images
│   ├── src/
│   │   ├── components/     # MatchCard, AskAIPanel, FanChatPanel, OverPredictionPanel, BrandLogo...
│   │   ├── context/        # AuthContext & NotificationContext
│   │   ├── hooks/          # useMatchWebSocket (strict replay & flicker-free reconnect)
│   │   ├── layouts/        # MainLayout (auth-gated navbar & landing-only footer)
│   │   ├── pages/          # Landing, Home, MatchesList, MatchCentre, News, Leaderboard, Admin...
│   │   ├── services/       # Axios API & WebSocket base URL resolver
│   │   └── theme/          # Material UI broadcast theme
│   ├── vercel.json         # SPA rewrite rules for React Router
│   └── package.json
├── ARCHITECTURE.md         # System design walkthrough
├── Dockerfile              # Multi-stage build (React dist + FastAPI)
├── docker-compose.yml      # Local MongoDB + App stack
└── Start-Krikbuzz.ps1      # One-command Windows launcher
```

---

## 🚀 Quick Start (Local Development)

Clone the repository before choosing a setup option:

```bash
git clone https://github.com/riteshsolke2004/KricBuzz-Live.git
cd KricBuzz-Live
```

### Option 1 — One-Command Windows Launcher
Requires **Python 3.11+**, **Node 22+**, and **MongoDB**.

```powershell
.\Start-Krikbuzz.ps1
```
- Installs dependencies, builds the frontend, generates a local `JWT_SECRET_KEY`, checks MongoDB, and launches a single FastAPI worker at `http://127.0.0.1:8011`.
- Pass `-Rebuild` after code/dependency changes, or `-Port 8020` if `8011` is busy.

### Option 2 — Docker Compose
```powershell
$env:JWT_SECRET_KEY = python -c "import secrets; print(secrets.token_hex(32))"
docker compose up --build -d
```
Opens at `http://127.0.0.1:8011`.

### Option 3 — Hot-Reload Dev Mode (2 Terminals)
**Terminal 1 (Backend):**
```powershell
cd backend
python -m venv .venv                       # first time only
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env                     # add MONGODB_URI & strong JWT_SECRET_KEY
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**Terminal 2 (Frontend):**
```powershell
cd frontend
npm.cmd install --legacy-peer-deps
npm.cmd run dev
```
Open **http://localhost:5173** *(Vite proxies `/api` and `/ws` to port `8000`).*

> **Single-Writer Rule:** Only run **one** backend with `DEMO_SIMULATOR_ENABLED=true` per MongoDB database. If running locally against MongoDB Atlas while Render is active, set `DEMO_SIMULATOR_ENABLED=false` locally.

---

## 🔐 Environment Variables

Copy [backend/.env.example](./backend/.env.example) → `backend/.env` *(never commit `.env` files!)*:

| Variable | Side | Purpose |
| :--- | :--- | :--- |
| `MONGODB_URI` | Backend | MongoDB local or Atlas connection string |
| `MONGODB_DB` | Backend | Database name (e.g. `cricketlive`) |
| `JWT_SECRET_KEY` | Backend | Random 32+ char secret (enforced in production) |
| `CORS_ORIGINS` | Backend | Comma-separated allowed origins (no trailing slashes) |
| `AI_PROVIDER` | Backend | `auto` \| `groq` \| `gemini` |
| `GROQ_API_KEY` / `GEMINI_API_KEY` | Backend | Optional LLM keys (graceful local fallbacks if absent) |
| `CRICKETDATA_API_KEY` | Backend | Optional CricketData.org key for real fixtures |
| `DEMO_SIMULATOR_ENABLED` | Backend | Enable `demo` loop on **one** writer instance only |
| `REDIS_URL` | Backend | Optional Redis Pub/Sub URL for multi-instance WS scaling |
| `VITE_API_BASE_URL` | Frontend | Production API URL (e.g. `https://kricbuzz-live-2.onrender.com`) |
| `VITE_WS_BASE_URL` | Frontend | Production WS URL (e.g. `wss://kricbuzz-live-2.onrender.com`) |

### Seed Demo Accounts (`scripts/seed.py`)
Run `.\.venv\Scripts\python.exe scripts\seed.py` (from `backend/`) to populate these demo accounts for local testing:

The seed script creates local admin and fan accounts. Consult `backend/scripts/seed.py` and configure `SEED_ADMIN_PASSWORD` where applicable. Do not publish reusable admin credentials or expose seeded accounts in production.

### Promoting an Admin Account
Public signups always receive the `fan` role. To grant admin access to a registered email:
```powershell
cd backend
.\.venv\Scripts\python.exe -m scripts.promote_admin you@example.com
```
*(In Docker: `docker compose exec app python -m scripts.promote_admin you@example.com`.)*

---

## ⚡ Redis Integration (Multi-Instance Scaling)

Redis is wired into **two core layers** and activates automatically whenever `REDIS_URL` is configured:

1. **WebSocket Pub/Sub Bridge ([`redis_bridge.py`](./backend/app/websocket/redis_bridge.py)):**
   - Publishes match events to channel `krikbuzz:match_events` with a per-instance `origin` ID so multiple FastAPI instances fan out every ball to all connected viewers without echoing duplicates back to the sender.
2. **Distributed Chat Rate Limiter ([`rate_limiter.py`](./backend/app/services/rate_limiter.py)):**
   - Uses atomic Redis sorted-set pipelines (`ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`, `PEXPIRE`) so every API replica enforces the same **5 messages / 10s** limit per user.
   - Falls back automatically to the in-memory sliding window if `REDIS_URL` is empty or Redis temporarily drops.

Check Redis status using the documented health endpoint (`GET /health`; confirm the route in Swagger) (`"redisPubSub": true`, `"redisRateLimiter": true`).
- **Docker Compose:** Redis (`redis:7-alpine`) starts automatically with `docker compose up --build -d`.
- **Render / Cloud:** Create a free Redis database on [Upstash](https://upstash.com/) and paste its `rediss://...` connection string into **`REDIS_URL`**.

---

## 📡 API & Evaluation Contract

| Method | Endpoint | Access | Purpose |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/health` | Public | Health check → `{"status": "ok"}` |
| `POST` | `/api/auth/signup` | Public | `{email, password, name}` → `{token, user}` (`fan`) |
| `POST` | `/api/auth/login` | Public | `{email, password}` → `{token, user}` |
| `GET` | `/api/auth/me` | Auth | Current authenticated user profile |
| `GET` | `/api/matches` | Public | List matches (`/live`, `/upcoming`, `/completed`, `/{id}`) |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Replay deliveries after `seq` → `{"balls": [...]}` |
| `GET` | `/api/matches/:id/scorecard` | Public | Full batting, bowling, extras & FoW scorecard |
| `GET` | `/api/matches/:id/commentary` | Public | Ball-by-ball commentary stream |
| `GET` | `/api/matches/:id/innings-summary` | Public | G2 AI 3-highlight innings summaries |
| `POST` | `/api/matches/:id/simulate` | **Admin** | Persist delivery & broadcast (`403` for fans) |
| `POST` | `/api/matches/:id/predictions` | Auth | `{innings, over, bucket}` (`0-5` \| `6-10` \| `11+`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Match-specific rankings (`GET /api/leaderboard` overall) |
| `GET`/`POST` | `/api/matches/:id/chat` | Public / Auth | `{text}` — rate limit `5/10s` (`429`), moderation (`422`) |
| `POST` | `/api/matches/:id/ask` | Public | `{question}` → grounded `{"answer": "..."}` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Live ball events (`"type": "ball"`, integer `"seq"`) & replay |
| `WS` | `/ws/news` | Public | Real-time cricket-only news push notifications |

---

## 🧪 Testing & Verification

```powershell
# Run full unit, integration, contract & 50-client WS fan-out tests (requires MongoDB)
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Live 50-socket replay & latency check against a running server
.\.venv\Scripts\python.exe scripts/check_live.py http://127.0.0.1:8011

# Type-check and build the production frontend bundle
cd ..\frontend
npm.cmd run build
```

---

## ☁️ Production Deployment Stack

- **Frontend:** [Vercel](https://vercel.com) — Root Directory `frontend`, Install `npm install --legacy-peer-deps`, Build `npm run build`, Output `dist`, SPA rewrites in [`frontend/vercel.json`](./frontend/vercel.json).
- **Backend:** [Render](https://render.com) — Root [`Dockerfile`](./Dockerfile) (auto-binds `0.0.0.0:${PORT:-8000}`), Health Check `/api/health`.
- **Database:** [MongoDB Atlas](https://www.mongodb.com/atlas) (configure database network access and least-privilege credentials for your deployment).
- **Optional Scaling:** Add an [Upstash](https://upstash.com) Redis URL in `REDIS_URL` to fan out WebSockets across multiple API replicas.

---



## 🔎 Evaluation Walkthrough

Use the following scenarios to demonstrate the application to a reviewer. These are verification steps, not a claim that the tests have already passed.

| Scenario | Expected behavior |
| --- | --- |
| Open the always-live demo in two browser tabs | Both clients receive live score updates. |
| Disconnect one tab and reconnect | Missed deliveries are replayed in sequence. |
| Submit a prediction before an over | The prediction is accepted and later scored. |
| Attempt a prediction after the over starts | The server rejects the late submission. |
| Exceed the chat rate limit | The API returns HTTP 429. |
| Submit content rejected by moderation | The API returns HTTP 422. |
| Ask AI for a supported match statistic | The response uses stored match context. |
| Ask AI for unavailable career statistics | The assistant avoids inventing information. |
| Call the simulator as a fan | The API returns HTTP 403. |
| Inspect demo and external fixture labels | Simulated and external data are clearly distinguished. |

## 🗺️ Limitations & Roadmap

### 📡 Final Submission Note: Free-Tier vs Paid Live Cricket API

All real-time match features — **ball-by-ball live commentary, full team squads, over-by-over breakdowns, live scorecards, and AI-enriched delivery commentary** — are **fully implemented and working** in this project.

Because this deployment uses the **free tier of CricketData.org (CricAPI)** (`100 hits/day`, where `/match_squad` and `/match_scorecard` consume ~10 hits per call and real-time ball-by-ball `/match_bbb` requires a paid plan and frequently lags behind live broadcast):

| Match Type | What works right now |
| --- | --- |
| **Always-live `demo` & Admin-created / Simulated Matches** | **Full real-time experience:** ball-by-ball updates every 3s, AI/template commentary, full squads, over-by-over breakdown, Manhattan/Worm analytics, over predictions, leaderboard, fan chat, and grounded Ask AI |
| **Real-World Fixtures (CricketData.org Free Tier)** | Syncs live/upcoming/completed fixture lists, summary scores, toss, and results within the 100 hits/day free quota (optional Admin sync for scorecard/squads when published by the API) |
| **Real-World Fixtures (with a Paid API Plan)** | Full real-time ball-by-ball commentary, live squads, over-by-over details, and instant scorecards work via the existing provider adapter (`backend/app/services/providers/cricketdata.py` and `live_sync_service.py`) by upgrading to a paid CricketData.org tier or plugging in a paid live ball-by-ball API (e.g., Sportmonks, EntitySport, or RapidAPI Cricbuzz Pro) |

### ⚠️ Current constraints

- The continuous demo is simulated cricket, not an actual live sporting event.
- External fixture freshness depends on CricketData.org availability and quota.
- AI functionality depends on available provider capacity; fallback behavior may be less expressive.
- Multi-instance deployments require Redis configuration and careful simulator ownership.
- The 50-client test suite is a starting point for load verification, not evidence of 100,000 concurrent viewers.

### 🚀 Potential future enhancements

- [ ] Measure reconnect correctness and p95/p99 latency under larger concurrent workloads.
- [ ] Add centralized observability, alerting and production service-level objectives.
- [ ] Expand automated browser-level and failure-recovery tests.
- [ ] Introduce stronger distributed simulator ownership and failover controls.
- [ ] Extend historical match analytics and personalized fan experiences.

## 🛡️ Security & Responsible Deployment

Keep API keys, database credentials and JWT secrets in environment variables. Restrict production CORS origins and database network access, rotate development credentials, and retain server-side authorization checks for privileged operations. AI answers should remain bounded by available match context, and simulated fixtures should always be clearly identified.

## 👨‍💻 Author

**Ritesh Solke** — Full-Stack Developer

[![GitHub](https://img.shields.io/badge/GitHub-riteshsolke2004-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/riteshsolke2004)
[![Live Project](https://img.shields.io/badge/Live_Project-Krikbuzz_Live-009688?style=for-the-badge&logo=vercel&logoColor=white)](https://kric-buzz-live-im59.vercel.app)

[GitHub Profile](https://github.com/riteshsolke2004) · [Project Repository](https://github.com/riteshsolke2004/KricBuzz-Live) · [Live Application](https://kric-buzz-live-im59.vercel.app)

---

<div align="center">

🏏 **Krikbuzz Live — Real-time cricket, reliable event delivery, and interactive fan engagement.**

⭐ If you find this project useful, consider starring the repository.

</div>
