"""
Shared database-backed match & prediction service logic.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ASCENDING, ReturnDocument

from app.core.exceptions import NotFoundError
from app.services.cricket_engine import (
    DEFAULT_OVERS_BY_FORMAT,
    format_toss_text,
    reconstruct_match_scorecard,
    score_prediction,
)


def serialize_match_summary(match_doc: Dict[str, Any]) -> Dict[str, Any]:
    last_synced = match_doc.get("lastSyncedAt")
    return {
        "id": str(match_doc["_id"]),
        "title": match_doc.get("title") or f"{match_doc['teamA']['name']} vs {match_doc['teamB']['name']}",
        "teamA": match_doc["teamA"],
        "teamB": match_doc["teamB"],
        "venue": match_doc.get("venue", ""),
        "matchFormat": match_doc.get("matchFormat", "T20"),
        "totalOvers": int(
            match_doc.get("totalOvers")
            or DEFAULT_OVERS_BY_FORMAT.get(match_doc.get("matchFormat", "T20"), 20)
        ),
        "scheduledAt": match_doc.get("scheduledAt"),
        "status": match_doc.get("status", "UPCOMING"),
        "currentInnings": int(match_doc.get("currentInnings", 1)),
        "battingTeam": match_doc.get("battingTeam"),
        "bowlingTeam": match_doc.get("bowlingTeam"),
        "firstInningsBattingTeam": match_doc.get("firstInningsBattingTeam"),
        "tossWinner": match_doc.get("tossWinner"),
        "tossDecision": match_doc.get("tossDecision"),
        "tossText": format_toss_text(match_doc.get("tossWinner"), match_doc.get("tossDecision")),
        "striker": match_doc.get("striker"),
        "nonStriker": match_doc.get("nonStriker"),
        "currentBowler": match_doc.get("currentBowler"),
        "target": match_doc.get("target"),
        "result": match_doc.get("result"),
        "winner": match_doc.get("winner"),
        "currentScore": match_doc.get("currentScore") or {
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
        "inningsSummary": match_doc.get("inningsSummary") or {},
        "inningsHighlights": match_doc.get("inningsHighlights") or {},
        "demoCycle": match_doc.get("demoCycle"),
        "lastSequenceNumber": int(match_doc.get("lastSequenceNumber", 0)),
        "isSimulated": bool(match_doc.get("isSimulated", True)),
        "dataSource": match_doc.get("dataSource", "SIMULATED"),
        "externalMatchId": match_doc.get("externalMatchId"),
        "hasSquad": match_doc.get("hasSquad"),
        "fantasyEnabled": match_doc.get("fantasyEnabled"),
        "bbbEnabled": match_doc.get("bbbEnabled"),
        "infoSyncedAt": match_doc.get("infoSyncedAt").isoformat() if isinstance(match_doc.get("infoSyncedAt"), datetime) else match_doc.get("infoSyncedAt"),
        "lastSyncedAt": last_synced.isoformat() if isinstance(last_synced, datetime) else last_synced,
        "createdAt": match_doc.get("createdAt"),
        "updatedAt": match_doc.get("updatedAt"),
    }


async def get_match_or_404(db: AsyncIOMotorDatabase, match_id: str) -> Dict[str, Any]:
    doc = await db.matches.find_one({"_id": match_id})
    if not doc:
        raise NotFoundError(f"Match '{match_id}' not found")
    return doc


async def get_match_balls(
    db: AsyncIOMotorDatabase,
    match_id: str,
    since_seq: int = 0,
    innings: Optional[int] = None,
    cycle: Optional[int] = None,
) -> List[Dict[str, Any]]:
    query: Dict[str, Any] = {"matchId": match_id}
    if since_seq > 0:
        query["sequenceNumber"] = {"$gt": since_seq}
    if innings is not None:
        query["innings"] = innings
    if cycle is not None:
        query["cycle"] = cycle
    cursor = db.balls.find(query).sort("sequenceNumber", ASCENDING)
    return await cursor.to_list(length=None)


async def build_and_sync_scorecard(
    db: AsyncIOMotorDatabase,
    match_id: str,
    match_doc: Optional[Dict[str, Any]] = None,
    sync_match_doc: bool = False,
) -> Dict[str, Any]:
    doc = match_doc or await get_match_or_404(db, match_id)

    # For LIVE_API matches synced from CricketData.org, prefer the real scorecard snapshot
    if doc.get("dataSource") == "LIVE_API":
        snapshot = doc.get("externalScoreSnapshot")
        if snapshot:
            last_synced = doc.get("lastSyncedAt")
            # Always overlay the latest /cricScore summary totals so live updates never look stale
            live_cs = doc.get("currentScore") or snapshot.get("currentScore")
            live_inn_sum = doc.get("inningsSummary") or snapshot.get("inningsSummary") or {}
            merged_innings = list(snapshot.get("innings") or [])
            if merged_innings and live_cs:
                latest_inn = {**merged_innings[-1]}
                latest_inn["runs"] = int(live_cs.get("runs", latest_inn["runs"]))
                latest_inn["wickets"] = int(live_cs.get("wickets", latest_inn["wickets"]))
                latest_inn["overs"] = live_cs.get("overs", latest_inn["overs"])
                latest_inn["legalBalls"] = int(live_cs.get("legalBalls", latest_inn["legalBalls"]))
                latest_inn["runRate"] = float(live_cs.get("runRate", latest_inn["runRate"]))
                merged_innings[-1] = latest_inn
            return {
                **snapshot,
                "status": doc.get("status", snapshot.get("status")),
                "result": doc.get("result") or snapshot.get("result"),
                "currentScore": live_cs,
                "inningsSummary": live_inn_sum,
                "innings": merged_innings,
                "isSimulated": False,
                "dataSource": "LIVE_API",
                "tossWinner": doc.get("tossWinner") or snapshot.get("tossWinner"),
                "tossDecision": doc.get("tossDecision") or snapshot.get("tossDecision"),
                "tossText": format_toss_text(
                    doc.get("tossWinner") or snapshot.get("tossWinner"),
                    doc.get("tossDecision") or snapshot.get("tossDecision"),
                ),
                "hasSquad": doc.get("hasSquad"),
                "fantasyEnabled": doc.get("fantasyEnabled"),
                "bbbEnabled": doc.get("bbbEnabled"),
                "lastSequenceNumber": int(doc.get("lastSequenceNumber", 0)),
                "lastSyncedAt": last_synced.isoformat() if isinstance(last_synced, datetime) else last_synced,
            }
        # Fallback to summary-only scorecard before first detailed sync
        last_synced = doc.get("lastSyncedAt")
        cs = doc.get("currentScore") or {
            "runs": 0, "wickets": 0, "legalBalls": 0, "overs": "0.0",
            "runRate": 0.0, "requiredRunRate": None, "target": None,
            "currentOverNumber": 1, "lastOverCompleted": False,
        }
        inn_sum = doc.get("inningsSummary") or {}
        innings_list = []
        for k in sorted(inn_sum.keys()):
            s = inn_sum[k]
            b_team = s.get("battingTeam") or doc["teamA"]["name"]
            bowl_team = doc["teamB"]["name"] if b_team == doc["teamA"]["name"] else doc["teamA"]["name"]
            innings_list.append({
                "innings": int(k),
                "battingTeam": b_team,
                "bowlingTeam": bowl_team,
                "runs": int(s.get("runs", 0)),
                "wickets": int(s.get("wickets", 0)),
                "legalBalls": 0,
                "overs": s.get("overs", "0.0"),
                "runRate": float(s.get("runRate", 0.0)),
                "target": doc.get("target") if int(k) == 2 else None,
                "runsRequired": cs.get("runsRequired"),
                "ballsRemaining": cs.get("ballsRemaining"),
                "requiredRunRate": cs.get("requiredRunRate"),
                "extras": {"wides": 0, "noBalls": 0, "byes": 0, "legByes": 0, "total": 0},
                "batting": [],
                "bowling": [],
                "fallOfWickets": [],
                "overSummaries": [],
                "currentOverNumber": cs.get("currentOverNumber", 1),
                "currentOverBalls": [],
                "recentOverBalls": [],
                "lastOverCompleted": False,
                "striker": None,
                "nonStriker": None,
                "currentBowler": None,
                "isAllOut": int(s.get("wickets", 0)) >= 10,
                "isOversComplete": False,
                "isTargetChased": False,
            })
        if not innings_list:
            innings_list.append({
                "innings": 1,
                "battingTeam": doc.get("battingTeam") or doc["teamA"]["name"],
                "bowlingTeam": doc.get("bowlingTeam") or doc["teamB"]["name"],
                "runs": 0, "wickets": 0, "legalBalls": 0, "overs": "0.0", "runRate": 0.0,
                "target": None, "runsRequired": None, "ballsRemaining": None, "requiredRunRate": None,
                "extras": {"wides": 0, "noBalls": 0, "byes": 0, "legByes": 0, "total": 0},
                "batting": [], "bowling": [], "fallOfWickets": [], "overSummaries": [],
                "currentOverNumber": 1, "currentOverBalls": [], "recentOverBalls": [],
                "lastOverCompleted": False, "striker": None, "nonStriker": None, "currentBowler": None,
                "isAllOut": False, "isOversComplete": False, "isTargetChased": False,
            })
        return {
            "matchId": str(doc["_id"]),
            "title": doc.get("title") or f"{doc['teamA']['name']} vs {doc['teamB']['name']}",
            "status": doc.get("status", "UPCOMING"),
            "matchFormat": doc.get("matchFormat", "T20"),
            "totalOvers": int(doc.get("totalOvers", 20)),
            "venue": doc.get("venue"),
            "isSimulated": False,
            "dataSource": "LIVE_API",
            "lastSyncedAt": last_synced.isoformat() if isinstance(last_synced, datetime) else last_synced,
            "currentInnings": int(doc.get("currentInnings", 1)),
            "battingTeam": doc.get("battingTeam") or doc["teamA"]["name"],
            "bowlingTeam": doc.get("bowlingTeam") or doc["teamB"]["name"],
            "striker": doc.get("striker"),
            "nonStriker": doc.get("nonStriker"),
            "currentBowler": doc.get("currentBowler"),
            "target": doc.get("target"),
            "tossWinner": doc.get("tossWinner"),
            "tossDecision": doc.get("tossDecision"),
            "tossText": format_toss_text(doc.get("tossWinner"), doc.get("tossDecision")),
            "lastSequenceNumber": int(doc.get("lastSequenceNumber", 0)),
            "result": doc.get("result"),
            "winner": doc.get("winner"),
            "currentScore": cs,
            "lastSixDeliveries": [],
            "innings": innings_list,
            "inningsSummary": inn_sum,
        }

    balls = await get_match_balls(db, match_id, cycle=doc.get("demoCycle"))
    scorecard = reconstruct_match_scorecard(doc, balls)
    scorecard["dataSource"] = "SIMULATED"
    scorecard["inningsHighlights"] = doc.get("inningsHighlights") or {}
    if doc.get("demoCycle") is not None:
        scorecard["demoCycle"] = doc.get("demoCycle")

    if sync_match_doc:
        now = datetime.now(timezone.utc)
        await db.matches.update_one(
            {"_id": match_id},
            {
                "$set": {
                    "currentScore": scorecard["currentScore"],
                    "inningsSummary": scorecard["inningsSummary"],
                    "updatedAt": now,
                }
            },
        )
    return scorecard


async def lock_over_predictions(
    db: AsyncIOMotorDatabase,
    match_id: str,
    innings: int,
    over_number: int,
    cycle: Optional[int] = None,
) -> int:
    """Lock all pending predictions once the over starts."""
    res = await db.predictions.update_many(
        {
            "matchId": match_id,
            "innings": innings,
            "overNumber": over_number,
            "cycle": cycle,
            "status": "PENDING",
        },
        {"$set": {"status": "LOCKED"}},
    )
    return res.modified_count


async def evaluate_over_predictions(
    db: AsyncIOMotorDatabase,
    match_id: str,
    innings: int,
    over_number: int,
    cycle: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Calculate actual runs scored in an over and atomically score every
    unscored prediction EXACTLY ONCE, updating user totalPoints atomically.
    """
    over_balls = await db.balls.find({
        "cycle": cycle,
        "matchId": match_id,
        "innings": innings,
        "overNumber": over_number,
    }).to_list(length=None)

    if not over_balls:
        return {"innings": innings, "overNumber": over_number, "actualRuns": 0, "scoredCount": 0}

    actual_runs = sum(int(b.get("totalRuns", 0)) for b in over_balls)
    now = datetime.now(timezone.utc)

    # Fetch candidate predictions
    candidates = await db.predictions.find({
        "cycle": cycle,
        "matchId": match_id,
        "innings": innings,
        "overNumber": over_number,
        "status": {"$in": ["PENDING", "LOCKED"]},
    }).to_list(length=None)

    scored_count = 0
    for pred in candidates:
        points, actual_bucket = score_prediction(pred["predictedBucket"], actual_runs)
        # Atomic guard: ONLY update if still unscored (prevents duplicate scoring!)
        updated = await db.predictions.find_one_and_update(
            {
                "_id": pred["_id"],
                "status": {"$in": ["PENDING", "LOCKED"]},
            },
            {
                "$set": {
                    "actualRuns": actual_runs,
                    "actualBucket": actual_bucket,
                    "pointsAwarded": points,
                    "status": "SCORED",
                    "scoredAt": now,
                }
            },
            return_document=ReturnDocument.AFTER,
        )
        if updated is not None:
            scored_count += 1
            if points > 0:
                await db.users.update_one(
                    {"_id": pred["userId"]},
                    {"$inc": {"totalPoints": points}},
                )

    return {
        "innings": innings,
        "overNumber": over_number,
        "actualRuns": actual_runs,
        "scoredCount": scored_count,
    }


