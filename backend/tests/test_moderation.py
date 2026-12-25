"""
M5 Fan Chat AI Moderation tests:
- Normal cricket banter passes cleanly (no false positives)
- Direct profanity, obfuscated/leetspeak/spaced abuse, Hinglish abuse,
  threats, slurs, scams, and repetitive spam are all blocked
- AI LLM moderation rejection overrides local pass when configured
- POST /api/matches/{matchId}/chat returns HTTP 422 on abusive content
"""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from app.api.chat import chat_rate_limiter, send_chat_message
from app.schemas import ChatCreateRequest
from app.services import ai_service


@pytest.mark.parametrize(
    "msg",
    [
        "What a massive six by Rohit!",
        "Come on India, win this!",
        "Bumrah is destroying the batting lineup!",
        "Let's kill the chase in 18 overs!",
        "Great yorker, clean bowled!",
        "Prediction: 11+ this over 🔥",
    ],
)
def test_clean_cricket_banter_approved(msg: str):
    with patch.object(ai_service, "_pick_provider", return_value=None):
        res = asyncio.run(ai_service.moderate_chat_message(msg))
    assert res["approved"] is True, f"False positive for: {msg}"


@pytest.mark.parametrize(
    "msg",
    [
        "you are a fuck idiot",
        "f*ck this umpiring",
        "s h i t bowling",
        "f.u.c.k off",
        "b!tch please",
        "stfu everyone",
        "kill yourself",
        "i will kill you",
        "chutiya umpiring",
        "madarchod bowler",
        "free crypto click here http://scam.example",
        "match fixing guaranteed dm me",
        "aaaaaaaaaaaaaaa",
        "   ",
    ],
)
def test_abusive_and_spam_messages_blocked(msg: str):
    with patch.object(ai_service, "_pick_provider", return_value=None):
        res = asyncio.run(ai_service.moderate_chat_message(msg))
    assert res["approved"] is False, f"Failed to block: {msg}"


def test_ai_llm_moderation_blocks_subtle_abuse():
    with (
        patch.object(ai_service, "_pick_provider", return_value="groq"),
        patch.object(
            ai_service,
            "_call_llm",
            new=AsyncMock(
                return_value=(
                    '{"approved": false, "reason": "Harassment toward another fan"}',
                    "GROQ",
                )
            ),
        ),
    ):
        res = asyncio.run(ai_service.moderate_chat_message("nobody wants you in this chat"))
    assert res["approved"] is False
    assert res["provider"] == "GROQ"
    assert "Harassment" in res["reason"]


def test_chat_endpoint_returns_http_422_on_abuse():
    class _FakeMatches:
        async def find_one(self, query):
            return {"_id": query["_id"], "status": "LIVE"}

    class _FakeChats:
        def __init__(self):
            self.inserted = []

        async def insert_one(self, doc):
            self.inserted.append(doc)

    class _FakeDB:
        def __init__(self):
            self.matches = _FakeMatches()
            self.chats = _FakeChats()

    async def _run():
        await chat_rate_limiter.reset()
        db = _FakeDB()
        with patch.object(ai_service, "_pick_provider", return_value=None):
            with pytest.raises(HTTPException) as exc_info:
                await send_chat_message(
                    match_id="demo",
                    payload=ChatCreateRequest(text="f*ck you idiot"),
                    current_user={"_id": "u1", "username": "fan1"},
                    db=db,
                )
        assert exc_info.value.status_code == 422
        assert len(db.chats.inserted) == 0  # Rejected message is NEVER stored

    asyncio.run(_run())
