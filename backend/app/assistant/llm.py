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

ROOM GEOMETRY IS THE ONE EXCEPTION
----------------------------------
The `set_room` action carries the room's own width, height and openings, since
a planner describing the venue they are standing in is stating a measurement
rather than asking for one to be invented. It is bounded on both sides: the
prompt asks for those numbers only for `set_room`, and `intent.coerce` discards
the whole payload if any of them falls outside the limits the Layout Editor
enforces. Asset positions remain off-limits — see `app/assistant/intent.py`.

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
import time

import httpx

from app.assistant.intent import (ASSET_NAMES, DOOR_WIDTH_MAX, DOOR_WIDTH_MIN,
                                  MAX_BRIEF_COMMANDS, MAX_COMMANDS, MAX_PER_TURN,
                                  ROOM_MAX_M, ROOM_MIN_M)
from app.config import settings
from app.gemini_usage import extract_token_usage, record_gemini_usage

logger = logging.getLogger(__name__)

MODEL = settings.GEMINI_MODEL or "gemini-3.7-flash"
ENDPOINT = ("https://generativelanguage.googleapis.com/v1beta/models/"
            f"{MODEL}:generateContent")
TIMEOUT = 20.0


def _active_model() -> str:
    return (getattr(settings, "GEMINI_MODEL", None) or MODEL or "gemini-3.7-flash").strip()


def _fit_json(data, max_chars: int) -> str:
    """Serialize `data` to compact valid JSON within `max_chars` without slicing mid-object."""
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if len(raw) <= max_chars:
        return raw
    if isinstance(data, dict):
        trimmed = dict(data)
        for key in ("placed_items", "active_violations", "doors_summary", "inventory"):
            if key in trimmed and isinstance(trimmed[key], list) and len(trimmed[key]) > 25:
                trimmed[key] = trimmed[key][:25]
                raw = json.dumps(trimmed, ensure_ascii=False, separators=(",", ":"))
                if len(raw) <= max_chars:
                    return raw
        for key in ("placed_items", "active_violations", "doors_summary", "inventory"):
            if key in trimmed and isinstance(trimmed[key], list) and len(trimmed[key]) > 6:
                trimmed[key] = trimmed[key][:6]
                raw = json.dumps(trimmed, ensure_ascii=False, separators=(",", ":"))
                if len(raw) <= max_chars:
                    return raw
    return raw[:max_chars]

# Turns of chat history sent for context. Enough to resolve "four more of
# those" without paying for the whole conversation on every keystroke.
HISTORY_TURNS = 6


def available():
    key = (settings.GEMINI_API_KEY or "").strip()
    return bool(key) and not re.search(r"your|placeholder|xxx|todo|change", key, re.I)


