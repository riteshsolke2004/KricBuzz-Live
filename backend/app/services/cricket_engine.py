"""
Pure, deterministic cricket scoring & scorecard reconstruction engine.

Every match scorecard, batting/bowling line, fall-of-wicket, over summary,
strike rotation, and run rate is derived strictly by replaying the persisted
ball-by-ball sequence from MongoDB.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple


BOWLER_CREDITED_DISMISSALS = {"BOWLED", "CAUGHT", "LBW", "STUMPED", "HIT_WICKET"}
ILLEGAL_EXTRAS = {"WIDE", "NO_BALL"}
DEFAULT_OVERS_BY_FORMAT = {
    "T10": 10,
    "T20": 20,
    "ODI": 50,
    "TEST": 90,
}


def format_overs(legal_balls: int) -> str:
    return f"{legal_balls // 6}.{legal_balls % 6}"


def format_toss_text(toss_winner: Optional[str], toss_decision: Optional[str]) -> Optional[str]:
    if not toss_winner:
        return None
    dec = (toss_decision or "").strip().upper()
    if dec in ("BOWL", "FIELD"):
        action = "field"
    elif dec == "BAT":
        action = "bat"
    else:
        return f"{toss_winner} won the toss"
    return f"{toss_winner} won the toss and elected to {action}"


def calc_run_rate(runs: int, legal_balls: int) -> float:
    if legal_balls <= 0:
        return 0.0
    return round((runs * 6.0) / legal_balls, 2)


def calc_strike_rate(runs: int, balls_faced: int) -> float:
    if balls_faced <= 0:
        return 0.0
    return round((runs * 100.0) / balls_faced, 2)


def format_ball_badge(ball: Dict[str, Any]) -> str:
    """Short visual pill label for the current over bar."""
    extras = ball.get("extras") or {}
    ext_type = extras.get("type", "NONE")
    ext_runs = int(extras.get("runs", 0))
    bat_runs = int(ball.get("runs", 0))
    wicket = ball.get("wicket") or {}
    is_wicket = bool(wicket.get("isWicket"))

    if is_wicket:
        if ext_type == "WIDE":
            return "WD+W"
        if ext_type == "NO_BALL":
            return "NB+W"
        if bat_runs > 0:
            return f"W+{bat_runs}"
        return "W"

    if ext_type == "WIDE":
        return "WD" if ext_runs <= 1 else f"WD+{ext_runs - 1}"
    if ext_type == "NO_BALL":
        return "NB" if bat_runs == 0 else f"NB+{bat_runs}"
    if ext_type == "BYE":
        return f"B{ext_runs}"
    if ext_type == "LEG_BYE":
        return f"LB{ext_runs}"
    return str(bat_runs)


def classify_delivery_type(
    bat_runs: int,
    ext_type: str,
    is_wicket: bool,
) -> str:
    if is_wicket:
        return "WICKET"
    if ext_type == "WIDE":
        return "WIDE"
    if ext_type == "NO_BALL":
        return "NO_BALL"
    if ext_type == "BYE":
        return "BYE"
    if ext_type == "LEG_BYE":
        return "LEG_BYE"
    if bat_runs == 6:
        return "SIX"
    if bat_runs == 4:
        return "FOUR"
    if bat_runs > 0:
        return "RUN"
    return "DOT"


def normalize_delivery(
    raw_runs: int,
    raw_extras_type: str,
    raw_extras_runs: int,
    is_wicket: bool,
    dismissal_type: Optional[str],
    player_out: Optional[str],
    striker: str,
) -> Dict[str, Any]:
    """
    Validate and normalize a simulated delivery against cricket rules.
    Returns normalized dict with bat_runs, extras, total_runs, is_legal, delivery_type, wicket.
    """
    ext_type = (raw_extras_type or "NONE").upper()
    bat_runs = int(raw_runs or 0)
    ext_runs = int(raw_extras_runs or 0)

    if ext_type == "WIDE":
        # Wides have no runs off the bat; at least 1 extra run for the wide penalty
        bat_runs = 0
        ext_runs = max(1, ext_runs)
        is_legal = False
    elif ext_type == "NO_BALL":
        # No-ball carries 1 penalty run plus optional bat runs
        ext_runs = max(1, ext_runs)
        is_legal = False
    elif ext_type in ("BYE", "LEG_BYE"):
        # Byes / leg-byes: bat runs = 0; runs count as extras; legal delivery
        if ext_runs <= 0 and bat_runs > 0:
            ext_runs = bat_runs
        bat_runs = 0
        ext_runs = max(1, ext_runs)
        is_legal = True
    else:
        ext_type = "NONE"
        ext_runs = 0
        is_legal = True

    total_runs = bat_runs + ext_runs

    clean_dismissal = (dismissal_type or "").upper() or None
    if is_wicket:
        if not clean_dismissal:
            clean_dismissal = "CAUGHT"
        if ext_type == "WIDE" and clean_dismissal not in ("RUN_OUT", "STUMPED", "HIT_WICKET"):
            raise ValueError(f"{clean_dismissal} cannot be recorded off a wide delivery.")
        if ext_type == "NO_BALL" and clean_dismissal != "RUN_OUT":
            raise ValueError(f"{clean_dismissal} cannot be recorded off a no-ball; only RUN_OUT is valid.")
        actual_player_out = player_out or striker
    else:
        clean_dismissal = None
        actual_player_out = None

    delivery_type = classify_delivery_type(bat_runs, ext_type, is_wicket)

    return {
        "runs": bat_runs,
        "extras": {"type": ext_type, "runs": ext_runs},
        "totalRuns": total_runs,
        "isLegal": is_legal,
        "deliveryType": delivery_type,
        "wicket": {
            "isWicket": bool(is_wicket),
            "dismissalType": clean_dismissal,
            "playerOut": actual_player_out,
            "fielder": None,
        }
        if is_wicket
        else None,
    }


def _should_swap_for_runs(bat_runs: int, ext_type: str, ext_runs: int) -> bool:
    """Determine if batters crossed/ran an odd number of runs."""
    if ext_type == "WIDE":
        # 1 wide penalty run doesn't rotate strike; extra runs beyond 1 do.
        return ((ext_runs - 1) % 2) == 1
    if ext_type == "NO_BALL":
        # No-ball penalty run doesn't rotate strike; bat runs + any extra beyond penalty do.
        ran = bat_runs + max(0, ext_runs - 1)
        return (ran % 2) == 1
    if ext_type in ("BYE", "LEG_BYE"):
        return (ext_runs % 2) == 1
    return (bat_runs % 2) == 1


def get_prediction_bucket(runs: int) -> str:
    if runs <= 5:
        return "0-5"
    if runs <= 10:
        return "6-10"
    return "11+"


def score_prediction(predicted_bucket: str, actual_runs: int) -> Tuple[int, str]:
    """
    Score a prediction against the actual runs scored in an over.
    Buckets: '0-5', '6-10', '11+'
    Exact = +10, Adjacent = +3, Non-adjacent = 0.
    """
    order = ["0-5", "6-10", "11+"]
    actual_bucket = get_prediction_bucket(actual_runs)
    if predicted_bucket not in order:
        return 0, actual_bucket
    diff = abs(order.index(predicted_bucket) - order.index(actual_bucket))
    if diff == 0:
        return 10, actual_bucket
    if diff == 1:
        return 3, actual_bucket
    return 0, actual_bucket


def compute_next_ball_position(
    innings_balls: List[Dict[str, Any]],
) -> Tuple[int, int, str]:
    """
    Given already-persisted balls for an innings, compute the next delivery's
    (overNumber [1-indexed], displayBallNumber, displayOverLabel).
    """
    legal_count = sum(1 for b in innings_balls if b.get("isLegal", True))
    over_number = (legal_count // 6) + 1
    legal_in_over = legal_count % 6
    ball_num_display = legal_in_over + 1
    display_over = f"{over_number - 1}.{ball_num_display}"
    return over_number, ball_num_display, display_over


@dataclass
class BatterStats:
    name: str
    runs: int = 0
    balls: int = 0
    fours: int = 0
    sixes: int = 0
    isOut: bool = False
    dismissalText: str = "not out"
    order: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "runs": self.runs,
            "balls": self.balls,
            "fours": self.fours,
            "sixes": self.sixes,
            "strikeRate": calc_strike_rate(self.runs, self.balls),
            "isOut": self.isOut,
            "dismissalText": self.dismissalText,
        }


@dataclass
class BowlerStats:
    name: str
    legalBalls: int = 0
    runsConceded: int = 0
    wickets: int = 0
    wides: int = 0
    noBalls: int = 0
    maidens: int = 0
    order: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "overs": format_overs(self.legalBalls),
            "legalBalls": self.legalBalls,
            "maidens": self.maidens,
            "runs": self.runsConceded,
            "wickets": self.wickets,
            "wides": self.wides,
            "noBalls": self.noBalls,
            "economy": calc_run_rate(self.runsConceded, self.legalBalls),
        }


def reconstruct_innings(
    balls: List[Dict[str, Any]],
    innings_number: int,
    batting_team: str,
    bowling_team: str,
    total_overs: int,
    target: Optional[int] = None,
    initial_striker: Optional[str] = None,
    initial_non_striker: Optional[str] = None,
    initial_bowler: Optional[str] = None,
) -> Dict[str, Any]:
    """Reconstruct complete innings stats from sorted ball records."""
    sorted_balls = sorted(balls, key=lambda b: b.get("sequenceNumber", 0))

    total_runs = 0
    wickets = 0
    legal_balls = 0
    extras_breakdown = {"wides": 0, "noBalls": 0, "byes": 0, "legByes": 0, "total": 0}

    batters: Dict[str, BatterStats] = {}
    bowlers: Dict[str, BowlerStats] = {}
    fall_of_wickets: List[Dict[str, Any]] = []
    overs_map: Dict[int, Dict[str, Any]] = {}

    def ensure_batter(name: str) -> BatterStats:
        if name not in batters:
            batters[name] = BatterStats(name=name, order=len(batters) + 1)
        return batters[name]

    def ensure_bowler(name: str) -> BowlerStats:
        if name not in bowlers:
            bowlers[name] = BowlerStats(name=name, order=len(bowlers) + 1)
        return bowlers[name]

    striker = initial_striker
    non_striker = initial_non_striker
    current_bowler = initial_bowler

    if sorted_balls:
        striker = striker or sorted_balls[0].get("batsman")
        non_striker = non_striker or sorted_balls[0].get("nonStriker")
        current_bowler = current_bowler or sorted_balls[0].get("bowler")

    last_over_completed = False

    for ball in sorted_balls:
        bat_name = ball.get("batsman") or striker or "Unknown Batter"
        non_strike_name = ball.get("nonStriker") or non_striker or ""
        bowl_name = ball.get("bowler") or current_bowler or "Unknown Bowler"

        b_stat = ensure_batter(bat_name)
        if non_strike_name:
            ensure_batter(non_strike_name)
        bw_stat = ensure_bowler(bowl_name)

        striker = bat_name
        non_striker = non_strike_name or non_striker
        current_bowler = bowl_name

        bat_runs = int(ball.get("runs", 0))
        extras = ball.get("extras") or {}
        ext_type = (extras.get("type") or "NONE").upper()
        ext_runs = int(extras.get("runs", 0))
        ball_total = int(ball.get("totalRuns", bat_runs + ext_runs))
        is_legal = bool(ball.get("isLegal", ext_type not in ILLEGAL_EXTRAS))
        wicket = ball.get("wicket") or {}
        is_wicket = bool(wicket.get("isWicket"))
        over_num = int(ball.get("overNumber", (legal_balls // 6) + 1))

        # Initialize over tracking
        if over_num not in overs_map:
            overs_map[over_num] = {
                "overNumber": over_num,
                "runs": 0,
                "bowlerRuns": 0,
                "wickets": 0,
                "legalBalls": 0,
                "bowler": bowl_name,
                "balls": [],
                "isComplete": False,
            }
        ov = overs_map[over_num]
        ov["bowler"] = bowl_name
        ov["runs"] += ball_total
        ov["balls"].append({
            "sequenceNumber": ball.get("sequenceNumber"),
            "label": format_ball_badge(ball),
            "displayOver": ball.get("displayOver", f"{over_num - 1}.{ov['legalBalls'] + (1 if is_legal else 0)}"),
            "totalRuns": ball_total,
            "runs": bat_runs,
            "extras": extras,
            "isLegal": is_legal,
            "isWicket": is_wicket,
            "deliveryType": ball.get("deliveryType", "DOT"),
        })

        # Team totals
        total_runs += ball_total

        # Batter & bowler stats
        if ext_type == "WIDE":
            extras_breakdown["wides"] += ext_runs
            extras_breakdown["total"] += ext_runs
            bw_stat.wides += ext_runs
            bw_stat.runsConceded += ball_total
            ov["bowlerRuns"] += ball_total
        elif ext_type == "NO_BALL":
            extras_breakdown["noBalls"] += ext_runs
            extras_breakdown["total"] += ext_runs
            bw_stat.noBalls += 1
            bw_stat.runsConceded += ball_total
            ov["bowlerRuns"] += ball_total
            # On a no-ball, batter still receives credit for balls faced and bat runs
            b_stat.balls += 1
            b_stat.runs += bat_runs
            if bat_runs == 4:
                b_stat.fours += 1
            elif bat_runs == 6:
                b_stat.sixes += 1
        elif ext_type == "BYE":
            extras_breakdown["byes"] += ext_runs
            extras_breakdown["total"] += ext_runs
            b_stat.balls += 1
            # Byes do NOT count against bowler
        elif ext_type == "LEG_BYE":
            extras_breakdown["legByes"] += ext_runs
            extras_breakdown["total"] += ext_runs
            b_stat.balls += 1
            # Leg-byes do NOT count against bowler
        else:
            b_stat.balls += 1
            b_stat.runs += bat_runs
            if bat_runs == 4:
                b_stat.fours += 1
            elif bat_runs == 6:
                b_stat.sixes += 1
            bw_stat.runsConceded += bat_runs
            ov["bowlerRuns"] += bat_runs

        if is_legal:
            legal_balls += 1
            bw_stat.legalBalls += 1
            ov["legalBalls"] += 1

        # Wicket accounting
        if is_wicket:
            wickets += 1
            ov["wickets"] += 1
            dismissal = (wicket.get("dismissalType") or "CAUGHT").upper()
            out_player = wicket.get("playerOut") or bat_name
            fielder = wicket.get("fielder")
            out_stat = ensure_batter(out_player)
            out_stat.isOut = True

            if dismissal == "BOWLED":
                out_stat.dismissalText = f"b {bowl_name}"
            elif dismissal == "LBW":
                out_stat.dismissalText = f"lbw b {bowl_name}"
            elif dismissal == "CAUGHT":
                out_stat.dismissalText = f"c {fielder} b {bowl_name}" if fielder else f"c & b {bowl_name}"
            elif dismissal == "STUMPED":
                out_stat.dismissalText = f"st {fielder} b {bowl_name}" if fielder else f"st b {bowl_name}"
            elif dismissal == "HIT_WICKET":
                out_stat.dismissalText = f"hit wicket b {bowl_name}"
            elif dismissal == "RUN_OUT":
                out_stat.dismissalText = f"run out ({fielder})" if fielder else "run out"
            else:
                out_stat.dismissalText = dismissal.lower()

            if dismissal in BOWLER_CREDITED_DISMISSALS:
                bw_stat.wickets += 1

            fall_of_wickets.append({
                "wicketNumber": wickets,
                "score": total_runs,
                "overs": format_overs(legal_balls),
                "player": out_player,
                "dismissal": out_stat.dismissalText,
            })

        # Strike rotation for runs scored
        if _should_swap_for_runs(bat_runs, ext_type, ext_runs) and striker and non_striker:
            striker, non_striker = non_striker, striker

        # Replace dismissed batter with newBatter if provided
        if is_wicket:
            out_player = wicket.get("playerOut") or bat_name
            new_batter = ball.get("newBatter")
            if out_player == striker:
                striker = new_batter
                if new_batter:
                    ensure_batter(new_batter)
            elif out_player == non_striker:
                non_striker = new_batter
                if new_batter:
                    ensure_batter(new_batter)

        # Over completion check
        last_over_completed = False
        if is_legal and ov["legalBalls"] == 6:
            ov["isComplete"] = True
            last_over_completed = True
            if ov["bowlerRuns"] == 0:
                bw_stat.maidens += 1
            # Rotate strike at end of over
            if striker and non_striker:
                striker, non_striker = non_striker, striker

    # Current over summary
    current_over_number = (legal_balls // 6) + 1
    if sorted_balls and last_over_completed:
        # Show the just-completed over balls in `lastCompletedOver`, and empty array for upcoming over
        active_over_balls = []
        display_over_balls = overs_map.get(current_over_number - 1, {}).get("balls", [])
    else:
        active_over_balls = overs_map.get(current_over_number, {}).get("balls", [])
        display_over_balls = active_over_balls

    # Required run rate (for 2nd innings chase)
    required_run_rate: Optional[float] = None
    runs_required: Optional[int] = None
    balls_remaining: Optional[int] = None
    if target is not None:
        max_balls = total_overs * 6
        balls_remaining = max(0, max_balls - legal_balls)
        runs_required = max(0, target - total_runs)
        if runs_required > 0 and balls_remaining > 0:
            required_run_rate = round((runs_required * 6.0) / balls_remaining, 2)
        else:
            required_run_rate = 0.0

    # Cumulative worm chart & manhattan over summary
    over_summaries: List[Dict[str, Any]] = []
    cumulative = 0
    for ov_num in sorted(overs_map.keys()):
        ov = overs_map[ov_num]
        cumulative += ov["runs"]
        over_summaries.append({
            "overNumber": ov_num,
            "runs": ov["runs"],
            "wickets": ov["wickets"],
            "cumulativeRuns": cumulative,
            "legalBalls": ov["legalBalls"],
            "isComplete": ov["isComplete"],
            "bowler": ov["bowler"],
            "balls": ov["balls"],
        })

    # Determine if innings naturally ended
    max_balls = total_overs * 6
    is_all_out = wickets >= 10
    is_overs_complete = legal_balls >= max_balls
    is_target_chased = target is not None and total_runs >= target

    batting_list = [b.to_dict() for b in sorted(batters.values(), key=lambda x: x.order)]
    bowling_list = [bw.to_dict() for bw in sorted(bowlers.values(), key=lambda x: x.order)]

    return {
        "innings": innings_number,
        "battingTeam": batting_team,
        "bowlingTeam": bowling_team,
        "runs": total_runs,
        "wickets": wickets,
        "legalBalls": legal_balls,
        "overs": format_overs(legal_balls),
        "runRate": calc_run_rate(total_runs, legal_balls),
        "target": target,
        "runsRequired": runs_required,
        "ballsRemaining": balls_remaining,
        "requiredRunRate": required_run_rate,
        "extras": extras_breakdown,
        "batting": batting_list,
        "bowling": bowling_list,
        "fallOfWickets": fall_of_wickets,
        "overSummaries": over_summaries,
        "currentOverNumber": current_over_number,
        "currentOverBalls": active_over_balls,
        "recentOverBalls": display_over_balls[-10:],
        "lastOverCompleted": last_over_completed,
        "striker": striker,
        "nonStriker": non_striker,
        "currentBowler": current_bowler,
        "isAllOut": is_all_out,
        "isOversComplete": is_overs_complete,
        "isTargetChased": is_target_chased,
    }


def reconstruct_match_scorecard(
    match_doc: Dict[str, Any],
    balls: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Build the full match scorecard object across innings 1 and 2."""
    total_overs = int(match_doc.get("totalOvers") or DEFAULT_OVERS_BY_FORMAT.get(match_doc.get("matchFormat", "T20"), 20))
    team_a_name = match_doc["teamA"]["name"]
    team_b_name = match_doc["teamB"]["name"]

    innings1_balls = [b for b in balls if int(b.get("innings", 1)) == 1]
    innings2_balls = [b for b in balls if int(b.get("innings", 1)) == 2]

    current_innings = int(match_doc.get("currentInnings", 1))
    first_batting = match_doc.get("firstInningsBattingTeam") or (
        match_doc.get("battingTeam") if current_innings == 1 else (
            team_b_name if match_doc.get("battingTeam") == team_a_name else team_a_name
        )
    ) or team_a_name
    first_bowling = team_b_name if first_batting == team_a_name else team_a_name

    inn1 = reconstruct_innings(
        balls=innings1_balls,
        innings_number=1,
        batting_team=first_batting,
        bowling_team=first_bowling,
        total_overs=total_overs,
        target=None,
        initial_striker=match_doc.get("striker") if current_innings == 1 and not innings1_balls else None,
        initial_non_striker=match_doc.get("nonStriker") if current_innings == 1 and not innings1_balls else None,
        initial_bowler=match_doc.get("currentBowler") if current_innings == 1 and not innings1_balls else None,
    )

    target = inn1["runs"] + 1 if (current_innings == 2 or match_doc.get("target")) else None
    if match_doc.get("target"):
        target = int(match_doc["target"])

    inn2: Optional[Dict[str, Any]] = None
    if current_innings == 2 or innings2_balls:
        inn2 = reconstruct_innings(
            balls=innings2_balls,
            innings_number=2,
            batting_team=first_bowling,
            bowling_team=first_batting,
            total_overs=total_overs,
            target=target,
            initial_striker=match_doc.get("striker") if current_innings == 2 and not innings2_balls else None,
            initial_non_striker=match_doc.get("nonStriker") if current_innings == 2 and not innings2_balls else None,
            initial_bowler=match_doc.get("currentBowler") if current_innings == 2 and not innings2_balls else None,
        )

    active = inn2 if (current_innings == 2 and inn2 is not None) else inn1
    last_seq = max((int(b.get("sequenceNumber", 0)) for b in balls), default=int(match_doc.get("lastSequenceNumber", 0)))

    # Active striker/non-striker/bowler: prefer admin override stored on match if set after last ball
    striker = match_doc.get("striker") or active["striker"]
    non_striker = match_doc.get("nonStriker") or active["nonStriker"]
    bowler = match_doc.get("currentBowler") or active["currentBowler"]

    # Last 6 legal deliveries (+ illegal balls within that window for context)
    active_balls = innings2_balls if current_innings == 2 else innings1_balls
    active_balls_sorted = sorted(active_balls, key=lambda b: b.get("sequenceNumber", 0))
    last_six_legal_plus: List[Dict[str, Any]] = []
    legal_seen = 0
    for b in reversed(active_balls_sorted):
        last_six_legal_plus.append({
            "sequenceNumber": b.get("sequenceNumber"),
            "label": format_ball_badge(b),
            "displayOver": b.get("displayOver"),
            "deliveryType": b.get("deliveryType"),
            "totalRuns": b.get("totalRuns", 0),
            "isLegal": b.get("isLegal", True),
            "isWicket": bool((b.get("wicket") or {}).get("isWicket")),
        })
        if b.get("isLegal", True):
            legal_seen += 1
            if legal_seen >= 6:
                break
    last_six_legal_plus.reverse()

    return {
        "matchId": str(match_doc["_id"]),
        "title": match_doc.get("title") or f"{team_a_name} vs {team_b_name}",
        "status": match_doc.get("status", "UPCOMING"),
        "matchFormat": match_doc.get("matchFormat", "T20"),
        "totalOvers": total_overs,
        "venue": match_doc.get("venue"),
        "isSimulated": True,
        "currentInnings": current_innings,
        "battingTeam": active["battingTeam"],
        "bowlingTeam": active["bowlingTeam"],
        "striker": striker,
        "nonStriker": non_striker,
        "currentBowler": bowler,
        "target": target if current_innings == 2 else None,
        "lastSequenceNumber": last_seq,
        "tossWinner": match_doc.get("tossWinner"),
        "tossDecision": match_doc.get("tossDecision"),
        "tossText": format_toss_text(match_doc.get("tossWinner"), match_doc.get("tossDecision")),
        "result": match_doc.get("result"),
        "winner": match_doc.get("winner"),
        "currentScore": {
            "runs": active["runs"],
            "wickets": active["wickets"],
            "legalBalls": active["legalBalls"],
            "overs": active["overs"],
            "runRate": active["runRate"],
            "requiredRunRate": active["requiredRunRate"],
            "runsRequired": active["runsRequired"],
            "ballsRemaining": active["ballsRemaining"],
            "target": active["target"],
            "currentOverNumber": active["currentOverNumber"],
            "lastOverCompleted": active["lastOverCompleted"],
        },
        "lastSixDeliveries": last_six_legal_plus,
        "innings": [inn1] + ([inn2] if inn2 is not None else []),
        "inningsSummary": {
            "1": {
                "battingTeam": inn1["battingTeam"],
                "runs": inn1["runs"],
                "wickets": inn1["wickets"],
                "overs": inn1["overs"],
                "runRate": inn1["runRate"],
            },
            **(
                {
                    "2": {
                        "battingTeam": inn2["battingTeam"],
                        "runs": inn2["runs"],
                        "wickets": inn2["wickets"],
                        "overs": inn2["overs"],
                        "runRate": inn2["runRate"],
                    }
                }
                if inn2 is not None
                else {}
            ),
        },
    }
