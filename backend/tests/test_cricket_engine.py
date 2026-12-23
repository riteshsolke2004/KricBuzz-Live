"""Unit tests for the pure cricket scoring & prediction engine."""

import pytest

from app.services.cricket_engine import (
    compute_next_ball_position,
    format_ball_badge,
    format_overs,
    get_prediction_bucket,
    normalize_delivery,
    reconstruct_innings,
    score_prediction,
)


def _make_ball(seq, batsman, non_striker, bowler, runs=0, ext_type="NONE", ext_runs=0, is_wicket=False, dismissal=None, player_out=None, new_batter=None, over_num=1, ball_num=1):
    norm = normalize_delivery(runs, ext_type, ext_runs, is_wicket, dismissal, player_out, batsman)
    return {
        "sequenceNumber": seq,
        "innings": 1,
        "overNumber": over_num,
        "ballNumber": ball_num,
        "displayOver": f"{over_num - 1}.{ball_num}",
        "batsman": batsman,
        "nonStriker": non_striker,
        "bowler": bowler,
        "runs": norm["runs"],
        "extras": norm["extras"],
        "totalRuns": norm["totalRuns"],
        "isLegal": norm["isLegal"],
        "deliveryType": norm["deliveryType"],
        "wicket": norm["wicket"],
        "newBatter": new_batter,
    }


def test_legal_ball_counting_with_wide_and_noball():
    balls = [
        _make_ball(1, "A", "B", "BW", runs=1, over_num=1, ball_num=1),
        _make_ball(2, "B", "A", "BW", ext_type="WIDE", ext_runs=1, over_num=1, ball_num=2),
        _make_ball(3, "B", "A", "BW", runs=4, ext_type="NO_BALL", ext_runs=1, over_num=1, ball_num=2),
        _make_ball(4, "B", "A", "BW", runs=0, over_num=1, ball_num=2),
    ]
    inn = reconstruct_innings(balls, 1, "IND", "AUS", total_overs=20)
    assert inn["legalBalls"] == 2
    assert inn["overs"] == "0.2"
    # Total runs = 1 + 1 (WD) + 5 (NB+4) + 0 = 7
    assert inn["runs"] == 7
    assert inn["extras"]["wides"] == 1
    assert inn["extras"]["noBalls"] == 1
    bowler = inn["bowling"][0]
    assert bowler["legalBalls"] == 2
    assert bowler["overs"] == "0.2"
    assert bowler["runs"] == 7
    # Wide doesn't count as ball faced; no-ball DOES count as ball faced
    b_map = {b["name"]: b for b in inn["batting"]}
    assert b_map["B"]["runs"] == 4
    assert b_map["B"]["fours"] == 1
    assert b_map["B"]["balls"] == 2  # no-ball + dot


def test_byes_and_leg_byes_legal_and_not_charged_to_bowler():
    balls = [
        _make_ball(1, "A", "B", "BW", ext_type="BYE", ext_runs=2, over_num=1, ball_num=1),
        _make_ball(2, "A", "B", "BW", ext_type="LEG_BYE", ext_runs=1, over_num=1, ball_num=2),
    ]
    inn = reconstruct_innings(balls, 1, "IND", "AUS", total_overs=20)
    assert inn["legalBalls"] == 2
    assert inn["runs"] == 3
    assert inn["extras"]["byes"] == 2
    assert inn["extras"]["legByes"] == 1
    assert inn["bowling"][0]["runs"] == 0
    assert inn["batting"][0]["runs"] == 0
    assert inn["batting"][0]["balls"] == 2


def test_wicket_handling_and_run_out_not_credited_to_bowler():
    balls = [
        _make_ball(1, "A", "B", "BW", is_wicket=True, dismissal="BOWLED", player_out="A", new_batter="C", over_num=1, ball_num=1),
        _make_ball(2, "C", "B", "BW", is_wicket=True, dismissal="RUN_OUT", player_out="B", new_batter="D", over_num=1, ball_num=2),
    ]
    inn = reconstruct_innings(balls, 1, "IND", "AUS", total_overs=20)
    assert inn["wickets"] == 2
    assert inn["bowling"][0]["wickets"] == 1  # Only BOWLED credited to bowler
    assert len(inn["fallOfWickets"]) == 2
    assert inn["striker"] == "C"
    assert inn["nonStriker"] == "D"


def test_invalid_wicket_on_wide_or_noball_rejected():
    with pytest.raises(ValueError):
        normalize_delivery(0, "WIDE", 1, True, "BOWLED", "A", "A")
    with pytest.raises(ValueError):
        normalize_delivery(0, "NO_BALL", 1, True, "CAUGHT", "A", "A")
    # RUN_OUT on NO_BALL is allowed
    norm = normalize_delivery(0, "NO_BALL", 1, True, "RUN_OUT", "A", "A")
    assert norm["wicket"]["isWicket"] is True
    assert norm["isLegal"] is False


def test_over_completion_strike_swap_and_maiden():
    balls = [
        _make_ball(i, "A", "B", "BW", runs=0, over_num=1, ball_num=i)
        for i in range(1, 7)
    ]
    inn = reconstruct_innings(balls, 1, "IND", "AUS", total_overs=20)
    assert inn["legalBalls"] == 6
    assert inn["overs"] == "1.0"
    assert inn["lastOverCompleted"] is True
    assert inn["bowling"][0]["maidens"] == 1
    # Strike rotates at end of over: A -> B
    assert inn["striker"] == "B"
    assert inn["nonStriker"] == "A"
    # Next ball position advances to over 2
    assert compute_next_ball_position(balls) == (2, 1, "1.1")


def test_scoreboard_required_run_rate_and_strike_rate():
    balls = [
        _make_ball(1, "A", "B", "BW", runs=4, over_num=1, ball_num=1),
        _make_ball(2, "A", "B", "BW", runs=6, over_num=1, ball_num=2),
        _make_ball(3, "A", "B", "BW", runs=2, over_num=1, ball_num=3),
    ]
    inn = reconstruct_innings(balls, 2, "AUS", "IND", total_overs=2, target=24)
    assert inn["runs"] == 12
    assert inn["runRate"] == 24.0
    assert inn["runsRequired"] == 12
    assert inn["ballsRemaining"] == 9
    assert inn["requiredRunRate"] == 8.0
    assert inn["batting"][0]["strikeRate"] == 400.0
    assert format_overs(9) == "1.3"
    assert format_ball_badge(balls[0]) == "4"
    assert format_ball_badge(_make_ball(99, "A", "B", "BW", ext_type="WIDE", ext_runs=1)) == "WD"


def test_prediction_bucket_scoring():
    assert get_prediction_bucket(0) == "0-5"
    assert get_prediction_bucket(5) == "0-5"
    assert get_prediction_bucket(6) == "6-10"
    assert get_prediction_bucket(10) == "6-10"
    assert get_prediction_bucket(11) == "11+"

    # Exact bucket = +10
    assert score_prediction("6-10", 8) == (10, "6-10")
    assert score_prediction("0-5", 0) == (10, "0-5")
    assert score_prediction("11+", 15) == (10, "11+")

    # Adjacent bucket = +3
    assert score_prediction("6-10", 4) == (3, "0-5")
    assert score_prediction("6-10", 13) == (3, "11+")
    assert score_prediction("0-5", 6) == (3, "6-10")

    # Non-adjacent bucket = 0
    assert score_prediction("0-5", 11) == (0, "11+")
    assert score_prediction("11+", 3) == (0, "0-5")
