"""
Idempotent database seed script for CricketLive.
Creates:
- Default Admin user (from env SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD)
- Sample fan users with prediction history for leaderboard showcase
- 1 LIVE simulated match: India vs Australia (T20) with 3 overs simulated (18+ balls)
- 1 UPCOMING simulated match: England vs South Africa (ODI)
- 1 COMPLETED simulated match: New Zealand vs Pakistan (T20) with full scores & result
"""

from __future__ import annotations

import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

# Add backend root to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.core.security import hash_password
from app.database.mongodb import mongo
from app.services.ai_service import generate_template_commentary
from app.services.cricket_engine import (
    compute_next_ball_position,
    normalize_delivery,
    reconstruct_match_scorecard,
)
from app.services.match_service import evaluate_over_predictions


async def ensure_user(db, email: str, username: str, full_name: str, password: str, role: str = "USER") -> dict:
    existing = await db.users.find_one({"email": email.lower()})
    if existing:
        return existing
    doc = {
        "_id": uuid4().hex,
        "fullName": full_name,
        "username": username,
        "usernameLower": username.lower(),
        "email": email.lower(),
        "passwordHash": hash_password(password),
        "role": role,
        "totalPoints": 0,
        "createdAt": datetime.now(timezone.utc),
    }
    await db.users.insert_one(doc)
    return doc


async def insert_ball_sequence(db, match_doc: dict, innings: int, script: list[tuple]) -> list[dict]:
    """
    script items: (bat_runs, ext_type, ext_runs, is_wicket, dismissal, player_out, bowler, new_batter)
    """
    balls = await db.balls.find({"matchId": match_doc["_id"]}).sort("sequenceNumber", 1).to_list(length=2000)
    inn_balls = [b for b in balls if int(b["innings"]) == innings]
    seq = max((int(b["sequenceNumber"]) for b in balls), default=0)

    batting_team = match_doc["teamA"]["name"] if innings == 1 else match_doc["teamB"]["name"]
    bat_doc = match_doc["teamA"] if match_doc["teamA"]["name"] == batting_team else match_doc["teamB"]
    striker = bat_doc["players"][0]
    non_striker = bat_doc["players"][1]

    for item in script:
        bat_runs, ext_type, ext_runs, is_wicket, dismissal, player_out, bowler, new_batter = item
        norm = normalize_delivery(bat_runs, ext_type, ext_runs, is_wicket, dismissal, player_out, striker)
        seq += 1
        ov_num, ball_num, display_over = compute_next_ball_position(inn_balls)
        now = datetime.now(timezone.utc) - timedelta(seconds=(50 - seq) * 15)
        b_doc = {
            "_id": uuid4().hex,
            "matchId": match_doc["_id"],
            "sequenceNumber": seq,
            "innings": innings,
            "overNumber": ov_num,
            "ballNumber": ball_num,
            "displayOver": display_over,
            "batsman": striker,
            "nonStriker": non_striker,
            "bowler": bowler,
            "runs": norm["runs"],
            "extras": norm["extras"],
            "totalRuns": norm["totalRuns"],
            "isLegal": norm["isLegal"],
            "deliveryType": norm["deliveryType"],
            "wicket": norm["wicket"],
            "newBatter": new_batter,
            "timestamp": now,
        }
        await db.balls.insert_one(b_doc)
        balls.append(b_doc)
        inn_balls.append(b_doc)

        sc = reconstruct_match_scorecard(match_doc, balls)
        active = sc["innings"][-1]
        striker = active["striker"] or striker
        non_striker = active["nonStriker"] or non_striker

        text = generate_template_commentary(b_doc, sc["currentScore"])
        await db.commentary.insert_one({
            "_id": uuid4().hex,
            "matchId": match_doc["_id"],
            "sequenceNumber": seq,
            "text": text,
            "source": "TEMPLATE",
            "overLabel": display_over,
            "deliveryType": b_doc["deliveryType"],
            "totalRuns": b_doc["totalRuns"],
            "isWicket": bool(is_wicket),
            "generatedAt": now,
        })

    return balls


