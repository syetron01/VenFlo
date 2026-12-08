"""Conversational event-planning state machine and session persistence.

This module sits between `assistant.router` and `assistant.executor`:
- Stores per-project planning sessions (`AssistantPlanningSession` in PostgreSQL,
  with an in-memory fallback for unit tests that run without a live database).
- Tracks known event facts (`event_type`, `attendee_count`, `seating_preference`,
  `awaiting_question`, `preferences`, `pending_proposal`, and `messages`).
- Validates structured turn interpretations from Gemini (`llm.interpret_turn`)
  and combines them with deterministic extraction so backend logic always decides
  what information is missing and what actions are allowed.
- Generates layout proposals strictly from assets present in `assets_by_name`
  and never turns a missing value into the string `"None"`.
- Separates proposals (previews) from committed layout changes and guards
  approval with a canonical layout fingerprint so a stale proposal cannot
  silently overwrite a newer layout.
"""

import copy
import hashlib
import json
import logging
import math
import re
import uuid

from sqlalchemy import select

from app.assistant import executor
from app.assistant.intent import (ASSET_ALIASES, MAX_PER_TURN, NUMBER_WORDS,
                                  _CHAIR_QUALIFIER, _CONFIGURE, _DUPLICATE,
                                  _FIX_VIOLATIONS, _REARRANGE, _RENAME, _REPLACE,
                                  _RESIZE, _ROTATE, live_asset_regex, resolve_asset,
                                  seats_for_asset)
from app.models import AssistantPlanningSession

logger = logging.getLogger(__name__)

# In-memory fallback keyed by project ID for test harnesses or when DB table is absent.
_MEMORY_SESSIONS: dict[int, dict] = {}

MAX_STORED_MESSAGES = 40

ALLOWED_TURN_KINDS = {
    "greeting",
    "broad_request",
    "provide_details",
    "approve_proposal",
    "reject_proposal",
    "direct_command",
    "ask_question",
    "unknown",
}

EVENT_TYPE_PATTERNS = [
    (r"\bboard\s+meeting\b|\bboardroom\b|\bboard\s+of\s+directors\b", "board meeting", "officials"),
    (r"\b(?:executive|committee|council|cabinet|leadership|staff|team)\s+meeting\b", "board meeting", "officials"),
    (r"\bmeeting\b", "meeting", "attendees"),
    (r"\b(?:conference|summit|convention|plenary|congress)\b", "conference", "attendees"),
    (r"\b(?:seminar|lecture|training|symposium|class|orientation|talk)\b", "seminar", "attendees"),
    (r"\b(?:workshop|brainstorming|strategy\s+session|roundtable)\b", "workshop", "participants"),
    (r"\b(?:cocktail|mixer|networking|standing\s+reception)\b", "cocktail reception", "guests"),
    (r"\b(?:banquet|gala|dinner|wedding|luncheon|feast|reception)\b", "banquet", "guests"),
    (r"\b(?:exhibition|expo|trade\s+show|fair|showcase|bazaar)\b", "exhibition", "visitors"),
]

ATTENDEE_NOUN_PATTERNS = [
    (r"\bofficials?\b", "officials"),
    (r"\bexecutives?\b", "executives"),
    (r"\bdirectors?\b", "directors"),
    (r"\bdelegates?\b", "delegates"),
    (r"\bguests?\b", "guests"),
    (r"\bparticipants?\b", "participants"),
    (r"\bmembers?\b", "members"),
    (r"\bVIPs?\b", "VIPs"),
    (r"\battendees?\b", "attendees"),
    (r"\bpeople\b|\bpersons?\b|\bpax\b", "attendees"),
]

GREETING_RE = re.compile(
    r"^\s*(?:hello|hi|hey|good\s+(?:morning|afternoon|evening|day)|greetings|kumusta|howdy|yo)"
    r"(?:\s+there|\s+assistant|\s+venflo)?[!.?,\s]*$",
    re.I,
)

BROAD_REQUEST_RE = re.compile(
    r"^\s*(?:please\s+)?(?:can\s+you\s+|could\s+you\s+|help\s+me\s+|i\s+(?:want|need)\s+to\s+|let'?s\s+)?"
    r"(?:add|place|put|set\s+up|arrange|plan|create|draft|make|start\s+with|prepare)\s+"
    r"(?:some\s+|a\s+few\s+|the\s+|an?\s+)?"
    r"(?:assets?|furniture|items?|things?|layout|seating\s+arrangement|event|room|venue)"
    r"(?:\s+for\s+(?:an?\s+|my\s+|the\s+)?(?:event|venue|room|plan|space))?[!.?\s]*$",
    re.I,
)

