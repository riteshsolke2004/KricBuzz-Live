# CricketLive – Development Progress

## Status Overview
- **Project**: CricketLive – Real-Time Cricket Match Centre
- **Workspace**: `d:\KrickBuzz`
- **Database**: MongoDB (local MongoDB Server 8.2 verified; Docker Compose also provided)
- **Last Updated**: 2026-12-23

## Completed Phases
- [x] Phase 1: Project Setup (backend venv, Vite+React+TS+MUI, MongoDB config, global theme, `.env.example`, `docker-compose.yml`)
- [x] Phase 2: Authentication & Authorization (JWT, bcrypt, register/login/me, protected routes, USER/ADMIN roles)
- [x] Phase 3: Match Management & Match Centre (REST APIs, MatchCard, Home, Live/Upcoming/Completed, MatchCentrePage)
- [x] Phase 4: Cricket Scoring Engine & Ball Simulator (pure deterministic replay engine, legal balls, extras, wickets, strike swap, maidens, idempotency)
- [x] Phase 5: WebSocket Real-Time Engine (per-match lock, replay buffer, sequence ordering, dedup, reconnect backoff, connection status badge)
- [x] Phase 6: Over Prediction System & Leaderboard (0–5 / 6–10 / 11+, auto-locking, atomic exactly-once scoring, top-3 podium, tie-aware ranks)
- [x] Phase 7: Real-Time Fan Chat (WebSocket broadcast, 5 msg/10s sliding-window rate limiter, moderation with HTTP 422 rejection)
- [x] Phase 8: AI Cricket Assistant & Async AI Ball Commentary (Gemini/Groq + grounded local QA engine + non-blocking async commentary task + template fallback)
- [x] Phase 9: Admin Dashboard (match creation with squads, lifecycle controls, ball simulator, live preview)
- [x] Phase 10: Tests, Seed Script, Frontend Production Build & README
- [x] Phase 11: CricketData.org (CricAPI) Free-Tier Hybrid Adapter (quota guard, `api_usage` collection, partial unique external IDs, manual Admin sync panel, real team logo & `LIVE_API` badges)
- [x] Phase 12: Broadcast UI/UX Redesign (horizontal LiveScoreTicker strip, stadium-grid hero cards, upgraded MatchCard with accent ribbons & tabular scores, HomePage portal with filters & Top Predictors sidebar, MatchCentre live on-field striker/bowler stat cards & End-of-Over summary banners, Olympic-style tiered Leaderboard podium)
- [x] Phase 13: Full Cricbuzz Feature Parity (Toss winner/decision display & Admin controls, side-by-side Batters `*`/Bowler stats panel, Declare Wicket dialog with all dismissal types + fielder + run-out non-striker, Squads/Playing XI tab with CricAPI `match_squad` sync, Info tab with upcoming countdown, Overs breakdown tab, smart default tab per match status)
- [x] Phase 14: Cinematic Landing Page & Navigation Polish (full-width hero carousel with 3 custom photorealistic cricket images, Open Match Centre CTA, auth-aware Login/Sign Up navbar & hero buttons, footer & ticker scoped properly, CricketData `match_info` + real `hitsUsed` quota tracking)
- [x] Phase 15: Real-Time Sports News Section & Brief Reader (live ESPNcricinfo + BBC Sport Cricket/Football/Tennis/Top Stories RSS feeds cached in MongoDB, `NewsPage`, `NewsBriefDialog` with cached Groq AI brief summaries & key takeaways, HomePage Latest News widget; upgraded Groq model to `openai/gpt-oss-20b` with reasoning headroom)

## Issues Found & Fixed During QA
1. `email-validator` rejected `.local` seed email addresses -> migrated all default emails to `.com`.
2. MongoDB compound `unique + sparse` index collided on missing `idempotencyKey` (`null`) -> fixed with `partialFilterExpression: {"idempotencyKey": {"$type": "string"}}`.
3. Vite `ImportMeta.env` TypeScript typing missing -> added `frontend/src/vite-env.d.ts`.
4. `ClientConnection` dataclass was unhashable in `MatchHub.clients` set -> fixed with `@dataclass(eq=False)`.

## Verification Results
- Backend tests (`pytest -v` against real MongoDB 8.2): **9/9 passed**.
- Frontend production build (`tsc && vite build`): **0 errors**.
- Seed script (`backend/scripts/seed.py`): executed cleanly.

## Known Notes / Environment Decisions
- Windows PowerShell blocks `npm.ps1`; use `npm.cmd`.
- Standalone `bson` package exists in global Python; isolated `backend/.venv` is used.
- Default `.env` leaves AI API keys blank so the app runs cleanly out of the box with deterministic grounded fallback QA, commentary templates, and strict local moderation.
- All match data is explicitly simulated and labeled as simulated throughout the app.