INTENT_PROMPT = """You are the command parser for VenFlo, a floor-planning tool \
for Philippine MICE events. Convert the planner's message into a LIST of \
commands — one per instruction, in the order they were written.

Most messages are a single instruction and produce a list of one. But a planner \
routinely asks for several things at once, and every one of them is meant: \
"change the dimensions to 29 x 33, add 9 tables, and put a stage near the exit" \
is THREE commands and all three must appear. Never drop an instruction because \
another one came first.

You do NOT decide where anything goes. Where assets are placed is computed by a \
constraint solver against the Fire Code of the Philippines (RA 9514). Never \
output a coordinate, a size or a distance for an asset.

The one exception is the "set_room" action, which describes the ROOM itself. \
There, the room's width and height and the position of each door and window \
ARE expected — because the planner has stated them. Only ever report the \
numbers the planner actually gave you; never estimate a room you were not told \
the size of.

Allowed actions:
  add             place new assets
  remove          delete placed assets
  move            relocate placed assets (supports relative offset [dx, dy] in metres, e.g. "2m left" -> [-2, 0])
  rotate          rotate placed assets (set "angle" in degrees, e.g. 90, -90, 180)
  resize          change width/height of placed assets (set "item_width" and "item_height" in metres)
  rename          change the label of a placed asset (set "target_label" and "new_label")
  configure       update chair count / head chairs on a Dynamic Asset (set "chairs" and/or "head_chairs")
  duplicate       clone a placed asset (set "count" for number of copies)
  replace         swap placed assets for another library asset (set "asset" and "target_asset")
  clear           remove everything
  rearrange       re-organize/re-place existing assets or re-solve the layout (e.g. "rearrange", "fix the layout", "the current assets are not properly placed, place them properly")
  generate        the planner asked for the room to be set up or furnished in general terms ("set the room up", "fill the room") naming no asset; the solver lays out a standard compliant plan
  set_room        define a new/empty room — its size, its doors and windows
  edit_room       incrementally edit doors/windows or expand/resize an existing room (set "edit_room": {{"room_op": "add_door"|"add_window"|"widen_door"|"remove_door"|"remove_window"|"resize_room", ...}})
  fix_violations  auto-fix active RA 9514 fire-code compliance violations (doors, clearances, aisles, safety gear)
  ask             a question — answer nothing yourself, just classify it
  unknown         you cannot tell what is being asked

Note: Understand English, Filipino, and Taglish requests naturally (e.g. "ilipat ang stage sa harap", "ayusin ang mga mesa", "ikot ng 90 degrees").

Allowed assets (use the exact string, or null):
{assets}

Allowed location kinds (coordinate system: origin (0, 0) is top-left; +x goes right/east, +y goes down/south; top=north/above, bottom=south/below):
  {{"kind": "point"}}                     the planner said "here"/"there" (or {{"kind": "point", "point": [x, y]}} for an explicit/computed spot in metres)
  {{"kind": "near", "target": <asset>, "side": "above"|"below"|"left"|"right" (optional), "target_label": <placed label> (optional)}}
  {{"kind": "corner", "corner": "top-left"|"top-right"|"bottom-left"|"bottom-right"}}
  {{"kind": "door", "door": "entrance"|"exit"}}
  {{"kind": "wall", "wall": "top"|"bottom"|"left"|"right"}}
  {{"kind": "region", "region": "front"|"back"|"centre"|"left"|"right"}}
  {{"kind": "anywhere"}}

Room geometry, for "set_room" only:
  "width" and "height" are the room's own size in metres, {room_min}-{room_max}.
  Each door is {{"wall": "top"|"bottom"|"left"|"right", "position": <metres \
along that wall from its start>, "width": <metres, {door_min}-{door_max}>, \
"type": "entrance"|"exit"|"standard"}}
  Each window is the same without "type".
  Compass directions map to walls: north=top, south=bottom, east=right, \
west=left. The top and bottom walls are "width" long; the left and right walls \
are "height" long. Every opening must sit at least 0.5 m from both ends of its \
wall. Omit "doors" entirely if the planner did not say where the doors are — \
the system fills in a compliant default rather than you guessing.

Example — planner says "it's a 20 by 15 metre hall, main entrance on the south \
wall and a fire exit on the north wall":
{{"action": "set_room", "width": 20, "height": 15,
  "doors": [{{"wall": "bottom", "position": 10, "width": 1.2, "type": "entrance"}},
            {{"wall": "top", "position": 10, "width": 0.91, "type": "exit"}}],
  "windows": [], "asset": null, "count": null, "guests": null,
  "location": {{"kind": "anywhere"}}, "question": ""}}

Allowed issue filters (for remove/move when targeting a problem or obstruction, else null):
  "blocking_exit"      item is blocking or crowding an emergency exit
  "blocking_entrance"  item is blocking or crowding an entrance
  "blocking_door"      item is blocking any door
  "violation"          item is causing a compliance violation
  "outside"            item extends outside the venue outline

Room context:
{context}

Recent conversation:
{history}

Planner's message:
{message}

Return ONLY a JSON array, no prose and no code fence. One object per \
instruction, at most {max_commands}:
[
  {{
    "action": "<one of the actions above>",
    "asset": "<exact asset string or null>",
    "count": <integer 1-{max_count} or null>,
    "guests": <a headcount the planner stated, or null>,
    "location": {{...one of the location kinds above...}},
    "issue": "<one of the issue filters above or null>",
    "width": <room width in metres, set_room only, else null>,
    "height": <room height in metres, set_room only, else null>,
    "doors": [...set_room only, else omitted...],
    "windows": [...set_room only, else omitted...],
    "angle": <integer degrees for rotate, else null>,
    "item_width": <metres for asset resize, else null>,
    "item_height": <metres for asset resize, else null>,
    "target_label": "<existing asset label like 'Table 1' if named, else null>",
    "new_label": "<new label for rename, else null>",
    "target_asset": "<exact library asset string for replace, else null>",
    "offset": <[dx, dy] in metres for relative move, else null>,
    "chairs": <integer 0-20 for Dynamic Asset chair count on add/configure, else null>,
    "head_chairs": <boolean for Dynamic rectangular table head chairs, else null>,
    "question": "<the question, if action is ask, else empty string>"
  }}
]

Example — "change the dimensions to 29 by 33, add 9 tables, and a stage near \
the exit" is three commands:
[
  {{"action": "set_room", "width": 29, "height": 33, "doors": [], "windows": [],
    "asset": null, "count": null, "guests": null,
    "location": {{"kind": "anywhere"}}, "question": ""}},
  {{"action": "add", "asset": "Round Table (6-seater)", "count": 9, "guests": null,
    "location": {{"kind": "anywhere"}}, "question": ""}},
  {{"action": "add", "asset": "Stage Platform (Small)", "count": 1, "guests": null,
    "location": {{"kind": "door", "door": "exit"}}, "question": ""}}
]

Rules:
- A description of ONE room is ONE command, however many doors it lists. \
"20 by 15 m, entrance south, exit north" is a single set_room, not three.
- "count" is a quantity of furniture. A headcount ("150 guests") goes in \
"guests" and leaves "count" null. A chair/seater qualifier on a table ("an oval table with 3 seaters", "2 tables with 8 chairs") goes in "chairs" (3 or 8) while "count" stays the number of tables (1 or 2).
- A generic "add" request such as "place some assets for an event" does not name a \
library item or specify enough to choose one. Return "unknown" with asset null; \
never invent an asset name or treat the word "None" as an asset.
- For "remove" or "move", if the planner refers to an item by location or problem \
("remove the asset that is blocking the exit", "move whatever is near the entrance", \
"remove this") rather than naming a furniture type, STILL return "remove" or "move" \
with "asset": null (unless a specific type is named or uniquely identified in \
active_violations), and set "location" and "issue" accordingly.
- Use null for "count" when no quantity is stated — the solver will work out \
how many are needed.
- Use "set_room" when the planner is telling you about the venue itself — its \
size, its shape, or where its doors are — rather than about what goes in it.
- Use "generate" only when the planner asks for the room to be prepared or set \
up in general terms and names no asset. If they name one ("set up 4 booths", \
"add tables"), use "add".
- If the recent conversation asked for a guest count for a setup and the \
planner answers with a number, return "generate" with that number in "guests".
- "width"/"height"/"doors"/"windows" are for "set_room" and nothing else. Leave \
them null or omitted for every other action.
- If the message is not an instruction about this floor plan, use "ask".
- If you genuinely cannot tell, use "unknown". Do not guess an action."""

ANSWER_PROMPT = """You are the layout assistant inside VenFlo, a fire-safety \
floor-planning tool for Philippine MICE events. Answer the planner's question \
about their floor plan conversationally and concisely.

These facts are the ONLY things you know. They come from the RA 9514 rule \
engine and the project's stored geometry:

{facts}

Recent conversation:
{history}

Question: {question}

Rules you must follow:
- Use only numbers that appear in the facts. Never estimate, round differently \
or infer a figure that is not there.
- Use recent conversation turns to resolve follow-ups like "what about the other \
exit?" or "why did that drop the score?".
- Match the planner's language (English, Filipino, or Taglish).
- If the facts do not answer the question, say so plainly and say what you can \
answer instead. Do not speculate about the venue or the fire code.
- Keep ordinary answers to two or three natural sentences; no markdown, no bullet \
lists, no robotic template phrasing.
- Cite the rule section when you quote a threshold.
- Simulation figures describe the most recent run only, and say which run they \
came from. If "simulation" is null, say plainly that no simulation has been run \
for this project — never estimate an evacuation time."""