APPROVE_RE = re.compile(
    r"^\s*(?:looks?\s+good(?:\s*,?\s*apply(?:\s+it)?)?|apply(?:\s+it|\s+the\s+layout|\s+changes|\s+proposal)?|"
    r"approve(?:\s+it)?|yes(?:\s*,?\s*(?:apply|please|do\s+it|go\s+ahead))?|"
    r"go\s+ahead(?:\s+and\s+apply)?|confirm(?:\s+it)?|do\s+it|that\s+works(?:\s*,?\s*apply\s+it)?)[!.?\s]*$",
    re.I,
)

REJECT_RE = re.compile(
    r"^\s*(?:cancel(?:\s+it|\s+preview|\s+proposal)?|discard(?:\s+it)?|"
    r"never\s*mind|no\s+thanks|don'?t\s+apply)[!.?\s]*$",
    re.I,
)

# Common non-library items planners ask for in MICE events so we can give a friendly
# alternative even when the deterministic alias list doesn't match a library item.
KNOWN_UNAVAILABLE_NOUNS = re.compile(
    r"\b(projectors?|projection\s+screens?|screens?|podiums?|lecterns?|rostrums?|"
    r"microphones?|speakers?|sound\s+systems?|PA\s+systems?|dance\s+floors?|"
    r"beanbags?|bar\s+counters?|bars?|photo\s+booths?|chandeliers?|plants?|"
    r"partitions?\s+walls?|dividers?|catwalks?|runways?|risers?|bleachers?|"
    r"rectangular\s+desks?|boardroom\s+tables?|conference\s+tables?)\b",
    re.I,
)


def clean_str(val) -> str | None:
    """Return a clean non-empty string, or None if the value is empty or 'None'-like."""
    if val is None:
        return None
    text = str(val).strip()
    if not text or text.lower() in ("none", "null", "n/a", "unknown", "undefined", "nil"):
        return None
    return text


def clean_library_asset(val, assets_by_name: dict) -> str | None:
    """Return an exact asset name that exists in `assets_by_name`, or None."""
    cleaned = clean_str(val)
    if not cleaned or not assets_by_name:
        return None
    if cleaned in assets_by_name:
        return cleaned
    for k in assets_by_name:
        if k and k.lower() == cleaned.lower():
            return k
    resolved = resolve_asset(cleaned.lower(), assets_by_name=assets_by_name)
    if resolved and resolved in assets_by_name:
        return resolved
    return None


def default_session_dict(proj_id: int) -> dict:
    return {
        "proj_id": proj_id,
        "event_type": None,
        "attendee_count": None,
        "seating_preference": None,
        "awaiting_question": None,
        "preferences": {},
        "pending_proposal": None,
        "messages": [],
    }


def clear_memory_sessions():
    """Clear in-memory fallback sessions (useful between unit tests)."""
    _MEMORY_SESSIONS.clear()


async def load_session(proj_id: int, db) -> dict:
    """Load the project's planning session from PostgreSQL, or fallback memory."""
    if db is not None and hasattr(db, "execute"):
        try:
            if hasattr(db, "begin_nested"):
                async with db.begin_nested():
                    row = (
                        await db.execute(
                            select(AssistantPlanningSession).where(
                                AssistantPlanningSession.Proj_ID == proj_id
                            )
                        )
                    ).scalar_one_or_none()
            else:
                row = (
                    await db.execute(
                        select(AssistantPlanningSession).where(
                            AssistantPlanningSession.Proj_ID == proj_id
                        )
                    )
                ).scalar_one_or_none()

            if row is not None:
                data = {
                    "proj_id": proj_id,
                    "event_type": clean_str(row.AsstS_EventType),
                    "attendee_count": int(row.AsstS_AttendeeCount)
                    if row.AsstS_AttendeeCount is not None
                    else None,
                    "seating_preference": clean_str(row.AsstS_SeatingPreference),
                    "awaiting_question": clean_str(row.AsstS_AwaitingQuestion),
                    "preferences": dict(row.AsstS_Preferences or {}),
                    "pending_proposal": copy.deepcopy(row.AsstS_PendingProposal)
                    if row.AsstS_PendingProposal
                    else None,
                    "messages": list(row.AsstS_Messages or []),
                }
                _MEMORY_SESSIONS[proj_id] = copy.deepcopy(data)
                return data
        except Exception as exc:
            logger.debug("load_session falling back to memory for project %s: %s", proj_id, exc)

    if proj_id in _MEMORY_SESSIONS:
        return copy.deepcopy(_MEMORY_SESSIONS[proj_id])
    fresh = default_session_dict(proj_id)
    _MEMORY_SESSIONS[proj_id] = copy.deepcopy(fresh)
    return fresh


