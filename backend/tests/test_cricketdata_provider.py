"""
Tests for CricketData.org (CricAPI) adapter, quota safety guard,
idempotent match upsert, scorecard normalization, and admin endpoint protection.
Uses mocked httpx responses so ZERO real API hits are spent.
"""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.security import hash_password
from app.database.mongodb import mongo
from app.main import app
from app.services.live_sync_service import sync_current_matches, sync_match_details
from app.services.providers.cricketdata import (
    CricketDataError,
    CricketDataProvider,
    _today_usage_id,
    normalize_cricapi_cricscore,
    normalize_cricapi_match,
    normalize_cricapi_scorecard,
)

SAMPLE_CRICSCORE = {
    "status": "success",
    "info": {"hitsToday": 12, "hitsUsed": 1, "hitsLimit": 100},
    "data": [
        {
            "id": "ext-match-101",
            "dateTimeGMT": "2026-12-24T13:30:00",
            "matchType": "t20",
            "status": "India opt to bowl",
            "ms": "live",
            "t1": "England [ENG]",
            "t2": "India [IND]",
            "t1s": "165/6 (20)",
            "t2s": "138/3 (17)",
            "t1img": "https://example.com/eng.png",
            "t2img": "https://example.com/ind.png",
            "series": "England tour of India, 2026",
        }
    ],
}

SAMPLE_CURRENT_MATCHES = {
    "apikey": "test",
    "status": "success",
    "info": {"hitsToday": 12, "hitsLimit": 100},
    "data": [
        {
            "id": "ext-match-101",
            "name": "India vs England, 3rd T20I",
            "matchType": "t20",
            "status": "India need 28 runs in 18 balls",
            "venue": "Narendra Modi Stadium, Ahmedabad",
            "dateTimeGMT": "2026-12-23T13:30:00",
            "teams": ["India", "England"],
            "tossWinner": "India",
            "tossChoice": "bowl",
            "teamInfo": [
                {"name": "India", "shortname": "IND", "img": "https://example.com/ind.png"},
                {"name": "England", "shortname": "ENG", "img": "https://example.com/eng.png"},
            ],
            "score": [
                {"r": 165, "w": 6, "o": 20, "inning": "England Inning 1"},
                {"r": 138, "w": 3, "o": 17, "inning": "India Inning 2"},
            ],
            "matchStarted": True,
            "matchEnded": False,
        }
    ],
}

SAMPLE_SCORECARD = {
    "status": "success",
    "info": {"hitsToday": 13, "hitsLimit": 100},
    "data": {
        "id": "ext-match-101",
        "status": "India need 28 runs in 18 balls",
        "matchStarted": True,
        "matchEnded": False,
        "score": [
            {"r": 165, "w": 6, "o": 20, "inning": "England Inning 1"},
            {"r": 138, "w": 3, "o": 17, "inning": "India Inning 2"},
        ],
        "scorecard": [
            {
                "inning": "England Inning 1",
                "batting": [
                    {"batsman": {"name": "Jos Buttler"}, "r": 58, "b": 38, "4s": 6, "6s": 2, "sr": 152.63, "dismissal-text": "c Rohit b Bumrah"}
                ],
                "bowling": [
                    {"bowler": {"name": "Jasprit Bumrah"}, "o": 4, "m": 0, "r": 24, "w": 2, "wd": 1, "nb": 0, "eco": 6.0}
                ],
                "extras": {"r": 7, "b": 0, "lb": 2, "w": 4, "nb": 1},
            },
            {
                "inning": "India Inning 2",
                "batting": [
                    {"batsman": {"name": "Virat Kohli"}, "r": 64, "b": 42, "4s": 7, "6s": 1, "sr": 152.38, "dismissal-text": "not out"}
                ],
                "bowling": [
                    {"bowler": {"name": "Jofra Archer"}, "o": 3, "m": 0, "r": 29, "w": 1, "wd": 2, "nb": 0, "eco": 9.67}
                ],
                "extras": {"r": 5, "b": 1, "lb": 1, "w": 3, "nb": 0},
            },
        ],
    },
}


SAMPLE_MATCH_INFO = {
    "status": "success",
    "info": {"hitsToday": 13, "hitsUsed": 1, "hitsLimit": 100},
    "data": {
        **SAMPLE_CURRENT_MATCHES["data"][0],
        "tossWinner": "india",
        "tossChoice": "bowl",
        "matchWinner": None,
        "hasSquad": False,
        "fantasyEnabled": True,
        "bbbEnabled": False,
    },
}


