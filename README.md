<div align="center">

# 🏏 Krikbuzz Live (CricketLive)

**A Real-Time Cricket Match Centre with Sequence-Safe WebSockets, Over Predictions, Moderated Fan Chat & Grounded AI**

[![Live Frontend](https://img.shields.io/badge/Frontend-Vercel%20Live-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://kric-buzz-live-im59.vercel.app)
[![Live Backend](https://img.shields.io/badge/Backend-Render%20Live-46E3B7?style=for-the-badge&logo=render&logoColor=0A1628)](https://kricbuzz-live-2.onrender.com/api/health)
[![API Docs](https://img.shields.io/badge/Swagger-API%20Docs-009270?style=for-the-badge&logo=fastapi&logoColor=white)](https://kricbuzz-live-2.onrender.com/docs)
[![GitHub Repo](https://img.shields.io/badge/GitHub-Source%20Code-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/riteshsolke2004/KricBuzz-Live)

<br />

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![MUI](https://img.shields.io/badge/Material%20UI-v6-007FFF?style=flat-square&logo=mui&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.11-009688?style=flat-square&logo=fastapi&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas%20%2F%208.x-47A248?style=flat-square&logo=mongodb&logoColor=white)
![WebSockets](https://img.shields.io/badge/WebSockets-Native%20Replay-FF6B35?style=flat-square)
![Redis](https://img.shields.io/badge/Redis-Optional%20Pub%2FSub-DC382D?style=flat-square&logo=redis&logoColor=white)
![AI](https://img.shields.io/badge/AI-Groq%20%7C%20Gemini-8A2BE2?style=flat-square)

</div>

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

- **⚡ Sub-Second Real-Time Scoreboard (Native WebSockets)**
  - Every delivery persisted in MongoDB with a strictly increasing integer `seq` before fan-out.
  - Race-free reconnect replay (`WS /ws?matchId=<id>&since=<seq>`) delivers every missed ball in order with **zero gaps and zero duplicates**.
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

| Role | Username | Email | Password |
| :---: | :--- | :--- | :--- |
| **ADMIN** | `admin` | `admin@cricketlive.com` | `Admin@Cricket2026` |
| **FAN** | `cricket_guru` | `rohit.fan@cricketlive.com` | `Fan@12345` |
| **FAN** | `spin_wizard` | `priya.fan@cricketlive.com` | `Fan@12345` |
| **FAN** | `yorker_king` | `dev.fan@cricketlive.com` | `Fan@12345` |

> ⚠️ Change `SEED_ADMIN_PASSWORD` / `JWT_SECRET_KEY` and remove or rotate seed passwords before exposing any production deployment.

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

Check live status at `GET /health` (`"redisPubSub": true`, `"redisRateLimiter": true`).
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
- **Database:** [MongoDB Atlas](https://www.mongodb.com/atlas) (M0 cluster with `0.0.0.0/0` Network Access).
- **Optional Scaling:** Add an [Upstash](https://upstash.com) Redis URL in `REDIS_URL` to fan out WebSockets across multiple API replicas.

---