async def save_session(proj_id: int, session_data: dict, db) -> dict:
    """Persist the planning session to PostgreSQL and update memory cache."""
    normalized = {
        "proj_id": proj_id,
        "event_type": clean_str(session_data.get("event_type")),
        "attendee_count": int(session_data["attendee_count"])
        if session_data.get("attendee_count") is not None
        else None,
        "seating_preference": clean_str(session_data.get("seating_preference")),
        "awaiting_question": clean_str(session_data.get("awaiting_question")),
        "preferences": dict(session_data.get("preferences") or {}),
        "pending_proposal": copy.deepcopy(session_data.get("pending_proposal"))
        if session_data.get("pending_proposal")
        else None,
        "messages": list(session_data.get("messages") or [])[-MAX_STORED_MESSAGES:],
    }
    _MEMORY_SESSIONS[proj_id] = copy.deepcopy(normalized)

    if db is not None and hasattr(db, "execute"):
        try:
            if hasattr(db, "begin_nested"):
                async with db.begin_nested():
                    row = (
                        await db.execute(
                            select(AssistantPlanningSession).where(
                                AssistantPlanningSession.Proj_ID == proj_id
                            )
                        )
                    ).scalar_one_or_none()
                    if row is None:
                        row = AssistantPlanningSession(
                            Proj_ID=proj_id,
                            AsstS_EventType=normalized["event_type"],
                            AsstS_AttendeeCount=normalized["attendee_count"],
                            AsstS_SeatingPreference=normalized["seating_preference"],
                            AsstS_AwaitingQuestion=normalized["awaiting_question"],
                            AsstS_Preferences=normalized["preferences"],
                            AsstS_PendingProposal=normalized["pending_proposal"],
                            AsstS_Messages=normalized["messages"],
                        )
                        db.add(row)
                    else:
                        row.AsstS_EventType = normalized["event_type"]
                        row.AsstS_AttendeeCount = normalized["attendee_count"]
                        row.AsstS_SeatingPreference = normalized["seating_preference"]
                        row.AsstS_AwaitingQuestion = normalized["awaiting_question"]
                        row.AsstS_Preferences = normalized["preferences"]
                        row.AsstS_PendingProposal = normalized["pending_proposal"]
                        row.AsstS_Messages = normalized["messages"]
            else:
                row = (
                    await db.execute(
                        select(AssistantPlanningSession).where(
                            AssistantPlanningSession.Proj_ID == proj_id
                        )
                    )
                ).scalar_one_or_none()
                if row is None:
                    row = AssistantPlanningSession(
                        Proj_ID=proj_id,
                        AsstS_EventType=normalized["event_type"],
                        AsstS_AttendeeCount=normalized["attendee_count"],
                        AsstS_SeatingPreference=normalized["seating_preference"],
                        AsstS_AwaitingQuestion=normalized["awaiting_question"],
                        AsstS_Preferences=normalized["preferences"],
                        AsstS_PendingProposal=normalized["pending_proposal"],
                        AsstS_Messages=normalized["messages"],
                    )
                    db.add(row)
                else:
                    row.AsstS_EventType = normalized["event_type"]
                    row.AsstS_AttendeeCount = normalized["attendee_count"]
                    row.AsstS_SeatingPreference = normalized["seating_preference"]
                    row.AsstS_AwaitingQuestion = normalized["awaiting_question"]
                    row.AsstS_Preferences = normalized["preferences"]
                    row.AsstS_PendingProposal = normalized["pending_proposal"]
                    row.AsstS_Messages = normalized["messages"]

            if hasattr(db, "commit"):
                await db.commit()
        except Exception as exc:
            logger.debug("save_session falling back to memory for project %s: %s", proj_id, exc)

    return normalized


def serialize_session_for_client(session: dict) -> dict:
    """Return a clean JSON-serializable view of the planning session."""
    return {
        "event_type": clean_str(session.get("event_type")),
        "attendee_count": session.get("attendee_count"),
        "seating_preference": clean_str(session.get("seating_preference")),
        "awaiting_question": clean_str(session.get("awaiting_question")),
        "preferences": dict(session.get("preferences") or {}),
        "pending_proposal": session.get("pending_proposal"),
        "messages": list(session.get("messages") or []),
    }


