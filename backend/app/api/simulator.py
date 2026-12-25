import asyncio
import logging
from app.services.match_lock import serialized_write
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.api.deps import require_admin
from app.core.exceptions import BadRequestError, ConflictError
from app.database.mongodb import get_database
from app.schemas import (
    CompleteMatchRequest,
    SetPlayersRequest,
    SimulateBallRequest,
    StartMatchRequest,
)
from app.services.ai_service import (
    generate_ball_commentary,
    generate_innings_summary,
    generate_template_commentary,
)
from app.services.cricket_engine import (
    compute_next_ball_position,
    normalize_delivery,
    reconstruct_match_scorecard,
)
from app.services.match_service import (
    build_and_sync_scorecard,
    evaluate_over_predictions,
    get_match_balls,
    get_match_or_404,
    lock_over_predictions,
    serialize_ball,
    serialize_commentary,
    serialize_match_summary,
)
from app.websocket.manager import ws_manager

logger = logging.getLogger("cricketlive.simulator")
router = APIRouter(prefix="/api/admin/matches", tags=["Admin Simulator"])
contract_router = APIRouter(prefix="/api/matches", tags=["Admin Simulator"])


def _default_player_list(team_doc: dict, prefix: str) -> list[str]:
    players = team_doc.get("players") or []
    if players:
        return players
    return [f"{team_doc.get('shortName', prefix)} Player {i}" for i in range(1, 12)]


async def _async_generate_and_broadcast_commentary(
    db: AsyncIOMotorDatabase,
    match_id: str,
    match_title: str,
    batting_team: str,
    ball_doc: dict,
    score_summary: dict,
) -> None:
    """Generate AI commentary asynchronously without blocking scoring or WebSocket delivery."""
    try:
        # Keep the always-live 2.5s demo match on instant templates so it doesn't exhaust free LLM quotas.
        if match_id == "demo":
            text, source = generate_template_commentary(ball_doc, score_summary), "TEMPLATE"
        else:
            text, source = await generate_ball_commentary(
                match_title=match_title,
                batting_team=batting_team,
                ball=ball_doc,
                score_summary=score_summary,
            )
        comm_doc = {
            "_id": uuid4().hex,
            "matchId": match_id,
            "sequenceNumber": int(ball_doc["sequenceNumber"]),
            "text": text,
            "source": source,
            "overLabel": ball_doc.get("displayOver"),
            "deliveryType": ball_doc.get("deliveryType"),
            "totalRuns": int(ball_doc.get("totalRuns", 0)),
            "isWicket": bool((ball_doc.get("wicket") or {}).get("isWicket")),
            "generatedAt": datetime.now(timezone.utc),
        }
        try:
            await db.commentary.insert_one(comm_doc)
        except DuplicateKeyError:
            return
        await ws_manager.broadcast_match_event(
            match_id,
            {
                "type": "commentary",
                "matchId": match_id,
                "seq": comm_doc["sequenceNumber"],
                "sequenceNumber": comm_doc["sequenceNumber"],
                "data": serialize_commentary(comm_doc),
            },
        )
    except Exception as exc:
        logger.warning("Async commentary generation failed for %s#%s: %s", match_id, ball_doc.get("sequenceNumber"), exc)


async def async_generate_and_broadcast_innings_summary(
    db: AsyncIOMotorDatabase,
    match_id: str,
    match_title: str,
    innings_data: dict,
    cycle: int | None = None,
) -> None:
    """G2: Generate 3 grounded AI highlights asynchronously when an innings finishes."""
    try:
        summary = await generate_innings_summary(match_title=match_title, innings_data=innings_data)
        summary["generatedAt"] = datetime.now(timezone.utc).isoformat()
        inn_key = str(summary["innings"])
        result = await db.matches.update_one(
            {"_id": match_id, "demoCycle": cycle},
            {"$set": {f"inningsHighlights.{inn_key}": summary}},
        )
        await db.highlights.replace_one(
            {"_id": f"{match_id}:{cycle}:{inn_key}"},
            {"matchId": match_id, "cycle": cycle, **summary}, upsert=True,
        )
        if not result.matched_count:
            return
        await ws_manager.broadcast_match_event(
            match_id,
            {
                "type": "innings_summary",
                "matchId": match_id,
                "innings": summary["innings"],
                "data": summary,
            },
        )
    except Exception as exc:
        logger.warning("Async innings summary generation failed for %s inn %s: %s", match_id, innings_data.get("innings"), exc)