async def seed() -> None:
    settings = get_settings()
    await mongo.connect()
    db = mongo.get_db()

    try:
        admin = await ensure_user(
            db,
            email=settings.seed_admin_email,
            username=settings.seed_admin_username,
            full_name="CricketLive Admin",
            password=settings.seed_admin_password,
            role="ADMIN",
        )
        fan1 = await ensure_user(db, "rohit.fan@cricketlive.com", "cricket_guru", "Aarav Mehta", "Fan@12345")
        fan2 = await ensure_user(db, "priya.fan@cricketlive.com", "spin_wizard", "Priya Sharma", "Fan@12345")
        fan3 = await ensure_user(db, "dev.fan@cricketlive.com", "yorker_king", "Dev Patel", "Fan@12345")

        print(f"Users ready: admin={admin['email']}, fans={fan1['username']}, {fan2['username']}, {fan3['username']}")

        now = datetime.now(timezone.utc)

        # 1. LIVE Match: India vs Australia (T20)
        live_id = "match-ind-aus-live"
        if not await db.matches.find_one({"_id": live_id}):
            live_match = {
                "_id": live_id,
                "title": "India vs Australia – 1st T20I (Simulated)",
                "teamA": {
                    "name": "India",
                    "shortName": "IND",
                    "color": "#1E6BFF",
                    "players": [
                        "Rohit Sharma", "Virat Kohli", "Suryakumar Yadav", "Rishabh Pant",
                        "Hardik Pandya", "Ravindra Jadeja", "Axar Patel", "Kuldeep Yadav",
                        "Jasprit Bumrah", "Mohammed Siraj", "Arshdeep Singh",
                    ],
                },
                "teamB": {
                    "name": "Australia",
                    "shortName": "AUS",
                    "color": "#F5B700",
                    "players": [
                        "Travis Head", "Mitchell Marsh", "Steve Smith", "Glenn Maxwell",
                        "Marcus Stoinis", "Tim David", "Josh Inglis", "Pat Cummins",
                        "Mitchell Starc", "Adam Zampa", "Josh Hazlewood",
                    ],
                },
                "venue": "Wankhede Stadium, Mumbai",
                "matchFormat": "T20",
                "totalOvers": 20,
                "scheduledAt": now - timedelta(minutes=30),
                "status": "LIVE",
                "currentInnings": 1,
                "firstInningsBattingTeam": "India",
                "battingTeam": "India",
                "bowlingTeam": "Australia",
                "tossWinner": "India",
                "tossDecision": "BAT",
                "striker": "Rohit Sharma",
                "nonStriker": "Virat Kohli",
                "currentBowler": "Mitchell Starc",
                "target": None,
                "result": None,
                "winner": None,
                "currentScore": {},
                "inningsSummary": {},
                "lastSequenceNumber": 0,
                "isSimulated": True,
                "createdAt": now - timedelta(hours=1),
                "updatedAt": now,
            }
            await db.matches.insert_one(live_match)

            # Seed 2 complete overs + 2 balls in over 3 (includes wide, 4, 6, wicket)
            ind_script = [
                # Over 1 (Starc): 1, 0, 4, WD, 1, 2, 0 -> 9 runs
                (1, "NONE", 0, False, None, None, "Mitchell Starc", None),
                (0, "NONE", 0, False, None, None, "Mitchell Starc", None),
                (4, "NONE", 0, False, None, None, "Mitchell Starc", None),
                (0, "WIDE", 1, False, None, None, "Mitchell Starc", None),
                (1, "NONE", 0, False, None, None, "Mitchell Starc", None),
                (2, "NONE", 0, False, None, None, "Mitchell Starc", None),
                (0, "NONE", 0, False, None, None, "Mitchell Starc", None),
                # Over 2 (Hazlewood): 6, 1, 0, W, 0, 4 -> 11 runs, 1 wkt
                (6, "NONE", 0, False, None, None, "Josh Hazlewood", None),
                (1, "NONE", 0, False, None, None, "Josh Hazlewood", None),
                (0, "NONE", 0, False, None, None, "Josh Hazlewood", None),
                (0, "NONE", 0, True, "CAUGHT", "Virat Kohli", "Josh Hazlewood", "Suryakumar Yadav"),
                (0, "NONE", 0, False, None, None, "Josh Hazlewood", None),
                (4, "NONE", 0, False, None, None, "Josh Hazlewood", None),
                # Over 3 (Cummins): 1, 4 (in progress -> predictions for over 3 are locked, over 4 open!)
                (1, "NONE", 0, False, None, None, "Pat Cummins", None),
                (4, "NONE", 0, False, None, None, "Pat Cummins", None),
            ]
            all_balls = await insert_ball_sequence(db, live_match, 1, ind_script)
            sc = reconstruct_match_scorecard(live_match, all_balls)
            active = sc["innings"][-1]
            await db.matches.update_one(
                {"_id": live_id},
                {
                    "$set": {
                        "currentScore": sc["currentScore"],
                        "inningsSummary": sc["inningsSummary"],
                        "lastSequenceNumber": sc["lastSequenceNumber"],
                        "striker": active["striker"],
                        "nonStriker": active["nonStriker"],
                        "currentBowler": active["currentBowler"],
                    }
                },
            )

            # Seed sample predictions & evaluate overs 1 & 2 for leaderboard
            sample_preds = [
                (fan1, 1, "6-10"), (fan1, 2, "11+"),
                (fan2, 1, "0-5"), (fan2, 2, "11+"),
                (fan3, 1, "6-10"), (fan3, 2, "6-10"),
            ]
            for fan, ov, bucket in sample_preds:
                await db.predictions.insert_one({
                    "_id": uuid4().hex,
                    "userId": fan["_id"],
                    "username": fan["username"],
                    "matchId": live_id,
                    "innings": 1,
                    "overNumber": ov,
                    "predictedBucket": bucket,
                    "actualRuns": None,
                    "actualBucket": None,
                    "pointsAwarded": None,
                    "status": "LOCKED",
                    "scoredAt": None,
                    "createdAt": now - timedelta(minutes=20),
                })
            await evaluate_over_predictions(db, live_id, 1, 1)
            await evaluate_over_predictions(db, live_id, 1, 2)

            # Seed sample fan chats
            sample_chats = [
                (fan1, "What a start by India! That drive through covers was pure class."),
                (fan2, "Hazlewood pulled it back nicely with that huge wicket!"),
                (fan3, "Predicting 11+ for the next over — SKY is in the mood!"),
            ]
            for idx, (fan, msg) in enumerate(sample_chats):
                await db.chats.insert_one({
                    "_id": uuid4().hex,
                    "matchId": live_id,
                    "userId": fan["_id"],
                    "username": fan["username"],
                    "message": msg,
                    "moderationStatus": "APPROVED",
                    "moderationProvider": "LOCAL_POLICY",
                    "createdAt": now - timedelta(minutes=10 - idx * 2),
                })
            print("Seeded LIVE match:", live_id)

        # 2. UPCOMING Match: England vs South Africa (ODI)
        upcoming_id = "match-eng-sa-upcoming"
        if not await db.matches.find_one({"_id": upcoming_id}):
            await db.matches.insert_one({
                "_id": upcoming_id,
                "title": "England vs South Africa – 2nd ODI (Simulated)",
                "teamA": {
                    "name": "England",
                    "shortName": "ENG",
                    "color": "#0A3A82",
                    "players": [
                        "Phil Salt", "Ben Duckett", "Joe Root", "Harry Brook", "Jos Buttler",
                        "Liam Livingstone", "Sam Curran", "Adil Rashid", "Jofra Archer",
                        "Mark Wood", "Gus Atkinson",
                    ],
                },
                "teamB": {
                    "name": "South Africa",
                    "shortName": "SA",
                    "color": "#007A4D",
                    "players": [
                        "Quinton de Kock", "Temba Bavuma", "Rassie van der Dussen", "Aiden Markram",
                        "Heinrich Klaasen", "David Miller", "Marco Jansen", "Keshav Maharaj",
                        "Kagiso Rabada", "Anrich Nortje", "Lungi Ngidi",
                    ],
                },
                "venue": "Lord's Cricket Ground, London",
                "matchFormat": "ODI",
                "totalOvers": 50,
                "scheduledAt": now + timedelta(hours=5),
                "status": "UPCOMING",
                "currentInnings": 1,
                "firstInningsBattingTeam": "England",
                "battingTeam": "England",
                "bowlingTeam": "South Africa",
                "tossWinner": None,
                "tossDecision": "BAT",
                "striker": None,
                "nonStriker": None,
                "currentBowler": None,
                "target": None,
                "result": None,
                "winner": None,
                "currentScore": {
                    "runs": 0, "wickets": 0, "legalBalls": 0, "overs": "0.0",
                    "runRate": 0.0, "requiredRunRate": None, "target": None,
                    "currentOverNumber": 1, "lastOverCompleted": False,
                },
                "inningsSummary": {},
                "lastSequenceNumber": 0,
                "isSimulated": True,
                "createdAt": now - timedelta(hours=2),
                "updatedAt": now,
            })
            print("Seeded UPCOMING match:", upcoming_id)

        # 3. COMPLETED Match: New Zealand vs Pakistan (T10 quick thriller)
        comp_id = "match-nz-pak-completed"
        if not await db.matches.find_one({"_id": comp_id}):
            comp_match = {
                "_id": comp_id,
                "title": "New Zealand vs Pakistan – Exhibition T10 (Simulated)",
                "teamA": {
                    "name": "New Zealand",
                    "shortName": "NZ",
                    "color": "#1A1D24",
                    "players": [
                        "Devon Conway", "Finn Allen", "Kane Williamson", "Daryl Mitchell",
                        "Glenn Phillips", "Mark Chapman", "Mitchell Santner", "Tim Southee",
                        "Trent Boult", "Lockie Ferguson", "Ish Sodhi",
                    ],
                },
                "teamB": {
                    "name": "Pakistan",
                    "shortName": "PAK",
                    "color": "#01411C",
                    "players": [
                        "Babar Azam", "Mohammad Rizwan", "Fakhar Zaman", "Saim Ayub",
                        "Iftikhar Ahmed", "Shadab Khan", "Imad Wasim", "Shaheen Afridi",
                        "Haris Rauf", "Naseem Shah", "Abrar Ahmed",
                    ],
                },
                "venue": "Eden Park, Auckland",
                "matchFormat": "T10",
                "totalOvers": 10,
                "scheduledAt": now - timedelta(hours=4),
                "status": "COMPLETED",
                "currentInnings": 2,
                "firstInningsBattingTeam": "New Zealand",
                "battingTeam": "Pakistan",
                "bowlingTeam": "New Zealand",
                "tossWinner": "New Zealand",
                "tossDecision": "BAT",
                "target": 26,
                "result": "New Zealand won by 4 runs",
                "winner": "New Zealand",
                "currentScore": {},
                "inningsSummary": {},
                "lastSequenceNumber": 0,
                "isSimulated": True,
                "createdAt": now - timedelta(hours=5),
                "updatedAt": now - timedelta(hours=2),
            }
            await db.matches.insert_one(comp_match)
            nz_script = [
                (4, "NONE", 0, False, None, None, "Shaheen Afridi", None),
                (6, "NONE", 0, False, None, None, "Shaheen Afridi", None),
                (1, "NONE", 0, False, None, None, "Shaheen Afridi", None),
                (0, "NONE", 0, True, "BOWLED", "Finn Allen", "Shaheen Afridi", "Kane Williamson"),
                (2, "NONE", 0, False, None, None, "Shaheen Afridi", None),
                (4, "NONE", 0, False, None, None, "Shaheen Afridi", None),
                (1, "NONE", 0, False, None, None, "Haris Rauf", None),
                (6, "NONE", 0, False, None, None, "Haris Rauf", None),
                (1, "NONE", 0, False, None, None, "Haris Rauf", None),
            ]
            await insert_ball_sequence(db, comp_match, 1, nz_script)
            pak_script = [
                (2, "NONE", 0, False, None, None, "Trent Boult", None),
                (4, "NONE", 0, False, None, None, "Trent Boult", None),
                (1, "NONE", 0, False, None, None, "Trent Boult", None),
                (0, "NONE", 0, True, "LBW", "Mohammad Rizwan", "Trent Boult", "Fakhar Zaman"),
                (6, "NONE", 0, False, None, None, "Trent Boult", None),
                (2, "NONE", 0, False, None, None, "Trent Boult", None),
                (1, "NONE", 0, False, None, None, "Tim Southee", None),
                (4, "NONE", 0, False, None, None, "Tim Southee", None),
                (1, "NONE", 0, False, None, None, "Tim Southee", None),
            ]
            all_balls = await insert_ball_sequence(db, comp_match, 2, pak_script)
            sc = reconstruct_match_scorecard(comp_match, all_balls)
            await db.matches.update_one(
                {"_id": comp_id},
                {
                    "$set": {
                        "currentScore": sc["currentScore"],
                        "inningsSummary": sc["inningsSummary"],
                        "lastSequenceNumber": sc["lastSequenceNumber"],
                        "target": 26,
                    }
                },
            )
            print("Seeded COMPLETED match:", comp_id)

        print("Seed complete!")
    finally:
        await mongo.close()


if __name__ == "__main__":
    asyncio.run(seed())