def append_turn_to_session(
    session: dict,
    user_message: str,
    response_payload: dict,
    is_apply_click: bool = False,
):
    """Record the user message and assistant response in `session['messages']`."""
    messages = list(session.get("messages") or [])
    if is_apply_click:
        # Mark the most recent pending preview message as applied instead of
        # duplicating the original command as a second user bubble.
        for msg in reversed(messages):
            if msg.get("role") == "assistant" and msg.get("previewStatus") == "pending":
                msg["previewStatus"] = "applied"
                break
    else:
        messages.append({
            "id": f"u-{uuid.uuid4().hex[:8]}",
            "role": "user",
            "text": user_message,
            "content": user_message,
        })

    # If this turn committed a pending proposal via chat ("Looks good, apply it."),
    # mark any earlier pending preview message in the transcript as applied.
    if response_payload.get("changed") and not response_payload.get("preview"):
        for msg in reversed(messages):
            if msg.get("role") == "assistant" and msg.get("previewStatus") == "pending":
                msg["previewStatus"] = "applied"
                break

    is_preview = bool(response_payload.get("preview") and response_payload.get("changed"))
    asst_entry = {
        "id": f"a-{uuid.uuid4().hex[:8]}",
        "role": "assistant",
        "text": response_payload.get("reply", ""),
        "content": response_payload.get("reply", ""),
        "detail": response_payload.get("detail") or [],
        "changed": bool(response_payload.get("changed")),
        "preview": is_preview,
        "previewStatus": "pending" if is_preview else ("applied" if response_payload.get("changed") else None),
        "understood_by": response_payload.get("understood_by"),
        "failing_checks": response_payload.get("failing_checks") or [],
        "score": (response_payload.get("summary") or {}).get("score"),
        "proposal_id": response_payload.get("proposal_id"),
        "layout_fingerprint": response_payload.get("layout_fingerprint"),
    }
    if is_preview:
        asst_entry["previewData"] = {
            "diff": response_payload.get("diff") or {"additions": [], "moves": [], "removals": []},
            "summary": response_payload.get("summary"),
            "before_summary": response_payload.get("before_summary"),
            "failing_checks": response_payload.get("failing_checks") or [],
            "placements": response_payload.get("placements") or [],
            "partial": bool(response_payload.get("partial")),
            "unsupported": bool(response_payload.get("unsupported")),
            "originalMessage": (session.get("pending_proposal") or {}).get("original_message") or user_message,
            "proposal_id": response_payload.get("proposal_id"),
            "layout_fingerprint": response_payload.get("layout_fingerprint"),
        }
    messages.append(asst_entry)
    session["messages"] = messages[-MAX_STORED_MESSAGES:]


