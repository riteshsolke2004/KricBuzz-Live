"""
End-to-end integration tests against a real MongoDB instance covering:
- Auth register / login / duplicate email / admin endpoint protection
- Simulator & accurate scorecard persistence
- Predictions locking, scoring, duplicate-scoring prevention
- Leaderboard ranking
- WebSocket live delivery & reconnect replay with zero gaps/duplicates
- Chat rate limiting & moderation rejection (HTTP 422)
- AI grounded fallback when no API key is configured
"""

from __future__ import annotations

import asyncio
import os
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api.chat import chat_rate_limiter
from app.core.security import hash_password
from app.database.mongodb import mongo
from app.main import app
from app.services.ai_service import ask_match_assistant, generate_ball_commentary
from app.services.match_service import evaluate_over_predictions

TEST_DB_NAME = f"cricketlive_test_{uuid4().hex[:8]}"
MONGODB_URI = os.environ.get("TEST_MONGODB_URI", "mongodb://127.0.0.1:27017")


@pytest.fixture(scope="module")
def client():
    # Override settings DB for test isolation
    from app.core.config import get_settings
    s = get_settings()
    orig_uri, orig_db = s.mongodb_uri, s.mongodb_db
    orig_demo, orig_sync = s.demo_simulator_enabled, s.cricketdata_sync_enabled
    s.mongodb_uri = MONGODB_URI
    s.mongodb_db = TEST_DB_NAME
    s.gemini_api_key = ""
    s.groq_api_key = ""
    s.demo_simulator_enabled = False
    s.cricketdata_sync_enabled = False

    with TestClient(app) as c:
        # Insert an admin directly into the test DB
        async def _seed_admin():
            db = mongo.get_db()
            await db.users.insert_one({
                "_id": "test-admin-id",
                "fullName": "Test Admin",
                "username": "testadmin",
                "usernameLower": "testadmin",
                "email": "admin@cricketlive-test.com",
                "passwordHash": hash_password("AdminPass123!"),
                "role": "ADMIN",
                "totalPoints": 0,
                "createdAt": datetime.now(timezone.utc),
            })

        # Run via TestClient's event loop portal
        c.portal.call(_seed_admin)
        yield c

        async def _cleanup():
            if mongo.client is not None:
                await mongo.client.drop_database(TEST_DB_NAME)

        c.portal.call(_cleanup)

    s.mongodb_uri, s.mongodb_db = orig_uri, orig_db
    s.demo_simulator_enabled, s.cricketdata_sync_enabled = orig_demo, orig_sync


def _login(client: TestClient, email: str, password: str) -> str:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["accessToken"]