def serialize_ball(ball: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(ball["_id"]),
        "matchId": ball["matchId"],
        "cycle": ball.get("cycle"),
        "seq": int(ball["sequenceNumber"]),
        "sequenceNumber": int(ball["sequenceNumber"]),
        "innings": int(ball["innings"]),
        "overNumber": int(ball["overNumber"]),
        "ballNumber": int(ball["ballNumber"]),
        "displayOver": ball.get("displayOver"),
        "batsman": ball.get("batsman"),
        "nonStriker": ball.get("nonStriker"),
        "bowler": ball.get("bowler"),
        "runs": int(ball.get("runs", 0)),
        "extras": ball.get("extras") or {"type": "NONE", "runs": 0},
        "totalRuns": int(ball.get("totalRuns", 0)),
        "isLegal": bool(ball.get("isLegal", True)),
        "deliveryType": ball.get("deliveryType", "DOT"),
        "wicket": ball.get("wicket"),
        "newBatter": ball.get("newBatter"),
        "timestamp": ball.get("timestamp").isoformat() if isinstance(ball.get("timestamp"), datetime) else ball.get("timestamp"),
    }


def serialize_commentary(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "matchId": doc["matchId"],
        "sequenceNumber": int(doc["sequenceNumber"]),
        "text": doc["text"],
        "source": doc.get("source", "TEMPLATE"),
        "overLabel": doc.get("overLabel"),
        "deliveryType": doc.get("deliveryType"),
        "totalRuns": int(doc.get("totalRuns", 0)),
        "isWicket": bool(doc.get("isWicket", False)),
        "generatedAt": doc.get("generatedAt").isoformat() if isinstance(doc.get("generatedAt"), datetime) else doc.get("generatedAt"),
    }


def serialize_prediction(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "userId": doc["userId"],
        "username": doc.get("username"),
        "matchId": doc["matchId"],
        "innings": int(doc["innings"]),
        "overNumber": int(doc["overNumber"]),
        "predictedBucket": doc["predictedBucket"],
        "actualRuns": doc.get("actualRuns"),
        "actualBucket": doc.get("actualBucket"),
        "pointsAwarded": doc.get("pointsAwarded"),
        "status": doc["status"],
        "scoredAt": doc.get("scoredAt").isoformat() if isinstance(doc.get("scoredAt"), datetime) else doc.get("scoredAt"),
        "createdAt": doc.get("createdAt").isoformat() if isinstance(doc.get("createdAt"), datetime) else doc.get("createdAt"),
    }


def serialize_chat(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "matchId": doc["matchId"],
        "userId": doc["userId"],
        "username": doc["username"],
        "message": doc["message"],
        "text": doc["message"],
        "moderationStatus": doc.get("moderationStatus", "APPROVED"),
        "moderationProvider": doc.get("moderationProvider", "LOCAL_POLICY"),
        "createdAt": doc.get("createdAt").isoformat() if isinstance(doc.get("createdAt"), datetime) else doc.get("createdAt"),
    }
