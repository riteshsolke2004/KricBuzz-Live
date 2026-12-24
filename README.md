# CricketLive – Real-Time Cricket Match Centre

A full-stack, real-time cricket web application inspired by Cricbuzz, built with **React + Vite + TypeScript + Material UI**, **FastAPI**, **MongoDB**, **standard WebSockets** (with strictly ordered sequence replay & reconnect race handling), and **AI assistance** (Gemini / Groq with safe data-grounded fallbacks).

> **Simulated Data Notice:** All match data is generated via an admin-controlled ball simulator persisted in MongoDB. It is explicitly labeled as simulated throughout the UI and API.

---

## Features Implemented

- **Authentication & Authorization**: Register, login, logout, bcrypt password hashing, JWT tokens, protected user & admin routes, role-based authorization (`USER` / `ADMIN`).
- **Home & Match Lists**: Live, Upcoming, and Completed match sections with reusable broadcast match cards, search, and format filters (`T10`, `T20`, `ODI`, `TEST`).
- **Live Match Centre**:
  - Real-time scoreboard (runs, wickets, overs, CRR, RRR, target, innings, status)
  - Full batting & bowling scorecards, extras breakdown, and fall of wickets
  - Last 6 legal delivery visual ball pills (`0`, `1`, `2`, `4`, `6`, `W`, `WD`, `NB`, `B`, `LB`)
  - Ball-by-ball commentary stream with async AI commentary
  - Over Analytics (Recharts Manhattan bar chart & cumulative Worm line chart)
- **Admin Dashboard & Ball Simulator**:
  - Create & manage matches with full squads
  - Start, pause, end innings, and complete matches
  - Update striker, non-striker, and bowler
  - Accurate cricket scoring rules: wides/no-balls (illegal), byes/leg-byes (legal, not charged to bowler), wickets (run-out not credited to bowler), strike rotation on odd runs & over completion, maidens, idempotency protection
- **Standard WebSocket Real-Time Engine** (`/ws?matchId=<id>&since=<seq>`):
  - Strictly increasing per-match `sequenceNumber` persisted in MongoDB before broadcast
  - Race-free per-match `asyncio.Lock` replay buffer eliminating gaps & duplicates during reconnect
  - Exponential backoff reconnect & client-side deduplication
  - Live WebSocket connection status & sequence badge in the UI
- **Over Prediction System & Leaderboard**:
  - Predict upcoming over runs before it begins (`0–5`, `6–10`, `11+`)
  - Automatic locking when the over starts
  - Automatic exactly-once scoring when the over completes (Exact `+10`, Adjacent `+3`, Non-adjacent `0`)
  - Overall & Match-specific Leaderboard with top-3 podium cards and tie-aware ranking
- **Real-Time Fan Chat**:
  - MongoDB-persisted & WebSocket-broadcast match chat
  - Sliding-window rate limiting (**max 5 messages per user per 10 seconds**)
  - AI + local policy moderation rejecting abusive/spam messages with **HTTP 422**
- **AI Cricket Assistant & Async Commentary**:
  - Grounded match Q&A (`/api/ai/ask`) backed strictly by stored MongoDB state (Gemini / Groq + deterministic local fallback)
  - Asynchronous non-blocking ball commentary (`asyncio.create_task`) with rich template fallback

---

## Project Structure

```
d:\KrickBuzz\
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers (auth, matches, simulator, predictions, chat, ai)
│   │   ├── core/           # Config, JWT/bcrypt security, exceptions
│   │   ├── database/       # Motor MongoDB client & unique/partial indexes
│   │   ├── schemas/        # Pydantic v2 request/response schemas
│   │   ├── services/       # Pure cricket scoring engine, match service, AI service, rate limiter
│   │   ├── websocket/      # Race-free per-match WebSocket hub & replay manager
│   │   └── main.py         # App entry point, CORS, /health, /ws
│   ├── scripts/seed.py     # Idempotent seed script (admin, fans, live/upcoming/completed matches)
│   ├── tests/              # Unit & full MongoDB integration tests
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/     # MatchCard, BallIndicator, FanChatPanel, OverPredictionPanel, AskAIPanel, etc.
│   │   ├── context/        # AuthContext, NotificationContext
│   │   ├── hooks/          # useMatchWebSocket (replay & dedup)
│   │   ├── layouts/        # MainLayout (responsive MUI navbar + drawer)
│   │   ├── pages/          # Home, MatchesList, MatchCentre, Leaderboard, Assistant, Auth, Admin
│   │   ├── services/       # Axios client + error helpers
│   │   ├── theme/          # Material UI broadcast theme
│   │   ├── types/          # TypeScript domain types
│   │   └── utils/          # Formatters & ball pill color helpers
│   └── package.json
├── docker-compose.yml      # Optional MongoDB & Redis services
└── DEVELOPMENT_PROGRESS.md
```

---

## Quick Start (Local Windows Setup)

### 1. Start MongoDB
You can use **either** the locally installed MongoDB Server 8.2 or Docker:

**Option A – Local MongoDB binary:**
```powershell
mkdir d:\KrickBuzz\.mongodb-data -Force
"C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe" --dbpath d:\KrickBuzz\.mongodb-data --port 27017 --bind_ip 127.0.0.1
```

