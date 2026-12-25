"""
Always-live looping demo cricket simulator (`match._id = "demo"`).

Requirement:
- Drives an always-live demo match with id `demo`.
- Bowls at least one realistic delivery every <= 3 seconds (default 2.5s).
- Loops forever across match cycles while keeping `lastSequenceNumber` (`seq`)
  strictly monotonically increasing so reconnecting clients using `since=<seq>`
  never experience sequence resets, collisions, or missed deliveries.
"""

from __future__ import annotations

import asyncio
import logging
import os
import random
import socket
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
from uuid import uuid4

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.api.simulator import execute_delivery
from app.core.config import get_settings
from app.schemas import ExtrasInput, SimulateBallRequest, WicketInput
from app.services.match_service import build_and_sync_scorecard, serialize_match_summary
from app.websocket.manager import ws_manager

logger = logging.getLogger("cricketlive.demo_sim")

DEMO_MATCH_ID = "demo"
DEMO_TOTAL_OVERS = 5

INDIA_SQUAD = [
    "Rohit Sharma",
    "Yashasvi Jaiswal",
    "Virat Kohli",
    "Suryakumar Yadav",
    "Rishabh Pant",
    "Hardik Pandya",
    "Ravindra Jadeja",
    "Axar Patel",
    "Kuldeep Yadav",
    "Jasprit Bumrah",
    "Mohammed Siraj",
]

AUSTRALIA_SQUAD = [
    "Travis Head",
    "Mitchell Marsh",
    "David Warner",
    "Steve Smith",
    "Glenn Maxwell",
    "Marcus Stoinis",
    "Josh Inglis",
    "Pat Cummins",
    "Mitchell Starc",
    "Adam Zampa",
    "Josh Hazlewood",
]

DISMISSAL_TYPES = ["CAUGHT", "BOWLED", "LBW", "CAUGHT", "STUMPED", "RUN_OUT", "HIT_WICKET"]


def _build_demo_match_doc(now: datetime, last_seq: int = 0, cycle: int = 1) -> Dict[str, Any]:
    return {
        "_id": DEMO_MATCH_ID,
        "title": "India vs Australia — Always-Live Demo",
        "teamA": {
            "name": "India",
            "shortName": "IND",
            "color": "#0070f3",
            "players": INDIA_SQUAD,
        },
        "teamB": {
            "name": "Australia",
            "shortName": "AUS",
            "color": "#d9a400",
            "players": AUSTRALIA_SQUAD,
        },
        "venue": "Wankhede Stadium, Mumbai (Demo Simulator)",
        "matchFormat": "T10",
        "totalOvers": DEMO_TOTAL_OVERS,
        "scheduledAt": now,
        "status": "LIVE",
        "currentInnings": 1,
        "firstInningsBattingTeam": "India",
        "battingTeam": "India",
        "bowlingTeam": "Australia",
        "tossWinner": "India",
        "tossDecision": "BAT",
        "striker": INDIA_SQUAD[0],
        "nonStriker": INDIA_SQUAD[1],
        "currentBowler": AUSTRALIA_SQUAD[8],  # Mitchell Starc
        "target": None,
        "result": None,
        "winner": None,
        "currentScore": {
            "runs": 0,
            "wickets": 0,
            "legalBalls": 0,
            "overs": "0.0",
            "runRate": 0.0,
            "requiredRunRate": None,
            "target": None,
            "currentOverNumber": 1,
            "lastOverCompleted": False,
        },
        "inningsSummary": {},
        "inningsHighlights": {},
        "demoCycle": cycle,
        "lastSequenceNumber": last_seq,
        "isSimulated": True,
        "dataSource": "SIMULATED",
        "createdAt": now,
        "updatedAt": now,
    }


async def ensure_demo_match(db: AsyncIOMotorDatabase) -> Dict[str, Any]:
    existing = await db.matches.find_one({"_id": DEMO_MATCH_ID})
    if existing:
        # Ensure it stays LIVE and has a cycle number
        updates: Dict[str, Any] = {}
        if existing.get("status") != "LIVE":
            updates["status"] = "LIVE"
        if existing.get("demoCycle") is None:
            updates["demoCycle"] = 1
        if existing.get("totalOvers") != DEMO_TOTAL_OVERS:
            updates["totalOvers"] = DEMO_TOTAL_OVERS
        if updates:
            updates["updatedAt"] = datetime.now(timezone.utc)
            existing = await db.matches.find_one_and_update(
                {"_id": DEMO_MATCH_ID},
                {"$set": updates},
                return_document=ReturnDocument.AFTER,
            )
        return existing

    now = datetime.now(timezone.utc)
    doc = _build_demo_match_doc(now=now, last_seq=0, cycle=1)
    await db.matches.insert_one(doc)
    logger.info("Created always-live demo match '%s' (%s overs).", DEMO_MATCH_ID, DEMO_TOTAL_OVERS)
    return doc


