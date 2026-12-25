import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Query, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import ai, auth, chat, live_feed, matches, news, predictions, simulator
from app.api.chat import chat_rate_limiter
from app.core.config import get_settings
from app.core.security import decode_access_token
from app.database.mongodb import get_database, mongo
from app.services.demo_simulator import ensure_demo_match, run_demo_simulator_loop
from app.services.live_sync_service import mark_live_feed_viewed, run_live_sync_loop
from app.services.news_service import run_news_sync_loop
from app.services.match_service import (
    build_and_sync_scorecard,
    get_match_balls,
    serialize_ball,
)
from app.websocket.manager import ws_manager
from app.websocket.news_hub import news_ws_hub

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("cricketlive")
logging.getLogger("httpx").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    s = get_settings()
    if s.app_env.lower() == "production" and (len(s.jwt_secret_key) < 32 or s.jwt_secret_key.startswith(("dev-", "change-", "replace-"))):
        raise RuntimeError("Set a unique JWT_SECRET_KEY of at least 32 characters.")
    await mongo.connect()
    await ws_manager.attach_redis_bridge(s.redis_url)
    await chat_rate_limiter.attach_redis(s.redis_url)
    sync_task: Optional[asyncio.Task] = None
    demo_task: Optional[asyncio.Task] = None
    if s.cricketdata_sync_enabled and s.has_cricketdata and s.data_source in ("live", "hybrid"):
        sync_task = asyncio.create_task(run_live_sync_loop(mongo.get_db()))
    if s.demo_simulator_enabled:
        await ensure_demo_match(mongo.get_db())
        demo_task = asyncio.create_task(run_demo_simulator_loop(mongo.get_db()))
    news_task = asyncio.create_task(run_news_sync_loop(mongo.get_db()))
    try:
        yield
    finally:
        for task in (news_task, demo_task, sync_task):
            if task is not None:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
        await chat_rate_limiter.detach_redis()
        await ws_manager.detach_redis_bridge()
        await mongo.close()


settings = get_settings()

app = FastAPI(
    title="CricketLive API",
    description=(
        "Real-Time Cricket Match Centre backend with FastAPI, MongoDB, standard WebSockets "
        "with replay, accurate cricket scoring engine, predictions, fan chat, and AI assistance. "
        "All match data is explicitly simulated via the admin-controlled ball simulator."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled server error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred."},
    )


# Register REST routers
app.include_router(auth.router)
app.include_router(matches.router)
app.include_router(simulator.router)
app.include_router(simulator.contract_router)
app.include_router(live_feed.router)
app.include_router(predictions.router)
app.include_router(chat.router)
app.include_router(ai.router)
app.include_router(news.router)


@app.get("/api/health", tags=["Health"])
async def contract_health():
    await get_database().command("ping")
    return {"status": "ok"}


@app.get("/health", tags=["Health"])
async def health_check():
    db_ok = False
    try:
        db = get_database()
        await db.command("ping")
        db_ok = True
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "disconnected",
        "wsConnections": await ws_manager.active_connections_count(),
        "redisPubSub": ws_manager.redis_enabled,
        "redisRateLimiter": chat_rate_limiter.redis_enabled,
        "dataSource": "simulated",
    }


@app.websocket("/ws/news")
async def news_websocket(websocket: WebSocket):
    """Real-time cricket news push stream — notifies connected clients whenever new stories arrive."""
    await news_ws_hub.connect(websocket)
    try:
        await websocket.send_json({"type": "connected", "channel": "cricket_news"})
        while True:
            msg = await websocket.receive_json()
            if (msg or {}).get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except Exception:
        pass
    finally:
        await news_ws_hub.disconnect(websocket)


@app.websocket("/ws")
async def match_websocket(
    websocket: WebSocket,
    matchId: str = Query(...),
    since: int = Query(default=0, ge=0),
    token: Optional[str] = Query(default=None),
):
    user_id: Optional[str] = None
    username: Optional[str] = None
    if token:
        try:
            payload = decode_access_token(token)
            user_id = payload.get("sub")
            username = payload.get("username")
        except Exception:
            # Allow read-only public viewing if token is invalid/expired
            user_id = None
            username = None

    db = get_database()
    mark_live_feed_viewed()

    async def load_missed_events(m_id: str, since_seq: int):
        missed = await get_match_balls(db, m_id, since_seq=since_seq)
        if not missed:
            return []
        # Attach latest scorecard on the final replayed ball (and full serialized ball on every frame)
        latest_scorecard = await build_and_sync_scorecard(db, m_id)
        events = []
        last_idx = len(missed) - 1
        for idx, b in enumerate(missed):
            seq_val = int(b["sequenceNumber"])
            events.append({
                "type": "ball",
                "matchId": m_id,
                "seq": seq_val,
                "sequenceNumber": seq_val,
                "replayed": True,
                "data": {
                    "ball": serialize_ball(b),
                    "scorecard": latest_scorecard if idx == last_idx else None,
                    "overCompleted": False,
                },
                "timestamp": serialize_ball(b)["timestamp"],
            })
        return events

    async def load_snapshot(m_id: str):
        return await db.matches.find_one({"_id": m_id}, {"lastSequenceNumber": 1})

    await ws_manager.handle_connection(
        websocket=websocket,
        match_id=matchId,
        since=since,
        load_missed_events=load_missed_events,
        latest_snapshot_loader=load_snapshot,
        user_id=user_id,
        username=username,
    )
# Serve the production SPA and its versioned assets from the API origin.
from pathlib import Path
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (dist / "index.html").is_file():
    app.mount("/assets", StaticFiles(directory=dist / "assets"))
    app.mount("/images", StaticFiles(directory=dist / "images"))

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse({"detail": "Unknown endpoint"}, status_code=404)
        if path in {"favicon.svg", "manifest.webmanifest", "sw.js"}:
            return FileResponse(dist / path)
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
else:
    @app.api_route("/", methods=["GET", "HEAD"], tags=["Health"])
    async def root_status():
        return {"status": "ok", "service": "CricketLive API", "health": "/api/health"}
