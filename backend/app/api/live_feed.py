from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.api.deps import require_admin
from app.core.exceptions import BadRequestError
from app.database.mongodb import get_database
from app.services.live_sync_service import (
    get_live_feed_status,
    sync_current_matches,
    sync_match_details,
    sync_match_info,
    sync_match_squads,
)
from app.services.providers.cricketdata import CricketDataError

router = APIRouter(prefix="/api/admin/live-feed", tags=["Live Data Feed (CricketData.org)"])


@router.get("/status")
async def live_feed_status(
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_live_feed_status(db)


@router.post("/sync-matches")
async def trigger_sync_matches(
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Fetch current live/upcoming/completed matches from CricketData.org (uses 1 API hit)."""
    try:
        return await sync_current_matches(db)
    except CricketDataError as exc:
        raise BadRequestError(str(exc))


@router.post("/sync-info/{match_id}")
async def trigger_sync_match_info(
    match_id: str,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Fetch complete match info (toss, winner, venue, hasSquad, bbbEnabled) — 1 API hit."""
    try:
        return await sync_match_info(db, match_id)
    except CricketDataError as exc:
        raise BadRequestError(str(exc))


@router.post("/sync-match/{match_id}")
async def trigger_sync_match_details(
    match_id: str,
    include_bbb: bool = Query(default=False, alias="includeBbb"),
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Sync detailed scorecard for one CricketData.org match (1 API hit).
    Set `includeBbb=true` to also fetch ball-by-ball updates (+1 API hit).
    """
    try:
        return await sync_match_details(db, match_id, include_bbb=include_bbb)
    except CricketDataError as exc:
        raise BadRequestError(str(exc))


@router.post("/sync-squads/{match_id}")
async def trigger_sync_match_squads(
    match_id: str,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Sync both team squads for a real CricketData.org match (1 API hit)."""
    try:
        return await sync_match_squads(db, match_id)
    except CricketDataError as exc:
        raise BadRequestError(str(exc))
