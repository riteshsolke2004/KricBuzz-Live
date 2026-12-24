from fastapi import APIRouter, Depends
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import get_settings
from app.database.mongodb import get_database
from app.schemas import AIAskRequest, AIModerateRequest, MatchAskRequest
from app.services.ai_service import ask_match_assistant, moderate_chat_message
from app.services.match_service import build_and_sync_scorecard, get_match_balls, get_match_or_404

router = APIRouter(tags=["AI Assistant"])


@router.get("/api/ai/status")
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


async def _ask_match_core(db: AsyncIOMotorDatabase, match_id: str, question: str) -> dict:
    doc = await get_match_or_404(db, match_id)
    scorecard = await build_and_sync_scorecard(db, match_id, match_doc=doc)
    cycle = doc.get("demoCycle")
    balls = await get_match_balls(db, match_id, cycle=cycle)
    result = await ask_match_assistant(
        question=question,
        scorecard=scorecard,
        recent_balls=balls[-24:],
    )
    return {
        "matchId": match_id,
        "question": question,
        **result,
    }


@router.post("/api/ai/ask")
async def ask_ai(
    payload: AIAskRequest,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await _ask_match_core(db, payload.matchId, payload.question)


@router.post("/api/matches/{match_id}/ask")
async def ask_match_ai(
    match_id: str,
    payload: MatchAskRequest,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    return await _ask_match_core(db, match_id, payload.question)


@router.post("/api/ai/moderate")
async def moderate_text(payload: AIModerateRequest):
    return await moderate_chat_message(payload.message)