@router.post("/{match_id}/start")
async def start_match(
    match_id: str,
    payload: StartMatchRequest = StartMatchRequest(),
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_match_or_404(db, match_id)
    if doc["status"] == "COMPLETED":
        raise BadRequestError("Cannot start a completed match")

    team_a = doc["teamA"]
    team_b = doc["teamB"]
    toss_winner = payload.tossWinner or doc.get("tossWinner")
    toss_decision = payload.tossDecision or doc.get("tossDecision")

    # Derive batting team from toss if not explicitly supplied
    batting_team = payload.battingTeam or doc.get("battingTeam")
    if not payload.battingTeam and toss_winner and toss_decision:
        if toss_winner == team_a["name"]:
            batting_team = team_b["name"] if toss_decision in ("BOWL", "FIELD") else team_a["name"]
        elif toss_winner == team_b["name"]:
            batting_team = team_a["name"] if toss_decision in ("BOWL", "FIELD") else team_b["name"]
    batting_team = batting_team or team_a["name"]

    if batting_team not in (team_a["name"], team_b["name"]):
        raise BadRequestError("battingTeam must match either teamA or teamB")
    bowling_team = team_b["name"] if batting_team == team_a["name"] else team_a["name"]

    bat_doc = team_a if batting_team == team_a["name"] else team_b
    bowl_doc = team_b if batting_team == team_a["name"] else team_a
    bat_players = _default_player_list(bat_doc, "BAT")
    bowl_players = _default_player_list(bowl_doc, "BOWL")

    striker = payload.striker or doc.get("striker") or bat_players[0]
    non_striker = payload.nonStriker or doc.get("nonStriker") or (bat_players[1] if len(bat_players) > 1 else bat_players[0])
    bowler = payload.bowler or doc.get("currentBowler") or bowl_players[-1]

    updates = {
        "status": "LIVE",
        "battingTeam": batting_team,
        "bowlingTeam": bowling_team,
        "striker": striker,
        "nonStriker": non_striker,
        "currentBowler": bowler,
        "updatedAt": datetime.now(timezone.utc),
    }
    if toss_winner:
        updates["tossWinner"] = toss_winner
    if toss_decision:
        updates["tossDecision"] = toss_decision
    if not doc.get("firstInningsBattingTeam"):
        updates["firstInningsBattingTeam"] = batting_team

    updated = await db.matches.find_one_and_update(
        {"_id": match_id},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    summary = serialize_match_summary(updated)
    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "match_status",
            "matchId": match_id,
            "sequenceNumber": summary["lastSequenceNumber"],
            "data": summary,
        },
    )
    return summary


@router.post("/{match_id}/pause")
async def pause_match(
    match_id: str,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_match_or_404(db, match_id)
    if doc["status"] == "COMPLETED":
        raise BadRequestError("Cannot pause a completed match")
    updated = await db.matches.find_one_and_update(
        {"_id": match_id},
        {"$set": {"status": "PAUSED", "updatedAt": datetime.now(timezone.utc)}},
        return_document=ReturnDocument.AFTER,
    )
    summary = serialize_match_summary(updated)
    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "match_status",
            "matchId": match_id,
            "sequenceNumber": summary["lastSequenceNumber"],
            "data": summary,
        },
    )
    return summary


@router.post("/{match_id}/players")
async def set_active_players(
    match_id: str,
    payload: SetPlayersRequest,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    await get_match_or_404(db, match_id)
    updates = {"updatedAt": datetime.now(timezone.utc)}
    if payload.striker:
        updates["striker"] = payload.striker.strip()
    if payload.nonStriker:
        updates["nonStriker"] = payload.nonStriker.strip()
    if payload.bowler:
        updates["currentBowler"] = payload.bowler.strip()

    updated = await db.matches.find_one_and_update(
        {"_id": match_id},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    scorecard = await build_and_sync_scorecard(db, match_id, match_doc=updated, sync_match_doc=True)
    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "match_status",
            "matchId": match_id,
            "sequenceNumber": scorecard["lastSequenceNumber"],
            "data": serialize_match_summary(updated),
            "scorecard": scorecard,
        },
    )
    return scorecard


