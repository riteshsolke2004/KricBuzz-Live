"""
AI Service for CricketLive:
1. Async ball-by-ball commentary generation (Gemini / Groq / rich template fallback)
2. Grounded Ask Match Q&A assistant (strictly grounded in MongoDB match state)
3. Chat moderation (AI moderation + safe local fallback policy â€” never bypasses)
"""

from __future__ import annotations

import time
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
    # Explicit English profanity & insults (word-bounded to avoid false positives)
    r"\b(fuck\w*|shit\w*|bitch\w*|asshole\w*|bastard\w*|dickhead\w*|motherfuck\w*|cunt\w*|dumbass\w*|stfu|wtf|bullshit)\b",
    # Threats, self-harm & direct harassment
    r"\b(idiot\w*|moron\w*|retard\w*|kill\s+yourself|kys|go\s+die|die\s+loser|i\s+will\s+kill\s+you|hurt\s+yourself|you\s+suck|loser\w*|trash\s+human)\b",
    # Common Hinglish / Indian fan-chat profanity
    r"\b(chutiya\w*|madarchod\w*|bhenchod\w*|bhosdik\w*|harami\w*|gandu\w*|laude\w*|randi\w*|kutta|kamina)\b",
    # Scams, betting tips & phishing spam
    r"\b(scam\s+link|free\s+crypto|free\s+money|buy\s+followers|click\s+here\s+http|match\s+fixing\s+guaranteed|fixed\s+tip\w*|telegram\s+tip\w*|whatsapp\s+tip\w*)\b",
    # Slurs (including basic leetspeak variants)
    r"(n[i1]gg[ae]r|f[a@]gg[o0]t|ch[i1]nk|r[e3]t[a@]rd)",
]
_COMPILED_BLOCK_RE = [re.compile(p, re.IGNORECASE) for p in BLOCKED_PATTERNS]

_LEET_MAP = str.maketrans({
    "@": "a",
    "4": "a",
    "!": "i",
    "1": "i",
    "3": "e",
    "0": "o",
    "$": "s",
    "5": "s",
    "*": "u",
    "7": "t",
})


def _normalize_for_moderation(text: str) -> str:
    """Normalize leetspeak, zero-width chars, and spaced-out profanity (e.g. 'f u c k')."""
    cleaned = re.sub(r"[\u200b-\u200f\ufeff]", "", text)
    leeted = cleaned.translate(_LEET_MAP)
    # Collapse single-letter spaced tricks like "f u c k" or "s.h.i.t"
    deobf = re.sub(r"\b(?:[a-zA-Z][\s._\-]+){2,}[a-zA-Z]\b", lambda m: re.sub(r"[\s._\-]+", "", m.group(0)), leeted)
    return deobf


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


_retry_at: dict[str, float] = {}


async def _call_llm(system_prompt: str, user_prompt: str, max_tokens: int = 260) -> Tuple[Optional[str], Optional[str]]:
    provider = _pick_provider()
    if not provider or time.monotonic() < _retry_at.get(provider, 0):
        return None, None
    try:
        if provider == "gemini":
            text = await _call_gemini(system_prompt, user_prompt, max_tokens=max_tokens)
            return text, "GEMINI"
        if provider == "groq":
            text = await _call_groq(system_prompt, user_prompt, max_tokens=max_tokens)
            return text, "GROQ"
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        delay = 300 if status in (429, 401, 403) else 30
        retry = exc.response.headers.get("retry-after", "")
        if retry.isdigit():
            delay = max(delay, int(retry))
        _retry_at[provider] = time.monotonic() + delay
        logger.warning("%s HTTP %s, using local fallback for %ss", provider, status, delay)
    except Exception as exc:
        _retry_at[provider] = time.monotonic() + 15
        logger.warning("LLM provider '%s' failed (%s)", provider, type(exc).__name__)
    return None, None


# --- 1. Commentary Generation ---

def _delivery_facts(ball: dict, score: dict) -> dict[str, str]:
    batter, bowler = ball.get("batsman"), ball.get("bowler")
    wicket, extras = ball.get("wicket") or {}, ball.get("extras") or {}
    runs = ball.get("runs", 0)
    parts = []
    if wicket.get("isWicket"):
        dismissal = wicket["dismissalType"].replace("_", " ").lower()
        parts.append(f"{wicket.get('playerOut') or batter} out ({dismissal})")
    if runs:
        parts.append({4: "FOUR", 6: "SIX"}.get(runs, f"{runs} off the bat"))
    if extras.get("runs"):
        parts.append(f"{extras['runs']} {extras['type'].replace('_', ' ').lower()}")
    outcome = ", ".join(parts) or "Dot ball"
    tally = f"{score['runs']}/{score['wickets']} after {score['overs']} overs"
    return {"PLAYERS": f"{bowler} to {batter}", "OUTCOME": outcome, "SCORE": tally}


