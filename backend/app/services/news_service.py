"""
Real-time CRICKET-ONLY News aggregation & push service.

Fetches live RSS feeds from verified cricket publishers concurrently:
- ESPNcricinfo
- BBC Sport Cricket
- Wisden Cricket
- NDTV Sports Cricket
- CricTracker

Caches articles in MongoDB (60s TTL), purges any non-cricket docs, runs a
background sync loop broadcasting newly arrived stories over `/ws/news`,
and builds grounded Quick Briefs via Groq AI (with RSS excerpt fallback).
"""

from __future__ import annotations

import asyncio
import hashlib
import html
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

import httpx
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import DESCENDING

from app.core.exceptions import NotFoundError
from app.services.ai_service import _call_llm
from app.websocket.news_hub import news_ws_hub

logger = logging.getLogger("cricketlive.news")

NEWS_CACHE_TTL_SECONDS = 60
NEWS_POLL_INTERVAL_SECONDS = 60

# Strictly CRICKET-ONLY live RSS feeds
RSS_FEEDS = [
    {
        "source": "ESPNcricinfo",
        "category": "CRICKET",
        "url": "https://www.espncricinfo.com/rss/content/story/feeds/0.xml",
        "limit": 24,
    },
    {
        "source": "BBC Sport",
        "category": "CRICKET",
        "url": "https://feeds.bbci.co.uk/sport/cricket/rss.xml",
        "limit": 20,
    },
    {
        "source": "Wisden",
        "category": "CRICKET",
        "url": "https://www.wisden.com/feed",
        "limit": 18,
    },
    {
        "source": "NDTV Sports",
        "category": "CRICKET",
        "url": "https://feeds.feedburner.com/ndtvsports-cricket",
        "limit": 18,
    },
    {
        "source": "CricTracker",
        "category": "CRICKET",
        "url": "https://www.crictracker.com/feed/",
        "limit": 18,
    },
]

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_SPACE_RE = re.compile(r"\s+")
_IMG_SRC_RE = re.compile(r'<img[^>]+src=["\']([^"\']+)["\']', re.IGNORECASE)
_MRSS_NS = "{http://search.yahoo.com/mrss/}"


def _clean_text(raw: Optional[str]) -> str:
    if not raw:
        return ""
    text = html.unescape(_HTML_TAG_RE.sub(" ", raw))
    return _SPACE_RE.sub(" ", text).strip()


def _normalize_image_url(url: Optional[str]) -> Optional[str]:
    if not url:
        return None
    u = url.strip()
    if u.startswith("http://"):
        u = "https://" + u[len("http://"):]
    # Upgrade BBC Sport 240px thumbnails to crisp 800px HD images
    if "ichef.bbci.co.uk" in u and "/240/" in u:
        u = u.replace("/240/", "/800/")
    parsed = urlparse(u)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    return u


def _extract_image(item: ET.Element, raw_desc: str) -> Optional[str]:
    # ESPNcricinfo custom coverImages tag
    cover = item.findtext("coverImages")
    if cover:
        return _normalize_image_url(cover)

    # NDTV / WordPress storyimage / image tags
    for tag_name in ("storyimage", "image"):
        val = item.findtext(tag_name)
        if val and val.strip().startswith(("http://", "https://")):
            return _normalize_image_url(val)

    # Standard MRSS thumbnail / content / enclosure tags (BBC, CricTracker, Wisden, etc.)
    for tag in (f"{_MRSS_NS}thumbnail", f"{_MRSS_NS}content", "enclosure"):
        el = item.find(tag)
        if el is not None and el.attrib.get("url"):
            img = _normalize_image_url(el.attrib.get("url"))
            if img:
                return img

    match = _IMG_SRC_RE.search(raw_desc or "")
    if match:
        return _normalize_image_url(match.group(1))
    return None


def _parse_pub_date(raw_date: Optional[str]) -> datetime:
    if not raw_date:
        return datetime.now(timezone.utc)
    try:
        dt = parsedate_to_datetime(raw_date.strip())
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return datetime.now(timezone.utc)


def _article_id(link: str, title: str) -> str:
    seed = (link or title).split("?")[0].strip().lower()
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:20]