@router.post("/{match_id}/end-innings")
async def end_innings(
    match_id: str,
    payload: StartMatchRequest = StartMatchRequest(),
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_match_or_404(db, match_id)
    if doc["status"] == "COMPLETED":
        raise BadRequestError("Match is already completed")
    if int(doc.get("currentInnings", 1)) >= 2:
        raise BadRequestError("Already in 2nd innings; complete the match instead.")

    scorecard = await build_and_sync_scorecard(db, match_id, match_doc=doc)
    inn1 = scorecard["innings"][0]
    target = inn1["runs"] + 1

    # Score any pending/locked predictions for the final in-progress over of innings 1
    if inn1["overSummaries"]:
        last_ov = inn1["overSummaries"][-1]["overNumber"]
        await evaluate_over_predictions(db, match_id, 1, last_ov)

    new_bat_name = inn1["bowlingTeam"]
    new_bowl_name = inn1["battingTeam"]
    new_bat_doc = doc["teamA"] if doc["teamA"]["name"] == new_bat_name else doc["teamB"]
    new_bowl_doc = doc["teamB"] if doc["teamA"]["name"] == new_bat_name else doc["teamA"]
    bat_players = _default_player_list(new_bat_doc, "BAT")
    bowl_players = _default_player_list(new_bowl_doc, "BOWL")

    updated = await db.matches.find_one_and_update(
        {"_id": match_id},
        {
            "$set": {
                "currentInnings": 2,
                "battingTeam": new_bat_name,
                "bowlingTeam": new_bowl_name,
                "target": target,
                "striker": payload.striker or bat_players[0],
                "nonStriker": payload.nonStriker or (bat_players[1] if len(bat_players) > 1 else bat_players[0]),
                "currentBowler": payload.bowler or bowl_players[-1],
                "status": "LIVE",
                "updatedAt": datetime.now(timezone.utc),
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    new_scorecard = await build_and_sync_scorecard(db, match_id, match_doc=updated, sync_match_doc=True)
    summary = serialize_match_summary(updated)
    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "match_status",
            "matchId": match_id,
            "seq": new_scorecard["lastSequenceNumber"],
            "sequenceNumber": new_scorecard["lastSequenceNumber"],
            "data": summary,
            "scorecard": new_scorecard,
        },
    )
    asyncio.create_task(
        async_generate_and_broadcast_innings_summary(
            db=db,
            match_id=match_id,
            match_title=scorecard["title"],
            innings_data=inn1,
        )
    )
    return {"match": summary, "scorecard": new_scorecard}


@router.post("/{match_id}/complete")
async def complete_match(
    match_id: str,
    payload: CompleteMatchRequest = CompleteMatchRequest(),
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_match_or_404(db, match_id)
    scorecard = await build_and_sync_scorecard(db, match_id, match_doc=doc)

    # Evaluate any pending/locked predictions for the last active over
    active_inn = scorecard["innings"][-1]
    if active_inn["overSummaries"]:
        await evaluate_over_predictions(
            db,
            match_id,
            active_inn["innings"],
            active_inn["overSummaries"][-1]["overNumber"],
        )

    winner = payload.winner
    result = payload.result
    if not result:
        if len(scorecard["innings"]) >= 2:
            inn1, inn2 = scorecard["innings"][0], scorecard["innings"][1]
            if inn2["runs"] > inn1["runs"]:
                wkts_left = max(0, 10 - inn2["wickets"])
                winner = inn2["battingTeam"]
                result = f"{winner} won by {wkts_left} wicket(s)"
            elif inn1["runs"] > inn2["runs"]:
                margin = inn1["runs"] - inn2["runs"]
                winner = inn1["battingTeam"]
                result = f"{winner} won by {margin} run(s)"
            else:
                winner = "TIE"
                result = "Match tied"
        else:
            winner = None
            result = f"Match concluded ({scorecard['innings'][0]['battingTeam']} {scorecard['innings'][0]['runs']}/{scorecard['innings'][0]['wickets']})"

    updated = await db.matches.find_one_and_update(
        {"_id": match_id},
        {
            "$set": {
                "status": "COMPLETED",
                "winner": winner,
                "result": result,
                "updatedAt": datetime.now(timezone.utc),
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    final_scorecard = await build_and_sync_scorecard(db, match_id, match_doc=updated, sync_match_doc=True)
    summary = serialize_match_summary(updated)
    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "match_status",
            "matchId": match_id,
            "sequenceNumber": final_scorecard["lastSequenceNumber"],
            "data": summary,
            "scorecard": final_scorecard,
        },
    )
    return {"match": summary, "scorecard": final_scorecard}


@serialized_write
async def execute_delivery(
    db: AsyncIOMotorDatabase,
    match_id: str,
    payload: SimulateBallRequest,
    *,
    cycle: int | None = None,
    generate_summary_on_end: bool = True,
) -> dict:
    """Shared atomic delivery pipeline used by admin REST simulator and the always-live demo match."""
    doc = await get_match_or_404(db, match_id)
    if doc["status"] != "LIVE":
        raise BadRequestError(f"Match must be LIVE to simulate deliveries (current status: {doc['status']})")

    # Check idempotency key to prevent duplicate delivery processing
    if payload.idempotencyKey:
        existing_ball = await db.balls.find_one({
            "matchId": match_id,
            "idempotencyKey": payload.idempotencyKey,
        })
        if existing_ball:
            scorecard = await build_and_sync_scorecard(db, match_id, match_doc=doc)
            return {
                "ball": serialize_ball(existing_ball),
                "scorecard": scorecard,
                "duplicate": True,
                "overCompleted": False,
                "predictionsScored": None,
            }

    effective_cycle = cycle if cycle is not None else doc.get("demoCycle")
    current_innings = int(doc.get("currentInnings", 1))
    all_balls = await get_match_balls(db, match_id, cycle=effective_cycle)
    innings_balls = [b for b in all_balls if int(b.get("innings", 1)) == current_innings]

    batting_team = doc.get("battingTeam") or doc["teamA"]["name"]
    bat_doc = doc["teamA"] if doc["teamA"]["name"] == batting_team else doc["teamB"]
    bowl_doc = doc["teamB"] if doc["teamA"]["name"] == batting_team else doc["teamA"]
    bat_players = _default_player_list(bat_doc, "BAT")
    bowl_players = _default_player_list(bowl_doc, "BOWL")

    striker = (payload.batsman or doc.get("striker") or bat_players[0]).strip()
    non_striker = (payload.nonStriker or doc.get("nonStriker") or (bat_players[1] if len(bat_players) > 1 else bat_players[0])).strip()
    bowler = (payload.bowler or doc.get("currentBowler") or bowl_players[-1]).strip()

    try:
        normalized = normalize_delivery(
            raw_runs=payload.runs,
            raw_extras_type=payload.extras.type,
            raw_extras_runs=payload.extras.runs,
            is_wicket=payload.wicket.isWicket,
            dismissal_type=payload.wicket.dismissalType,
            player_out=payload.wicket.playerOut,
            striker=striker,
        )
    except ValueError as exc:
        raise BadRequestError(str(exc))

    if normalized["wicket"]:
        normalized["wicket"]["fielder"] = payload.wicket.fielder

    over_number, ball_num_display, display_over = compute_next_ball_position(innings_balls)

    # Recover the high-water mark even after a crash before summary persistence.
    latest = await db.balls.find_one({"matchId": match_id}, sort=[("sequenceNumber", -1)])
    seq_num = max(doc.get("lastSequenceNumber", 0), latest["sequenceNumber"] if latest else 0) + 1
    seq_doc = {**doc, "lastSequenceNumber": seq_num}

    # Determine next batter if wicket fell
    new_batter = payload.newBatter.strip() if payload.newBatter else None
    if normalized["wicket"] and not new_batter:
        already_used = {b.get("batsman") for b in innings_balls} | {b.get("nonStriker") for b in innings_balls} | {striker, non_striker}
        for candidate in bat_players:
            if candidate not in already_used:
                new_batter = candidate
                break

    ball_doc = {
        "_id": uuid4().hex,
        "matchId": match_id,
        "sequenceNumber": seq_num,
        "innings": current_innings,
        "overNumber": over_number,
        "ballNumber": ball_num_display,
        "displayOver": display_over,
        "batsman": striker,
        "nonStriker": non_striker,
        "bowler": bowler,
        "runs": normalized["runs"],
        "extras": normalized["extras"],
        "totalRuns": normalized["totalRuns"],
        "isLegal": normalized["isLegal"],
        "deliveryType": normalized["deliveryType"],
        "wicket": normalized["wicket"],
        "newBatter": new_batter,
        "timestamp": datetime.now(timezone.utc),
    }
    if effective_cycle is not None:
        ball_doc["cycle"] = effective_cycle
    if payload.idempotencyKey:
        ball_doc["idempotencyKey"] = payload.idempotencyKey

    try:
        await db.balls.insert_one(ball_doc)
    except DuplicateKeyError:
        raise ConflictError("Duplicate delivery sequence detected; please retry.")

    # Lock predictions for this over as soon as the over starts!
    await lock_over_predictions(db, match_id, current_innings, over_number, effective_cycle)

    # Reconstruct full scorecard including the newly persisted delivery
    all_balls.append(ball_doc)
    scorecard = reconstruct_match_scorecard(seq_doc, all_balls)
    scorecard["demoCycle"] = effective_cycle
    scorecard["inningsHighlights"] = seq_doc.get("inningsHighlights") or {}
    active_inn = scorecard["innings"][-1]
    over_completed = bool(active_inn["lastOverCompleted"]) and normalized["isLegal"]

    # Sync match summary & active striker/non-striker/bowler
    now = datetime.now(timezone.utc)
    match_updates = {
        "currentScore": scorecard["currentScore"],
        "inningsSummary": scorecard["inningsSummary"],
        "lastSequenceNumber": seq_num,
        "striker": active_inn["striker"],
        "nonStriker": active_inn["nonStriker"],
        "currentBowler": active_inn["currentBowler"],
        "updatedAt": now,
    }
    await db.matches.update_one({"_id": match_id}, {"$set": match_updates})

    # Re-read scorecard fields with updated active players
    scorecard["striker"] = active_inn["striker"]
    scorecard["nonStriker"] = active_inn["nonStriker"]
    scorecard["currentBowler"] = active_inn["currentBowler"]

    innings_ended = bool(active_inn["isAllOut"] or active_inn["isOversComplete"] or active_inn["isTargetChased"])

    # If over finished (or innings ended via all out / target chased), evaluate predictions atomically
    predictions_scored = None
    serialized_ball = serialize_ball(ball_doc)

    # Broadcast delivery immediately over WebSocket BEFORE generating AI commentary
    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "ball",
            "matchId": match_id,
            "seq": seq_num,
            "sequenceNumber": seq_num,
            "data": {
                "ball": serialized_ball,
                "scorecard": scorecard,
                "overCompleted": over_completed,
                "predictionsScored": predictions_scored,
            },
            "timestamp": now.isoformat(),
        },
    )

    if over_completed or innings_ended:
        predictions_scored = await evaluate_over_predictions(
            db, match_id, current_innings, over_number, effective_cycle
        )

    if predictions_scored and predictions_scored.get("scoredCount", 0) > 0:
        await ws_manager.broadcast_match_event(
            match_id,
            {
                "type": "prediction_scored",
                "matchId": match_id,
                "data": predictions_scored,
                "timestamp": now.isoformat(),
            },
        )

    # Fire-and-forget asynchronous AI ball commentary (never blocks live score update!)
    asyncio.create_task(
        _async_generate_and_broadcast_commentary(
            db=db,
            match_id=match_id,
            match_title=scorecard["title"],
            batting_team=batting_team,
            ball_doc=ball_doc,
            score_summary=scorecard["currentScore"],
        )
    )

    # Fire-and-forget G2 AI innings summary (3 highlights) when an innings finishes
    if generate_summary_on_end and innings_ended:
        asyncio.create_task(
            async_generate_and_broadcast_innings_summary(
                db=db,
                match_id=match_id,
                match_title=scorecard["title"],
                innings_data=active_inn,
                cycle=effective_cycle,
            )
        )

    return {
        "ball": serialized_ball,
        "scorecard": scorecard,
        "duplicate": False,
        "overCompleted": over_completed,
        "inningsEnded": innings_ended,
        "predictionsScored": predictions_scored,
    }


@router.post("/{match_id}/simulate")
async def simulate_delivery(
    match_id: str,
    payload: SimulateBallRequest,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await execute_delivery(db=db, match_id=match_id, payload=payload)


@contract_router.post("/{match_id}/simulate")
async def simulate_delivery_contract(
    match_id: str,
    payload: SimulateBallRequest,
    _admin: dict = Depends(require_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Required contract alias: POST /api/matches/:id/simulate (admin only)."""
    return await execute_delivery(db=db, match_id=match_id, payload=payload)
