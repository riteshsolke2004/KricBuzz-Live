from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, Query, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import DESCENDING

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.exceptions import BadRequestError, RateLimitError, UnprocessableError
from app.database.mongodb import get_database
from app.schemas import ChatCreateRequest
from app.services.ai_service import moderate_chat_message
from app.services.match_service import get_match_or_404, serialize_chat
from app.services.rate_limiter import SlidingWindowRateLimiter
from app.websocket.manager import ws_manager

router = APIRouter(prefix="/api/matches", tags=["Fan Chat"])

_settings = get_settings()
chat_rate_limiter = SlidingWindowRateLimiter(
    max_requests=_settings.chat_rate_limit_max,
    window_seconds=_settings.chat_rate_limit_window_seconds,
)


@router.get("/{match_id}/chat")
async def get_chat_messages(
    match_id: str,
    limit: int = Query(default=80, ge=1, le=200),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    await get_match_or_404(db, match_id)
    docs = (
        await db.chats.find({"matchId": match_id})
        .sort("createdAt", DESCENDING)
        .to_list(length=limit)
    )
    docs.reverse()
    return [serialize_chat(d) for d in docs]


@router.post("/{match_id}/chat", status_code=status.HTTP_201_CREATED)
async def send_chat_message(
    match_id: str,
    payload: ChatCreateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    await get_match_or_404(db, match_id)

    # 1. Rate limit: max 5 messages per user per 10 seconds
    allowed, retry_after = await chat_rate_limiter.check_and_record(current_user["_id"])
    if not allowed:
        raise RateLimitError(
            f"Rate limit exceeded (max {_settings.chat_rate_limit_max} messages per "
            f"{_settings.chat_rate_limit_window_seconds}s). Try again in {retry_after}s."
        )

    try:
        message_text = payload.resolved_text()
    except ValueError as exc:
        raise BadRequestError(str(exc))

    # 2. Moderation (local safety policy + AI moderation when configured)
    mod_result = await moderate_chat_message(message_text)
    if not mod_result["approved"]:
        raise UnprocessableError(f"Message rejected: {mod_result['reason']}")

    # 3. Persist approved message in MongoDB
    chat_doc = {
        "_id": uuid4().hex,
        "matchId": match_id,
        "userId": current_user["_id"],
        "username": current_user["username"],
        "message": message_text,
        "moderationStatus": "APPROVED",
        "moderationProvider": mod_result["provider"],
        "createdAt": datetime.now(timezone.utc),
    }
    await db.chats.insert_one(chat_doc)
    serialized = serialize_chat(chat_doc)

    # 4. Broadcast live via WebSockets
    await ws_manager.broadcast_match_event(
        match_id,
        {
            "type": "chat",
            "matchId": match_id,
            "data": serialized,
        },
    )
    return serialized