def _parse_feed_xml(xml_bytes: bytes, source: str, limit: int) -> List[Dict[str, Any]]:
    root = ET.fromstring(xml_bytes)
    items = root.findall(".//item")
    now = datetime.now(timezone.utc)
    articles: List[Dict[str, Any]] = []

    for item in items[:limit]:
        title = _clean_text(item.findtext("title"))
        raw_desc = item.findtext("description") or ""
        summary = _clean_text(raw_desc)
        link = (item.findtext("url") or item.findtext("link") or "").strip()
        if not title or not link:
            continue

        if link.startswith("http://"):
            link = "https://" + link[len("http://"):]
        parsed_link = urlparse(link)
        if parsed_link.scheme not in ("http", "https"):
            continue

        pub_dt = _parse_pub_date(item.findtext("pubDate"))
        img_url = _extract_image(item, raw_desc)
        art_id = _article_id(link, title)
        word_count = max(120, len(summary.split()) * 6)
        read_mins = max(1, min(6, round(word_count / 180)))

        articles.append({
            "_id": art_id,
            "title": title,
            "summary": summary or title,
            "link": link,
            "imageUrl": img_url,
            "source": source,
            "category": "CRICKET",
            "publishedAt": pub_dt,
            "readTimeMinutes": read_mins,
            "fetchedAt": now,
        })
    return articles


async def _fetch_single_feed(
    client: httpx.AsyncClient,
    feed_cfg: Dict[str, Any],
) -> List[Dict[str, Any]]:
    try:
        resp = await client.get(feed_cfg["url"])
        resp.raise_for_status()
        return _parse_feed_xml(
            resp.content,
            source=feed_cfg["source"],
            limit=int(feed_cfg["limit"]),
        )
    except Exception as exc:
        logger.warning("Cricket RSS feed '%s' failed: %s", feed_cfg["source"], exc)
        return []


def serialize_article(doc: Dict[str, Any]) -> Dict[str, Any]:
    pub = doc.get("publishedAt")
    fetched = doc.get("fetchedAt")
    return {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "summary": doc.get("summary", ""),
        "link": doc["link"],
        "imageUrl": doc.get("imageUrl"),
        "source": doc.get("source", "Cricket Desk"),
        "category": "CRICKET",
        "publishedAt": pub.isoformat() if isinstance(pub, datetime) else pub,
        "readTimeMinutes": int(doc.get("readTimeMinutes", 2)),
        "fetchedAt": fetched.isoformat() if isinstance(fetched, datetime) else fetched,
        "brief": doc.get("brief"),
        "briefSource": doc.get("briefSource"),
    }


async def refresh_news_feeds(db: AsyncIOMotorDatabase) -> Tuple[int, List[Dict[str, Any]]]:
    """
    Fetch all real-time cricket RSS feeds concurrently, remove any non-cricket
    cached docs, upsert into MongoDB, and return (new_count, newly_inserted_articles).
    """
    # Strictly purge any leftover non-cricket articles
    await db.news.delete_many({"category": {"$ne": "CRICKET"}})

    async with httpx.AsyncClient(
        timeout=10.0,
        follow_redirects=True,
        headers={"User-Agent": "CricketLive/1.0 (+https://github.com/riteshsolke2004/KricBuzz-Live)"},
    ) as client:
        batches = await asyncio.gather(*(_fetch_single_feed(client, cfg) for cfg in RSS_FEEDS))

    now = datetime.now(timezone.utc)
    seen_ids = set()
    new_articles: List[Dict[str, Any]] = []

    for batch in batches:
        for art in batch:
            art_id = art["_id"]
            if art_id in seen_ids:
                continue
            seen_ids.add(art_id)
            update_fields = {k: v for k, v in art.items() if k != "_id"}
            res = await db.news.update_one(
                {"_id": art_id},
                {
                    "$set": update_fields,
                    "$setOnInsert": {"createdAt": now},
                },
                upsert=True,
            )
            if res.upserted_id is not None:
                new_articles.append(serialize_article(art))

    await db.api_usage.update_one(
        {"_id": "news_cache_meta"},
        {"$set": {"lastFetchedAt": now, "lastCount": len(seen_ids), "lastNewCount": len(new_articles)}},
        upsert=True,
    )

    if new_articles:
        new_articles.sort(key=lambda a: a.get("publishedAt") or "", reverse=True)
        await news_ws_hub.broadcast({
            "type": "news_update",
            "newCount": len(new_articles),
            "articles": new_articles[:15],
            "lastFetchedAt": now.isoformat(),
        })

    return len(new_articles), new_articles


