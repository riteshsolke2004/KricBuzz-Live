from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING

from app.api.deps import require_admin
from app.core.exceptions import BadRequestError
from app.database.mongodb import get_database
from app.schemas import MatchCreateRequest, MatchUpdateRequest
from app.services.cricket_engine import DEFAULT_OVERS_BY_FORMAT
from app.services.live_sync_service import mark_live_feed_viewed
from app.services.match_service import (
    build_and_sync_scorecard,
    get_match_balls,
    get_match_or_404,
    serialize_ball,
    serialize_commentary,
    serialize_match_summary,
)

router = APIRouter(prefix="/api/matches", tags=["Matches"])


@router.get("")
async def list_matches(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    match_format: Optional[str] = Query(default=None, alias="format"),
    search: Optional[str] = Query(default=None),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    query: dict = {}
    if status_filter:
        query["status"] = status_filter.upper()
    if match_format:
        query["matchFormat"] = match_format.upper()
    if search:
        rx = {"$regex": search.strip(), "$options": "i"}
        query["$or"] = [
            {"title": rx},
            {"teamA.name": rx},
            {"teamB.name": rx},
            {"venue": rx},
        ]
    docs = await db.matches.find(query).sort("scheduledAt", ASCENDING).to_list(length=200)
    return [serialize_match_summary(d) for d in docs]


@router.get("/live")
async def list_live_matches(db: AsyncIOMotorDatabase = Depends(get_database)):
    mark_live_feed_viewed()
    docs = await db.matches.find({"status": {"$in": ["LIVE", "PAUSED"]}}).sort("updatedAt", DESCENDING).to_list(length=100)
    return [serialize_match_summary(d) for d in docs]


@router.get("/upcoming")
async def list_upcoming_matches(db: AsyncIOMotorDatabase = Depends(get_database)):
    docs = await db.matches.find({"status": "UPCOMING"}).sort("scheduledAt", ASCENDING).to_list(length=100)
    return [serialize_match_summary(d) for d in docs]


@router.get("/completed")
async def list_completed_matches(db: AsyncIOMotorDatabase = Depends(get_database)):
    docs = await db.matches.find({"status": "COMPLETED"}).sort("updatedAt", DESCENDING).to_list(length=100)
    return [serialize_match_summary(d) for d in docs]


@router.get("/{match_id}")
async def get_match(match_id: str, db: AsyncIOMotorDatabase = Depends(get_database)):
    doc = await get_match_or_404(db, match_id)
    return serialize_match_summary(doc)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_match(
    payload: MatchCreateRequest,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if payload.teamA.name.strip().lower() == payload.teamB.name.strip().lower():
        raise BadRequestError("Team A and Team B must be different")

    total_overs = payload.totalOvers or DEFAULT_OVERS_BY_FORMAT.get(payload.matchFormat, 20)
    now = datetime.now(timezone.utc)
    title = (payload.title or f"{payload.teamA.name} vs {payload.teamB.name}").strip()

    first_bat = payload.teamA.name
    if payload.tossWinner:
        if payload.tossWinner == payload.teamA.name and payload.tossDecision in ("BOWL", "FIELD"):
            first_bat = payload.teamB.name
        elif payload.tossWinner == payload.teamB.name and payload.tossDecision == "BAT":
            first_bat = payload.teamB.name
    first_bowl = payload.teamB.name if first_bat == payload.teamA.name else payload.teamA.name

    team_a_dict = payload.teamA.model_dump()
    team_b_dict = payload.teamB.model_dump()

    doc = {
        "_id": uuid4().hex,
        "title": title,
        "teamA": team_a_dict,
        "teamB": team_b_dict,
        "venue": payload.venue.strip(),
        "matchFormat": payload.matchFormat,
        "totalOvers": int(total_overs),
        "scheduledAt": payload.scheduledAt,
        "status": "UPCOMING",
        "currentInnings": 1,
        "firstInningsBattingTeam": first_bat,
        "battingTeam": first_bat,
        "bowlingTeam": first_bowl,
        "tossWinner": payload.tossWinner or payload.teamA.name,
        "tossDecision": payload.tossDecision or "BAT",
        "striker": None,
        "nonStriker": None,
        "currentBowler": None,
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
        "lastSequenceNumber": 0,
        "isSimulated": True,
        "createdAt": now,
        "updatedAt": now,
    }
    await db.matches.insert_one(doc)
    return serialize_match_summary(doc)


@router.put("/{match_id}")
async def update_match(
    match_id: str,
    payload: MatchUpdateRequest,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    await get_match_or_404(db, match_id)
    updates = {}
    for field_name in (
        "title",
        "venue",
        "scheduledAt",
        "status",
        "totalOvers",
        "battingTeam",
        "bowlingTeam",
        "tossWinner",
        "tossDecision",
        "striker",
        "nonStriker",
        "currentBowler",
    ):
        val = getattr(payload, field_name)
        if val is not None:
            updates[field_name] = val
    if payload.teamA is not None:
        updates["teamA"] = payload.teamA.model_dump()
    if payload.teamB is not None:
        updates["teamB"] = payload.teamB.model_dump()
    if not updates:
        raise BadRequestError("No fields provided for update")
    updates["updatedAt"] = datetime.now(timezone.utc)
    updated = await db.matches.find_one_and_update(
        {"_id": match_id},
        {"$set": updates},
        return_document=True,
    )
    return serialize_match_summary(updated)


@router.delete("/{match_id}")
async def delete_match(
    match_id: str,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    await get_match_or_404(db, match_id)
    await db.balls.delete_many({"matchId": match_id})
    await db.commentary.delete_many({"matchId": match_id})
    await db.chats.delete_many({"matchId": match_id})
    await db.predictions.delete_many({"matchId": match_id})
    await db.matches.delete_one({"_id": match_id})
    return {"ok": True, "deletedMatchId": match_id}


@router.get("/{match_id}/scorecard")
async def get_scorecard(match_id: str, db: AsyncIOMotorDatabase = Depends(get_database)):
    return await build_and_sync_scorecard(db, match_id, sync_match_doc=False)


@router.get("/{match_id}/balls")
async def get_balls(
    match_id: str,
    since: int = Query(default=0, ge=0),
    active: bool = False,
    innings: Optional[int] = Query(default=None, ge=1, le=2),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_match_or_404(db, match_id)
    balls = await get_match_balls(db, match_id, since_seq=since, innings=innings, cycle=doc.get("demoCycle") if active else None)
    return {"balls": [serialize_ball(b) for b in balls]}


@router.get("/{match_id}/innings-summary")
async def get_innings_summary(
    match_id: str,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_match_or_404(db, match_id)
    return {
        "matchId": match_id,
        "summaries": doc.get("inningsHighlights") or {},
        "previousRound": await db.highlights.find(
            {"matchId": match_id, "cycle": doc["demoCycle"] - 1}, {"_id": 0}
        ).sort("innings", 1).to_list(length=2) if doc.get("demoCycle") else [],
    }


@router.get("/{match_id}/commentary")
async def get_commentary(
    match_id: str,
    limit: int = Query(default=60, ge=1, le=500),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    await get_match_or_404(db, match_id)
    docs = (
        await db.commentary.find({"matchId": match_id})
        .sort("sequenceNumber", DESCENDING)
        .to_list(length=limit)
    )
    return [serialize_commentary(d) for d in docs]