def _pick_random_delivery(bowl_squad: List[str], over_completed: bool, current_bowler: str, striker: str, non_striker: str) -> SimulateBallRequest:
    roll = random.random()
    runs = 0
    extras = ExtrasInput(type="NONE", runs=0)
    wicket = WicketInput(isWicket=False)

    if roll < 0.24:
        runs = 0
    elif roll < 0.50:
        runs = 1
    elif roll < 0.62:
        runs = 2
    elif roll < 0.64:
        runs = 3
    elif roll < 0.78:
        runs = 4
    elif roll < 0.86:
        runs = 6
    elif roll < 0.90:
        extras = ExtrasInput(type="WIDE", runs=1)
    elif roll < 0.925:
        extras = ExtrasInput(type="NO_BALL", runs=1)
        runs = random.choice([0, 1, 4])
    elif roll < 0.945:
        extras = ExtrasInput(type="LEG_BYE", runs=1)
    else:
        dismissal = random.choice(DISMISSAL_TYPES)
        fielder = random.choice(bowl_squad) if dismissal in ("CAUGHT", "RUN_OUT", "STUMPED") else None
        player_out = random.choice([striker, non_striker]) if dismissal == "RUN_OUT" else striker
        wicket = WicketInput(
            isWicket=True,
            dismissalType=dismissal,  # type: ignore[arg-type]
            playerOut=player_out,
            fielder=fielder,
        )

    next_bowler = current_bowler
    if over_completed and len(bowl_squad) >= 5:
        bowling_options = bowl_squad[-5:]
        candidates = [b for b in bowling_options if b != current_bowler]
        next_bowler = random.choice(candidates) if candidates else current_bowler

    return SimulateBallRequest(
        runs=runs,
        extras=extras,
        wicket=wicket,
        bowler=next_bowler if over_completed else current_bowler,
    )