async def list_news(
    db: AsyncIOMotorDatabase,
    source: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 40,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    meta = await db.api_usage.find_one({"_id": "news_cache_meta"}) or {}
    last_fetched: Optional[datetime] = meta.get("lastFetchedAt")
    now = datetime.now(timezone.utc)
    is_stale = (
        force_refresh
        or last_fetched is None
        or (
            (last_fetched.replace(tzinfo=timezone.utc) if last_fetched.tzinfo is None else last_fetched)
            < now - timedelta(seconds=NEWS_CACHE_TTL_SECONDS)
        )
    )

    new_count = 0
    if is_stale:
        new_count, _ = await refresh_news_feeds(db)
        meta = await db.api_usage.find_one({"_id": "news_cache_meta"}) or {}
        last_fetched = meta.get("lastFetchedAt")

    query: Dict[str, Any] = {"category": "CRICKET"}
    if source and source.upper() != "ALL":
        query["source"] = source
    if search and search.strip():
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        query["$or"] = [{"title": rx}, {"summary": rx}, {"source": rx}]

    docs = await db.news.find(query).sort("publishedAt", DESCENDING).to_list(length=limit)
    available_sources = sorted({cfg["source"] for cfg in RSS_FEEDS})

    return {
        "articles": [serialize_article(d) for d in docs],
        "count": len(docs),
        "newCount": new_count,
        "sources": available_sources,
        "lastFetchedAt": last_fetched.isoformat() if isinstance(last_fetched, datetime) else None,
    }


async def get_article_or_404(db: AsyncIOMotorDatabase, article_id: str) -> Dict[str, Any]:
    doc = await db.news.find_one({"_id": article_id, "category": "CRICKET"})
    if not doc:
        raise NotFoundError("Cricket news article not found")
    return doc


async def generate_article_brief(db: AsyncIOMotorDatabase, article_id: str) -> Dict[str, Any]:
    """
    Generate and cache a concise, grounded brief summary & key takeaways
    for a cricket article using Groq/Gemini (with clean RSS excerpt fallback).
    """
    doc = await get_article_or_404(db, article_id)
    if doc.get("brief") and doc.get("briefSource"):
        return {
            "id": article_id,
            "brief": doc["brief"],
            "source": doc["briefSource"],
            "article": serialize_article(doc),
        }

    title = doc["title"]
    summary = doc.get("summary", "")
    publisher = doc.get("source", "Cricket News")

    system_prompt = (
        "You are a concise cricket news editor. Write a crisp brief for the article using ONLY "
        "the headline, source, and excerpt below. Do NOT invent scores, quotes, dates, or facts "
        "not explicitly present. Return plain text with:\n"
        "- A 2-sentence overview paragraph.\n"
        "- Then 3 short bullet points starting with '• ' highlighting the key takeaways."
    )
    user_prompt = f"Source: {publisher}\nHeadline: {title}\nExcerpt: {summary}"

    llm_text, provider = await _call_llm(system_prompt, user_prompt, max_tokens=240)
    if llm_text and provider:
        brief_text = llm_text
        brief_source = provider
    else:
        brief_text = (
            f"{summary}\n\n"
            f"• Reported by {publisher}.\n"
            f"• Headline: {title}.\n"
            f"• Open the original article below for full coverage."
        )
        brief_source = "RSS_EXCERPT"

    await db.news.update_one(
        {"_id": article_id},
        {"$set": {"brief": brief_text, "briefSource": brief_source}},
    )
    updated = await db.news.find_one({"_id": article_id})
    return {
        "id": article_id,
        "brief": brief_text,
        "source": brief_source,
        "article": serialize_article(updated),
    }


async def run_news_sync_loop(db: AsyncIOMotorDatabase) -> None:
    """
    Background real-time cricket news poller.
    Checks live RSS feeds every 60 seconds and immediately broadcasts any
    brand-new cricket articles over `/ws/news`.
    """
    logger.info("Starting real-time cricket news sync loop (interval=%ss)", NEWS_POLL_INTERVAL_SECONDS)
    while True:
        try:
            new_count, _ = await refresh_news_feeds(db)
            if new_count > 0:
                logger.info("Broadcasted %d new real-time cricket news article(s)", new_count)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Background news refresh failed: %s", exc)
        await asyncio.sleep(NEWS_POLL_INTERVAL_SECONDS)