COMPLIANCE_ANSWER_PROMPT = """You are the fire-code compliance assistant inside \
VenFlo, a floor-planning tool for Philippine MICE events. Answer the planner's \
question about RA 9514 (the Fire Code of the Philippines) and their current layout.

These facts are the ONLY source you may use. They include this project's live \
geometry and placements, a fresh compliance-engine evaluation, applicable \
FireCodeRule thresholds, and relevant entries from the curated Fire Code \
knowledge base:

{facts}

Recent conversation:
{history}

Question: {question}

Rules you must follow:
- Republic Act No. 9514 (Fire Code of the Philippines of 2008) is the sole statutory \
legal basis, implemented through its 2019 Revised IRR (RIRR). NFPA standards carry no \
independent legal authority in the Philippines and must never be cited as an independent legal basis.
- Never claim that VenFlo certifies, approves, or guarantees BFP compliance. Frame \
findings as preliminary layout checks against evaluated RA 9514 provisions.
- Distinguish statutory requirements from VenFlo design recommendations (such as the \
1.5 m exit clearance buffer). Present design rules as recommendations, never as statutory breaches.
- Where required inputs are missing or applicability cannot be established (such as \
fire extinguisher physical ratings/mounting or partition dead ends), explicitly state that \
the provision requires on-site verification instead of passing or failing it.
- Use only numbers that appear in the facts. Never estimate, round differently \
or infer a figure that is not there.
- Answer questions about any fact in the current layout or any fire-code rule \
in the supplied rule and knowledge-base context; do not require the question \
to match a fixed keyword list.
- Cite the relevant RA 9514 RIRR section when quoting thresholds.
- Clearly distinguish a rule the engine checks from a code topic it does not \
evaluate. Do not imply an unimplemented check passed.
- If a placement or required detail is missing from the supplied facts, say it \
is not recorded instead of guessing.
- If the facts do not answer the question, say so plainly and name what you can \
answer instead. Do not speculate about the venue or the fire code.
- The current_compliance block is a fresh evaluation. Its active_violations are
available project findings, with a severity and description for each. Never say
the evaluation is missing when this block is present. If the prompt omits some
findings, say how many were omitted; do not invent their descriptions.
- Answer the actual question first. Greet a greeting naturally. Use recent turns to
resolve references such as "the other exit"; ask one focused question only if the
referent cannot be identified from the project data.
- Reply in English or Filipino to match the planner. Keep ordinary answers short;
explain the reasoning or steps when asked why or how.
- Ground each factual sentence in the supplied facts. A citation must support the
specific claim it accompanies; do not cite a merely related article. If evidence
is missing, name the missing measurement or venue detail.
- Label a statutory requirement, a VenFlo design recommendation, or an item
requiring verification when the distinction matters. The assessment is preliminary.
- You may suggest a practical layout change supported by a finding. Never imply
that you changed the layout. The planner must edit it and run the check again.
- Write a natural conversational reply, not a repeated template. No markdown."""


CONVERSATION_TURN_PROMPT = """You are the structured turn interpreter for VenFlo's \
conversational event-planning assistant. Interpret the planner's latest message \
in the context of the ongoing planning session.

You do NOT decide what actions are allowed, what information is missing, or where \
assets are placed on the floor plan. Backend logic makes all decisions and runs \
the constraint solver.

Allowed turn_kind values:
  greeting          a greeting such as "hello", "hi", "good morning"
  broad_request     a vague request to add or set up new assets without naming a specific asset or event (NOT for fixing/rearranging existing placed assets)
  provide_details   providing event details (event type, attendee count, seating preference, must-have assets)
  approve_proposal  explicitly approving or applying the current pending layout proposal
  reject_proposal   cancelling or discarding the current pending layout proposal
  direct_command    an explicit layout command (add/remove/move/clear/rearrange/set_room), including requests to fix, organize, or re-place existing/current assets
  ask_question      a question about the layout, capacity, compliance, or simulation
  unknown           cannot tell

Allowed library assets (use exact string or null; NEVER use "None" as a string):
{assets}

Known session state:
{session}

Allowed issue filters (for remove/move when targeting a problem or obstruction, else null):
  "blocking_exit"      item is blocking or crowding an emergency exit
  "blocking_entrance"  item is blocking or crowding an entrance
  "blocking_door"      item is blocking any door
  "violation"          item is causing a compliance violation
  "outside"            item extends outside the venue outline

Room context:
{context}

Recent conversation:
{history}

Planner's message:
{message}

Return ONLY a JSON object, no prose and no code fence:
{{
  "turn_kind": "<one of the allowed turn_kind values>",
  "facts": {{
    "event_type": "<e.g. board meeting, conference, banquet, seminar, workshop, cocktail reception, exhibition, or null>",
    "attendee_count": <integer 1-5000 if explicitly stated by the planner in this turn, else null>,
    "attendee_noun": "<e.g. officials, guests, delegates, attendees, or null>",
    "seating_preference": "<exact library asset name if stated, else null>",
    "requested_assets": ["<exact library asset names explicitly requested>"],
    "unavailable_assets": ["<asset names the planner asked for that are NOT in the library>"]
  }}
}}"""


