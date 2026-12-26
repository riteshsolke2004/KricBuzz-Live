"""
Quota-safe Live Sync Service for CricketData.org (CricAPI).
- Supports manual Admin "Sync Now" (recommended for free 100 hits/day tier).
- Supports optional background polling when CRICKETDATA_SYNC_ENABLED=true.
- Upserts matches idempotently by `externalMatchId` and broadcasts updates over WebSockets.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.core.config import get_settings
from app.services.match_service import get_match_or_404, serialize_match_summary
from app.services.providers.cricketdata import (
    CricketDataError,
    CricketDataProvider,
    _today_usage_id,
    normalize_cricapi_cricscore,
    normalize_cricapi_match,
    normalize_cricapi_scorecard,
)
from app.websocket.manager import ws_manager

logger = logging.getLogger("cricketlive.livesync")

# Track when a user last viewed the Live Matches list / ticker (even without an open WS)
_last_viewer_activity: Optional[datetime] = None
_wake_event: Optional[asyncio.Event] = None


def mark_live_feed_viewed() -> None:
    """Called when clients fetch live matches or open a WS so background sync wakes up immediately."""
    global _last_viewer_activity
    _last_viewer_activity = datetime.now(timezone.utc)
    if _wake_event is not None:
        _wake_event.set()


def _has_recent_viewer(window_seconds: int = 180) -> bool:
    if _last_viewer_activity is None:
        return False
    return (datetime.now(timezone.utc) - _last_viewer_activity).total_seconds() <= window_seconds


async def get_live_feed_status(db: AsyncIOMotorDatabase) -> Dict[str, Any]:
    settings = get_settings()
    usage = await db.api_usage.find_one({"_id": _today_usage_id()}) or {}
    hits_used = int(usage.get("hitsUsed", 0))
    hits_today = usage.get("hitsToday")
    hits_limit = usage.get("hitsLimit", 100)
    live_api_count = await db.matches.count_documents({"dataSource": "LIVE_API"})
    last_sync = usage.get("lastSyncAt")
    return {
        "provider": "CricketData.org (CricAPI)",
        "dataSourceMode": settings.data_source,
        "configured": settings.has_cricketdata,
        "syncEnabled": settings.cricketdata_sync_enabled,
        "syncIntervalSeconds": settings.cricketdata_sync_interval_seconds,
        "dailyBudget": settings.cricketdata_daily_budget,
        "hitsUsed": hits_used,
        "hitsToday": hits_today,
        "hitsLimit": hits_limit,
        "remainingBudget": max(0, settings.cricketdata_daily_budget - hits_used),
        "lastSyncAt": last_sync.isoformat() if isinstance(last_sync, datetime) else last_sync,
        "lastError": usage.get("lastError"),
        "syncedMatchCount": live_api_count,
    }


async def sync_current_matches(
    db: AsyncIOMotorDatabase,
    provider: Optional[CricketDataProvider] = None,
    max_matches: int = 60,
) -> Dict[str, Any]:
    """
    Sync live, upcoming, and recent completed matches in ONE SINGLE API HIT
    using CricketData.org `/cricScore` (returns ~200 matches including today's
    international fixtures like IND vs SL and live domestic games).
    Falls back to `/currentMatches` only if caller mocks it without cricScore.
    """
    prov = provider or CricketDataProvider()
    used_cricscore = True
    try:
        raw_list, info = await prov.fetch_cricscore(db)
    except CricketDataError as exc:
        if "not found" in str(exc).lower() or "404" in str(exc):
            used_cricscore = False
            raw_list, info = await prov.fetch_current_matches(db, offset=0)
        else:
            raise

    now = datetime.now(timezone.utc)

    # Filter out noisy amateur softball leagues and prioritize LIVE -> UPCOMING -> COMPLETED
    def _priority(raw: Dict[str, Any]) -> Tuple[int, int, str]:
        series = (raw.get("series") or raw.get("name") or "").lower()
        is_softball = 1 if "softball" in series else 0
        if used_cricscore:
            ms = (raw.get("ms") or "").lower()
            has_score = bool((raw.get("t1s") or "").strip() or (raw.get("t2s") or "").strip())
            st_low = (raw.get("status") or "").lower()
            if ms == "result" or " won by " in st_low:
                st_rank = 2
            elif ms == "live" or has_score or "opt to " in st_low or "elected to " in st_low:
                st_rank = 0
            else:
                st_rank = 1
        else:
            has_score = bool(raw.get("score"))
            st_rank = 0 if ((raw.get("matchStarted") or has_score) and not raw.get("matchEnded")) else (1 if not raw.get("matchStarted") else 2)
        dt_str = str(raw.get("dateTimeGMT") or "")
        return (is_softball, st_rank, dt_str if st_rank == 1 else "")

    # Always include every match currently marked LIVE in MongoDB so matches that
    # just finished (live -> result) are NEVER dropped past the 60-match slice!
    active_live_docs = await db.matches.find(
        {"dataSource": "LIVE_API", "status": "LIVE"},
        {"externalMatchId": 1},
    ).to_list(length=500)
    active_live_ext_ids = {str(d["externalMatchId"]) for d in active_live_docs if d.get("externalMatchId")}

    sorted_raw = sorted([r for r in raw_list if r.get("id")], key=_priority)
    # Prefer non-softball matches so DB stays clean and relevant like Cricbuzz
    non_softball = [r for r in sorted_raw if "softball" not in (r.get("series") or r.get("name") or "").lower()]
    base_list = non_softball if non_softball else sorted_raw
    selected_raw = list(base_list[:max_matches])
    selected_ids = {str(r["id"]) for r in selected_raw}

    # Append any currently-LIVE DB match that fell outside the top slice (e.g. just became `result`)
    for r in raw_list:
        rid = str(r.get("id") or "")
        if rid and rid in active_live_ext_ids and rid not in selected_ids:
            selected_raw.append(r)
            selected_ids.add(rid)

    upserted = 0
    updated = 0
    synced_summaries: List[Dict[str, Any]] = []

    for raw in selected_raw:
        norm = normalize_cricapi_cricscore(raw) if used_cricscore else normalize_cricapi_match(raw)
        ext_id = norm["externalMatchId"]
        existing = await db.matches.find_one({"externalMatchId": ext_id})

        if existing:
            # Preserve richer venue/toss/squads already fetched via /match_info
            keep_venue = (
                existing.get("venue")
                if existing.get("infoSyncedAt") and existing.get("venue")
                else norm["venue"]
            )
            keep_team_a = {**norm["teamA"], "players": existing["teamA"].get("players") or []}
            keep_team_b = {**norm["teamB"], "players": existing["teamB"].get("players") or []}
            await db.matches.update_one(
                {"_id": existing["_id"]},
                {
                    "$set": {
                        "title": norm["title"],
                        "teamA": keep_team_a,
                        "teamB": keep_team_b,
                        "venue": keep_venue,
                        "matchFormat": norm["matchFormat"],
                        "totalOvers": norm["totalOvers"],
                        "scheduledAt": norm["scheduledAt"],
                        "status": norm["status"],
                        "currentInnings": norm["currentInnings"],
                        "battingTeam": norm["battingTeam"],
                        "bowlingTeam": norm["bowlingTeam"],
                        "tossWinner": norm.get("tossWinner") or existing.get("tossWinner"),
                        "tossDecision": norm.get("tossDecision") or existing.get("tossDecision"),
                        "target": norm["target"],
                        "statusText": norm.get("statusText"),
                        "result": norm["result"],
                        "winner": norm["winner"] or existing.get("winner"),
                        "currentScore": norm["currentScore"],
                        "inningsSummary": norm["inningsSummary"],
                        "lastSyncedAt": now,
                        "updatedAt": now,
                    }
                },
            )
            doc = await db.matches.find_one({"_id": existing["_id"]})
            summary = serialize_match_summary(doc)
            updated += 1
            if norm["status"] == "LIVE" or existing.get("status") == "LIVE":
                await ws_manager.broadcast_match_event(
                    str(existing["_id"]),
                    {
                        "type": "match_status",
                        "matchId": str(existing["_id"]),
                        "sequenceNumber": summary["lastSequenceNumber"],
                        "data": summary,
                    },
                )
        else:
            new_doc = {
                "_id": f"cricapi-{ext_id}",
                **norm,
                "firstInningsBattingTeam": norm["battingTeam"],
                "striker": None,
                "nonStriker": None,
                "currentBowler": None,
                "lastSequenceNumber": 0,
                "lastSyncedAt": now,
                "createdAt": now,
                "updatedAt": now,
            }
            try:
                await db.matches.insert_one(new_doc)
                upserted += 1
                summary = serialize_match_summary(new_doc)
            except DuplicateKeyError:
                doc = await db.matches.find_one({"externalMatchId": ext_id})
                summary = serialize_match_summary(doc)
        synced_summaries.append(summary)

    # If a previously LIVE DB match disappeared from /cricScore completely, mark it COMPLETED
    # only if we got a full healthy response and it's older than 6 hours.
    seen_ext_ids = {str(r.get("id")) for r in raw_list if r.get("id")}
    stale_cutoff = now.timestamp() - (6 * 3600)
    for d in active_live_docs:
        ext = str(d.get("externalMatchId") or "")
        if ext and ext not in seen_ext_ids:
            full_doc = await db.matches.find_one({"_id": d["_id"]}, {"scheduledAt": 1, "lastSyncedAt": 1})
            ref_dt = (full_doc or {}).get("lastSyncedAt") or (full_doc or {}).get("scheduledAt")
            if isinstance(ref_dt, datetime):
                ref_utc = ref_dt if ref_dt.tzinfo else ref_dt.replace(tzinfo=timezone.utc)
                if ref_utc.timestamp() < stale_cutoff:
                    await db.matches.update_one(
                        {"_id": d["_id"]},
                        {"$set": {"status": "COMPLETED", "result": "Match concluded (archived from live feed)", "updatedAt": now}},
                    )

    return {
        "fetchedCount": len(selected_raw),
        "created": upserted,
        "updated": updated,
        "matches": synced_summaries,
        "apiInfo": info,
        "status": await get_live_feed_status(db),
    }


async def sync_match_info(
    db: AsyncIOMotorDatabase,
    match_id: str,
    provider: Optional[CricketDataProvider] = None,
) -> Dict[str, Any]:
    """
    Fetch complete match metadata (`/match_info`, 1 API hit):
    toss winner & choice, match winner, venue, status, hasSquad, fantasyEnabled, bbbEnabled.
    """
    doc = await get_match_or_404(db, match_id)
    ext_id = doc.get("externalMatchId")
    if not ext_id:
        raise CricketDataError("This match is a simulated match and manages info locally.")

    prov = provider or CricketDataProvider()
    raw_info, _info = await prov.fetch_match_info(db, ext_id)
    norm = normalize_cricapi_match(raw_info)
    now = datetime.now(timezone.utc)

    # Preserve existing player squads if already populated
    team_a = {**norm["teamA"], "players": doc["teamA"].get("players") or []}
    team_b = {**norm["teamB"], "players": doc["teamB"].get("players") or []}

    winner = raw_info.get("matchWinner") or norm.get("winner") or doc.get("winner")
    updates: Dict[str, Any] = {
        "title": norm["title"],
        "seriesId": norm.get("seriesId"),
        "teamA": team_a,
        "teamB": team_b,
        "venue": norm["venue"],
        "matchFormat": norm["matchFormat"],
        "totalOvers": norm["totalOvers"],
        "scheduledAt": norm["scheduledAt"],
        "status": norm["status"],
        "currentInnings": norm["currentInnings"],
        "battingTeam": norm["battingTeam"],
        "bowlingTeam": norm["bowlingTeam"],
        "tossWinner": norm.get("tossWinner") or doc.get("tossWinner"),
        "tossDecision": norm.get("tossDecision") or doc.get("tossDecision"),
        "hasSquad": norm.get("hasSquad"),
        "fantasyEnabled": norm.get("fantasyEnabled"),
        "bbbEnabled": norm.get("bbbEnabled"),
        "target": norm["target"],
        "result": norm.get("result") or doc.get("result"),
        "winner": winner,
        "currentScore": norm["currentScore"],
        "inningsSummary": norm["inningsSummary"],
        "infoSyncedAt": now,
        "lastSyncedAt": now,
        "updatedAt": now,
    }
    await db.matches.update_one({"_id": match_id}, {"$set": updates})
    updated_doc = await db.matches.find_one({"_id": match_id})
    summary = serialize_match_summary(updated_doc)

    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "match_status",
            "matchId": match_id,
            "sequenceNumber": summary["lastSequenceNumber"],
            "data": summary,
        },
    )
    return {
        "match": summary,
        "status": await get_live_feed_status(db),
    }


def _derive_players_from_scorecard(match_doc: Dict[str, Any], snapshot: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    team_a = dict(match_doc["teamA"])
    team_b = dict(match_doc["teamB"])

    def _collect(t_name: str) -> List[str]:
        seen = set()
        names: List[str] = []
        for inn in snapshot.get("innings") or []:
            if inn.get("battingTeam", "").lower() == t_name.lower():
                for b in inn.get("batting") or []:
                    n = b.get("name")
                    if n and n not in seen:
                        seen.add(n)
                        names.append(n)
            if inn.get("bowlingTeam", "").lower() == t_name.lower():
                for bw in inn.get("bowling") or []:
                    n = bw.get("name")
                    if n and n not in seen:
                        seen.add(n)
                        names.append(n)
        return names

    if not team_a.get("players"):
        derived_a = _collect(team_a["name"])
        if derived_a:
            team_a["players"] = derived_a
    if not team_b.get("players"):
        derived_b = _collect(team_b["name"])
        if derived_b:
            team_b["players"] = derived_b
    return team_a, team_b


async def sync_match_details(
    db: AsyncIOMotorDatabase,
    match_id: str,
    include_bbb: bool = False,
    provider: Optional[CricketDataProvider] = None,
) -> Dict[str, Any]:
    """
    Sync a single real match's detailed scorecard (1 hit) and optionally
    ball-by-ball commentary (+1 hit) from CricketData.org.
    """
    doc = await get_match_or_404(db, match_id)
    ext_id = doc.get("externalMatchId")
    if not ext_id:
        raise CricketDataError("This match is a simulated match and has no external CricketData.org ID.")

    prov = provider or CricketDataProvider()
    # Fetch match_info first if we haven't pulled toss/metadata yet (1 hit)
    if not doc.get("infoSyncedAt"):
        try:
            raw_info, _ = await prov.fetch_match_info(db, ext_id)
            norm_info = normalize_cricapi_match(raw_info)
            doc = {
                **doc,
                "tossWinner": norm_info.get("tossWinner") or doc.get("tossWinner"),
                "tossDecision": norm_info.get("tossDecision") or doc.get("tossDecision"),
                "hasSquad": norm_info.get("hasSquad"),
                "fantasyEnabled": norm_info.get("fantasyEnabled"),
                "bbbEnabled": norm_info.get("bbbEnabled"),
                "winner": raw_info.get("matchWinner") or norm_info.get("winner") or doc.get("winner"),
            }
        except CricketDataError as exc:
            logger.warning("Pre-scorecard match_info skipped for %s: %s", match_id, exc)

    sc_raw, _info = await prov.fetch_match_scorecard(db, ext_id)
    now = datetime.now(timezone.utc)
    snapshot = normalize_cricapi_scorecard(doc, sc_raw)

    updates: Dict[str, Any] = {
        "lastSyncedAt": now,
        "updatedAt": now,
    }
    if doc.get("tossWinner"):
        updates["tossWinner"] = doc["tossWinner"]
    if doc.get("tossDecision"):
        updates["tossDecision"] = doc["tossDecision"]
    if doc.get("hasSquad") is not None:
        updates["hasSquad"] = doc["hasSquad"]
    if doc.get("fantasyEnabled") is not None:
        updates["fantasyEnabled"] = doc["fantasyEnabled"]
    if doc.get("bbbEnabled") is not None:
        updates["bbbEnabled"] = doc["bbbEnabled"]
    if doc.get("winner"):
        updates["winner"] = doc["winner"]
    if snapshot:
        team_a, team_b = _derive_players_from_scorecard(doc, snapshot)
        updates["teamA"] = team_a
        updates["teamB"] = team_b
        updates["externalScoreSnapshot"] = snapshot
        updates["currentScore"] = snapshot["currentScore"]
        updates["inningsSummary"] = snapshot["inningsSummary"]
        updates["currentInnings"] = snapshot["currentInnings"]
        updates["battingTeam"] = snapshot["battingTeam"]
        updates["bowlingTeam"] = snapshot["bowlingTeam"]
        updates["striker"] = snapshot["striker"]
        updates["currentBowler"] = snapshot["currentBowler"]
        updates["target"] = snapshot["target"]
        updates["status"] = snapshot["status"]
        if snapshot.get("tossWinner"):
            updates["tossWinner"] = snapshot["tossWinner"]
        if snapshot.get("tossDecision"):
            updates["tossDecision"] = snapshot["tossDecision"]
        if snapshot.get("result"):
            updates["result"] = snapshot["result"]

    bbb_added = 0
    if include_bbb:
        try:
            bbb_raw, _ = await prov.fetch_match_bbb(db, ext_id)
            bbb_items = bbb_raw.get("bbb") or []
            current_seq = int(doc.get("lastSequenceNumber", 0))
            for item in bbb_items:
                ext_ball_id = str(item.get("id") or f"{item.get('inning', 1)}-{item.get('over', 0)}-{item.get('ball', 0)}")
                if await db.balls.find_one({"matchId": match_id, "externalBallId": ext_ball_id}):
                    continue
                current_seq += 1
                inn_num = int(item.get("inning", 1) or 1)
                ov_float = str(item.get("over", "0.0"))
                ov_parts = ov_float.split(".")
                ov_num = int(ov_parts[0] or 0) + 1
                ball_num = int(ov_parts[1][:1] or 1) if len(ov_parts) > 1 else 1
                runs = int(item.get("r", 0) or 0)
                text = str(item.get("comment") or item.get("text") or "").strip()
                is_wkt = "out" in (item.get("event") or "").lower() or "w" == str(item.get("event") or "").lower()
                ball_doc = {
                    "_id": uuid4().hex,
                    "matchId": match_id,
                    "externalBallId": ext_ball_id,
                    "sequenceNumber": current_seq,
                    "innings": inn_num,
                    "overNumber": ov_num,
                    "ballNumber": ball_num,
                    "displayOver": ov_float,
                    "batsman": str(item.get("batsman") or "Batter"),
                    "nonStriker": "",
                    "bowler": str(item.get("bowler") or "Bowler"),
                    "runs": runs,
                    "extras": {"type": "NONE", "runs": 0},
                    "totalRuns": runs,
                    "isLegal": True,
                    "deliveryType": "WICKET" if is_wkt else ("SIX" if runs == 6 else ("FOUR" if runs == 4 else ("RUN" if runs > 0 else "DOT"))),
                    "wicket": {"isWicket": True, "dismissalType": "CAUGHT", "playerOut": str(item.get("batsman") or "Batter"), "fielder": None} if is_wkt else None,
                    "timestamp": now,
                }
                try:
                    await db.balls.insert_one(ball_doc)
                    if text:
                        await db.commentary.insert_one({
                            "_id": uuid4().hex,
                            "matchId": match_id,
                            "sequenceNumber": current_seq,
                            "text": text,
                            "source": "CRICKETDATA",
                            "overLabel": ov_float,
                            "deliveryType": ball_doc["deliveryType"],
                            "totalRuns": runs,
                            "isWicket": is_wkt,
                            "generatedAt": now,
                        })
                    bbb_added += 1
                except DuplicateKeyError:
                    continue
            updates["lastSequenceNumber"] = current_seq
        except CricketDataError as exc:
            logger.warning("Optional BBB sync skipped for %s: %s", match_id, exc)

    await db.matches.update_one({"_id": match_id}, {"$set": updates})
    updated_doc = await db.matches.find_one({"_id": match_id})
    summary = serialize_match_summary(updated_doc)

    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "match_status",
            "matchId": match_id,
            "sequenceNumber": summary["lastSequenceNumber"],
            "data": summary,
            "scorecard": snapshot or None,
        },
    )

    return {
        "match": summary,
        "scorecardSynced": bool(snapshot),
        "bbbAdded": bbb_added,
        "status": await get_live_feed_status(db),
    }


async def sync_match_squads(
    db: AsyncIOMotorDatabase,
    match_id: str,
    provider: Optional[CricketDataProvider] = None,
) -> Dict[str, Any]:
    """
    Fetch full squads for a real CricketData.org match.
    IMPORTANT: `/match_squad` costs ~10 hits on CricAPI, so we ALWAYS verify `hasSquad`
    via `/match_info` (1 hit) first and abort cleanly if CricAPI reports `hasSquad: false`.
    """
    doc = await get_match_or_404(db, match_id)
    ext_id = doc.get("externalMatchId")
    if not ext_id:
        raise CricketDataError("This match is a simulated match and already manages squads locally.")

    prov = provider or CricketDataProvider()

    # Guard against wasting 10 hits when CricAPI doesn't publish squads for this match!
    has_squad = doc.get("hasSquad")
    if has_squad is None:
        await sync_match_info(db, match_id, provider=prov)
        doc = await get_match_or_404(db, match_id)
        has_squad = doc.get("hasSquad")

    if has_squad is False:
        raise CricketDataError(
            "CricketData.org reports no squad data is available for this match (hasSquad: false). "
            "Skipped /match_squad to save 10 free-tier API hits. Use Sync Scorecard instead once play begins."
        )

    squad_data, _info = await prov.fetch_match_squad(db, ext_id)
    team_a = dict(doc["teamA"])
    team_b = dict(doc["teamB"])

    for entry in squad_data:
        t_name = (entry.get("teamName") or "").strip().lower()
        players = [
            str(p.get("name")).strip()
            for p in (entry.get("players") or [])
            if p.get("name")
        ]
        if not players:
            continue
        if t_name == team_a["name"].lower() or (entry.get("shortname") or "").upper() == team_a["shortName"].upper():
            team_a["players"] = players
        elif t_name == team_b["name"].lower() or (entry.get("shortname") or "").upper() == team_b["shortName"].upper():
            team_b["players"] = players

    now = datetime.now(timezone.utc)
    await db.matches.update_one(
        {"_id": match_id},
        {"$set": {"teamA": team_a, "teamB": team_b, "lastSyncedAt": now, "updatedAt": now}},
    )
    updated_doc = await db.matches.find_one({"_id": match_id})
    summary = serialize_match_summary(updated_doc)
    return {
        "match": summary,
        "teamAPlayers": len(team_a.get("players", [])),
        "teamBPlayers": len(team_b.get("players", [])),
        "status": await get_live_feed_status(db),
    }


async def run_live_sync_loop(db: AsyncIOMotorDatabase) -> None:
    """
    Quota-safe adaptive background sync loop for CricketData.org `/cricScore` (1 hit per cycle).
    - When active WebSocket viewers are watching a match: syncs every 120s (2 min) for fresh live scores!
    - When nobody is watching: falls back to `CRICKETDATA_SYNC_INTERVAL_SECONDS` (default 1200s / 20 min)
      so your 100 hits/day free-tier quota is protected.
    - Note: Upgrade to Plan S (2,000 hits/day) and lower `CRICKETDATA_SYNC_INTERVAL_SECONDS=60` for faster polling.
    """
    global _wake_event
    _wake_event = asyncio.Event()
    settings = get_settings()
    idle_interval = max(120, int(settings.cricketdata_sync_interval_seconds))
    active_interval = min(120, idle_interval)
    last_attempt_ts = 0.0
    logger.info(
        "Starting adaptive CricketData.org /cricScore loop (active=%ss, idle=%ss, budget=%s/day)",
        active_interval,
        idle_interval,
        settings.cricketdata_daily_budget,
    )
    loop = asyncio.get_running_loop()
    while True:
        try:
            await sync_current_matches(db)
            last_attempt_ts = loop.time()
        except CricketDataError as exc:
            last_attempt_ts = loop.time()
            logger.warning("Background sync paused: %s", exc)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_attempt_ts = loop.time()
            logger.exception("Unexpected error in live sync loop: %s", exc)

        viewers = await ws_manager.active_connections_count()
        actively_browsing = viewers > 0 or _has_recent_viewer(window_seconds=180)
        sleep_for = active_interval if actively_browsing else idle_interval

        # Interruptible sleep: if a viewer opens /live or a WS after we went into
        # a 20-minute idle sleep, wake up as soon as active_interval has elapsed!
        _wake_event.clear()
        try:
            await asyncio.wait_for(_wake_event.wait(), timeout=sleep_for)
            elapsed = loop.time() - last_attempt_ts
            remaining = max(0.0, active_interval - elapsed)
            if remaining > 0:
                await asyncio.sleep(remaining)
        except asyncio.TimeoutError:
            pass
