# Krikbuzz Live

Open [the live demo](http://127.0.0.1:8011/matches/demo) after startup. Guests can watch, ask questions and see the rankings. Create a fan account to predict and chat. The five-over India vs Australia simulation runs at a 2.5 second cadence and loops through both innings. All demo scores are simulated.

## Start on Windows

Install Python 3.11, Node 22 and MongoDB. From the folder containing this README, run in PowerShell

~~~powershell
.\Start-Krikbuzz.ps1
~~~

The first run installs dependencies, builds the UI, and creates a local JWT secret if there is no backend/.env file. The launcher checks for MongoDB on port 27017 and can start an installed Windows MongoDB server using .mongodb-data. It starts one FastAPI worker serving the compiled React app, REST API and WebSockets at the same origin. Use -Rebuild after source or dependency changes. Use -Port 8020 if 8011 is busy. Use one writer per database. The launcher defaults to database krikbuzz_live and allows shell overrides for MONGODB_DB and MONGODB_URI.

## Docker alternative

With Docker Compose and free ports 27017 and 8011, set a long random JWT_SECRET_KEY in the shell or an ignored root .env file. In PowerShell with Python installed

~~~powershell
$env:JWT_SECRET_KEY = python -c "import secrets; print(secrets.token_hex(32))"
docker compose up --build -d
~~~

Save that secret securely for subsequent deployments. The container fails startup if the secret is unset. The app listens on loopback at port 8011. For an internet deployment use a TLS reverse proxy that forwards /ws upgrades and HTTP traffic to this same service. Supply production secrets through your host and restrict database and Redis access to the private network.

## Accounts and AI

Sign up first. Public registrations always receive the fan role. To grant an existing account admin rights, replace the sample address below with your own registered email and run the command on the trusted server. Sign in again afterward.

~~~powershell
Set-Location backend
$env:MONGODB_DB = 'krikbuzz_live'
.\.venv\Scripts\python.exe -m scripts.promote_admin fan@example.com
~~~

For Docker use docker compose exec app python -m scripts.promote_admin fan@example.com. The optional scripts/seed.py creates sample accounts with known passwords for disposable local databases only.

For local Python, add AI_PROVIDER=groq and GROQ_API_KEY to backend/.env or set AI_PROVIDER=gemini and GEMINI_API_KEY. Set GROQ_MODEL or GEMINI_MODEL to a model enabled for that account. For Compose use shell variables or root .env. Restart after editing. Never put private keys in frontend variables. Each simulated ball can trigger a provider request, so plan for around 24 requests per minute plus chat, highlights and Q&A. Provider errors trigger a cooldown that respects numeric Retry-After values. Check provider and source fields in responses to see if a request used the local fallback. Model-backed moderation, commentary and question classification require a working provider quota.

## Test and develop

From backend with local MongoDB running

~~~powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe scripts/check_live.py http://127.0.0.1:8011
~~~

The tests use temporary databases. The live script opens 50 sockets and measures four deliveries plus replay. For remote tests synchronize client and server clocks. The latency clock starts at the server event timestamp. A local benchmark does not establish public internet latency.

For hot reload, run python -m uvicorn app.main:app --reload --port 8000 in the backend virtual environment and npm.cmd run dev in frontend. Vite proxies /api and /ws. Stop the other simulator first or use a separate database.

## Browser features

The production build caches the shell and stores the latest public scorecard on the device. Visit a match online first. Voice input depends on browser speech recognition. Wicket alerts use notification permission and require the live page to remain connected. Background Web Push after closing the page is not included. Use HTTPS or localhost for browser permissions.

See [the walkthrough](ARCHITECTURE.md) for replay, AI guardrails and scaling limits. DEVELOPMENT_PROGRESS.md is the historical build log.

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
