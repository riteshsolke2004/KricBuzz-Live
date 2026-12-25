"""
Contract, 50-client WebSocket fan-out, reconnect replay, always-live demo match,
and G2 AI innings summary verification tests.
"""

from __future__ import annotations

import asyncio
import os
import time
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api.chat import chat_rate_limiter
from app.core.config import get_settings
from app.core.security import hash_password
from app.database.mongodb import mongo
from app.main import app
from app.services.ai_service import generate_innings_summary
from app.services.demo_simulator import (
    DEMO_MATCH_ID,
    _start_next_demo_cycle,
    ensure_demo_match,
)
from app.websocket.manager import ws_manager

TEST_DB_NAME = f"krikbuzz_contract_{uuid4().hex[:8]}"
MONGODB_URI = os.environ.get("TEST_MONGODB_URI", "mongodb://127.0.0.1:27017")


@pytest.fixture(scope="module")
def client():
    s = get_settings()
    orig = (
        s.mongodb_uri,
        s.mongodb_db,
        s.gemini_api_key,
        s.groq_api_key,
        s.demo_simulator_enabled,
        s.cricketdata_sync_enabled,
    )
    s.mongodb_uri = MONGODB_URI
    s.mongodb_db = TEST_DB_NAME
    s.gemini_api_key = ""
    s.groq_api_key = ""
    s.demo_simulator_enabled = False
    s.cricketdata_sync_enabled = False

    with TestClient(app) as c:
        async def _seed_admin():
            db = mongo.get_db()
            await db.users.insert_one({
                "_id": "contract-admin-id",
                "fullName": "Contract Admin",
                "username": "contractadmin",
                "usernameLower": "contractadmin",
                "email": "contract-admin@cricketlive.com",
                "passwordHash": hash_password("AdminContract123!"),
                "role": "admin",
                "totalPoints": 0,
                "createdAt": datetime.now(timezone.utc),
            })

        c.portal.call(_seed_admin)
        yield c

        async def _cleanup():
            if mongo.client is not None:
                await mongo.client.drop_database(TEST_DB_NAME)

        c.portal.call(_cleanup)

    (
        s.mongodb_uri,
        s.mongodb_db,
        s.gemini_api_key,
        s.groq_api_key,
        s.demo_simulator_enabled,
        s.cricketdata_sync_enabled,
    ) = orig