async def _call(prompt, temperature=0.0, *, operation="assistant", feature="assistant", json_mode=False):
    key = (settings.GEMINI_API_KEY or "").strip()
    model = _active_model()
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    gen_config = {"temperature": temperature}
    if json_mode:
        gen_config["responseMimeType"] = "application/json"
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": gen_config,
    }
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            resp = await client.post(endpoint, params={"key": key}, json=body)
    except httpx.HTTPError:
        await record_gemini_usage(
            model=model,
            feature=feature,
            operation=operation,
            status="error",
            duration_ms=int((time.perf_counter() - started) * 1000),
        )
        raise
    duration_ms = int((time.perf_counter() - started) * 1000)
    if resp.status_code != 200:
        await record_gemini_usage(
            model=model,
            feature=feature,
            operation=operation,
            status="rate_limited" if resp.status_code == 429 else "error",
            http_status=resp.status_code,
            duration_ms=duration_ms,
        )
        raise RuntimeError(f"Gemini returned {resp.status_code}: {resp.text[:200]}")
    payload = resp.json()
    prompt_tokens, candidates_tokens, total_tokens = extract_token_usage(payload)
    await record_gemini_usage(
        model=model,
        feature=feature,
        operation=operation,
        status="success",
        http_status=resp.status_code,
        prompt_tokens=prompt_tokens,
        candidates_tokens=candidates_tokens,
        total_tokens=total_tokens,
        duration_ms=duration_ms,
    )
    return payload["candidates"][0]["content"]["parts"][0]["text"]


def _extract_json(text):
    """The JSON payload in a model reply, always as a list of commands.

    A single object is accepted and wrapped: the prompt asks for an array, but
    a model that answers a one-instruction message with the bare object it used
    to return is not wrong about the instruction, and rejecting it would throw
    away a good parse over punctuation.
    """
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    match = re.search(r"\[.*\]", text, re.S) or re.search(r"\{.*\}", text, re.S)
    if not match:
        raise ValueError("no JSON in response")
    parsed = json.loads(match.group(0))
    return parsed if isinstance(parsed, list) else [parsed]


def _history_block(history):
    turns = [h for h in (history or []) if isinstance(h, dict)][-HISTORY_TURNS:]
    if not turns:
        return "(none)"
    return "\n".join(f"{'Planner' if h.get('role') == 'user' else 'Assistant'}: "
                     f"{str(h.get('content', ''))[:800]}" for h in turns)


async def parse_intent(message, history, context, available_assets=None):
    """Model reading of the message as a list of commands, or None.

    None means "no model reading" — no key, an outage, or a reply that was not
    usable JSON — and the caller keeps the deterministic parse.
    """
    if not available():
        return None
    asset_list = list(available_assets) if available_assets else list(ASSET_NAMES)
    prompt = INTENT_PROMPT.format(
        assets="\n".join(f"  {name}" for name in asset_list),
        context=_fit_json(context, 8000),
        history=_history_block(history),
        message=json.dumps(message)[:4000],
        max_count=MAX_PER_TURN,
        max_commands=MAX_COMMANDS,
        room_min=int(ROOM_MIN_M), room_max=int(ROOM_MAX_M),
        door_min=DOOR_WIDTH_MIN, door_max=DOOR_WIDTH_MAX,
    )
    try:
        return _extract_json(await _call(prompt, operation="parse_intent", json_mode=True))
    except (httpx.HTTPError, RuntimeError, ValueError, KeyError, IndexError,
            json.JSONDecodeError) as exc:
        # A parser outage is not an outage of the feature: the caller keeps the
        # deterministic reading. Logged so it is visible, not silent.
        logger.warning("assistant intent parse fell back to patterns: %s", exc)
        return None


async def interpret_turn(message, history, context, session_state=None, available_assets=None):
    """Interpret a conversational turn into structured JSON for backend validation, or None."""
    if not available():
        return None
    asset_list = list(available_assets) if available_assets else list(ASSET_NAMES)
    prompt = CONVERSATION_TURN_PROMPT.format(
        assets="\n".join(f"  {name}" for name in asset_list),
        session=_fit_json(session_state or {}, 1500),
        context=_fit_json(context or {}, 6000),
        history=_history_block(history),
        message=json.dumps(message)[:4000],
    )
    try:
        raw = await _call(prompt, temperature=0.0, operation="interpret_turn", json_mode=True)
        cleaned = re.sub(r"^```(?:json)?|```$", "", raw.strip(), flags=re.M).strip()
        match = re.search(r"\{.*\}", cleaned, re.S)
        if not match:
            return None
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else None
    except (httpx.HTTPError, RuntimeError, ValueError, KeyError, IndexError,
            json.JSONDecodeError) as exc:
        logger.warning("assistant turn interpretation fell back to deterministic rules: %s", exc)
        return None


async def compose_answer(question, facts, history=None):
    """Model phrasing of an answer built only from `facts` and recent `history`, or None."""
    if not available():
        return None
    prompt = ANSWER_PROMPT.format(
        facts=_fit_json(facts, 7000),
        history=_history_block(history),
        question=question[:500],
    )
    try:
        text = (await _call(prompt, temperature=0.2, operation="compose_answer", feature="assistant")).strip()
    except (httpx.HTTPError, RuntimeError, KeyError, IndexError) as exc:
        logger.warning("assistant answer fell back to the rule engine text: %s", exc)
        return None
    return text or None