def test_normalize_cricapi_match_and_scorecard():
    norm = normalize_cricapi_match(SAMPLE_CURRENT_MATCHES["data"][0])
    assert norm["externalMatchId"] == "ext-match-101"
    assert norm["status"] == "LIVE"
    assert norm["matchFormat"] == "T20"
    assert norm["currentInnings"] == 2
    assert norm["battingTeam"] == "India"
    assert norm["target"] == 166
    assert norm["currentScore"]["runs"] == 138
    assert norm["currentScore"]["wickets"] == 3
    assert norm["currentScore"]["overs"] == "17.0"
    assert norm["currentScore"]["runsRequired"] == 28
    assert norm["isSimulated"] is False
    assert norm["dataSource"] == "LIVE_API"
    assert norm["tossWinner"] == "India"
    assert norm["tossDecision"] == "FIELD"
    assert norm["tossText"] == "India won the toss and elected to field"

    sc = normalize_cricapi_scorecard({"_id": "cricapi-ext-match-101", **norm}, SAMPLE_SCORECARD["data"])
    assert len(sc["innings"]) == 2
    assert sc["innings"][0]["batting"][0]["name"] == "Jos Buttler"
    assert sc["innings"][1]["batting"][0]["name"] == "Virat Kohli"
    assert sc["striker"] == "Virat Kohli"
    assert sc["dataSource"] == "LIVE_API"


def test_sync_quota_dedup_and_admin_guard():
    s = get_settings()
    test_db = f"cricketlive_cdtest_{uuid4().hex[:8]}"
    orig_db, orig_key, orig_budget = s.mongodb_db, s.cricketdata_api_key, s.cricketdata_daily_budget
    s.mongodb_db = test_db
    s.cricketdata_api_key = "fake-key-for-mock-test"
    s.cricketdata_daily_budget = 3

    def _handler(request: httpx.Request) -> httpx.Response:
        if "cricScore" in str(request.url):
            return httpx.Response(200, json=SAMPLE_CRICSCORE)
        if "currentMatches" in str(request.url):
            return httpx.Response(200, json=SAMPLE_CURRENT_MATCHES)
        if "match_info" in str(request.url):
            return httpx.Response(200, json=SAMPLE_MATCH_INFO)
        if "match_scorecard" in str(request.url):
            return httpx.Response(200, json=SAMPLE_SCORECARD)
        return httpx.Response(404, json={"status": "failure", "reason": "not found"})

    with TestClient(app) as client:
        try:
            async def _setup():
                db = mongo.get_db()
                await db.users.insert_one({
                    "_id": "cd-admin",
                    "fullName": "Admin",
                    "username": "cdadmin",
                    "usernameLower": "cdadmin",
                    "email": "cdadmin@cricketlive-test.com",
                    "passwordHash": hash_password("AdminPass123!"),
                    "role": "ADMIN",
                    "totalPoints": 0,
                    "createdAt": datetime.now(timezone.utc),
                })
                await db.users.insert_one({
                    "_id": "cd-user",
                    "fullName": "User",
                    "username": "cduser",
                    "usernameLower": "cduser",
                    "email": "cduser@cricketlive-test.com",
                    "passwordHash": hash_password("UserPass123!"),
                    "role": "USER",
                    "totalPoints": 0,
                    "createdAt": datetime.now(timezone.utc),
                })

            client.portal.call(_setup)

            # Normal user forbidden on live-feed admin routes
            u_tok = client.post("/api/auth/login", json={"email": "cduser@cricketlive-test.com", "password": "UserPass123!"}).json()["accessToken"]
            assert client.get("/api/admin/live-feed/status", headers={"Authorization": f"Bearer {u_tok}"}).status_code == 403

            async def _run_syncs():
                db = mongo.get_db()
                transport = httpx.MockTransport(_handler)
                async with httpx.AsyncClient(transport=transport) as http_client:
                    prov = CricketDataProvider(http_client=http_client)
                    res1 = await sync_current_matches(db, provider=prov)
                    assert res1["created"] == 1
                    assert res1["status"]["hitsUsed"] == 1
                    assert res1["status"]["hitsToday"] == 12
                    match_id = res1["matches"][0]["id"]

                    res2 = await sync_match_details(db, match_id, include_bbb=False, provider=prov)
                    assert res2["scorecardSynced"] is True
                    assert res2["status"]["hitsUsed"] == 3
                    assert res2["status"]["remainingBudget"] == 0
                    # Derived players from scorecard should populate squads when team players are empty
                    all_derived = set(res2["match"]["teamA"]["players"]) | set(res2["match"]["teamB"]["players"])
                    assert "Virat Kohli" in all_derived
                    assert "Jos Buttler" in all_derived

                    # sync_match_squads MUST refuse to waste 10 hits when hasSquad is False
                    from app.services.live_sync_service import sync_match_squads
                    with pytest.raises(CricketDataError, match="hasSquad: false"):
                        await sync_match_squads(db, match_id, provider=prov)

                    # Budget exhausted call MUST be blocked before hitting network
                    with pytest.raises(CricketDataError, match="budget reached"):
                        await sync_current_matches(db, provider=prov)

                    return match_id

            match_id = client.portal.call(_run_syncs)

            # Verify MatchCentre scorecard endpoint serves real snapshot
            sc_res = client.get(f"/api/matches/{match_id}/scorecard")
            assert sc_res.status_code == 200
            sc = sc_res.json()
            assert sc["isSimulated"] is False
            assert sc["dataSource"] == "LIVE_API"
            assert sc["currentScore"]["runs"] == 138
            assert sc["innings"][1]["batting"][0]["name"] == "Virat Kohli"

            # Clean up usage doc verification
            a_tok = client.post("/api/auth/login", json={"email": "cdadmin@cricketlive-test.com", "password": "AdminPass123!"}).json()["accessToken"]
            st = client.get("/api/admin/live-feed/status", headers={"Authorization": f"Bearer {a_tok}"}).json()
            assert st["hitsUsed"] == 3
            assert st["syncedMatchCount"] == 1
        finally:
            async def _cleanup():
                if mongo.client is not None:
                    await mongo.client.drop_database(test_db)

            client.portal.call(_cleanup)
            s.mongodb_db, s.cricketdata_api_key, s.cricketdata_daily_budget = orig_db, orig_key, orig_budget


