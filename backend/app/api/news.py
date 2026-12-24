from typing import Optional

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.database.mongodb import get_database
from app.services.news_service import (
    generate_article_brief,
    get_article_or_404,
    list_news,
    serialize_article,
)

router = APIRouter(prefix="/api/news", tags=["Cricket News"])


@router.get("")
async def get_cricket_news(
    source: Optional[str] = Query(default="ALL"),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=40, ge=1, le=100),
    refresh: bool = Query(default=False),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Fetch real-time cricket-only news from live RSS feeds (cached 60s, pushed live via /ws/news)."""
    return await list_news(
        db=db,
        source=source,
        search=search,
        limit=limit,
        force_refresh=refresh,
    )


@router.get("/{article_id}")
async def get_news_article(
    article_id: str,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await get_article_or_404(db, article_id)
    return serialize_article(doc)


@router.post("/{article_id}/brief")
async def get_news_brief(
    article_id: str,
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    """Return a concise grounded brief summary for the clicked cricket news article."""
    return await generate_article_brief(db, article_id)
