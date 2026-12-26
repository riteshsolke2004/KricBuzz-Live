"""
Quota-safe CricketData.org (CricAPI v1) REST adapter.

Designed specifically for CricketData.org's free tier (100 hits/day):
- Checks MongoDB daily budget (`api_usage`) BEFORE issuing any outbound HTTP call.
- Updates `hitsUsed`, `hitsToday`, and `hitsLimit` from every API response.
- Normalizes CricAPI match, scorecard, and ball-by-ball payloads into CricketLive's schema.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import get_settings
from app.services.cricket_engine import (
    DEFAULT_OVERS_BY_FORMAT,
    calc_run_rate,
    calc_strike_rate,
    format_toss_text,
)

logger = logging.getLogger("cricketlive.cricketdata")


class CricketDataError(Exception):
    """Raised when CricketData.org API fails, returns an error status, or quota is exceeded."""


def _today_usage_id() -> str:
    return f"cricketdata:{datetime.now(timezone.utc).strftime('%Y-%m-%d')}"


def _map_format(raw_type: Optional[str]) -> Tuple[str, int]:
    t = (raw_type or "t20").strip().lower()
    if "odi" in t:
        return "ODI", DEFAULT_OVERS_BY_FORMAT["ODI"]
    if "test" in t:
        return "TEST", DEFAULT_OVERS_BY_FORMAT["TEST"]
    if "t10" in t:
        return "T10", DEFAULT_OVERS_BY_FORMAT["T10"]
    return "T20", DEFAULT_OVERS_BY_FORMAT["T20"]


def _overs_str_to_legal_balls(overs_val: Any) -> int:
    try:
        s = str(overs_val).strip()
        if "." in s:
            whole, part = s.split(".", 1)
            return max(0, int(whole) * 6 + min(5, int(part[:1] or 0)))
        return max(0, int(float(s)) * 6)
    except Exception:
        return 0


def _team_color(short_name: str, fallback: str) -> str:
    palette = {
        "IND": "#1E6BFF",
        "AUS": "#F5B700",
        "ENG": "#0A3A82",
        "SA": "#007A4D",
        "NZ": "#1A1D24",
        "PAK": "#01411C",
        "SL": "#0033A0",
        "WI": "#7B112C",
        "BAN": "#006A4E",
        "AFG": "#1A4D8F",
    }
    return palette.get((short_name or "").upper(), fallback)


def _match_inning_team(inning_label: str, team_a_name: str, team_b_name: str) -> str:
    # CricAPI formats like "India Inning 1" or "Thailand,Singapore Inning 1"
    cleaned = re.sub(r"\s*inning\s*\d+.*$", "", inning_label or "", flags=re.IGNORECASE).strip()
    cl_low = cleaned.lower()
    a_low = team_a_name.lower()
    b_low = team_b_name.lower()

    # Exact match first
    if cl_low == a_low:
        return team_a_name
    if cl_low == b_low:
        return team_b_name

    # First-mentioned team (handles "Thailand,Singapore Inning 1" -> Thailand)
    pos_a = cl_low.find(a_low)
    pos_b = cl_low.find(b_low)
    if pos_a != -1 and (pos_b == -1 or pos_a < pos_b):
        return team_a_name
    if pos_b != -1 and (pos_a == -1 or pos_b < pos_a):
        return team_b_name

    return cleaned or team_a_name


def _canonical_team_name(raw_name: Optional[str], team_a_name: str, team_b_name: str) -> Optional[str]:
    val = (raw_name or "").strip()
    if not val:
        return None
    low = val.lower()
    if low == team_a_name.lower() or team_a_name.lower() in low:
        return team_a_name
    if low == team_b_name.lower() or team_b_name.lower() in low:
        return team_b_name
    return val.title() if val.islower() else val


def _parse_toss(
    raw: Dict[str, Any],
    team_a_name: str = "",
    team_b_name: str = "",
) -> Tuple[Optional[str], Optional[str]]:
    winner = _canonical_team_name(raw.get("tossWinner"), team_a_name, team_b_name) if (team_a_name or team_b_name) else ((raw.get("tossWinner") or "").strip() or None)
    raw_choice = (raw.get("tossChoice") or "").strip().lower()
    if raw_choice in ("bowl", "field", "bowling", "fielding"):
        decision = "FIELD"
    elif raw_choice in ("bat", "batting"):
        decision = "BAT"
    else:
        decision = None
    return winner, decision


def _split_cricscore_team(raw_team: str) -> Tuple[str, str]:
    """Parse 'India [IND]' -> ('India', 'IND'), or 'Mumbai Royals' -> ('Mumbai Royals', 'MR')."""
    txt = (raw_team or "").strip()
    m = re.match(r"^(.*?)\s*\[([^\]]+)\]\s*$", txt)
    if m:
        name = m.group(1).strip()
        short = re.sub(r"[^A-Za-z0-9]", "", m.group(2)).upper()[:5]
        return name, short or name[:3].upper()
    parts = [p for p in txt.split() if p]
    if len(parts) >= 2:
        short = "".join(p[0] for p in parts[:3]).upper()
    else:
        short = txt[:3].upper()
    return txt or "Team", short or "TM"


def _parse_cricscore_score(score_str: Optional[str]) -> Optional[Dict[str, Any]]:
    """Parse '215/3 (33)' or '185/4 (29.3)' or '142 (19.5)' -> dict."""
    s = (score_str or "").strip()
    if not s:
        return None
    m = re.match(r"^(\d+)(?:/(\d+))?(?:\s*\(([\d.]+)\))?", s)
    if not m:
        return None
    runs = int(m.group(1))
    wickets = int(m.group(2)) if m.group(2) is not None else 10
    overs_raw = m.group(3) or "0"
    legal_balls = _overs_str_to_legal_balls(overs_raw)
    overs_str = f"{legal_balls // 6}.{legal_balls % 6}"
    return {
        "runs": runs,
        "wickets": wickets,
        "overs": overs_str,
        "legalBalls": legal_balls,
        "runRate": calc_run_rate(runs, legal_balls),
    }


def _parse_toss_from_status(status_text: str, team_a_name: str, team_b_name: str) -> Tuple[Optional[str], Optional[str]]:
    """Extract toss from CricScore status like 'Chhattisgarh opt to bowl' or 'India won the toss and elected to bat'."""
    st = (status_text or "").strip()
    m = re.match(r"^(.+?)\s+(?:opt(?:ed)?|elected|chose)\s+to\s+(bat|bowl|field)", st, flags=re.IGNORECASE)
    if not m:
        return None, None
    raw_winner = m.group(1).strip()
    raw_choice = m.group(2).strip().lower()
    winner = _canonical_team_name(raw_winner, team_a_name, team_b_name)
    decision = "FIELD" if raw_choice in ("bowl", "field") else "BAT"
    return winner, decision


def normalize_cricapi_cricscore(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Convert one item from `/cricScore` into CricketLive match document fields."""
    ext_id = str(raw.get("id") or "").strip()
    t1_name, t1_short = _split_cricscore_team(raw.get("t1", ""))
    t2_name, t2_short = _split_cricscore_team(raw.get("t2", ""))

    team_a = {
        "name": t1_name,
        "shortName": t1_short,
        "color": _team_color(t1_short, "#1E6BFF"),
        "img": raw.get("t1img") or None,
        "players": [],
    }
    team_b = {
        "name": t2_name,
        "shortName": t2_short,
        "color": _team_color(t2_short, "#009270"),
        "img": raw.get("t2img") or None,
        "players": [],
    }

    t1_score = _parse_cricscore_score(raw.get("t1s"))
    t2_score = _parse_cricscore_score(raw.get("t2s"))
    status_text = (raw.get("status") or "").strip()
    st_low = status_text.lower()

    match_format, total_overs = _map_format(raw.get("matchType"))
    ms = (raw.get("ms") or "").strip().lower()
    result_markers = (" won by ", "match tied", "match drawn", "no result", "abandoned")
    live_markers = (
        "opt to bat", "opt to bowl", "opt to field",
        "opted to ", "elected to ", "chose to ",
        "need ", "trail by", "lead by", "innings break",
        "stumps", "lunch", "tea", "bad light",
        "rain delay", "delayed", "day 1", "day 2", "day 3", "day 4", "day 5",
    )
    if ms == "result" or any(m in st_low for m in result_markers):
        status = "COMPLETED"
    elif (
        ms == "live"
        or t1_score is not None
        or t2_score is not None
        or any(m in st_low for m in live_markers)
    ):
        status = "LIVE"
    else:
        status = "UPCOMING"

    raw_dt = raw.get("dateTimeGMT")
    scheduled_at = datetime.now(timezone.utc)
    if raw_dt:
        try:
            iso = str(raw_dt).replace("Z", "+00:00")
            parsed = datetime.fromisoformat(iso)
            scheduled_at = parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except Exception:
            scheduled_at = datetime.now(timezone.utc)

    innings_summary: Dict[str, Dict[str, Any]] = {}
    innings_order: List[Tuple[str, Dict[str, Any]]] = []
    if t1_score:
        innings_order.append((t1_name, t1_score))
    if t2_score:
        innings_order.append((t2_name, t2_score))

    for idx, (b_team, sc) in enumerate(innings_order[:2], start=1):
        innings_summary[str(idx)] = {
            "battingTeam": b_team,
            "runs": sc["runs"],
            "wickets": sc["wickets"],
            "overs": sc["overs"],
            "legalBalls": sc["legalBalls"],
            "runRate": sc["runRate"],
        }

    current_innings = 2 if "2" in innings_summary else 1
    active = innings_summary.get(str(current_innings))
    inn1 = innings_summary.get("1")
    target = (inn1["runs"] + 1) if (current_innings == 2 and inn1) else None

    if active:
        bat_team = active["battingTeam"]
        bowl_team = t2_name if bat_team == t1_name else t1_name
        runs_req = max(0, target - active["runs"]) if target is not None else None
        balls_rem = max(0, total_overs * 6 - active["legalBalls"]) if target is not None else None
        rrr = round((runs_req * 6.0) / balls_rem, 2) if (runs_req and balls_rem) else (0.0 if target is not None else None)
        current_score = {
            "runs": active["runs"],
            "wickets": active["wickets"],
            "legalBalls": active["legalBalls"],
            "overs": active["overs"],
            "runRate": active["runRate"],
            "requiredRunRate": rrr,
            "runsRequired": runs_req,
            "ballsRemaining": balls_rem,
            "target": target,
            "currentOverNumber": (active["legalBalls"] // 6) + 1,
            "lastOverCompleted": active["legalBalls"] > 0 and active["legalBalls"] % 6 == 0,
        }
    else:
        bat_team = t1_name
        bowl_team = t2_name
        current_score = {
            "runs": 0,
            "wickets": 0,
            "legalBalls": 0,
            "overs": "0.0",
            "runRate": 0.0,
            "requiredRunRate": None,
            "target": None,
            "currentOverNumber": 1,
            "lastOverCompleted": False,
        }

    series = (raw.get("series") or "").strip()
    title = f"{t1_name} vs {t2_name}" + (f", {series}" if series else "")

    toss_winner, toss_decision = _parse_toss_from_status(status_text, t1_name, t2_name)
    winner = None
    if status == "COMPLETED" and status_text:
        for t_name in (t1_name, t2_name):
            if f"{t_name.lower()} won" in status_text.lower():
                winner = t_name
                break

    return {
        "externalMatchId": ext_id,
        "title": title,
        "teamA": team_a,
        "teamB": team_b,
        "venue": series or "Official Venue (sync Info for venue)",
        "matchFormat": match_format,
        "totalOvers": total_overs,
        "scheduledAt": scheduled_at,
        "status": status,
        "statusText": status_text,
        "currentInnings": current_innings,
        "battingTeam": bat_team,
        "bowlingTeam": bowl_team,
        "tossWinner": toss_winner,
        "tossDecision": toss_decision,
        "tossText": format_toss_text(toss_winner, toss_decision),
        "target": target,
        "result": status_text if status == "COMPLETED" else None,
        "winner": winner,
        "currentScore": current_score,
        "inningsSummary": {
            k: {
                "battingTeam": v["battingTeam"],
                "runs": v["runs"],
                "wickets": v["wickets"],
                "overs": v["overs"],
                "runRate": v["runRate"],
            }
            for k, v in innings_summary.items()
        },
        "dataSource": "LIVE_API",
        "isSimulated": False,
    }


def normalize_cricapi_match(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Convert one item from `/currentMatches` into CricketLive match document fields."""
    ext_id = str(raw.get("id") or "").strip()
    teams_list = raw.get("teams") or []
    team_info_list = raw.get("teamInfo") or []

    def _build_team(idx: int, fallback_color: str) -> Dict[str, Any]:
        info = team_info_list[idx] if idx < len(team_info_list) else {}
        name = (info.get("name") or (teams_list[idx] if idx < len(teams_list) else f"Team {idx + 1}")).strip()
        raw_short = info.get("shortname") or "".join(w[0] for w in name.split()[:3]) or name[:3]
        short = raw_short.strip().upper()[:5]
        return {
            "name": name,
            "shortName": short,
            "color": _team_color(short, fallback_color),
            "img": info.get("img") or None,
            "players": [],
        }

    team_a = _build_team(0, "#1E6BFF")
    team_b = _build_team(1, "#009270")

    match_format, total_overs = _map_format(raw.get("matchType"))
    started = bool(raw.get("matchStarted"))
    ended = bool(raw.get("matchEnded"))
    raw_scores = raw.get("score") or []
    st_low = (raw.get("status") or "").strip().lower()
    if ended or any(m in st_low for m in (" won by ", "match tied", "match drawn", "no result", "abandoned")):
        status = "COMPLETED"
    elif started or len(raw_scores) > 0 or "opt to " in st_low or "elected to " in st_low:
        status = "LIVE"
    else:
        status = "UPCOMING"

    # Parse scheduledAt safely
    raw_dt = raw.get("dateTimeGMT") or raw.get("date")
    scheduled_at = datetime.now(timezone.utc)
    if raw_dt:
        try:
            iso = str(raw_dt).replace("Z", "+00:00")
            parsed = datetime.fromisoformat(iso)
            scheduled_at = parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except Exception:
            scheduled_at = datetime.now(timezone.utc)

    # Parse score array
    raw_scores = raw.get("score") or []
    innings_summary: Dict[str, Dict[str, Any]] = {}
    for idx, sc in enumerate(raw_scores[:2], start=1):
        runs = int(sc.get("r", 0) or 0)
        wickets = int(sc.get("w", 0) or 0)
        overs_raw = sc.get("o", 0)
        legal_balls = _overs_str_to_legal_balls(overs_raw)
        overs_str = f"{legal_balls // 6}.{legal_balls % 6}"
        bat_team = _match_inning_team(sc.get("inning", ""), team_a["name"], team_b["name"])
        innings_summary[str(idx)] = {
            "battingTeam": bat_team,
            "runs": runs,
            "wickets": wickets,
            "overs": overs_str,
            "legalBalls": legal_balls,
            "runRate": calc_run_rate(runs, legal_balls),
        }

    # Safety guard for limited-overs matches: innings 1 & 2 cannot belong to the same team
    if (
        match_format in ("T10", "T20", "ODI")
        and "1" in innings_summary
        and "2" in innings_summary
        and innings_summary["1"]["battingTeam"].lower() == innings_summary["2"]["battingTeam"].lower()
    ):
        inn1_team = innings_summary["1"]["battingTeam"]
        innings_summary["2"]["battingTeam"] = (
            team_b["name"] if inn1_team.lower() == team_a["name"].lower() else team_a["name"]
        )

    current_innings = 2 if "2" in innings_summary else 1
    active = innings_summary.get(str(current_innings))
    inn1 = innings_summary.get("1")
    target = (inn1["runs"] + 1) if (current_innings == 2 and inn1) else None

    if active:
        bat_team = active["battingTeam"]
        bowl_team = team_b["name"] if bat_team == team_a["name"] else team_a["name"]
        runs_req = max(0, target - active["runs"]) if target is not None else None
        balls_rem = max(0, total_overs * 6 - active["legalBalls"]) if target is not None else None
        rrr = round((runs_req * 6.0) / balls_rem, 2) if (runs_req and balls_rem) else (0.0 if target is not None else None)
        current_score = {
            "runs": active["runs"],
            "wickets": active["wickets"],
            "legalBalls": active["legalBalls"],
            "overs": active["overs"],
            "runRate": active["runRate"],
            "requiredRunRate": rrr,
            "runsRequired": runs_req,
            "ballsRemaining": balls_rem,
            "target": target,
            "currentOverNumber": (active["legalBalls"] // 6) + 1,
            "lastOverCompleted": active["legalBalls"] > 0 and active["legalBalls"] % 6 == 0,
        }
    else:
        bat_team = team_a["name"]
        bowl_team = team_b["name"]
        current_score = {
            "runs": 0,
            "wickets": 0,
            "legalBalls": 0,
            "overs": "0.0",
            "runRate": 0.0,
            "requiredRunRate": None,
            "target": None,
            "currentOverNumber": 1,
            "lastOverCompleted": False,
        }

    status_text = (raw.get("status") or "").strip()
    winner = None
    if ended and status_text:
        for t_name in (team_a["name"], team_b["name"]):
            if f"{t_name.lower()} won" in status_text.lower():
                winner = t_name
                break

    toss_winner, toss_decision = _parse_toss(raw, team_a["name"], team_b["name"])
    has_squad = raw.get("hasSquad") if isinstance(raw.get("hasSquad"), bool) else None
    fantasy_enabled = raw.get("fantasyEnabled") if isinstance(raw.get("fantasyEnabled"), bool) else None
    bbb_enabled = raw.get("bbbEnabled") if isinstance(raw.get("bbbEnabled"), bool) else None

    return {
        "externalMatchId": ext_id,
        "seriesId": raw.get("series_id"),
        "title": (raw.get("name") or f"{team_a['name']} vs {team_b['name']}").strip(),
        "teamA": team_a,
        "teamB": team_b,
        "venue": (raw.get("venue") or "TBD").strip(),
        "matchFormat": match_format,
        "totalOvers": total_overs,
        "scheduledAt": scheduled_at,
        "status": status,
        "statusText": status_text,
        "currentInnings": current_innings,
        "battingTeam": bat_team,
        "bowlingTeam": bowl_team,
        "tossWinner": toss_winner,
        "tossDecision": toss_decision,
        "tossText": format_toss_text(toss_winner, toss_decision),
        "hasSquad": has_squad,
        "fantasyEnabled": fantasy_enabled,
        "bbbEnabled": bbb_enabled,
        "target": target,
        "result": status_text if ended else None,
        "winner": winner,
        "currentScore": current_score,
        "inningsSummary": {
            k: {
                "battingTeam": v["battingTeam"],
                "runs": v["runs"],
                "wickets": v["wickets"],
                "overs": v["overs"],
                "runRate": v["runRate"],
            }
            for k, v in innings_summary.items()
        },
        "dataSource": "LIVE_API",
        "isSimulated": False,
    }


def normalize_cricapi_scorecard(
    match_doc: Dict[str, Any],
    api_data: Dict[str, Any],
) -> Dict[str, Any]:
    """Convert `/match_scorecard` response into CricketLive's Scorecard structure."""
    team_a_name = match_doc["teamA"]["name"]
    team_b_name = match_doc["teamB"]["name"]
    total_overs = int(match_doc.get("totalOvers", 20))
    raw_score_list = api_data.get("score") or []
    raw_scorecards = api_data.get("scorecard") or []

    innings_out: List[Dict[str, Any]] = []
    innings_summary: Dict[str, Dict[str, Any]] = {}

    count = max(len(raw_score_list), len(raw_scorecards))
    for i in range(count):
        sc_sum = raw_score_list[i] if i < len(raw_score_list) else {}
        sc_detail = raw_scorecards[i] if i < len(raw_scorecards) else {}
        inning_label = sc_detail.get("inning") or sc_sum.get("inning") or f"Inning {i + 1}"
        bat_team = _match_inning_team(inning_label, team_a_name, team_b_name)
        bowl_team = team_b_name if bat_team == team_a_name else team_a_name

        runs = int(sc_sum.get("r", 0) or 0)
        wickets = int(sc_sum.get("w", 0) or 0)
        legal_balls = _overs_str_to_legal_balls(sc_sum.get("o", 0))
        overs_str = f"{legal_balls // 6}.{legal_balls % 6}"

        batting_lines = []
        for b in sc_detail.get("batting") or []:
            b_name = (b.get("batsman") or {}).get("name") or "Batter"
            r = int(b.get("r", 0) or 0)
            balls = int(b.get("b", 0) or 0)
            fours = int(b.get("4s", 0) or 0)
            sixes = int(b.get("6s", 0) or 0)
            sr = float(b.get("sr", 0) or calc_strike_rate(r, balls))
            dismissal = (b.get("dismissal-text") or b.get("dismissal") or "not out").strip()
            is_out = dismissal.lower() not in ("not out", "batting", "")
            batting_lines.append({
                "name": b_name,
                "runs": r,
                "balls": balls,
                "fours": fours,
                "sixes": sixes,
                "strikeRate": round(sr, 2),
                "isOut": is_out,
                "dismissalText": dismissal or "not out",
            })

        bowling_lines = []
        for bw in sc_detail.get("bowling") or []:
            bw_name = (bw.get("bowler") or {}).get("name") or "Bowler"
            o_val = bw.get("o", 0)
            bw_balls = _overs_str_to_legal_balls(o_val)
            bw_runs = int(bw.get("r", 0) or 0)
            bw_wkts = int(bw.get("w", 0) or 0)
            econ = float(bw.get("eco", 0) or calc_run_rate(bw_runs, bw_balls))
            bowling_lines.append({
                "name": bw_name,
                "overs": f"{bw_balls // 6}.{bw_balls % 6}",
                "legalBalls": bw_balls,
                "maidens": int(bw.get("m", 0) or 0),
                "runs": bw_runs,
                "wickets": bw_wkts,
                "wides": int(bw.get("wd", 0) or 0),
                "noBalls": int(bw.get("nb", 0) or 0),
                "economy": round(econ, 2),
            })

        ext_raw = sc_detail.get("extras") or {}
        extras = {
            "wides": int(ext_raw.get("w", 0) or 0),
            "noBalls": int(ext_raw.get("nb", 0) or 0),
            "byes": int(ext_raw.get("b", 0) or 0),
            "legByes": int(ext_raw.get("lb", 0) or 0),
            "total": int(ext_raw.get("r", 0) or 0),
        }

        target = (innings_out[0]["runs"] + 1) if i == 1 and innings_out else None
        runs_req = max(0, target - runs) if target is not None else None
        balls_rem = max(0, total_overs * 6 - legal_balls) if target is not None else None
        rrr = round((runs_req * 6.0) / balls_rem, 2) if (runs_req and balls_rem) else (0.0 if target is not None else None)

        innings_summary[str(i + 1)] = {
            "battingTeam": bat_team,
            "runs": runs,
            "wickets": wickets,
            "overs": overs_str,
            "runRate": calc_run_rate(runs, legal_balls),
        }
        not_out_batters = [b["name"] for b in batting_lines if not b["isOut"]]
        innings_out.append({
            "innings": i + 1,
            "battingTeam": bat_team,
            "bowlingTeam": bowl_team,
            "runs": runs,
            "wickets": wickets,
            "legalBalls": legal_balls,
            "overs": overs_str,
            "runRate": calc_run_rate(runs, legal_balls),
            "target": target,
            "runsRequired": runs_req,
            "ballsRemaining": balls_rem,
            "requiredRunRate": rrr,
            "extras": extras,
            "batting": batting_lines,
            "bowling": bowling_lines,
            "fallOfWickets": [],
            "overSummaries": [],
            "currentOverNumber": (legal_balls // 6) + 1,
            "currentOverBalls": [],
            "recentOverBalls": [],
            "lastOverCompleted": legal_balls > 0 and legal_balls % 6 == 0,
            "striker": not_out_batters[0] if len(not_out_batters) > 0 else None,
            "nonStriker": not_out_batters[1] if len(not_out_batters) > 1 else None,
            "currentBowler": bowling_lines[-1]["name"] if bowling_lines else None,
            "isAllOut": wickets >= 10,
            "isOversComplete": legal_balls >= total_overs * 6,
            "isTargetChased": target is not None and runs >= target,
        })

    if not innings_out:
        return {}

    sc_toss_winner, sc_toss_decision = _parse_toss(api_data, team_a_name, team_b_name)
    toss_winner = sc_toss_winner or match_doc.get("tossWinner")
    toss_decision = sc_toss_decision or match_doc.get("tossDecision")

    active = innings_out[-1]
    return {
        "matchId": str(match_doc["_id"]),
        "title": match_doc.get("title"),
        "status": "COMPLETED" if api_data.get("matchEnded") else ("LIVE" if api_data.get("matchStarted") else "UPCOMING"),
        "matchFormat": match_doc.get("matchFormat", "T20"),
        "totalOvers": total_overs,
        "venue": match_doc.get("venue"),
        "isSimulated": False,
        "dataSource": "LIVE_API",
        "tossWinner": toss_winner,
        "tossDecision": toss_decision,
        "tossText": format_toss_text(toss_winner, toss_decision),
        "currentInnings": active["innings"],
        "battingTeam": active["battingTeam"],
        "bowlingTeam": active["bowlingTeam"],
        "striker": active["striker"],
        "nonStriker": active["nonStriker"],
        "currentBowler": active["currentBowler"],
        "target": active["target"],
        "lastSequenceNumber": int(match_doc.get("lastSequenceNumber", 0)),
        "result": api_data.get("status") if api_data.get("matchEnded") else match_doc.get("result"),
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
        "lastSixDeliveries": [],
        "innings": innings_out,
        "inningsSummary": innings_summary,
    }


async def _check_and_reserve_quota(db: AsyncIOMotorDatabase) -> str:
    settings = get_settings()
    if not settings.has_cricketdata:
        raise CricketDataError(
            "CRICKETDATA_API_KEY is not configured in backend/.env. "
            "Sign up for a free key at https://cricketdata.org/ and add it to backend/.env."
        )
    usage_id = _today_usage_id()
    doc = await db.api_usage.find_one({"_id": usage_id})
    used = int(doc.get("hitsUsed", 0)) if doc else 0
    if used >= settings.cricketdata_daily_budget:
        raise CricketDataError(
            f"Daily CricketData.org safety budget reached ({used}/{settings.cricketdata_daily_budget} hits). "
            "Skipping outbound request to protect your free-tier quota."
        )
    return usage_id


async def _record_quota_result(
    db: AsyncIOMotorDatabase,
    usage_id: str,
    info: Optional[Dict[str, Any]] = None,
    error: Optional[str] = None,
) -> None:
    now = datetime.now(timezone.utc)
    # Use CricAPI's ACTUAL hitsUsed from response info (e.g., match_squad costs 10 hits, match_info costs 1!)
    actual_cost = 1
    if info and info.get("hitsUsed") is not None:
        try:
            actual_cost = max(1, int(info["hitsUsed"]))
        except Exception:
            actual_cost = 1

    update: Dict[str, Any] = {
        "$inc": {"hitsUsed": actual_cost},
        "$set": {"lastSyncAt": now, "lastError": error},
        "$setOnInsert": {"createdAt": now},
    }
    if info:
        if info.get("hitsToday") is not None:
            update["$set"]["hitsToday"] = int(info["hitsToday"])
        if info.get("hitsLimit") is not None:
            update["$set"]["hitsLimit"] = int(info["hitsLimit"])
    await db.api_usage.update_one({"_id": usage_id}, update, upsert=True)


class CricketDataProvider:
    def __init__(self, http_client: Optional[httpx.AsyncClient] = None) -> None:
        self._client = http_client

    async def _request(
        self,
        db: AsyncIOMotorDatabase,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        settings = get_settings()
        usage_id = await _check_and_reserve_quota(db)
        url = f"{settings.cricketdata_base_url.rstrip('/')}/{endpoint.lstrip('/')}"
        query = {"apikey": settings.cricketdata_api_key.strip(), **(params or {})}

        try:
            if self._client is not None:
                resp = await self._client.get(url, params=query)
            else:
                async with httpx.AsyncClient(timeout=15.0) as client:
                    resp = await client.get(url, params=query)
            resp.raise_for_status()
            payload = resp.json()
        except Exception as exc:
            await _record_quota_result(db, usage_id, error=str(exc))
            raise CricketDataError(f"CricketData.org request failed: {exc}") from exc

        info = payload.get("info") if isinstance(payload, dict) else None
        if payload.get("status") != "success":
            reason = str(payload.get("reason") or payload.get("status") or "Unknown API error")
            await _record_quota_result(db, usage_id, info=info, error=reason)
            raise CricketDataError(f"CricketData.org API error: {reason}")

        await _record_quota_result(db, usage_id, info=info, error=None)
        return payload

    async def fetch_cricscore(self, db: AsyncIOMotorDatabase) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        payload = await self._request(db, "cricScore")
        return payload.get("data") or [], payload.get("info") or {}

    async def fetch_current_matches(self, db: AsyncIOMotorDatabase, offset: int = 0) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        payload = await self._request(db, "currentMatches", {"offset": offset})
        return payload.get("data") or [], payload.get("info") or {}

    async def fetch_match_info(self, db: AsyncIOMotorDatabase, external_match_id: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        payload = await self._request(db, "match_info", {"id": external_match_id})
        return payload.get("data") or {}, payload.get("info") or {}

    async def fetch_match_scorecard(self, db: AsyncIOMotorDatabase, external_match_id: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        payload = await self._request(db, "match_scorecard", {"id": external_match_id})
        return payload.get("data") or {}, payload.get("info") or {}

    async def fetch_match_bbb(self, db: AsyncIOMotorDatabase, external_match_id: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        payload = await self._request(db, "match_bbb", {"id": external_match_id})
        return payload.get("data") or {}, payload.get("info") or {}

    async def fetch_match_squad(self, db: AsyncIOMotorDatabase, external_match_id: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        payload = await self._request(db, "match_squad", {"id": external_match_id})
        return payload.get("data") or [], payload.get("info") or {}