def compute_layout_fingerprint(inputs: dict) -> str:
    """Compute a deterministic fingerprint of the room geometry and placed assets."""
    if not inputs:
        return "empty"
    doors = sorted(
        (
            str(d.get("wall", "")),
            round(float(d.get("position") or 0.0), 3),
            round(float(d.get("width") or 0.0), 3),
            str(d.get("type", "")),
        )
        for d in (inputs.get("doors") or [])
    )
    placements = sorted(
        (
            int(p.get("id") or 0) if str(p.get("id", "")).isdigit() else str(p.get("id", "")),
            str(p.get("name") or ""),
            round(float(p.get("x") or 0.0), 3),
            round(float(p.get("y") or 0.0), 3),
            round(float(p.get("w") or 0.0), 3),
            round(float(p.get("h") or 0.0), 3),
            int(p.get("rotation") or 0),
        )
        for p in (inputs.get("placements") or [])
    )
    payload = {
        "width": round(float(inputs.get("width") or 0.0), 3),
        "height": round(float(inputs.get("height") or 0.0), 3),
        "doors": doors,
        "placements": placements,
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def _extract_event_type_and_noun(text: str) -> tuple[str | None, str | None]:
    raw = (text or "").lower()
    event_type = None
    default_noun = None
    for pattern, etype, noun in EVENT_TYPE_PATTERNS:
        if re.search(pattern, raw, re.I):
            event_type = etype
            default_noun = noun
            break

    explicit_noun = None
    for pattern, noun in ATTENDEE_NOUN_PATTERNS:
        if re.search(pattern, raw, re.I):
            explicit_noun = noun
            break

    return event_type, explicit_noun or default_noun


def _extract_attendee_count(text: str, session: dict, assets_by_name: dict | None = None) -> int | None:
    """Extract an attendee headcount from the planner's message.

    Handles both explicit headcounts ("12 officials", "for 20 guests") and
    short contextual replies ("12.", "twelve", "about 16") when the assistant
    just asked for the attendee count or when an event type is already being planned.
    """
    raw = (text or "").strip()
    lower = raw.lower()

    # Do not mistake room dimensions ("20 by 15") for an attendee count.
    if re.search(r"\b\d+(?:\.\d+)?\s*(?:m|meters?|metres?)?\s*(?:by|x|×)\s*\d+", lower):
        return None

    # 1. Explicit number before an attendee/seat noun
    m = re.search(
        r"\b(\d{1,4})\s*(?:officials?|executives?|directors?|delegates?|guests?|"
        r"people|persons?|pax|attendees?|participants?|members?|vips?|seats?|heads?|of\s+them|of\s+us)\b",
        lower,
    )
    if m:
        n = int(m.group(1))
        if 1 <= n <= 5000:
            return n

    # Number word before an attendee/seat noun ("twelve officials")
    for word, val in NUMBER_WORDS.items():
        if re.search(
            rf"\b{re.escape(word)}\s+(?:officials?|executives?|directors?|delegates?|guests?|"
            rf"people|persons?|pax|attendees?|participants?|members?|vips?|seats?)\b",
            lower,
        ):
            return val

    # "for 12" / "seat 12" / "accommodate 12"
    m = re.search(r"\b(?:for|seat|seating|accommodate|expecting|around|about)\s+(\d{1,4})\b", lower)
    if m:
        n = int(m.group(1))
        if 1 <= n <= 5000 and not resolve_asset(lower, assets_by_name=assets_by_name):
            return n

    # 2. Contextual bare number reply when awaiting attendee_count (e.g. "12." or "twelve")
    awaiting = session.get("awaiting_question")
    has_event = bool(session.get("event_type"))
    if awaiting == "attendee_count" or (has_event and session.get("attendee_count") is None):
        # Ensure the user isn't naming a specific furniture count like "add 4 tables"
        if not resolve_asset(lower, assets_by_name=assets_by_name):
            m_bare = re.match(
                r"^\s*(?:around|about|roughly|maybe|there\s+are|we\s+have|it'?s|for)?\s*"
                r"(\d{1,4})(?:\s*(?:officials?|guests?|people|attendees?|seats?|of\s+them|of\s+us))?[!.?\s]*$",
                lower,
            )
            if m_bare:
                n = int(m_bare.group(1))
                if 1 <= n <= 5000:
                    return n
            for word, val in NUMBER_WORDS.items():
                if re.match(
                    rf"^\s*(?:around|about|roughly|maybe|there\s+are|we\s+have|it'?s|for)?\s*"
                    rf"{re.escape(word)}(?:\s*(?:officials?|guests?|people|attendees?|seats?))?[!.?\s]*$",
                    lower,
                ):
                    return val

    return None


_STRUCTURAL_NOUNS_RE = re.compile(
    r"^(?:windows?|glass\s+panels?|doors?|doorways?|entrances?|exits?|"
    r"fire\s+exits?|emergency\s+exits?|walls?|rooms?|spaces?|partitions?|"
    r"columns?|pillars?)$",
    re.I,
)

_FAMILY_KEYWORDS = (
    "table", "stage", "chair", "sofa", "booth", "desk", "buffet",
    "extinguisher", "sign", "speaker", "podium", "bar", "bench",
)


def _has_same_family_asset(canonical: str, assets_by_name: dict) -> bool:
    c_low = (canonical or "").lower()
    keys_low = [k.lower() for k in (assets_by_name or {}) if k]
    for kw in _FAMILY_KEYWORDS:
        if kw in c_low and any(kw in k for k in keys_low):
            return True
    return False


def _detect_unavailable_assets(text: str, assets_by_name: dict) -> list[str]:
    """Detect assets the user asked to place that are not present in `assets_by_name`."""
    raw = (text or "").strip()
    lower = raw.lower()
    unavailable = []

    # Strip live library asset names first (longest-first, word-bounded) so
    # an existing library asset like "Round Table (8 seater)" does not trigger
    # a false-positive miss against hardcoded ASSET_ALIASES (e.g. "8-seater").
    remaining = lower
    for name in sorted((assets_by_name or {}), key=lambda n: len(n or ""), reverse=True):
        if not name:
            continue
        pattern = live_asset_regex(name)
        if pattern and re.search(pattern, remaining):
            remaining = re.sub(pattern, " ", remaining)

    # Strip chair/seater qualifiers (e.g. "with 3 seaters", "instead of 3 seats")
    # so "seats" doesn't falsely trigger the "Folding Chair" alias.
    if re.search(_CONFIGURE, remaining) or _CHAIR_QUALIFIER.search(remaining):
        remaining = _CHAIR_QUALIFIER.sub(" ", remaining)
        remaining = re.sub(r"\b(?:chairs?|seats?|seaters?)\b", " ", remaining)

    # Strip pure removal phrases ("remove 4 tables") so deleting placed items
    # never triggers "isn't in the asset library, so I cannot place it".
    remaining = re.sub(
        r"\b(?:remove|delete|take\s+out|take\s+away|get\s+rid\s+of|drop|clear|tanggalin|alisin|burahin)\b"
        r"[^,.;]*?(?=\b(?:and|then|also|plus|at\s+the\s+same\s+time)\b|[.;,]|$)",
        " ",
        remaining,
    )

    # 1. Check if an alias matched a canonical asset name that is missing from `assets_by_name`
    for pattern, canonical in ASSET_ALIASES:
        if re.search(pattern, remaining):
            # Ignore if the exact canonical asset exists OR a same-family asset
            # exists in the live library (e.g., "Rectangular Table" for "tables",
            # "Rectagular Stage" for "large stage").
            if canonical not in (assets_by_name or {}) and not _has_same_family_asset(canonical, assets_by_name):
                unavailable.append(canonical)

    # 2. Check known non-library event items (e.g. projector, podium, dance floor)
    # when the user is asking to add/place/use them.
    for m in KNOWN_UNAVAILABLE_NOUNS.finditer(raw):
        noun = m.group(1).strip()
        if _STRUCTURAL_NOUNS_RE.match(noun):
            continue
        # Check if this noun actually resolves to something in `assets_by_name`
        resolved = clean_library_asset(noun, assets_by_name)
        if not resolved and noun.lower() not in [u.lower() for u in unavailable]:
            unavailable.append(noun)

    return [u for u in unavailable if clean_str(u) and not _STRUCTURAL_NOUNS_RE.match(u.strip())]


def _extract_seating_preference(text: str, assets_by_name: dict) -> str | None:
    """If the user mentions a seating/table style that exists in `assets_by_name`, return it."""
    lower = (text or "").lower()
    if re.search(r"\b(?:board\s*room\s+table|long\s+table|rectangular\s+table)\b", lower):
        return clean_library_asset("Rectangular Table (8-seater)", assets_by_name)
    if re.search(r"\b(?:round\s+table|banquet\s+table)\b", lower):
        return clean_library_asset("Round Table (6-seater)", assets_by_name)
    if re.search(r"\b(?:cocktail\s+table|high\s+table|highboy)\b", lower):
        return clean_library_asset("Cocktail High Table", assets_by_name)
    if re.search(r"\b(?:sofa|lounge|couch)\b", lower):
        return clean_library_asset("VIP Lounge Sofa", assets_by_name)
    if re.search(r"\b(?:folding\s+chairs?|chairs?\s+only|theater\s+seating|theatre\s+seating)\b", lower):
        return clean_library_asset("Folding Chair", assets_by_name)
    return None


def interpret_and_validate_turn(
    message: str,
    session: dict,
    assets_by_name: dict,
    llm_payload: dict | None = None,
) -> dict:
    """Combine deterministic extraction with validated Gemini turn output.

    Backend rules always validate and sanitize every field so Gemini can never
    invent a count, turn a null into 'None', or reference a non-existent asset.
    """
    raw = (message or "").strip()
    lower = raw.lower()

    det_event_type, det_noun = _extract_event_type_and_noun(raw)
    det_count = _extract_attendee_count(raw, session, assets_by_name=assets_by_name)
    det_seating = _extract_seating_preference(raw, assets_by_name)
    det_unavailable = _detect_unavailable_assets(raw, assets_by_name)

    # Validate optional Gemini structured interpretation
    llm_kind = None
    llm_event_type = None
    llm_noun = None
    llm_count = None
    llm_seating = None
    llm_unavailable = []
    used_gemini = False

    if isinstance(llm_payload, dict):
        candidate_kind = clean_str(llm_payload.get("turn_kind"))
        if candidate_kind and candidate_kind.lower() in ALLOWED_TURN_KINDS:
            llm_kind = candidate_kind.lower()
            used_gemini = True
        facts = llm_payload.get("facts")
        if isinstance(facts, dict):
            ev = clean_str(facts.get("event_type"))
            if ev and len(ev) <= 60 and not resolve_asset(ev, assets_by_name=assets_by_name):
                llm_event_type = ev.lower()
                used_gemini = True
            noun = clean_str(facts.get("attendee_noun"))
            if noun and len(noun) <= 40:
                llm_noun = noun.lower()
            # Only accept an LLM attendee count if the message actually contains digits or number words
            raw_has_number = bool(
                re.search(r"\b\d{1,4}\b", lower)
                or any(re.search(rf"\b{re.escape(w)}\b", lower) for w in NUMBER_WORDS)
            )
            if raw_has_number and facts.get("attendee_count") is not None:
                try:
                    c_val = int(facts["attendee_count"])
                    if 1 <= c_val <= 5000:
                        llm_count = c_val
                        used_gemini = True
                except (TypeError, ValueError):
                    pass
            sp = clean_library_asset(facts.get("seating_preference"), assets_by_name)
            if sp:
                llm_seating = sp
                used_gemini = True
            unavail_raw = facts.get("unavailable_assets")
            if isinstance(unavail_raw, list):
                for item in unavail_raw[:3]:
                    cleaned_u = clean_str(item)
                    if (
                        cleaned_u
                        and not _STRUCTURAL_NOUNS_RE.match(cleaned_u.strip())
                        and not clean_library_asset(cleaned_u, assets_by_name)
                        and not _has_same_family_asset(cleaned_u, assets_by_name)
                    ):
                        llm_unavailable.append(cleaned_u)

    event_type = det_event_type or llm_event_type
    attendee_noun = det_noun or llm_noun
    attendee_count = det_count if det_count is not None else llm_count
    seating_pref = det_seating or llm_seating
    unavailable = det_unavailable or llm_unavailable

    # Classify turn kind deterministically first so core conversational guarantees never drift
    has_pending = bool(session.get("pending_proposal"))
    if has_pending and APPROVE_RE.match(raw):
        turn_kind = "approve_proposal"
    elif has_pending and REJECT_RE.match(raw):
        turn_kind = "reject_proposal"
    elif GREETING_RE.match(raw):
        turn_kind = "greeting"
    elif BROAD_REQUEST_RE.match(raw) and not event_type and attendee_count is None:
        turn_kind = "broad_request"
    elif unavailable and not event_type and attendee_count is None:
        turn_kind = "unavailable_asset"
    elif event_type or (
        attendee_count is not None
        and (
            session.get("awaiting_question") in ("attendee_count", "event_type")
            or session.get("event_type")
        )
        and not resolve_asset(lower, assets_by_name=assets_by_name)
    ):
        turn_kind = "provide_details"
    elif (
        re.search(_FIX_VIOLATIONS, lower)
        or re.search(_REARRANGE, lower)
        or re.search(_ROTATE, lower)
        or re.search(_CONFIGURE, lower)
        or re.search(_RENAME, lower)
        or re.search(_DUPLICATE, lower)
        or re.search(_REPLACE, lower)
        or re.search(_RESIZE, lower)
    ):
        turn_kind = "direct_command"
    elif llm_kind in ("greeting", "broad_request", "provide_details", "approve_proposal", "reject_proposal"):
        turn_kind = llm_kind
    else:
        turn_kind = "direct_command"

    return {
        "turn_kind": turn_kind,
        "event_type": event_type,
        "attendee_noun": attendee_noun,
        "attendee_count": attendee_count,
        "seating_preference": seating_pref,
        "unavailable_assets": unavailable,
        "used_gemini": used_gemini,
    }


def select_event_proposal_commands(session: dict, assets_by_name: dict) -> tuple[list[dict], str]:
    """Build validated solver commands for the planned event using ONLY existing library assets.

    Returns `(commands, furniture_description)`. If no suitable assets exist in
    `assets_by_name`, returns `([], reason)`.
    """
    if not assets_by_name:
        return [], "No assets are currently available in the asset library."

    event_type = (session.get("event_type") or "event").lower()
    attendee_count = int(session.get("attendee_count") or 12)
    preferred = clean_library_asset(session.get("seating_preference"), assets_by_name)

    def pick_first(candidates: list[str], keyword_fallbacks: tuple[str, ...] = ()) -> str | None:
        for name in candidates:
            if name in assets_by_name:
                return name
        for kw in keyword_fallbacks:
            for name in assets_by_name:
                if name and kw in name.lower():
                    return name
        return None

    commands = []
    if preferred:
        seating_asset = preferred
    elif "board" in event_type or "meeting" in event_type or "workshop" in event_type:
        seating_asset = pick_first(
            ["Rectangular Table (8-seater)", "Round Table (6-seater)", "Folding Chair"],
            ("rectangular", "round table", "table", "chair"),
        )
    elif "cocktail" in event_type:
        seating_asset = pick_first(
            ["Cocktail High Table", "Round Table (6-seater)", "Rectangular Table (8-seater)"],
            ("cocktail", "high table", "round table", "table"),
        )
    elif "banquet" in event_type or "gala" in event_type or "dinner" in event_type:
        seating_asset = pick_first(
            ["Round Table (6-seater)", "Rectangular Table (8-seater)", "Folding Chair"],
            ("round table", "banquet", "rectangular", "table", "chair"),
        )
    elif "exhibition" in event_type or "expo" in event_type:
        booth_asset = pick_first(["Exhibition Booth (3x3m)"], ("booth", "exhibit"))
        if booth_asset:
            booth_count = max(1, min(max(2, attendee_count // 10), MAX_PER_TURN))
            commands.append({
                "action": "add",
                "asset": booth_asset,
                "count": booth_count,
                "count_requested": booth_count,
                "guests": None,
                "location": {"kind": "anywhere"},
                "width": None,
                "height": None,
                "doors": [],
                "windows": [],
                "question": "",
            })
            reg_asset = pick_first(["Registration Desk"], ("registration", "reception"))
            if reg_asset:
                commands.append({
                    "action": "add",
                    "asset": reg_asset,
                    "count": 1,
                    "count_requested": 1,
                    "guests": None,
                    "location": {"kind": "anywhere"},
                    "width": None,
                    "height": None,
                    "doors": [],
                    "windows": [],
                    "question": "",
                })
            return commands, "exhibition furniture"
        seating_asset = pick_first(
            ["Rectangular Table (8-seater)", "Round Table (6-seater)", "Folding Chair"],
            ("rectangular", "round table", "table", "chair"),
        )
    else:
        # Conference / seminar / general event
        seating_asset = pick_first(
            ["Round Table (6-seater)", "Rectangular Table (8-seater)", "Folding Chair"],
            ("round table", "rectangular", "table", "chair"),
        )

    if not seating_asset:
        # Fall back to any available asset in the library if no standard seating asset exists
        any_available = [k for k in assets_by_name if clean_str(k)]
        if not any_available:
            return [], "The asset library is currently empty."
        return [], (
            f"The asset library does not have standard seating furniture yet. "
            f"Available library items include {', '.join(any_available[:5])}."
        )

    seats_per_unit = seats_for_asset(seating_asset) or 6
    needed_units = max(1, math.ceil(attendee_count / max(1, seats_per_unit)))
    unit_count = min(needed_units, MAX_PER_TURN)

    commands.append({
        "action": "add",
        "asset": seating_asset,
        "count": unit_count,
        "count_requested": needed_units,
        "guests": None,
        "location": {"kind": "anywhere"},
        "width": None,
        "height": None,
        "doors": [],
        "windows": [],
        "question": "",
    })

    # For larger conferences/seminars/banquets, include a stage if available and not yet placed
    if ("conference" in event_type or "seminar" in event_type) and attendee_count >= 20:
        if "Stage Platform (Small)" in assets_by_name:
            commands.append({
                "action": "add",
                "asset": "Stage Platform (Small)",
                "count": 1,
                "count_requested": 1,
                "guests": None,
                "location": {"kind": "anywhere"},
                "width": None,
                "height": None,
                "doors": [],
                "windows": [],
                "question": "",
            })

    if "board" in event_type or "meeting" in event_type:
        desc = "available meeting furniture"
    elif "banquet" in event_type or "dinner" in event_type:
        desc = "available banquet furniture"
    else:
        desc = f"available {event_type} furniture"

    return commands, desc


def format_unavailable_asset_reply(unavailable_names: list[str], assets_by_name: dict) -> str:
    """Build a helpful plain-language reply when an unknown/unavailable asset is requested."""
    cleaned_unavail = [clean_str(u) for u in (unavailable_names or [])]
    cleaned_unavail = [u for u in cleaned_unavail if u]
    available = [k for k in (assets_by_name or {}) if clean_str(k)]
    alt_clause = (
        f" Available options in the asset library include {', '.join(available[:5])}."
        if available
        else " An administrator can add new items under Manage Assets."
    )
    if not cleaned_unavail:
        return (
            "I couldn’t find that item in the asset library."
            + alt_clause
            + " Which of those would you like to use?"
        )
    quoted = ", ".join(f"“{u}”" for u in cleaned_unavail)
    verb = "aren’t" if len(cleaned_unavail) > 1 else "isn’t"
    return (
        f"{quoted} {verb} in the asset library, so I cannot place "
        f"{'them' if len(cleaned_unavail) > 1 else 'it'}."
        f"{alt_clause} Would you like me to use one of those instead?"
    )
