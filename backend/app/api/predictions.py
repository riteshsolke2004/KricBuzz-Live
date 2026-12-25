from app.services.match_lock import serialized_write
from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError

from app.api.deps import get_current_user
from app.core.exceptions import BadRequestError, ConflictError
from app.database.mongodb import get_database
from app.schemas import MatchPredictionRequest, PredictionCreateRequest
from app.services.match_service import (
    get_match_or_404,
    serialize_prediction,
)

router = APIRouter(tags=["Predictions & Leaderboard"])


@serialized_write
async def _submit_prediction_core(
    db: AsyncIOMotorDatabase,
    current_user: dict,
    match_id: str,
    innings: int,
    over_number: int,
    predicted_bucket: str,
) -> dict:
    match_doc = await get_match_or_404(db, match_id)
    if match_doc["status"] == "COMPLETED":
        raise BadRequestError("Predictions are closed for completed matches")

    total_overs = int(match_doc.get("totalOvers", 20))
    if over_number > total_overs:
        raise BadRequestError(f"Over number cannot exceed match length ({total_overs} overs)")

    cycle = match_doc.get("demoCycle")
    # Check if over has already started (any ball recorded for that innings + overNumber in active cycle)
    over_query: dict = {
        "matchId": match_id,
        "innings": innings,
        "overNumber": over_number,
    }
    if cycle is not None:
        over_query["cycle"] = cycle
    existing_over_ball = await db.balls.find_one(over_query)
    if existing_over_ball is not None:
        raise ConflictError(
            f"Over {over_number} has already started. Predictions for this over are locked."
        )

    # Also block predicting past innings
    if int(match_doc.get("currentInnings", 1)) > innings:
        raise ConflictError(f"Innings {innings} has already ended.")

    now = datetime.now(timezone.utc)
    pred_doc = {
        "_id": uuid4().hex,
        "userId": current_user["_id"],
        "username": current_user["username"],
        "matchId": match_id,
        "innings": innings,
        "overNumber": over_number,
        "predictedBucket": predicted_bucket,
        "actualRuns": None,
        "actualBucket": None,
        "pointsAwarded": None,
        "status": "PENDING",
        "scoredAt": None,
        "createdAt": now,
    }
    if cycle is not None:
        pred_doc["cycle"] = cycle

    try:
        await db.predictions.insert_one(pred_doc)
    except DuplicateKeyError:
        raise ConflictError(
            f"You have already submitted a prediction for Innings {innings}, Over {over_number}."
        )

    return serialize_prediction(pred_doc)


@router.post("/api/predictions", status_code=status.HTTP_201_CREATED)
async def submit_prediction(
    payload: PredictionCreateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await _submit_prediction_core(
        db=db,
        current_user=current_user,
        match_id=payload.matchId,
        innings=payload.innings,
        over_number=payload.overNumber,
        predicted_bucket=payload.predictedBucket,
    )


@router.post("/api/matches/{match_id}/predictions", status_code=status.HTTP_201_CREATED)
async def submit_match_prediction(
    match_id: str,
    payload: MatchPredictionRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await _submit_prediction_core(
        db=db,
        current_user=current_user,
        match_id=match_id,
        innings=payload.innings,
        over_number=payload.over,
        predicted_bucket=payload.bucket,
    )


@router.get("/api/predictions/me")
async def get_my_predictions(
    match_id: Optional[str] = Query(default=None, alias="matchId"),
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    query: dict = {"userId": current_user["_id"]}
    if match_id:
        query["matchId"] = match_id
    docs = await db.predictions.find(query).sort("createdAt", DESCENDING).to_list(length=200)
    return [serialize_prediction(d) for d in docs]


@router.get("/api/matches/{match_id}/predictions")
async def get_match_predictions(
    match_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    match = await get_match_or_404(db, match_id)
    docs = (
        await db.predictions.find({"matchId": match_id, "userId": current_user["_id"], "cycle": match.get("demoCycle")})
        .sort([("innings", -1), ("overNumber", -1)])
        .to_list(length=200)
    )
    return [serialize_prediction(d) for d in docs]


@router.get("/api/matches/{match_id}/leaderboard")
async def get_match_leaderboard(
    match_id: str,
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await get_leaderboard(match_id=match_id, limit=limit, db=db)


@router.get("/api/leaderboard")
async def get_leaderboard(
    match_id: Optional[str] = Query(default=None, alias="matchId"),
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """
    Leaderboard sorted by total points descending with consistent competition ranking for ties.
    Supports both overall leaderboard and match-specific leaderboard.
    """
    if match_id:
        await get_match_or_404(db, match_id)
        pipeline = [
            {"$match": {"matchId": match_id}},
            {
                "$group": {
                    "_id": "$userId",
                    "username": {"$first": "$username"},
                    "totalPoints": {
                        "$sum": {"$cond": [{"$eq": ["$status", "SCORED"]}, {"$ifNull": ["$pointsAwarded", 0]}, 0]}
                    },
                    "totalPredictions": {"$sum": 1},
                    "scoredPredictions": {"$sum": {"$cond": [{"$eq": ["$status", "SCORED"]}, 1, 0]}},
                    "correctPredictions": {
                        "$sum": {"$cond": [{"$eq": ["$pointsAwarded", 10]}, 1, 0]}
                    },
                }
            },
            {"$sort": {"totalPoints": -1, "correctPredictions": -1, "username": 1}},
            {"$limit": limit},
        ]
        rows = await db.predictions.aggregate(pipeline).to_list(length=limit)
    else:
        pipeline = [
            {
                "$lookup": {
                    "from": "predictions",
                    "localField": "_id",
                    "foreignField": "userId",
                    "as": "preds",
                }
            },
            {
                "$project": {
                    "_id": 1,
                    "username": 1,
                    "totalPoints": {"$ifNull": ["$totalPoints", 0]},
                    "totalPredictions": {"$size": "$preds"},
                    "scoredPredictions": {
                        "$size": {
                            "$filter": {
                                "input": "$preds",
                                "as": "p",
                                "cond": {"$eq": ["$$p.status", "SCORED"]},
                            }
                        }
                    },
                    "correctPredictions": {
                        "$size": {
                            "$filter": {
                                "input": "$preds",
                                "as": "p",
                                "cond": {"$eq": ["$$p.pointsAwarded", 10]},
                            }
                        }
                    },
                }
            },
            {"$match": {"$or": [{"totalPoints": {"$gt": 0}}, {"totalPredictions": {"$gt": 0}}]}},
            {"$sort": {"totalPoints": -1, "correctPredictions": -1, "username": 1}},
            {"$limit": limit},
        ]
        rows = await db.users.aggregate(pipeline).to_list(length=limit)

    # Consistent competition ranking (1, 1, 3, 4...) for ties
    result = []
    prev_points = None
    current_rank = 0
    for idx, row in enumerate(rows, start=1):
        pts = int(row.get("totalPoints", 0))
        if prev_points is None or pts != prev_points:
            current_rank = idx
            prev_points = pts
        scored = int(row.get("scoredPredictions", 0))
        correct = int(row.get("correctPredictions", 0))
        accuracy = round((correct / scored) * 100.0, 1) if scored > 0 else 0.0
        result.append({
            "rank": current_rank,
            "userId": str(row["_id"]),
            "username": row.get("username", "User"),
            "totalPoints": pts,
            "totalPredictions": int(row.get("totalPredictions", 0)),
            "scoredPredictions": scored,
            "correctPredictions": correct,
            "accuracy": accuracy,
        })

    return {
        "scope": "match" if match_id else "overall",
        "matchId": match_id,
        "entries": result,
    }