def test_required_contract_endpoints_end_to_end(client: TestClient):
    # 1. GET /api/health -> {"status": "ok"}
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # 2. POST /api/auth/signup {email, password, name} -> {token, user}
    signup = client.post(
        "/api/auth/signup",
        json={
            "email": "fan.contract@cricketlive.com",
            "password": "FanPassword1!",
            "name": "Contract Fan",
        },
    )
    assert signup.status_code == 201, signup.text
    signup_body = signup.json()
    assert signup_body["token"]
    assert signup_body["user"]["role"] == "fan"
    assert signup_body["user"]["name"] == "Contract Fan"

    # 3. POST /api/auth/login {email, password} -> {token, user}
    fan_login = client.post(
        "/api/auth/login",
        json={"email": "fan.contract@cricketlive.com", "password": "FanPassword1!"},
    )
    assert fan_login.status_code == 200
    fan_tok = fan_login.json()["token"]
    fan_hdr = {"Authorization": f"Bearer {fan_tok}"}

    admin_login = client.post(
        "/api/auth/login",
        json={"email": "contract-admin@cricketlive.com", "password": "AdminContract123!"},
    )
    assert admin_login.status_code == 200
    admin_tok = admin_login.json()["token"]
    admin_hdr = {"Authorization": f"Bearer {admin_tok}"}

    # 4. Create match & verify GET /api/matches
    create = client.post(
        "/api/matches",
        headers=admin_hdr,
        json={
            "teamA": {"name": "India", "shortName": "IND", "players": ["Rohit", "Virat", "SKY"]},
            "teamB": {"name": "Australia", "shortName": "AUS", "players": ["Head", "Starc", "Zampa"]},
            "venue": "Wankhede",
            "matchFormat": "T10",
            "totalOvers": 2,
            "scheduledAt": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert create.status_code == 201, create.text
    match_id = create.json()["id"]

    matches_res = client.get("/api/matches")
    assert matches_res.status_code == 200
    assert any(m["id"] == match_id for m in matches_res.json())

    # 5. Start match
    start = client.post(f"/api/admin/matches/{match_id}/start", headers=admin_hdr, json={})
    assert start.status_code == 200

    # 6. POST /api/matches/:id/predictions {innings, over, bucket}
    pred = client.post(
        f"/api/matches/{match_id}/predictions",
        headers=fan_hdr,
        json={"innings": 1, "over": 1, "bucket": "6-10"},
    )
    assert pred.status_code == 201, pred.text
    assert pred.json()["predictedBucket"] == "6-10"

    # Duplicate prediction rejected
    dup_pred = client.post(
        f"/api/matches/{match_id}/predictions",
        headers=fan_hdr,
        json={"innings": 1, "over": 1, "bucket": "0-5"},
    )
    assert dup_pred.status_code == 409

    # 7. POST /api/matches/:id/simulate is admin only
    fan_sim = client.post(f"/api/matches/{match_id}/simulate", headers=fan_hdr, json={"runs": 4})
    assert fan_sim.status_code == 403

    # Admin bowls 6 legal deliveries totalling 8 runs (exact bucket 6-10 -> +10 pts)
    for runs in [1, 2, 0, 4, 1, 0]:
        r = client.post(
            f"/api/matches/{match_id}/simulate",
            headers=admin_hdr,
            json={"runs": runs},
        )
        assert r.status_code == 200, r.text
        assert r.json()["ball"]["seq"] >= 1

    # 8. GET /api/matches/:id/balls?since=<seq> -> {"balls": [...]}
    balls_all = client.get(f"/api/matches/{match_id}/balls?since=0")
    assert balls_all.status_code == 200
    all_list = balls_all.json()["balls"]
    assert len(all_list) == 6
    assert [b["seq"] for b in all_list] == [1, 2, 3, 4, 5, 6]

    balls_after_3 = client.get(f"/api/matches/{match_id}/balls?since=3")
    assert balls_after_3.status_code == 200
    assert [b["seq"] for b in balls_after_3.json()["balls"]] == [4, 5, 6]

    # 9. GET /api/matches/:id/leaderboard reflects +10 points
    lb = client.get(f"/api/matches/{match_id}/leaderboard")
    assert lb.status_code == 200
    entries = lb.json()["entries"]
    assert len(entries) == 1
    assert entries[0]["totalPoints"] == 10

    # 10. POST /api/matches/:id/chat {text} — approved, moderated (422), rate-limited (429)
    async def _reset_rl():
        chat_rate_limiter._buckets.clear()

    client.portal.call(_reset_rl)

    ok_chat = client.post(f"/api/matches/{match_id}/chat", headers=fan_hdr, json={"text": "What a shot!"})
    assert ok_chat.status_code == 201, ok_chat.text
    assert ok_chat.json()["text"] == "What a shot!"

    bad_chat = client.post(f"/api/matches/{match_id}/chat", headers=fan_hdr, json={"text": "you are a fuck idiot"})
    assert bad_chat.status_code == 422

    # 11. POST /api/matches/:id/ask {question} -> grounded + refuses out-of-scope
    ask_ok = client.post(
        f"/api/matches/{match_id}/ask",
        json={"question": "Who is the top scorer?"},
    )
    assert ask_ok.status_code == 200
    assert "answer" in ask_ok.json()
    # Rohit took a single. Virat then faced 2, 0, 4, 1 before returning strike.
    assert "Virat" in ask_ok.json()["answer"] and "7 run" in ask_ok.json()["answer"]

    ask_refuse = client.post(
        f"/api/matches/{match_id}/ask",
        json={"question": "What is the weather temperature at the stadium?"},
    )
    assert ask_refuse.status_code == 200
    assert "not include" in ask_refuse.json()["answer"].lower() or "unavailable" in ask_refuse.json()["answer"].lower()

    # 12. WS reconnect replay sends missed balls with top-level integer "seq"
    with client.websocket_connect(f"/ws?matchId={match_id}&since=2") as ws:
        replayed = []
        while True:
            msg = ws.receive_json()
            if msg["type"] == "ball":
                assert isinstance(msg["seq"], int)
                replayed.append(msg["seq"])
            elif msg["type"] == "replay_complete":
                break
        assert replayed == [3, 4, 5, 6]


def test_50_concurrent_ws_clients_fanout_under_1s(client: TestClient):
    """M3 evaluation requirement: 50 clients receive every live ball within 1 second."""

    async def _run_fanout():
        hub = await ws_manager.get_hub("fanout-50-test")

        class _FakeWS:
            pass

        conns = []
        for i in range(50):
            c = await hub.register_for_replay(_FakeWS(), since=0, user_id=f"u{i}", username=f"fan{i}")  # type: ignore[arg-type]
            await hub.finish_replay(c, replayed_count=0)
            # Drain initial replay_complete marker
            _ = await c.live_queue.get()
            conns.append(c)

        t0 = time.perf_counter()
        await ws_manager.broadcast_match_event(
            "fanout-50-test",
            {
                "type": "ball",
                "matchId": "fanout-50-test",
                "seq": 42,
                "sequenceNumber": 42,
                "data": {"ball": {"seq": 42, "runs": 6}},
            },
        )
        received = []
        for c in conns:
            evt = await asyncio.wait_for(c.live_queue.get(), timeout=1.0)
            received.append(evt)
        elapsed = time.perf_counter() - t0

        for c in conns:
            await hub.unregister(c)

        return len(received), elapsed, all(e["type"] == "ball" and e["seq"] == 42 for e in received)

    count, elapsed, all_valid = client.portal.call(_run_fanout)
    assert count == 50
    assert all_valid
    assert elapsed < 1.0, f"50-client fan-out took {elapsed:.3f}s (must be < 1.0s)"


def test_demo_match_cycle_preserves_monotonic_seq(client: TestClient):
    async def _run():
        db = mongo.get_db()
        doc = await ensure_demo_match(db)
        assert doc["_id"] == DEMO_MATCH_ID
        assert doc["status"] == "LIVE"
        await db.matches.update_one({"_id": DEMO_MATCH_ID}, {"$set": {"lastSequenceNumber": 25}})
        doc2 = await db.matches.find_one({"_id": DEMO_MATCH_ID})
        await _start_next_demo_cycle(db, doc2)
        doc3 = await db.matches.find_one({"_id": DEMO_MATCH_ID})
        return doc3

    doc3 = client.portal.call(_run)
    assert doc3["demoCycle"] == 2
    assert doc3["lastSequenceNumber"] == 25  # NEVER reset on loop!
    assert doc3["currentInnings"] == 1


def test_g2_innings_summary_returns_3_highlights():
    sample_innings = {
        "innings": 1,
        "battingTeam": "India",
        "runs": 64,
        "wickets": 2,
        "overs": "5.0",
        "runRate": 12.8,
        "batting": [{"name": "Rohit Sharma", "runs": 32, "balls": 14, "fours": 4, "sixes": 2}],
        "bowling": [{"name": "Mitchell Starc", "wickets": 2, "runs": 18, "overs": "2.0", "economy": 9.0}],
        "overSummaries": [{"overNumber": 3, "runs": 18}],
    }
    res = asyncio.run(generate_innings_summary("India vs Australia", sample_innings))
    assert len(res["highlights"]) == 3
    assert "64/2" in res["highlights"][0]
    assert "Rohit Sharma" in res["highlights"][1]
    assert "Mitchell Starc" in res["highlights"][2]


def test_repeat_predictions_are_isolated_per_demo_round(client):
    from app.api.predictions import _submit_prediction_core
    from app.api.simulator import execute_delivery
    from app.schemas import SimulateBallRequest
    from app.services.match_service import build_and_sync_scorecard

    async def play():
        db = mongo.get_db()
        fan = {"_id": "repeat-fan", "username": "repeat"}
        doc = await ensure_demo_match(db)
        for runs in (2, 0):
            await _start_next_demo_cycle(db, doc)
            doc = await ensure_demo_match(db)
            card = await build_and_sync_scorecard(db, "demo")
            assert card["lastSequenceNumber"] == doc["lastSequenceNumber"]
            pick = await _submit_prediction_core(db, fan, "demo", 1, 1, "0-5")
            for i in range(6):
                delivery = await execute_delivery(db, "demo", SimulateBallRequest(runs=runs))
                assert delivery["ball"]["seq"] == doc["lastSequenceNumber"] + i + 1
            scored = await db.predictions.find_one({"_id": pick["id"]})
            assert scored["actualRuns"] == runs * 6
            assert scored["pointsAwarded"] == (0 if runs else 10)
            doc = await ensure_demo_match(db)

    client.portal.call(play)


def test_untrusted_model_cannot_supply_stats(monkeypatch):
    from app.services import ai_service as ai

    async def invented(*args, **kwargs):
        return "The batter has 999 runs", "MOCK"

    monkeypatch.setattr(ai, "_call_llm", invented)
    card = {"innings": [{"battingTeam": "India", "batting": [
        {"name": "Rohit", "runs": 24, "balls": 10, "fours": 3, "sixes": 1, "strikeRate": 240}
    ]}]}
    result = asyncio.run(ai.ask_match_assistant("Who is the top scorer?", card, []))
    assert "24 run" in result["answer"] and "999" not in result["answer"]
    result = asyncio.run(ai.ask_match_assistant("What is the top scorer's salary?", card, []))
    assert result["answer"] == ai.REFUSAL
    line, source = asyncio.run(ai.generate_ball_commentary(
        "Demo", "India", {"runs": 4, "batsman": "Rohit", "bowler": "Starc"},
        {"runs": 24, "wickets": 0, "overs": "1.4"}))
    assert "999" not in line and "FOUR" in line and source == "TEMPLATE"


def test_model_paths(monkeypatch):
    from app.services import ai_service as ai

    async def model(prompt, *args, **kwargs):
        if "broadcast" in prompt:
            return "OUTCOME! PLAYERS. That makes it SCORE.", "MOCK"
        if "moderator" in prompt:
            return '{"approved":false,"reason":"harassment"}', "MOCK"
        return "rate", "MOCK"

    monkeypatch.setattr(ai, "_call_llm", model)
    monkeypatch.setattr(ai, "_pick_provider", lambda: "groq")
    line, source = asyncio.run(ai.generate_ball_commentary(
        "Demo", "India", {"runs": 6, "batsman": "Rohit", "bowler": "Starc"},
        {"runs": 24, "wickets": 0, "overs": "1.4"}))
    assert line.startswith("SIX! Starc to Rohit") and source == "MOCK"
    assert not asyncio.run(ai.moderate_chat_message("test moderation"))["approved"]
    result = asyncio.run(ai.ask_match_assistant("How fast are they scoring?", {
        "currentScore": {"runs": 24, "wickets": 0, "runRate": 12, "overs": "2.0"}
    }, []))
    assert "12" in result["answer"] and result["provider"] == "MOCK"