async def _transition_to_innings_2(db: AsyncIOMotorDatabase, match_doc: Dict[str, Any], target: int) -> None:
    now = datetime.now(timezone.utc)
    updated = await db.matches.find_one_and_update(
        {"_id": DEMO_MATCH_ID},
        {
            "$set": {
                "currentInnings": 2,
                "battingTeam": "Australia",
                "bowlingTeam": "India",
                "target": target,
                "striker": AUSTRALIA_SQUAD[0],
                "nonStriker": AUSTRALIA_SQUAD[1],
                "currentBowler": INDIA_SQUAD[9],  # Jasprit Bumrah
                "status": "LIVE",
                "updatedAt": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if updated:
        scorecard = await build_and_sync_scorecard(db, DEMO_MATCH_ID, match_doc=updated, sync_match_doc=True)
        await ws_manager.broadcast_match_event(
            DEMO_MATCH_ID,
            {
                "type": "match_status",
                "matchId": DEMO_MATCH_ID,
                "seq": scorecard["lastSequenceNumber"],
                "sequenceNumber": scorecard["lastSequenceNumber"],
                "data": serialize_match_summary(updated),
                "scorecard": scorecard,
            },
        )


async def _start_next_demo_cycle(db: AsyncIOMotorDatabase, match_doc: Dict[str, Any]) -> None:
    """Reset the demo scorecard for a new loop WITHOUT resetting lastSequenceNumber."""
    next_cycle = int(match_doc.get("demoCycle", 1)) + 1
    now = datetime.now(timezone.utc)
    updated = await db.matches.find_one_and_update(
        {"_id": DEMO_MATCH_ID},
        {
            "$set": {
                "demoCycle": next_cycle,
                "currentInnings": 1,
                "firstInningsBattingTeam": "India",
                "battingTeam": "India",
                "bowlingTeam": "Australia",
                "target": None,
                "result": None,
                "winner": None,
                "striker": INDIA_SQUAD[0],
                "nonStriker": INDIA_SQUAD[1],
                "currentBowler": AUSTRALIA_SQUAD[8],
                "currentScore": {
                    "runs": 0,
                    "wickets": 0,
                    "legalBalls": 0,
                    "overs": "0.0",
                    "runRate": 0.0,
                    "requiredRunRate": None,
                    "target": None,
                    "currentOverNumber": 1,
                    "lastOverCompleted": False,
                },
                "inningsSummary": {},
                "inningsHighlights": {},
                "status": "LIVE",
                "updatedAt": now,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if updated:
        scorecard = await build_and_sync_scorecard(db, DEMO_MATCH_ID, match_doc=updated, sync_match_doc=False)
        await ws_manager.broadcast_match_event(
            DEMO_MATCH_ID,
            {
                "type": "match_status",
                "matchId": DEMO_MATCH_ID,
                "seq": int(updated.get("lastSequenceNumber", 0)),
                "sequenceNumber": int(updated.get("lastSequenceNumber", 0)),
                "data": serialize_match_summary(updated),
                "scorecard": scorecard,
            },
        )
    logger.info("Demo match '%s' started cycle #%d (seq preserved).", DEMO_MATCH_ID, next_cycle)


DEMO_LEADER_LOCK_ID = "demo_simulator_leader"
DEMO_LEASE_SECONDS = 12


async def try_acquire_demo_lease(db: AsyncIOMotorDatabase, owner_id: str) -> bool:
    """
    Atomic distributed leader election via MongoDB so even if two API instances
    (or overlapping Render rolling deploys) run simultaneously against the same DB,
    ONLY ONE instance drives the `demo` simulator — preventing seq gaps and WS reconnect storms.
    """
    now = datetime.now(timezone.utc)
    lease_until = now + timedelta(seconds=DEMO_LEASE_SECONDS)
    try:
        doc = await db.locks.find_one_and_update(
            {
                "_id": DEMO_LEADER_LOCK_ID,
                "$or": [
                    {"owner": owner_id},
                    {"leaseUntil": {"$lt": now}},
                ],
            },
            {
                "$set": {
                    "owner": owner_id,
                    "leaseUntil": lease_until,
                    "updatedAt": now,
                }
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        return bool(doc and doc.get("owner") == owner_id)
    except DuplicateKeyError:
        return False


async def release_demo_lease(db: AsyncIOMotorDatabase, owner_id: str) -> None:
    try:
        await db.locks.delete_one({"_id": DEMO_LEADER_LOCK_ID, "owner": owner_id})
    except Exception:
        pass


async def run_demo_simulator_loop(db: AsyncIOMotorDatabase) -> None:
    """Continuously simulate deliveries on match `_id = "demo"` forever (single leader)."""
    settings = get_settings()
    interval = max(0.5, min(float(settings.demo_ball_interval_seconds), 3.0))
    owner_id = f"{socket.gethostname()}:{os.getpid()}:{uuid4().hex[:8]}"
    await ensure_demo_match(db)
    logger.info(
        "Always-live demo simulator started (matchId='%s', interval=%.2fs, owner='%s').",
        DEMO_MATCH_ID,
        interval,
        owner_id,
    )

    is_leader = False
    rotate_bowler_next = False
    deadline = asyncio.get_running_loop().time()
    try:
        while True:
            try:
                clock = asyncio.get_running_loop()
                deadline = max(clock.time(), deadline + interval)
                await asyncio.sleep(max(0, deadline - clock.time()))

                acquired = await try_acquire_demo_lease(db, owner_id)
                if not acquired:
                    if is_leader:
                        logger.info("Demo simulator lost leader lease; standing by.")
                    is_leader = False
                    continue
                if not is_leader:
                    logger.info("Demo simulator acquired leader lease (owner='%s').", owner_id)
                    is_leader = True

                doc = await ensure_demo_match(db)
                current_innings = int(doc.get("currentInnings", 1))
                cycle = int(doc.get("demoCycle", 1))
                bowl_squad = AUSTRALIA_SQUAD if current_innings == 1 else INDIA_SQUAD
                striker = doc.get("striker") or (INDIA_SQUAD[0] if current_innings == 1 else AUSTRALIA_SQUAD[0])
                non_striker = doc.get("nonStriker") or (INDIA_SQUAD[1] if current_innings == 1 else AUSTRALIA_SQUAD[1])
                current_bowler = doc.get("currentBowler") or bowl_squad[-2]

                payload = _pick_random_delivery(
                    bowl_squad=bowl_squad,
                    over_completed=rotate_bowler_next,
                    current_bowler=current_bowler,
                    striker=striker,
                    non_striker=non_striker,
                )
                result = await execute_delivery(
                    db=db,
                    match_id=DEMO_MATCH_ID,
                    payload=payload,
                    cycle=cycle,
                    generate_summary_on_end=True,
                )
                rotate_bowler_next = bool(result.get("overCompleted"))

                if result.get("inningsEnded"):
                    rotate_bowler_next = False
                    inn = result["scorecard"]["innings"][-1]
                    if current_innings == 1:
                        target = int(inn["runs"]) + 1
                        logger.info("Demo match cycle #%d innings 1 ended (%s/%s). Target: %d", cycle, inn["runs"], inn["wickets"], target)
                        await _transition_to_innings_2(db, doc, target)
                    else:
                        logger.info("Demo match cycle #%d completed (%s/%s). Looping to next cycle.", cycle, inn["runs"], inn["wickets"])
                        await _start_next_demo_cycle(db, doc)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Demo simulator tick failed: %s", exc)
                await asyncio.sleep(interval)
    except asyncio.CancelledError:
        logger.info("Always-live demo simulator stopped.")
    finally:
        await release_demo_lease(db, owner_id)