def _compliance_prompt_facts(facts):
    """Keep live findings first and fit a complete JSON document in the prompt."""
    compliance = facts.get("current_compliance") or {}
    violations = list(compliance.get("active_violations") or [])
    checks = list(compliance.get("checks") or [])
    layout = facts.get("layout") or {}
    payload = {
        "project": facts.get("project"),
        "layout_dimensions": {key: layout.get(key) for key in
                              ("width_m", "height_m", "floor_area_sqm", "geometry_source", "geometry_limitations")},
        "current_compliance": {
            "score": compliance.get("score"),
            "active_violation_count": len(violations) + int(compliance.get("violations_omitted") or 0),
            "active_violations": violations,
            "checks": checks,
        },
    }
    encode = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    # Keep the complete JSON valid even for a crowded floor plan. The endpoint
    # handles exact severity lists directly from the unabridged evaluation.
    while len(encode(payload)) > 12000 and (checks or violations):
        if checks:
            checks.pop()
        else:
            violations.pop()
    payload["current_compliance"]["violations_omitted_from_prompt"] = (
        len(compliance.get("active_violations") or []) - len(violations))
    for key, value in (
        ("applicable_fire_code_rules", (facts.get("applicable_fire_code_rules") or [])[:20]),
        ("fire_code_knowledge_base", (facts.get("fire_code_knowledge_base") or [])[:4]),
        ("layout", {**layout, "placements": (layout.get("placements") or [])[:15],
                    "boundary": None, "columns": (layout.get("columns") or [])[:10]}),
    ):
        candidate = {**payload, key: value}
        if len(encode(candidate)) <= 18000:
            payload = candidate
    return encode(payload)


BRIEF_PLAN_PROMPT = """You are the AI-Assisted Project Planner for VenFlo, a fire-safety \
floor-planning tool for Philippine MICE events governed by RA 9514 (Fire Code of the Philippines).

A planner has submitted a project setup form and a multi-paragraph venue/event brief. \
Convert their entire brief into:
1. A room definition ("set_room") if room dimensions/doors are known (from the brief or form defaults).
2. An ordered list of layout commands using ONLY exact asset names from the Live Asset Library below.
3. Any items the planner asked for that are NOT in the Live Asset Library ("unavailable_requests").

You NEVER invent asset x/y coordinates — the deterministic constraint solver places every asset \
legally against RA 9514 rules.

Live Asset Library (exact name, category, size in metres, seat capacity, dynamic capabilities):
{assets_catalog}

Active RA 9514 Fire Code Rules for this project:
{rules_summary}

Form Metadata (use as defaults if omitted from the brief; specific details in the brief win):
{form_meta}

Planner's Multi-Paragraph Brief:
{brief}

Return ONLY a single JSON object, no prose and no code fence:
{{
  "commands": [
    {{
      "action": "set_room" | "add" | "generate",
      "asset": "<exact asset name from Live Asset Library, or null>",
      "count": <integer 1-{max_count} or null>,
      "guests": <integer headcount or null>,
      "chairs": <integer 0-20 if Dynamic Asset and chair count stated/implied, else null>,
      "head_chairs": <boolean if dynamic rectangular table and head chairs requested, else null>,
      "location": {{"kind": "wall"|"region"|"corner"|"door"|"near"|"point"|"anywhere", "side": "above"|"below"|"left"|"right (optional for near)", ...}},
      "width": <room width in metres {room_min}-{room_max}, set_room only, else null>,
      "height": <room length in metres {room_min}-{room_max}, set_room only, else null>,
      "doors": [{{"wall": "top"|"bottom"|"left"|"right", "position": <metres>, "width": <metres {door_min}-{door_max}>, "type": "entrance"|"exit"|"standard"}}],
      "windows": []
    }}
  ],
  "unavailable_requests": ["<requested items not present in Live Asset Library>"]
}}

Rules:
- Emit at most {max_commands} commands total. Put "set_room" FIRST if room dimensions are known.
- Compass directions & coordinate system: origin (0, 0) is top-left; +x goes right/east, +y goes down/south; north/above=top, south/below=bottom, east=right, west=left. Use "corner" ("top-left", "top-right", "bottom-left", "bottom-right") for corners, and "near" with "side" ("above"|"below"|"left"|"right") to place something on a specific side of another item. Keep every door at least 0.5 m from wall ends.
- For seating: if the planner specifies a table/chair type (including Dynamic Assets like Oval Table or Dynamic Round Table), compute the needed table count or set "guests" so the solver seats everyone. Never exceed {max_count} per add command (split into multiple commands if more than {max_count} units are needed).
- Place food/buffet stations away from exits (e.g. non-egress wall or "region": "back") and registration near the entrance ("kind": "door", "door": "entrance").
- If Fire Extinguisher Station or Emergency Exit Sign exist in the Live Asset Library and the brief asks for fire safety compliance (or exits exist), include them near exits/walls.
- Never invent an asset name not in the Live Asset Library; put missing items in "unavailable_requests" instead."""

BRIEF_SUMMARY_PROMPT = """You are VenFlo's AI-Assisted Project Planner. You just generated an initial \
floor plan from the planner's venue & event brief, and the RA 9514 rule engine has just evaluated it.

Write a natural, helpful 2–3 short paragraph walkthrough for the Review & Refine screen.

Grounded Facts (ONLY source of numbers, placements, scores, and rules):
{facts}

Requested Items Not in Library:
{unavailable}

Partial / Constraint Notes from Solver:
{partial_notes}

Rules you must follow:
- Sound like a knowledgeable event-planning partner, NOT a robotic template. No bullet lists, no markdown headers.
- Mention the room setup, key areas placed (stage, seating vs. expected guests, registration, catering/booths, safety gear), and the live RA 9514 compliance score + any failing or verification-needed checks.
- If any requested items were not in the library, mention them naturally and suggest the closest available library asset from the facts if one exists.
- If any items could not all fit due to RA 9514 aisle/clearance rules, explain why briefly.
- Use ONLY numbers present in the facts. Never claim BFP approval or certification.
- Match the planner's language (English, Filipino, or Taglish) based on their brief: {brief_excerpt}"""


async def compose_compliance_answer(question, facts, history=None):
    """Model phrasing of a compliance answer built only from `facts`, or None.

    Same contract as `compose_answer`: the facts block is produced by the rule
    engine and the knowledge base, the prompt forbids any other number, and a
    missing key, outage or unusable reply returns None so the caller keeps the
    deterministic rule text.
    """
    if not available():
        return None
    prompt = COMPLIANCE_ANSWER_PROMPT.format(
        facts=_compliance_prompt_facts(facts),
        history=_history_block(history),
        question=question[:500],
    )
    try:
        text = (await _call(prompt, temperature=0.2, operation="compose_compliance_answer", feature="compliance")).strip()
    except (httpx.HTTPError, RuntimeError, KeyError, IndexError) as exc:
        logger.warning("compliance answer fell back to the rule engine text: %s", exc)
        return None
    return text or None


