"""
AI Service for CricketLive:
1. Async ball-by-ball commentary generation (Gemini / Groq / rich template fallback)
2. Grounded Ask Match Q&A assistant (strictly grounded in MongoDB match state)
3. Chat moderation (AI moderation + safe local fallback policy — never bypasses)
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import get_settings

logger = logging.getLogger("cricketlive.ai")

# Local safety/abuse policy used alongside or when external AI moderation is unavailable.
# Never silently bypasses moderation.
BLOCKED_PATTERNS = [
    r"\b(fuck|fucking|shit|bitch|asshole|bastard|dickhead|motherfucker|cunt)\b",
    r"\b(idiot|moron|retard|loser\s+go\s+die|kill\s+yourself|kys)\b",
    r"\b(scam\s+link|free\s+crypto|buy\s+followers|click\s+here\s+http)\b",
    r"\b(match\s+fixing\s+guaranteed|fixed\s+tip\s+whatsapp)\b",
    r"(n[i1]gg[ae]r|f[a@]gg[o0]t|ch[i1]nk)",
]
_COMPILED_BLOCK_RE = [re.compile(p, re.IGNORECASE) for p in BLOCKED_PATTERNS]


def _pick_provider() -> Optional[str]:
    settings = get_settings()
    pref = settings.ai_provider.lower().strip()
    if pref == "gemini":
        return "gemini" if settings.has_gemini else None
    if pref == "groq":
        return "groq" if settings.has_groq else None
    # auto
    if settings.has_gemini:
        return "gemini"
    if settings.has_groq:
        return "groq"
    return None


async def _call_gemini(system_prompt: str, user_prompt: str, max_tokens: int = 260) -> str:
    settings = get_settings()
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": max_tokens},
    }
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.post(url, params={"key": settings.gemini_api_key}, json=payload)
        resp.raise_for_status()
        data = resp.json()
        candidates = data.get("candidates") or []
        parts = candidates[0]["content"]["parts"]
        return "".join(p.get("text", "") for p in parts).strip()


async def _call_groq(system_prompt: str, user_prompt: str, max_tokens: int = 260) -> str:
    settings = get_settings()
    url = "https://api.groq.com/openai/v1/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.groq_api_key}",
        "Content-Type": "application/json",
    }
    # Reasoning models (e.g., openai/gpt-oss-20b) need headroom so reasoning doesn't starve content
    effective_max_tokens = max(max_tokens, 700) if "gpt-oss" in settings.groq_model else max_tokens
    payload: Dict[str, Any] = {
        "model": settings.groq_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.4,
        "max_tokens": effective_max_tokens,
    }
    if "gpt-oss" in settings.groq_model:
        payload["reasoning_effort"] = "low"
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()
        return (data["choices"][0]["message"].get("content") or "").strip()


async def _call_llm(system_prompt: str, user_prompt: str, max_tokens: int = 260) -> Tuple[Optional[str], Optional[str]]:
    provider = _pick_provider()
    if not provider:
        return None, None
    try:
        if provider == "gemini":
            text = await _call_gemini(system_prompt, user_prompt, max_tokens=max_tokens)
            return text, "GEMINI"
        if provider == "groq":
            text = await _call_groq(system_prompt, user_prompt, max_tokens=max_tokens)
            return text, "GROQ"
    except Exception as exc:
        logger.warning("LLM provider '%s' failed: %s", provider, exc)
    return None, None


# --- 1. Commentary Generation ---

_TEMPLATES = {
    "SIX": [
        "BOOM! {batsman} launches {bowler} high and handsome over the ropes for a towering SIX!",
        "Clean strike! {batsman} clears the boundary with effortless power off {bowler}. Maximum!",
        "Out of the park! {batsman} gets right under it and dispatches {bowler} for six!",
    ],
    "FOUR": [
        "Beautifully timed! {batsman} finds the gap against {bowler} and sends it racing to the boundary for FOUR.",
        "Crisp stroke! {batsman} leans into the drive and beats the infield cleanly for four runs.",
        "Superb placement by {batsman}! Threaded between fielders off {bowler} for a boundary.",
    ],
    "WICKET": [
        "WICKET! {player_out} has to walk back ({dismissal})! Huge breakthrough for {bowler}.",
        "OUT! That changes the momentum! {player_out} is dismissed ({dismissal}) off {bowler}.",
        "Gone! {bowler} strikes and removes {player_out} ({dismissal}). Big moment in the match!",
    ],
    "WIDE": [
        "Wide ball from {bowler}, straying outside the tramlines. {extra_runs} extra run(s) added.",
        "Wayward delivery by {bowler}, umpire stretches both arms for a wide.",
    ],
    "NO_BALL": [
        "No-ball called against {bowler}! {total_runs} run(s) added and the batter stays busy.",
        "Overstepping from {bowler}! Umpire signals a no-ball — {total_runs} total run(s) from the delivery.",
    ],
    "BYE": [
        "Sneaks past everyone for {extra_runs} bye(s). Smart running between the wickets.",
        "Missed by batter and keeper alike — {extra_runs} bye(s) taken.",
    ],
    "LEG_BYE": [
        "Off the pads and away for {extra_runs} leg-bye(s). The batters scamper across.",
        "Brushes the pad against {bowler}; {extra_runs} leg-bye(s) signaled.",
    ],
    "RUN": [
        "{batsman} works {bowler} into the gap and picks up {runs} run(s).",
        "Sensible cricket from {batsman}, turning the strike over for {runs} run(s) off {bowler}.",
        "Placed calmly by {batsman} for {runs} run(s). Keeping the scoreboard ticking.",
    ],
    "DOT": [
        "Solid defense from {batsman}. Good length delivery by {bowler}, no run.",
        "Tight line from {bowler}, dot ball! Building pressure on {batsman}.",
        "Watchfully played by {batsman}. Well bowled by {bowler}, dot ball.",
    ],
}


def generate_template_commentary(ball: Dict[str, Any], score_summary: Dict[str, Any]) -> str:
    dtype = (ball.get("deliveryType") or "DOT").upper()
    options = _TEMPLATES.get(dtype, _TEMPLATES["DOT"])
    seed = f"{ball.get('matchId')}-{ball.get('sequenceNumber')}-{dtype}"
    idx = int(hashlib.sha256(seed.encode()).hexdigest(), 16) % len(options)

    wicket = ball.get("wicket") or {}
    extras = ball.get("extras") or {}
    raw_dismissal = (wicket.get("dismissalType") or "OUT").upper()
    fielder = (wicket.get("fielder") or "").strip()
    bowler_name = ball.get("bowler", "Bowler")
    if raw_dismissal == "BOWLED":
        dismissal = f"bowled by {bowler_name}"
    elif raw_dismissal == "LBW":
        dismissal = f"lbw b {bowler_name}"
    elif raw_dismissal == "CAUGHT":
        dismissal = f"c {fielder} b {bowler_name}" if fielder else f"c & b {bowler_name}"
    elif raw_dismissal == "STUMPED":
        dismissal = f"st {fielder} b {bowler_name}" if fielder else f"stumped b {bowler_name}"
    elif raw_dismissal == "RUN_OUT":
        dismissal = f"run out ({fielder})" if fielder else "run out"
    elif raw_dismissal == "HIT_WICKET":
        dismissal = f"hit wicket b {bowler_name}"
    else:
        dismissal = raw_dismissal.replace("_", " ").lower()
    text = options[idx].format(
        batsman=ball.get("batsman", "Batter"),
        bowler=ball.get("bowler", "Bowler"),
        runs=ball.get("runs", 0),
        extra_runs=extras.get("runs", 0),
        total_runs=ball.get("totalRuns", 0),
        player_out=wicket.get("playerOut") or ball.get("batsman", "Batter"),
        dismissal=dismissal,
    )
    score_str = f"({score_summary.get('runs', 0)}/{score_summary.get('wickets', 0)} in {score_summary.get('overs', '0.0')})"
    return f"{text} {score_str}"


async def generate_ball_commentary(
    match_title: str,
    batting_team: str,
    ball: Dict[str, Any],
    score_summary: Dict[str, Any],
) -> Tuple[str, str]:
    """Return (commentary_text, source)."""
    system_prompt = (
        "You are a concise, energetic cricket commentator. Write ONE vivid commentary line "
        "(max 28 words) strictly using the exact delivery facts provided. Do not invent fielders, "
        "speeds, or stats not given."
    )
    user_prompt = json.dumps({
        "match": match_title,
        "battingTeam": batting_team,
        "over": ball.get("displayOver"),
        "batsman": ball.get("batsman"),
        "bowler": ball.get("bowler"),
        "runsOffBat": ball.get("runs"),
        "extras": ball.get("extras"),
        "totalRuns": ball.get("totalRuns"),
        "deliveryType": ball.get("deliveryType"),
        "wicket": ball.get("wicket"),
        "scoreAfterBall": f"{score_summary.get('runs')}/{score_summary.get('wickets')} ({score_summary.get('overs')} ov)",
    })
    llm_text, provider = await _call_llm(system_prompt, user_prompt, max_tokens=80)
    if llm_text and provider:
        return llm_text, provider
    return generate_template_commentary(ball, score_summary), "TEMPLATE"


# --- 2. Grounded Match QA ---

def _build_match_context(scorecard: Dict[str, Any], recent_balls: List[Dict[str, Any]]) -> Dict[str, Any]:
    active_inn = scorecard["innings"][-1] if scorecard.get("innings") else {}
    all_batters = []
    for inn in scorecard.get("innings", []):
        for b in inn.get("batting", []):
            all_batters.append({"team": inn["battingTeam"], **b})
    all_bowlers = []
    for inn in scorecard.get("innings", []):
        for bw in inn.get("bowling", []):
            all_bowlers.append({"team": inn["bowlingTeam"], **bw})

    over_summaries = active_inn.get("overSummaries", [])
    prev_over = None
    if len(over_summaries) >= 2:
        prev_over = over_summaries[-2] if not active_inn.get("lastOverCompleted") else over_summaries[-1]
    elif len(over_summaries) == 1:
        prev_over = over_summaries[0]

    return {
        "match": scorecard.get("title"),
        "status": scorecard.get("status"),
        "format": scorecard.get("matchFormat"),
        "venue": scorecard.get("venue"),
        "isSimulatedData": True,
        "currentInnings": scorecard.get("currentInnings"),
        "battingTeam": scorecard.get("battingTeam"),
        "bowlingTeam": scorecard.get("bowlingTeam"),
        "currentScore": scorecard.get("currentScore"),
        "striker": scorecard.get("striker"),
        "nonStriker": scorecard.get("nonStriker"),
        "currentBowler": scorecard.get("currentBowler"),
        "result": scorecard.get("result"),
        "winner": scorecard.get("winner"),
        "inningsSummary": scorecard.get("inningsSummary"),
        "batters": all_batters,
        "bowlers": all_bowlers,
        "fallOfWickets": active_inn.get("fallOfWickets", []),
        "previousOver": prev_over,
        "recentDeliveries": [
            {
                "over": b.get("displayOver"),
                "batsman": b.get("batsman"),
                "bowler": b.get("bowler"),
                "totalRuns": b.get("totalRuns"),
                "deliveryType": b.get("deliveryType"),
                "wicket": b.get("wicket"),
            }
            for b in recent_balls[-12:]
        ],
    }


def _answer_from_data_deterministic(question: str, ctx: Dict[str, Any]) -> str:
    """Grounded deterministic fallback when no external AI key is configured or provider fails."""
    q = question.lower().strip()
    cs = ctx.get("currentScore") or {}
    bat_team = ctx.get("battingTeam") or "the batting team"
    inn_sum = ctx.get("inningsSummary") or {}

    # Check if asking specifically about a team score
    if "score" in q or "how many runs" in q and "required" not in q and "need" not in q:
        parts = []
        for k in sorted(inn_sum.keys()):
            s = inn_sum[k]
            parts.append(f"{s['battingTeam']}: {s['runs']}/{s['wickets']} ({s['overs']} ov, RR {s['runRate']})")
        if not parts:
            return f"{ctx['match']} has status {ctx['status']}. No deliveries have been bowled yet."
        return "Current match score (simulated data): " + " | ".join(parts) + "."

    if "striker" in q or "batting now" in q or "on strike" in q or "who is batting" in q:
        s = ctx.get("striker")
        ns = ctx.get("nonStriker")
        if not s and not ns:
            return "No active striker is currently recorded for this match."
        return f"Current striker: {s or 'Not set'}. Non-striker: {ns or 'Not set'}."

    if "bowler" in q or "bowling now" in q or "who is bowling" in q:
        bw = ctx.get("currentBowler")
        return f"Current bowler: {bw}." if bw else "No current bowler is set for this match."

    if "required" in q or "need to win" in q or "target" in q or "rrr" in q:
        if cs.get("target") is None:
            return f"There is no chase target yet because the match is in innings {ctx.get('currentInnings')} (status: {ctx.get('status')})."
        return (
            f"{bat_team} need {cs.get('runsRequired', 0)} more run(s) from "
            f"{cs.get('ballsRemaining', 0)} ball(s) to chase the target of {cs['target']}. "
            f"Required run rate: {cs.get('requiredRunRate', 0.0)}."
        )

    if "run rate" in q or "crr" in q:
        msg = f"{bat_team}'s current run rate is {cs.get('runRate', 0.0)} ({cs.get('runs', 0)}/{cs.get('wickets', 0)} in {cs.get('overs', '0.0')} overs)."
        if cs.get("requiredRunRate") is not None:
            msg += f" Required run rate: {cs['requiredRunRate']}."
        return msg

    if "wicket" in q and ("how many" in q or "fallen" in q or "fall" in q):
        fow = ctx.get("fallOfWickets") or []
        summary = f"{bat_team} have lost {cs.get('wickets', 0)} wicket(s)."
        if fow:
            latest = ", ".join(f"{w['player']} ({w['score']}/{w['wicketNumber']} at {w['overs']})" for w in fow[-5:])
            summary += f" Recent dismissals: {latest}."
        return summary

    if "leading" in q or "top scorer" in q or "highest scorer" in q or "most runs" in q or "best batter" in q:
        batters = ctx.get("batters") or []
        if not batters:
            return "No batting statistics are available yet for this match."
        top = sorted(batters, key=lambda b: (b.get("runs", 0), -b.get("balls", 0)), reverse=True)[0]
        return (
            f"Leading run scorer is {top['name']} ({top['team']}) with {top['runs']} run(s) "
            f"off {top['balls']} ball(s) ({top['fours']} fours, {top['sixes']} sixes, SR {top['strikeRate']})."
        )

    if "leading wicket" in q or "best bowler" in q or "top bowler" in q or "most wickets" in q:
        bowlers = ctx.get("bowlers") or []
        if not bowlers:
            return "No bowling statistics are available yet for this match."
        top = sorted(bowlers, key=lambda b: (b.get("wickets", 0), -b.get("runs", 0)), reverse=True)[0]
        return (
            f"Top bowler is {top['name']} ({top['team']}) with {top['wickets']} wicket(s) "
            f"for {top['runs']} run(s) in {top['overs']} overs (Econ {top['economy']})."
        )

    if "previous over" in q or "last over" in q or "what happened" in q:
        prev = ctx.get("previousOver")
        if not prev:
            return "No completed or in-progress over data is available yet."
        labels = ", ".join(b.get("label", "?") for b in prev.get("balls", []))
        return (
            f"Over {prev['overNumber']} (bowled by {prev['bowler']}): {prev['runs']} run(s) "
            f"and {prev['wickets']} wicket(s). Sequence: [{labels}]."
        )

    if "result" in q or "winner" in q or "who won" in q:
        if ctx.get("result"):
            return f"Match result: {ctx['result']} (Winner: {ctx.get('winner') or 'N/A'})."
        return f"The match is currently {ctx.get('status')} — no final result yet."

    if "venue" in q or "where" in q:
        return f"{ctx['match']} is being played at {ctx.get('venue')} ({ctx.get('format')})."

    # Explicit refusal for out-of-scope / unanswerable questions not backed by match DB
    out_of_scope_markers = (
        "weather", "temperature", "rain", "humidity", "salary", "net worth",
        "age", "birthday", "wife", "girlfriend", "career", "world cup",
        "next match", "who will win", "predict", "betting", "odds",
        "stock", "president", "prime minister", "ranking", "icc ranking",
    )
    if any(marker in q for marker in out_of_scope_markers):
        return (
            "I can't answer that because the stored match data for this game does not include "
            "that information. Please ask about the score, striker, bowler, run rate, target, "
            "wickets, top scorer, top bowler, venue, or recent overs."
        )

    # Generic summary grounded in available data
    if cs.get("legalBalls", 0) == 0 and not ctx.get("recentDeliveries"):
        return f"{ctx['match']} ({ctx['format']}) at {ctx['venue']} is {ctx['status']}. No deliveries have been recorded yet."

    return (
        f"Based on stored match data for {ctx['match']} ({ctx['status']}): "
        f"{bat_team} are {cs.get('runs', 0)}/{cs.get('wickets', 0)} in {cs.get('overs', '0.0')} overs "
        f"(CRR {cs.get('runRate', 0.0)}). Striker: {ctx.get('striker') or 'N/A'}, Bowler: {ctx.get('currentBowler') or 'N/A'}. "
        f"I can answer questions about score, striker, bowler, run rate, target, wickets, top scorer, top bowler, or the previous over."
    )


async def ask_match_assistant(
    question: str,
    scorecard: Dict[str, Any],
    recent_balls: List[Dict[str, Any]],
) -> Dict[str, Any]:
    ctx = _build_match_context(scorecard, recent_balls)
    system_prompt = (
        "You are CricketLive's AI Cricket Assistant. Answer the user's question concisely using "
        "ONLY the JSON match data provided below. Strict rules: "
        "1. NEVER invent, estimate, or extrapolate any statistics, player career records, or outside facts. "
        "2. If the requested information is not explicitly present in the JSON below (e.g., weather, "
        "career stats, player ages, predictions of who will win, future schedules, or off-field facts), "
        "politely refuse and say: 'That information is not available in the stored match data.' "
        "3. Note briefly when helpful that simulated match data is being shown.\n\n"
        f"MATCH DATA:\n{json.dumps(ctx)}"
    )
    llm_text, provider = await _call_llm(system_prompt, question, max_tokens=260)
    if llm_text and provider:
        return {
            "answer": llm_text,
            "provider": provider,
            "grounded": True,
            "notice": None,
        }

    settings = get_settings()
    fallback_answer = _answer_from_data_deterministic(question, ctx)
    notice = None
    if not settings.has_gemini and not settings.has_groq:
        notice = "AI API key not configured; answered using CricketLive's grounded local match-data engine."
    else:
        notice = "External AI service unavailable; answered using CricketLive's grounded local match-data engine."

    return {
        "answer": fallback_answer,
        "provider": "GROUNDED_FALLBACK",
        "grounded": True,
        "notice": notice,
    }


# --- 3. Chat Moderation ---

def _local_moderate(message: str) -> Tuple[bool, str]:
    text = message.strip()
    if len(text) == 0:
        return False, "Message cannot be empty."
    if len(text) > get_settings().chat_max_length:
        return False, f"Message exceeds maximum length of {get_settings().chat_max_length} characters."

    # Excessive repeated character spam (e.g., "aaaaaaaaaa" > 12)
    if re.search(r"(.)\1{11,}", text):
        return False, "Message rejected as repetitive spam."

    for pattern in _COMPILED_BLOCK_RE:
        if pattern.search(text):
            return False, "Message violates community guidelines (abusive or disallowed content)."

    return True, "Approved"


async def moderate_chat_message(message: str) -> Dict[str, Any]:
    """
    Moderate chat message using local safety rules AND AI moderation when configured.
    Never silently bypasses moderation.
    Returns {approved: bool, reason: str, provider: str}.
    """
    local_ok, local_reason = _local_moderate(message)
    if not local_ok:
        return {
            "approved": False,
            "reason": local_reason,
            "provider": "LOCAL_POLICY",
        }

    provider_pref = _pick_provider()
    if provider_pref:
        system_prompt = (
            "You are a strict sports fan-chat moderator. Classify the message as APPROVED or REJECTED. "
            "Reject hate speech, slurs, harassment, threats, explicit profanity, scams, or spam. "
            "Normal cricket banter (e.g., 'what a six!', 'great bowling', 'come on India!') must be APPROVED. "
            'Respond ONLY with compact JSON: {"approved": true/false, "reason": "short reason"}.'
        )
        llm_text, used_provider = await _call_llm(system_prompt, f"Message: {message}", max_tokens=60)
        if llm_text and used_provider:
            try:
                # Extract JSON safely if wrapped in markdown fences
                cleaned = re.sub(r"^```(?:json)?|```$", "", llm_text.strip(), flags=re.MULTILINE).strip()
                parsed = json.loads(cleaned)
                approved = bool(parsed.get("approved", False))
                reason = str(parsed.get("reason") or ("Approved" if approved else "Rejected by moderation"))
                return {
                    "approved": approved,
                    "reason": reason,
                    "provider": used_provider,
                }
            except Exception as exc:
                logger.warning("Failed to parse AI moderation JSON '%s': %s", llm_text, exc)
        # If AI moderation fails, local policy already ran — never bypass silently.
        return {
            "approved": True,
            "reason": "Approved by fallback safety policy (AI moderation unavailable).",
            "provider": "FALLBACK_LOCAL_POLICY",
        }

    return {
        "approved": True,
        "reason": "Approved by safety policy.",
        "provider": "LOCAL_POLICY",
    }


# --- 4. G2: AI Innings Summary (3 grounded highlights) ---

def _template_innings_summary(innings_data: Dict[str, Any]) -> List[str]:
    team = innings_data.get("battingTeam", "Batting team")
    runs = int(innings_data.get("runs", 0))
    wkts = int(innings_data.get("wickets", 0))
    overs = innings_data.get("overs", "0.0")
    rr = innings_data.get("runRate", 0.0)
    highlights = [f"{team} posted {runs}/{wkts} in {overs} overs at a run rate of {rr}."]

    batters = innings_data.get("batting") or []
    if batters:
        top_bat = sorted(batters, key=lambda b: (b.get("runs", 0), -b.get("balls", 0)), reverse=True)[0]
        highlights.append(
            f"Top scorer: {top_bat['name']} with {top_bat['runs']} off {top_bat['balls']} balls "
            f"({top_bat['fours']} fours, {top_bat['sixes']} sixes)."
        )
    else:
        highlights.append("No individual batting milestones were recorded in this innings.")

    bowlers = innings_data.get("bowling") or []
    if bowlers:
        top_bowl = sorted(bowlers, key=lambda b: (b.get("wickets", 0), -b.get("runs", 0)), reverse=True)[0]
        highlights.append(
            f"Standout bowler: {top_bowl['name']} finished with {top_bowl['wickets']}/{top_bowl['runs']} "
            f"in {top_bowl['overs']} overs (Econ {top_bowl['economy']})."
        )
    else:
        over_sums = innings_data.get("overSummaries") or []
        if over_sums:
            big_ov = max(over_sums, key=lambda o: o.get("runs", 0))
            highlights.append(
                f"Biggest over: Over {big_ov['overNumber']} yielded {big_ov['runs']} run(s)."
            )
        else:
            highlights.append("Bowling figures will update as deliveries are logged.")

    return highlights[:3]


async def generate_innings_summary(
    match_title: str,
    innings_data: Dict[str, Any],
) -> Dict[str, Any]:
    """Generate 3 concise, grounded highlights for a completed innings."""
    fallback = _template_innings_summary(innings_data)
    if not _pick_provider():
        return {
            "innings": int(innings_data.get("innings", 1)),
            "battingTeam": innings_data.get("battingTeam"),
            "highlights": fallback,
            "provider": "TEMPLATE",
        }

    compact_facts = {
        "match": match_title,
        "innings": innings_data.get("innings"),
        "battingTeam": innings_data.get("battingTeam"),
        "bowlingTeam": innings_data.get("bowlingTeam"),
        "total": f"{innings_data.get('runs', 0)}/{innings_data.get('wickets', 0)}",
        "overs": innings_data.get("overs", "0.0"),
        "runRate": innings_data.get("runRate", 0.0),
        "topBatters": sorted(
            innings_data.get("batting") or [],
            key=lambda b: (b.get("runs", 0), -b.get("balls", 0)),
            reverse=True,
        )[:3],
        "topBowlers": sorted(
            innings_data.get("bowling") or [],
            key=lambda b: (b.get("wickets", 0), -b.get("runs", 0)),
            reverse=True,
        )[:3],
        "fallOfWicketsCount": len(innings_data.get("fallOfWickets") or []),
    }
    system_prompt = (
        "Write EXACTLY 3 crisp cricket innings highlights (max 20 words each) strictly from the JSON "
        "facts provided. Do NOT invent any numbers, names, or events. "
        'Return ONLY JSON: {"highlights": ["...", "...", "..."]}.'
    )
    llm_text, used_provider = await _call_llm(system_prompt, json.dumps(compact_facts), max_tokens=200)
    if llm_text and used_provider:
        try:
            cleaned = re.sub(r"^```(?:json)?|```$", "", llm_text.strip(), flags=re.MULTILINE).strip()
            parsed = json.loads(cleaned)
            items = [str(x).strip() for x in (parsed.get("highlights") or []) if str(x).strip()]
            if len(items) >= 3:
                return {
                    "innings": int(innings_data.get("innings", 1)),
                    "battingTeam": innings_data.get("battingTeam"),
                    "highlights": items[:3],
                    "provider": used_provider,
                }
        except Exception as exc:
            logger.warning("Failed to parse innings summary JSON: %s", exc)

    return {
        "innings": int(innings_data.get("innings", 1)),
        "battingTeam": innings_data.get("battingTeam"),
        "highlights": fallback,
        "provider": "TEMPLATE",
    }
