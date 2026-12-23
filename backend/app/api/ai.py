from fastapi import APIRouter, Depends
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import get_settings
from app.database.mongodb import get_database
from app.schemas import AIAskRequest, AIModerateRequest
from app.services.ai_service import ask_match_assistant, moderate_chat_message
from app.services.match_service import build_and_sync_scorecard, get_match_balls, get_match_or_404

router = APIRouter(prefix="/api/ai", tags=["AI Assistant"])


@router.get("/status")
async def ai_status():
    settings = get_settings()
    active_provider = None
    if settings.ai_provider.lower() == "gemini" and settings.has_gemini:
        active_provider = "GEMINI"
    elif settings.ai_provider.lower() == "groq" and settings.has_groq:
        active_provider = "GROQ"
    elif settings.ai_provider.lower() == "auto":
        if settings.has_gemini:
            active_provider = "GEMINI"
        elif settings.has_groq:
            active_provider = "GROQ"
    return {
        "configured": active_provider is not None,
        "provider": active_provider or "GROUNDED_FALLBACK",
        "hasGemini": settings.has_gemini,
        "hasGroq": settings.has_groq,
    }


@router.post("/ask")
async def ask_ai(
    payload: AIAskRequest,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_match_or_404(db, payload.matchId)
    scorecard = await build_and_sync_scorecard(db, payload.matchId, match_doc=doc)
    balls = await get_match_balls(db, payload.matchId)
    result = await ask_match_assistant(
        question=payload.question,
        scorecard=scorecard,
        recent_balls=balls[-24:],
    )
    return {
        "matchId": payload.matchId,
        "question": payload.question,
        **result,
    }


@router.post("/moderate")
async def moderate_text(payload: AIModerateRequest):
    return await moderate_chat_message(payload.message)