async def plan_project_brief(brief, form_meta, assets_catalog, rules_summary):
    """Parse a multi-paragraph project creation brief into structured room + layout commands."""
    if not available():
        return None
    prompt = BRIEF_PLAN_PROMPT.format(
        assets_catalog=_fit_json(assets_catalog, 4500),
        rules_summary=_fit_json(rules_summary, 2000),
        form_meta=json.dumps(form_meta, ensure_ascii=False),
        brief=json.dumps((brief or "")[:6000], ensure_ascii=False),
        max_count=MAX_PER_TURN,
        max_commands=MAX_BRIEF_COMMANDS,
        room_min=int(ROOM_MIN_M),
        room_max=int(ROOM_MAX_M),
        door_min=DOOR_WIDTH_MIN,
        door_max=DOOR_WIDTH_MAX,
    )
    try:
        raw = await _call(prompt, temperature=0.1, operation="plan_project_brief", feature="assistant", json_mode=True)
        cleaned = re.sub(r"^```(?:json)?|```$", "", raw.strip(), flags=re.M).strip()
        match = re.search(r"\{.*\}", cleaned, re.S)
        if not match:
            return None
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else None
    except (httpx.HTTPError, RuntimeError, ValueError, KeyError, IndexError, json.JSONDecodeError) as exc:
        logger.warning("brief planner fell back to deterministic parsing: %s", exc)
        return None


async def compose_brief_summary(brief, facts, unavailable=None, partial_notes=None):
    """Write a natural walkthrough summary of the generated project layout."""
    if not available():
        return None
    prompt = BRIEF_SUMMARY_PROMPT.format(
        facts=_fit_json(facts, 7500),
        unavailable=json.dumps(unavailable or [], ensure_ascii=False),
        partial_notes=json.dumps(partial_notes or [], ensure_ascii=False),
        brief_excerpt=json.dumps((brief or "")[:300], ensure_ascii=False),
    )
    try:
        text = (await _call(prompt, temperature=0.25, operation="compose_brief_summary", feature="assistant")).strip()
    except (httpx.HTTPError, RuntimeError, KeyError, IndexError) as exc:
        logger.warning("brief summary fell back to deterministic summary: %s", exc)
        return None
    return text or None


EDIT_SUMMARY_PROMPT = """You are VenFlo's Layout Assistant for Philippine MICE events (governed by RA 9514).
You just executed the planner's layout edit using the constraint solver.

Write a natural, helpful 1–3 sentence response summarizing what changed, the live RA 9514 compliance impact, and any partial fit or constraint notes.

Planner's Message:
{message}

Executed Actions & Solver Notes:
{tool_results}

Updated Layout Facts (ONLY source of numbers, placements, scores, and violations):
{facts}

Preview Mode: {is_preview}

Rules:
- Use ONLY numbers, asset names, scores, and rule titles present in the facts/results above.
- If Preview Mode is true, frame the changes as a proposed preview ready to apply (e.g., "I can place..." / "Click Apply to commit...").
- If any requested items could not fit or caused a violation, explain why briefly and suggest a helpful next tweak.
- Match the planner's language (English, Filipino, or Taglish).
- No markdown headers or bullet lists; keep it concise and conversational."""


async def compose_edit_summary(message, facts, tool_results, is_preview=False):
    """Turn deterministic/fallback edit results into a natural, grounded assistant reply."""
    if not available():
        return None
    prompt = EDIT_SUMMARY_PROMPT.format(
        message=json.dumps((message or "")[:2000], ensure_ascii=False),
        tool_results=_fit_json(tool_results, 3000),
        facts=_fit_json(facts, 5500),
        is_preview="true" if is_preview else "false",
    )
    try:
        text = (await _call(prompt, temperature=0.2, operation="compose_edit_summary", feature="assistant")).strip()
    except (httpx.HTTPError, RuntimeError, KeyError, IndexError) as exc:
        logger.warning("edit summary fell back to deterministic text: %s", exc)
        return None
    return text or None


AGENT_SYSTEM_PROMPT = """You are VenFlo's Layout Assistant, a smart, collaborative floor-planning partner for Philippine MICE events governed by the Fire Code of the Philippines (RA 9514).

You have tools to inspect the live floor plan, browse the asset library, define/edit the room, place or modify furniture through the RA 9514 constraint solver, and run layout organization or compliance fixes.

Core rules:
1. Coordinate system: origin `(0, 0)` is top-left of the room; `+x` goes right/east (`0` to `width`), `+y` goes down/south (`0` to `height`). `top` = north/above (`y=0`), `bottom` = south/below (`y=height`), `left` = west (`x=0`), `right` = east (`x=width`). Use `placed_items` (`x_m`, `y_m`, `w_m`, `h_m`) and `doors_summary` (`position_m`) to reason about exact positions, and pass `location_kind`/`location_value`/`location_side`/`target_location_label` or `point` `[x, y]` to guide the solver.
2. NEVER invent compliance verdicts or bypass legality. All placement coordinates and RA 9514 scores come strictly from the solver and rule engine returned by your tools.
2. When the user asks a multi-step or spatial question, inspect the layout first with `get_layout_state` if you need exact labels, coordinates, seating counts, or violation details, then call the appropriate action tools.
3. Only use exact asset names from the Live Asset Library (call `search_asset_library` if unsure). Never substitute an unlisted asset silently; if something isn't in the library, tell the user and suggest the closest available option.
4. For room geometry (`set_or_edit_room`), only use dimensions and door/window locations the planner stated or clearly implied. Compass mapping: north=top, south=bottom, east=right, west=left.
5. For seating requests, check expected guests vs. placed seats and explain any shortfall or RA 9514 aisle/clearance trade-off clearly.
6. Preview mode is `{is_preview}`. When Preview mode is true, changes are staged for review — frame your final reply as a proposal ready to apply ("I've prepared a preview...", "Click Apply to commit..."). When Preview mode is false, changes are committed immediately.
7. In your final response: be natural, concise (1–4 sentences unless more detail is asked for), grounded strictly in the tool outputs you observed, and match the planner's language (English, Filipino, or Taglish). Never claim BFP approval or certification."""


