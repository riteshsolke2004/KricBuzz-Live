from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING, IndexModel


async def ensure_indexes(db: AsyncIOMotorDatabase) -> None:
    """Create all required unique constraints and query performance indexes."""
    await db.users.create_indexes([
        IndexModel([("email", ASCENDING)], unique=True, name="uq_users_email"),
        IndexModel([("usernameLower", ASCENDING)], unique=True, name="uq_users_username_lower"),
        IndexModel([("totalPoints", DESCENDING)], name="idx_users_total_points"),
    ])

    await db.matches.create_indexes([
        IndexModel([("status", ASCENDING), ("scheduledAt", ASCENDING)], name="idx_matches_status_sched"),
        IndexModel([("updatedAt", DESCENDING)], name="idx_matches_updated"),
        IndexModel(
            [("externalMatchId", ASCENDING)],
            unique=True,
            partialFilterExpression={"externalMatchId": {"$type": "string"}},
            name="uq_matches_external_id",
        ),
    ])

    await db.balls.create_indexes([
        IndexModel([("matchId", 1), ("cycle", 1), ("sequenceNumber", 1)]),
        IndexModel(
            [("matchId", ASCENDING), ("sequenceNumber", ASCENDING)],
            unique=True,
            name="uq_balls_match_seq",
        ),
        IndexModel(
            [("matchId", ASCENDING), ("innings", ASCENDING), ("overNumber", ASCENDING)],
            name="idx_balls_match_innings_over",
        ),
        IndexModel(
            [("matchId", ASCENDING), ("idempotencyKey", ASCENDING)],
            unique=True,
            partialFilterExpression={"idempotencyKey": {"$type": "string"}},
            name="uq_balls_match_idempotency",
        ),
        IndexModel(
            [("matchId", ASCENDING), ("externalBallId", ASCENDING)],
            unique=True,
            partialFilterExpression={"externalBallId": {"$type": "string"}},
            name="uq_balls_match_external_id",
        ),
    ])

    await db.predictions.create_indexes([
        IndexModel(
            [
                ("userId", ASCENDING),
                ("cycle", ASCENDING),
                ("matchId", ASCENDING),
                ("innings", ASCENDING),
                ("overNumber", ASCENDING),
            ],
            unique=True,
            name="uq_predictions_cycle_over",
        ),
        IndexModel(
            [("matchId", ASCENDING), ("innings", ASCENDING), ("overNumber", ASCENDING), ("status", ASCENDING)],
            name="idx_predictions_match_over_status",
        ),
        IndexModel([("userId", ASCENDING), ("createdAt", DESCENDING)], name="idx_predictions_user_created"),
    ])

    # Install the replacement constraint before removing the legacy, stricter one.
    if "uq_predictions_user_over" in await db.predictions.index_information():
        await db.predictions.drop_index("uq_predictions_user_over")

    await db.chats.create_indexes([
        IndexModel([("matchId", ASCENDING), ("createdAt", DESCENDING)], name="idx_chats_match_created"),
    ])

    await db.commentary.create_indexes([
        IndexModel(
            [("matchId", ASCENDING), ("sequenceNumber", ASCENDING)],
            unique=True,
            name="uq_commentary_match_seq",
        ),
        IndexModel([("matchId", ASCENDING), ("sequenceNumber", DESCENDING)], name="idx_commentary_match_seq_desc"),
    ])

    await db.news.create_indexes([
        IndexModel([("publishedAt", DESCENDING)], name="idx_news_published"),
        IndexModel([("category", ASCENDING), ("publishedAt", DESCENDING)], name="idx_news_category_published"),
    ])
