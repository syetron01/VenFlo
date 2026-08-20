"""Gemini client for the Layout Assistant — language only, never geometry.

Two calls, both strictly bounded:

`parse_intent`   a sentence -> the command grammar in app/assistant/intent.py.
                 The reply is validated by `intent.coerce`, so a model that
                 answers with an asset, action or position outside the grammar
                 changes nothing — the deterministic parse stands.

`compose_answer` a question + a facts block -> prose. The facts block is built
                 by `executor.facts` from the loaded geometry and the rule
                 engine's own verdict, and the prompt forbids any number that
                 is not in it. If the call fails, the caller falls back to
                 `executor.answer_question`, which is that same block formatted
                 by hand.

NO KEY, STILL WORKS
-------------------
Unlike venue capture — where a missing key means no measurement exists at all
and inventing one would corrupt every downstream compliance verdict — the
assistant degrades honestly. The pattern parser understands the common
phrasings, the answers still come from the rule engine, and the response says
which path it took (`understood_by`) so the planner is never told a keyword
match was an AI reading. Nothing here is ever allowed to produce a coordinate,
a dimension or a threshold.
"""

import json
import logging
import re

import httpx

from app.assistant.intent import ASSET_NAMES, MAX_PER_TURN
from app.config import settings

logger = logging.getLogger(__name__)

MODEL = "gemini-3.7-flash"
ENDPOINT = ("https://generativelanguage.googleapis.com/v1beta/models/"
            f"{MODEL}:generateContent")
TIMEOUT = 20.0

# Turns of chat history sent for context. Enough to resolve "four more of
# those" without paying for the whole conversation on every keystroke.
HISTORY_TURNS = 6


def available():
    key = (settings.GEMINI_API_KEY or "").strip()
    return bool(key) and not re.search(r"your|placeholder|xxx|todo|change", key, re.I)


INTENT_PROMPT = """You are the command parser for VenFlo, a floor-planning tool \
for Philippine MICE events. Convert the planner's message into ONE command.

You do NOT decide where anything goes. Positions are computed by a constraint \
solver against the Fire Code of the Philippines (RA 9514). Never output \
coordinates, dimensions or distances.

Allowed actions:
  add        place assets
  remove     delete placed assets
  move       relocate placed assets
  clear      remove everything
  rearrange  re-run the automatic solver over the whole room
  ask        a question — answer nothing yourself, just classify it
  unknown    you cannot tell what is being asked

Allowed assets (use the exact string, or null):
{assets}

Allowed location kinds:
  {{"kind": "point"}}                     the planner said "here"/"there"
  {{"kind": "near", "target": <asset>}}   beside an existing asset
  {{"kind": "wall", "wall": "top"|"bottom"|"left"|"right"}}
  {{"kind": "region", "region": "front"|"back"|"centre"|"left"|"right"}}
  {{"kind": "anywhere"}}

Room context:
{context}

Recent conversation:
{history}

Planner's message:
{message}

Return ONLY this JSON object, no prose and no code fence:
{{
  "action": "<one of the actions above>",
  "asset": "<exact asset string or null>",
  "count": <integer 1-{max_count} or null>,
  "guests": <a headcount the planner stated, or null>,
  "location": {{...one of the location kinds above...}},
  "question": "<the question, if action is ask, else empty string>"
}}

Rules:
- "count" is a quantity of furniture. A headcount ("150 guests") goes in \
"guests" and leaves "count" null.
- Use null for "count" when no quantity is stated — the solver will work out \
how many are needed.
- If the message is not an instruction about this floor plan, use "ask".
- If you genuinely cannot tell, use "unknown". Do not guess an action."""

ANSWER_PROMPT = """You are the layout assistant inside VenFlo, a fire-safety \
floor-planning tool for Philippine MICE events. Answer the planner's question \
about their floor plan.

These facts are the ONLY things you know. They come from the RA 9514 rule \
engine and the project's stored geometry:

{facts}

Question: {question}

Rules you must follow:
- Use only numbers that appear in the facts. Never estimate, round differently \
or infer a figure that is not there.
- If the facts do not answer the question, say so plainly and say what you can \
answer instead. Do not speculate about the venue or the fire code.
- Two or three sentences. Plain professional English, no markdown, no bullet \
lists, no greeting.
- Cite the rule section when you quote a threshold."""


async def _call(prompt, temperature=0.0):
    key = (settings.GEMINI_API_KEY or "").strip()
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": temperature},
    }
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        resp = await client.post(ENDPOINT, params={"key": key}, json=body)
    if resp.status_code != 200:
        raise RuntimeError(f"Gemini returned {resp.status_code}: {resp.text[:200]}")
    payload = resp.json()
    return payload["candidates"][0]["content"]["parts"][0]["text"]


def _extract_json(text):
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        raise ValueError("no JSON object in response")
    return json.loads(match.group(0))


def _history_block(history):
    turns = [h for h in (history or []) if isinstance(h, dict)][-HISTORY_TURNS:]
    if not turns:
        return "(none)"
    return "\n".join(f"{'Planner' if h.get('role') == 'user' else 'Assistant'}: "
                     f"{str(h.get('content', ''))[:300]}" for h in turns)


async def parse_intent(message, history, context):
    """Model reading of the message, or None if unavailable or unusable."""
    if not available():
        return None
    prompt = INTENT_PROMPT.format(
        assets="\n".join(f"  {name}" for name in ASSET_NAMES),
        context=json.dumps(context, indent=2)[:2500],
        history=_history_block(history),
        message=json.dumps(message)[:1000],
        max_count=MAX_PER_TURN,
    )
    try:
        return _extract_json(await _call(prompt))
    except (httpx.HTTPError, RuntimeError, ValueError, KeyError, IndexError,
            json.JSONDecodeError) as exc:
        # A parser outage is not an outage of the feature: the caller keeps the
        # deterministic reading. Logged so it is visible, not silent.
        logger.warning("assistant intent parse fell back to patterns: %s", exc)
        return None


async def compose_answer(question, facts):
    """Model phrasing of an answer built only from `facts`, or None."""
    if not available():
        return None
    prompt = ANSWER_PROMPT.format(facts=json.dumps(facts, indent=2)[:6000],
                                  question=question[:500])
    try:
        text = (await _call(prompt, temperature=0.2)).strip()
    except (httpx.HTTPError, RuntimeError, KeyError, IndexError) as exc:
        logger.warning("assistant answer fell back to the rule engine text: %s", exc)
        return None
    return text or None