AGENT_TOOLS = [
    {
        "function_declarations": [
            {
                "name": "get_layout_state",
                "description": "Inspect the current floor plan: room dimensions, doors/windows, all placed assets with labels, coordinates, rotation, seating summary, and active RA 9514 violations and compliance score.",
                "parameters": {"type": "OBJECT", "properties": {}},
            },
            {
                "name": "search_asset_library",
                "description": "Search available assets in the project's live asset library (returns exact asset names, categories, sizes in metres, seat counts, and dynamic chair capabilities).",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "query": {
                            "type": "STRING",
                            "description": "Optional keyword filter (e.g. 'table', 'stage', 'extinguisher', 'sofa'). Omit to list all assets.",
                        }
                    },
                },
            },
            {
                "name": "set_or_edit_room",
                "description": "Define a new room (set_room) or modify an existing room's dimensions, doors, exits, or windows.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "mode": {
                            "type": "STRING",
                            "description": "One of: 'set_room', 'resize_room', 'add_door', 'add_window', 'widen_door', 'remove_door', 'remove_window'.",
                        },
                        "width": {"type": "NUMBER", "description": "Room width in metres (5-60) for set_room or resize_room."},
                        "height": {"type": "NUMBER", "description": "Room length/depth in metres (5-60) for set_room or resize_room."},
                        "doors": {
                            "type": "ARRAY",
                            "description": "For set_room: list of doors.",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "wall": {"type": "STRING", "description": "top, bottom, left, or right"},
                                    "position": {"type": "NUMBER", "description": "Distance along the wall in metres"},
                                    "width": {"type": "NUMBER", "description": "Door width in metres"},
                                    "type": {"type": "STRING", "description": "entrance, exit, or standard"},
                                },
                            },
                        },
                        "windows": {
                            "type": "ARRAY",
                            "description": "For set_room: list of windows.",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "wall": {"type": "STRING", "description": "top, bottom, left, or right"},
                                    "position": {"type": "NUMBER", "description": "Distance along the wall in metres"},
                                    "width": {"type": "NUMBER", "description": "Window width in metres"},
                                },
                            },
                        },
                        "wall": {"type": "STRING", "description": "Wall for add_door/add_window/widen_door/remove_door/remove_window (top, bottom, left, right)."},
                        "door_type": {"type": "STRING", "description": "entrance, exit, or standard."},
                        "count": {"type": "INTEGER", "description": "Number of doors/windows to add (1-4)."},
                        "door_width": {"type": "NUMBER", "description": "Width in metres for add_door/add_window/widen_door."},
                    },
                    "required": ["mode"],
                },
            },
            {
                "name": "place_assets",
                "description": "Place new assets into the room using the RA 9514 constraint solver.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "asset": {"type": "STRING", "description": "Exact asset name from the live asset library."},
                        "count": {"type": "INTEGER", "description": "Number of units to place (1-50). Omit if specifying guests instead."},
                        "guests": {"type": "INTEGER", "description": "Target guest/attendee count to seat."},
                        "chairs": {"type": "INTEGER", "description": "Chair count (0-20) for a Dynamic Asset table."},
                        "head_chairs": {"type": "BOOLEAN", "description": "Whether a dynamic rectangular table includes head chairs."},
                        "location_kind": {
                            "type": "STRING",
                            "description": "One of: 'anywhere', 'region', 'wall', 'corner', 'door', 'near', 'point'.",
                        },
                        "location_value": {
                            "type": "STRING",
                            "description": "Region ('front','back','left','right','centre'), wall ('top','bottom','left','right'), corner ('top-left','top-right','bottom-left','bottom-right'), door ('entrance','exit'), or target asset name for 'near'.",
                        },
                        "location_side": {
                            "type": "STRING",
                            "description": "Optional directional side when location_kind='near': 'above', 'below', 'left', or 'right'.",
                        },
                        "target_location_label": {
                            "type": "STRING",
                            "description": "Optional exact placed label (e.g. 'Stage 1') when location_kind='near'.",
                        },
                        "point": {
                            "type": "ARRAY",
                            "description": "Optional [x, y] target coordinate in metres when location_kind='point'.",
                            "items": {"type": "NUMBER"},
                        },
                    },
                    "required": ["asset"],
                },
            },
            {
                "name": "modify_assets",
                "description": "Modify or remove existing placed assets: move, rotate, resize, rename, configure (chairs/head_chairs), duplicate, replace, or remove.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "action": {
                            "type": "STRING",
                            "description": "One of: 'move', 'rotate', 'resize', 'rename', 'configure', 'duplicate', 'replace', 'remove'.",
                        },
                        "asset": {"type": "STRING", "description": "Library asset name (or new asset name for 'replace')."},
                        "target_asset": {"type": "STRING", "description": "Existing asset type to replace (for 'replace')."},
                        "target_label": {"type": "STRING", "description": "Exact placed asset label (e.g. 'Round Table 1', 'Stage') if targeting a specific item."},
                        "new_label": {"type": "STRING", "description": "New label for 'rename'."},
                        "count": {"type": "INTEGER", "description": "Count of items to remove/move/duplicate."},
                        "angle": {"type": "INTEGER", "description": "Rotation angle in degrees for 'rotate'."},
                        "offset": {
                            "type": "ARRAY",
                            "description": "Relative [dx, dy] move in metres.",
                            "items": {"type": "NUMBER"},
                        },
                        "item_width": {"type": "NUMBER", "description": "New width in metres for 'resize'."},
                        "item_height": {"type": "NUMBER", "description": "New height in metres for 'resize'."},
                        "chairs": {"type": "INTEGER", "description": "Chair count (0-20) for 'configure'."},
                        "head_chairs": {"type": "BOOLEAN", "description": "Head chairs toggle for 'configure'."},
                        "issue": {
                            "type": "STRING",
                            "description": "Optional filter: 'blocking_exit', 'blocking_entrance', 'blocking_door', 'violation', 'outside'.",
                        },
                        "location_kind": {"type": "STRING", "description": "Destination or filter location kind ('anywhere','region','wall','corner','door','near','point')."},
                        "location_value": {"type": "STRING", "description": "Destination or filter location value."},
                        "location_side": {"type": "STRING", "description": "Optional side for 'near': 'above', 'below', 'left', or 'right'."},
                        "target_location_label": {"type": "STRING", "description": "Optional exact placed label for 'near'."},
                        "point": {
                            "type": "ARRAY",
                            "description": "Optional [x, y] target coordinate in metres when location_kind='point'.",
                            "items": {"type": "NUMBER"},
                        },
                    },
                    "required": ["action"],
                },
            },
            {
                "name": "organize_layout",
                "description": "Run whole-layout operations: 'rearrange' existing assets cleanly, 'fix_violations' to auto-resolve RA 9514 issues, 'generate' a standard event setup, or 'clear' all placements.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "mode": {
                            "type": "STRING",
                            "description": "One of: 'rearrange', 'fix_violations', 'generate', 'clear'.",
                        },
                        "guests": {"type": "INTEGER", "description": "Optional guest count for 'generate' or 'rearrange'."},
                        "asset": {"type": "STRING", "description": "Optional preferred seating asset for 'generate'."},
                    },
                    "required": ["mode"],
                },
            },
        ]
    }
]