def test_auth_flow_and_admin_protection(client: TestClient):
    # 1. Register user
    reg = client.post(
        "/api/auth/register",
        json={
            "fullName": "Virat Fan",
            "username": "virat_fan",
            "email": "virat@cricketlive-test.com",
            "password": "Password123!",
            "confirmPassword": "Password123!",
        },
    )
    assert reg.status_code == 201, reg.text
    user_token = reg.json()["accessToken"]
    assert reg.json()["user"]["role"].lower() in ("fan", "user")

    # 2. Duplicate email rejected
    dup = client.post(
        "/api/auth/register",
        json={
            "fullName": "Duplicate Fan",
            "username": "virat_fan2",
            "email": "virat@cricketlive-test.com",
            "password": "Password123!",
            "confirmPassword": "Password123!",
        },
    )
    assert dup.status_code == 409

    # 3. Login works
    tok = _login(client, "virat@cricketlive-test.com", "Password123!")
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
    assert me.status_code == 200
    assert me.json()["email"] == "virat@cricketlive-test.com"

    # 4. Normal user CANNOT access admin endpoints
    forbidden = client.post(
        "/api/matches",
        headers={"Authorization": f"Bearer {user_token}"},
        json={
            "teamA": {"name": "India", "shortName": "IND", "players": ["Rohit", "Virat"]},
            "teamB": {"name": "Australia", "shortName": "AUS", "players": ["Head", "Starc"]},
            "venue": "MCG",
            "matchFormat": "T20",
            "scheduledAt": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert forbidden.status_code == 403


def test_simulator_predictions_ws_replay_chat_and_ai(client: TestClient):
    admin_tok = _login(client, "admin@cricketlive-test.com", "AdminPass123!")
    user_tok = _login(client, "virat@cricketlive-test.com", "Password123!")
    admin_hdr = {"Authorization": f"Bearer {admin_tok}"}
    user_hdr = {"Authorization": f"Bearer {user_tok}"}

    # Create India vs Australia match
    create_res = client.post(
        "/api/matches",
        headers=admin_hdr,
        json={
            "teamA": {"name": "India", "shortName": "IND", "players": ["Rohit", "Virat", "SKY", "Pant"]},
            "teamB": {"name": "Australia", "shortName": "AUS", "players": ["Head", "Cummins", "Starc"]},
            "venue": "Eden Gardens",
            "matchFormat": "T20",
            "totalOvers": 5,
            "scheduledAt": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert create_res.status_code == 201, create_res.text
    match_id = create_res.json()["id"]

    # User predicts Over 1 bucket = 6-10 BEFORE over starts
    pred_res = client.post(
        "/api/predictions",
        headers=user_hdr,
        json={"matchId": match_id, "innings": 1, "overNumber": 1, "predictedBucket": "6-10"},
    )
    assert pred_res.status_code == 201, pred_res.text
    assert pred_res.json()["status"] == "PENDING"

    # Start match
    start_res = client.post(f"/api/admin/matches/{match_id}/start", headers=admin_hdr, json={})
    assert start_res.status_code == 200
    assert start_res.json()["status"] == "LIVE"

    # Simulate 6 legal deliveries + 1 wide in Over 1 (total = 1 + 1(WD) + 4 + 0 + 1 + 0 + 1 = 8 -> exact bucket 6-10!)
    deliveries = [
        {"runs": 1, "extras": {"type": "NONE", "runs": 0}},
        {"runs": 0, "extras": {"type": "WIDE", "runs": 1}},
        {"runs": 4, "extras": {"type": "NONE", "runs": 0}},
        {"runs": 0, "extras": {"type": "NONE", "runs": 0}},
        {"runs": 1, "extras": {"type": "NONE", "runs": 0}},
        {"runs": 0, "extras": {"type": "NONE", "runs": 0}},
        {"runs": 1, "extras": {"type": "NONE", "runs": 0}, "idempotencyKey": "idem-ball-7"},
    ]

    for idx, d in enumerate(deliveries):
        r = client.post(f"/api/admin/matches/{match_id}/simulate", headers=admin_hdr, json=d)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ball"]["sequenceNumber"] == idx + 1
        # Verify prediction locks after 1st ball
        if idx == 0:
            late_pred = client.post(
                "/api/predictions",
                headers=user_hdr,
                json={"matchId": match_id, "innings": 1, "overNumber": 1, "predictedBucket": "0-5"},
            )
            assert late_pred.status_code == 409

    # Duplicate idempotencyKey returns existing ball without incrementing sequence
    dup_ball = client.post(
        f"/api/admin/matches/{match_id}/simulate",
        headers=admin_hdr,
        json={"runs": 6, "idempotencyKey": "idem-ball-7"},
    )
    assert dup_ball.status_code == 200
    assert dup_ball.json()["duplicate"] is True

    # Scorecard check: 8 runs, 1.0 overs, 0 wickets
    sc = client.get(f"/api/matches/{match_id}/scorecard").json()
    assert sc["currentScore"]["runs"] == 8
    assert sc["currentScore"]["overs"] == "1.0"
    assert sc["lastSequenceNumber"] == 7

    # Prediction must be SCORED with +10 points (exact match: 8 in 6-10)
    my_preds = client.get(f"/api/matches/{match_id}/predictions", headers=user_hdr).json()
    assert len(my_preds) == 1
    assert my_preds[0]["status"] == "SCORED"
    assert my_preds[0]["actualRuns"] == 8
    assert my_preds[0]["pointsAwarded"] == 10

    # Prevent duplicate prediction scoring when evaluate_over_predictions is called again
    async def _rescore():
        db = mongo.get_db()
        res = await evaluate_over_predictions(db, match_id, 1, 1)
        u = await db.users.find_one({"email": "virat@cricketlive-test.com"})
        return res, u["totalPoints"]

    rescore_res, total_pts = client.portal.call(_rescore)
    assert rescore_res["scoredCount"] == 0
    assert total_pts == 10

    # Leaderboard reflects +10 points
    lb = client.get(f"/api/leaderboard?matchId={match_id}").json()
    assert lb["entries"][0]["username"] == "virat_fan"
    assert lb["entries"][0]["totalPoints"] == 10

    # WebSocket reconnect replay test: since=3 must return sequences [4, 5, 6, 7] in strict order!
    with client.websocket_connect(f"/ws?matchId={match_id}&since=3") as ws:
        conn_msg = ws.receive_json()
        assert conn_msg["type"] == "connected"
        replayed_seqs = []
        while True:
            msg = ws.receive_json()
            if msg["type"] == "replay_complete":
                assert msg["replayedCount"] == 4
                break
            if msg["type"] == "ball":
                replayed_seqs.append(msg["sequenceNumber"])
        assert replayed_seqs == [4, 5, 6, 7]

        # Live broadcast while connected sends sequence 8
        live_sim = client.post(
            f"/api/admin/matches/{match_id}/simulate",
            headers=admin_hdr,
            json={"runs": 6},
        )
        assert live_sim.status_code == 200
        while True:
            msg = ws.receive_json()
            if msg["type"] == "ball":
                assert msg["sequenceNumber"] == 8
                assert msg["data"]["ball"]["totalRuns"] == 6
                break

    # Chat moderation: abusive message rejected with HTTP 422
    client.portal.call(chat_rate_limiter.reset)
    bad_chat = client.post(
        f"/api/matches/{match_id}/chat",
        headers=user_hdr,
        json={"message": "you are a fucking idiot"},
    )
    assert bad_chat.status_code == 422

    # Chat rate limiting: max 5 per 10 seconds -> 6th returns 429
    client.portal.call(chat_rate_limiter.reset)
    for i in range(5):
        ok_chat = client.post(
            f"/api/matches/{match_id}/chat",
            headers=user_hdr,
            json={"message": f"Great shot number {i + 1}!"},
        )
        assert ok_chat.status_code == 201, ok_chat.text
    rate_limited = client.post(
        f"/api/matches/{match_id}/chat",
        headers=user_hdr,
        json={"message": "Spam message 6"},
    )
    assert rate_limited.status_code == 429

    # AI Assistant grounded fallback works with no API key
    ai_res = client.post(
        "/api/ai/ask",
        json={"matchId": match_id, "question": "What is India's current score?"},
    )
    assert ai_res.status_code == 200
    assert "14/0" in ai_res.json()["answer"]
    assert ai_res.json()["provider"] == "GROUNDED_FALLBACK"

    # AI Commentary fallback returns non-empty commentary
    text, src = client.portal.call(
        generate_ball_commentary,
        "India vs Australia",
        "India",
        {"matchId": match_id, "sequenceNumber": 8, "deliveryType": "SIX", "batsman": "Rohit", "bowler": "Starc", "runs": 6, "totalRuns": 6, "extras": {}, "wicket": None},
        {"runs": 14, "wickets": 0, "overs": "1.1"},
    )
    assert src == "TEMPLATE"
    assert "14/0" in text