def test_cricscore_infers_live_even_when_ms_is_fixture():
    from app.services.providers.cricketdata import normalize_cricapi_cricscore

    # Real production case from CricketData.org: ms="fixture" despite live score + toss
    live_despite_fixture = normalize_cricapi_cricscore({
        "id": "5a984dfc-39ac-4833-9d0b-5b080533c12e",
        "dateTimeGMT": "2026-12-26T00:00:00",
        "matchType": "test",
        "ms": "fixture",
        "status": "New Zealand opt to bowl",
        "t1": "Australia [AUS]",
        "t2": "New Zealand [NZ]",
        "t1s": "81/3 (29)",
        "t2s": "",
        "series": "New Zealand tour of Australia, 2026-27",
    })
    assert live_despite_fixture["status"] == "LIVE"
    assert live_despite_fixture["currentScore"]["runs"] == 81
    assert live_despite_fixture["currentScore"]["wickets"] == 3
    assert live_despite_fixture["tossWinner"] == "New Zealand"
    assert live_despite_fixture["tossDecision"] == "FIELD"

    # Truly unstarted match stays UPCOMING
    upcoming = normalize_cricapi_cricscore({
        "id": "fixture-only-1",
        "dateTimeGMT": "2026-12-27T13:30:00",
        "matchType": "t20",
        "ms": "fixture",
        "status": "Match starts at Dec 27, 13:30 GMT",
        "t1": "India [IND]",
        "t2": "Sri Lanka [SL]",
        "t1s": "",
        "t2s": "",
    })
    assert upcoming["status"] == "UPCOMING"

    # Completed wording overrides stale ms="fixture"
    done = normalize_cricapi_cricscore({
        "id": "result-override-1",
        "dateTimeGMT": "2026-12-25T13:30:00",
        "matchType": "odi",
        "ms": "fixture",
        "status": "Goa won by 4 runs",
        "t1": "Goa [GOA]",
        "t2": "Maharashtra [MAH]",
        "t1s": "265/10 (49.4)",
        "t2s": "261/10 (50)",
    })
    assert done["status"] == "COMPLETED"