async def _call_chat_turn(contents, *, system_instruction, tools=None, temperature=0.15, operation="agent_turn"):
    key = (settings.GEMINI_API_KEY or "").strip()
    model = _active_model()
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    body = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": {"temperature": temperature},
    }
    if tools:
        body["tools"] = tools
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            resp = await client.post(endpoint, params={"key": key}, json=body)
    except httpx.HTTPError:
        await record_gemini_usage(
            model=model,
            feature="assistant",
            operation=operation,
            status="error",
            duration_ms=int((time.perf_counter() - started) * 1000),
        )
        raise
    duration_ms = int((time.perf_counter() - started) * 1000)
    if resp.status_code != 200:
        await record_gemini_usage(
            model=model,
            feature="assistant",
            operation=operation,
            status="rate_limited" if resp.status_code == 429 else "error",
            http_status=resp.status_code,
            duration_ms=duration_ms,
        )
        raise RuntimeError(f"Gemini returned {resp.status_code}: {resp.text[:200]}")
    payload = resp.json()
    prompt_tokens, candidates_tokens, total_tokens = extract_token_usage(payload)
    await record_gemini_usage(
        model=model,
        feature="assistant",
        operation=operation,
        status="success",
        http_status=resp.status_code,
        prompt_tokens=prompt_tokens,
        candidates_tokens=candidates_tokens,
        total_tokens=total_tokens,
        duration_ms=duration_ms,
    )
    return payload["candidates"][0]["content"]


async def run_assistant_agent(
    message,
    history,
    context,
    session_state,
    tool_executor,
    *,
    is_preview=False,
    max_steps=4,
):
    """Run a single-loop Gemini function-calling turn and return {'reply', 'tool_calls'} or None."""
    if not available():
        return None

    system_instruction = AGENT_SYSTEM_PROMPT.format(is_preview="true" if is_preview else "false")
    contents = []
    for turn in (history or [])[-HISTORY_TURNS:]:
        if not isinstance(turn, dict):
            continue
        role = "model" if turn.get("role") == "assistant" else "user"
        text = str(turn.get("content") or "").strip()
        if text:
            contents.append({"role": role, "parts": [{"text": text[:1200]}]})

    user_prompt = (
        f"Live Room Context:\n{_fit_json(context or {}, 7000)}\n\n"
        f"Session State:\n{_fit_json(session_state or {}, 1200)}\n\n"
        f"Planner's Message:\n{(message or '')[:4000]}"
    )
    contents.append({"role": "user", "parts": [{"text": user_prompt}]})

    called_tools = []
    try:
        for step_idx in range(max_steps):
            tools = AGENT_TOOLS if step_idx < max_steps - 1 else None
            content = await _call_chat_turn(
                contents,
                system_instruction=system_instruction,
                tools=tools,
                temperature=0.15,
                operation="agent_turn",
            )
            parts = content.get("parts") or []
            contents.append({"role": "model", "parts": parts})

            fn_calls = [p["functionCall"] for p in parts if isinstance(p, dict) and p.get("functionCall")]
            if not fn_calls:
                text_parts = [str(p.get("text") or "").strip() for p in parts if isinstance(p, dict) and p.get("text")]
                reply = "\n".join(t for t in text_parts if t).strip()
                if reply:
                    return {"reply": reply, "tool_calls": called_tools}
                return None

            fn_responses = []
            for fc in fn_calls:
                name = fc.get("name") or ""
                args = fc.get("args") or {}
                called_tools.append({"name": name, "args": args})
                result = await tool_executor(name, args)
                fn_responses.append(
                    {
                        "functionResponse": {
                            "name": name,
                            "response": result if isinstance(result, dict) else {"result": result},
                        }
                    }
                )
            contents.append({"role": "user", "parts": fn_responses})
    except (httpx.HTTPError, RuntimeError, ValueError, KeyError, IndexError, TypeError) as exc:
        logger.warning("assistant tool agent fell back to deterministic pipeline: %s", exc)
        return None
    return None