**Option B – Docker Compose:**
```powershell
docker compose up -d mongodb
```

### 2. Backend Setup (FastAPI)
```powershell
cd d:\KrickBuzz\backend
copy .env.example .env   # (already created for local dev)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Seed sample admin, fan users, and 3 simulated matches
.\.venv\Scripts\python.exe scripts\seed.py

# Start FastAPI server (Swagger UI at http://127.0.0.1:8000/docs)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup (React + Vite + MUI)
```powershell
cd d:\KrickBuzz\frontend
npm.cmd install --legacy-peer-deps
npm.cmd run dev
```
Open **http://localhost:5173** in your browser.

---

## Default Seed Accounts

| Role | Email | Password |
|---|---|---|
| **ADMIN** | `admin@cricketlive.com` | `Admin@Cricket2026` |
| USER | `rohit.fan@cricketlive.com` | `Fan@12345` |
| USER | `priya.fan@cricketlive.com` | `Fan@12345` |
| USER | `dev.fan@cricketlive.com` | `Fan@12345` |

> Change `JWT_SECRET_KEY` and `SEED_ADMIN_PASSWORD` in `backend/.env` before deploying to any shared environment.

---

## AI & CricketData.org Configuration (Optional)

In `backend/.env`:
```env
# AI (Groq / Gemini)
AI_PROVIDER=groq
GROQ_API_KEY=your_groq_key_here

# Real-Time Cricket Data Feed (CricketData.org / CricAPI free tier: 100 hits/day)
DATA_SOURCE=hybrid
CRICKETDATA_API_KEY=your_cricketdata_key_here
CRICKETDATA_BASE_URL=https://api.cricapi.com/v1
CRICKETDATA_SYNC_ENABLED=false         # Keep false on free tier; use Admin "Sync Now"
CRICKETDATA_SYNC_INTERVAL_SECONDS=600
CRICKETDATA_DAILY_BUDGET=90            # Leaves 10-hit safety buffer below 100/day
```
Use the **Admin Dashboard → Live Data Feed (CricketData.org)** tab to check your daily quota usage, click **Sync Current Matches (1 hit)**, and click **Sync Scorecard (1 hit)** on individual real matches.
If no external AI key is configured, CricketLive remains fully operational using its **data-grounded QA fallback**, **commentary templates**, and **strict local chat moderation policy**.

---

## Running Tests

```powershell
# With MongoDB running on 127.0.0.1:27017
cd d:\KrickBuzz\backend
.\.venv\Scripts\python.exe -m pytest -v
```
Tests cover:
1. Legal-ball counting (wides, no-balls, byes, leg-byes)
2. Wicket & run-out bowler-credit rules
3. Invalid wicket validation on wides/no-balls
4. Over completion, maiden detection & strike rotation
5. Scoreboard CRR/RRR/strike-rate calculations
6. Prediction bucket scoring (`+10` / `+3` / `0`)
7. Auth registration, login, duplicate email (`409`), admin endpoint guard (`403`)
8. Simulator persistence, idempotency, prediction locking (`409`) & duplicate-scoring guard
9. Leaderboard ranking
10. WebSocket reconnect replay (`since=3` -> exact sequence `[4, 5, 6, 7]` + live ball `8`)
11. Chat moderation rejection (`422`) & rate limiting (`429`)
12. AI grounded fallback & commentary template fallback

---

## Key API Endpoints (including Evaluation Contract)

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` (`{email, password, name}` → `{token, user}`) | `POST /api/auth/register` | `POST /api/auth/login` (`{token, user}`) | `GET /api/auth/me`
- `GET /api/matches` | `/live` | `/upcoming` | `/completed` | `/{matchId}` (always-live looping demo match: `demo`)
- `POST /api/matches` (admin) | `PUT /api/matches/{matchId}` (admin) | `DELETE /api/matches/{matchId}` (admin)
- `GET /api/matches/{matchId}/scorecard` | `/balls?since=<seq>` (`{"balls": [...]}`) | `/commentary` | `/innings-summary`
- `POST /api/matches/{matchId}/simulate` (admin only) | `POST /api/admin/matches/{matchId}/start` | `/pause` | `/players` | `/simulate` | `/end-innings` | `/complete`
- `POST /api/matches/{matchId}/predictions` (`{innings, over, bucket}`) | `POST /api/predictions` | `GET /api/predictions/me` | `GET /api/matches/{matchId}/predictions`
- `GET /api/matches/{matchId}/leaderboard` | `GET /api/leaderboard` (`?matchId=...` optional)
- `GET /api/matches/{matchId}/chat` | `POST /api/matches/{matchId}/chat` (`{text}` or `{message}`; 5/10s → HTTP 429; abuse → HTTP 422)
- `POST /api/matches/{matchId}/ask` (`{question}` → `{answer}`) | `GET /api/ai/status` | `POST /api/ai/ask` | `POST /api/ai/moderate`
- `WS /ws?matchId={matchId}&since={lastSequenceNumber}` (every ball JSON includes `"type": "ball"` and integer `"seq"`)
- `WS /ws/news` (real-time cricket-only news push feed)
- Architecture & walkthrough guide: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Interactive OpenAPI / Swagger Docs: **http://127.0.0.1:8000/docs**