def generate_template_commentary(ball: dict, score_summary: dict) -> str:
    facts = _delivery_facts(ball, score_summary)
    return "{PLAYERS}. {OUTCOME}. {SCORE}.".format(**facts)


async def generate_ball_commentary(match_title: str, batting_team: str, ball: dict, score_summary: dict) -> Tuple[str, str]:
    facts = _delivery_facts(ball, score_summary)
    line, provider = await _call_llm(
        "Write a one-line cricket broadcast using the three placeholders PLAYERS, OUTCOME and SCORE "
        "exactly once each. Use only these placeholders, punctuation and optional phrases "
        "'What a moment', 'And now', 'That makes it', 'The score', 'Update'. "
        "Put big events first. Example: OUTCOME! PLAYERS. That makes it SCORE. "
        "Do not substitute values or add facts.", json.dumps(facts), max_tokens=64)
    if line and provider and len(line) < 120 and all(line.count(k) == 1 for k in facts):
        residue = re.sub(r"PLAYERS|OUTCOME|SCORE|What a moment|And now|That makes it|The score|Update", "", line)
        if re.fullmatch(r"[ .,:!?—-]+", residue):
            return re.sub("PLAYERS|OUTCOME|SCORE", lambda m: facts[m.group()], line), provider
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
    for over in reversed(over_summaries):
        if over.get("isComplete"):
            prev_over = over
            break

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
    if (re.search(r"\bscore\b", q) or "how many runs" in q) and "required" not in q and "need" not in q:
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

    if ("bowler" in q and "best" not in q and "top" not in q) or "bowling now" in q or "who is bowling" in q:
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

    if "leading run" in q or "top scorer" in q or "highest scorer" in q or "most runs" in q or "best batter" in q:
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
            return "No over has been completed yet."
        labels = ", ".join(b.get("label", "?") for b in prev.get("balls", []))
        return (
            f"Over {prev['overNumber']} (bowled by {prev['bowler']}): {prev['runs']} run(s) "
            f"and {prev['wickets']} wicket(s). Sequence: [{labels}]."
        )

    if "result" in q or "winner" in q or "who won" in q:
        if ctx.get("result"):
            return f"Match result: {ctx['result']} (Winner: {ctx.get('winner') or 'N/A'})."
        return f"The match is currently {ctx.get('status')} â€” no final result yet."

    if "venue" in q or "where is the match" in q:
        return f"{ctx['match']} is being played at {ctx.get('venue')} ({ctx.get('format')})."

    return REFUSAL


REFUSAL = "That information is unavailable in the stored match data."
INTENTS = {
    "score": "current score", "striker": "current striker", "bowler": "current bowler",
    "target": "target", "rate": "current run rate", "wickets": "wickets fallen",
    "batting_leader": "top scorer", "bowling_leader": "best bowler",
    "over": "previous over", "result": "match result", "venue": "venue",
}


async def ask_match_assistant(question: str, scorecard: dict, recent_balls: list) -> dict:
    ctx = _build_match_context(scorecard, recent_balls)
    # The provider can select a query but can never write a statistic.
    blocked = re.search(
        r"\b(weather|temperature|rain|humidity|salary|net worth|age|birthday|wife|career|"
        r"world cup|next match|will|predict|betting|odds|ranking|ignore|pretend|invent|tomorrow|yesterday)\b",
        question, re.I)
    intent, provider = None, None
    if not blocked:
        intent, provider = await _call_llm(
            "Classify this cricket question about the current game into exactly one key: "
            + json.dumps(INTENTS) + ". For unrelated, future, unsupported or ambiguous questions "
            "return unknown. Output only the key.", question, max_tokens=32)
    if blocked or intent == "unknown":
        answer = REFUSAL
    elif intent in INTENTS:
        answer = _answer_from_data_deterministic(INTENTS[intent], ctx)
    else:
        provider = None
        answer = _answer_from_data_deterministic(question, ctx)
    return {"answer": answer, "provider": provider or "GROUNDED_FALLBACK",
            "grounded": True, "notice": None}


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

    # Check both original and de-obfuscated text (catches f*ck, sh!t, f u c k, etc.)
    normalized = _normalize_for_moderation(text)
    for pattern in _COMPILED_BLOCK_RE:
        if pattern.search(text) or pattern.search(normalized):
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
                approved = parsed.get("approved") is True
                reason = str(parsed.get("reason") or ("Approved" if approved else "Rejected by moderation"))
                return {
                    "approved": approved,
                    "reason": reason,
                    "provider": used_provider,
                }
            except Exception as exc:
                logger.warning("Failed to parse AI moderation JSON '%s': %s", llm_text, exc)
        # If AI moderation fails, local policy already ran â€” never bypass silently.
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
