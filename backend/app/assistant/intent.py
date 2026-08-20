"""Layout Assistant — a planner's sentence turned into a layout command.

The assistant is a chat surface over the heuristic constraint solver, not a
layout generator of its own. This module does exactly one job: turn

    "add four tables near the stage"

into a structured command

    {"action": "add", "asset": "Round Table (6-seater)", "count": 4,
     "location": {"kind": "near", "target": "Stage Platform (Small)"}}

*Where* those tables actually land is decided in app/assistant/executor.py
against the same RA 9514 predicates the rule engine measures — never here, and
never by a language model.

TWO WAYS TO UNDERSTAND A SENTENCE
---------------------------------
`parse_command` is a deterministic pattern parser over the vocabulary below.
It is the floor the feature stands on: no API key, no network, no cost, and the
same sentence always produces the same command.

`app/assistant/llm.parse_intent` asks Gemini for the same structure when a key
is configured, which covers phrasing the patterns miss ("we've got 120 guests
coming, sort the seating out"). Its answer is validated by `coerce` below and
discarded for the pattern parser's if it names an asset, action or position the
grammar does not already allow. A model cannot widen what the assistant can do
— only how many ways a planner can ask for it.

WHY THE MODEL NEVER PICKS COORDINATES
-------------------------------------
KB `08-chapter1-definition-of-terms.md` scopes v1's compliance path as a
deterministic rule engine, and the validation board's "Balanced Integration"
finding was that planners want reviewable suggestions. A model that emitted x/y
would be positioning furniture in a fire-safety plan by guesswork, and nothing
downstream could tell a legal position from a plausible-looking one. So: the
model classifies, the solver places, the rule engine scores.
"""

import re

# ---------------------------------------------------------------- vocabulary

# Seats per asset, used to turn "add tables" with no number into a count the
# headcount justifies. Cocktail tables are standing positions, not covers.
SEATS = {
    "Round Table (6-seater)": 6,
    "Rectangular Table (8-seater)": 8,
    "Cocktail High Table": 4,
    "Folding Chair": 1,
}

SEATING = tuple(SEATS)

# Ordered longest-intent-first: "high table" must resolve before "table", and
# "exit sign" before the generic signage catch. First match wins.
ASSET_ALIASES = (
    (r"fire\s*ext|extinguisher", "Fire Extinguisher Station"),
    (r"exit\s*sign|emergency\s*sign|egress\s*sign", "Emergency Exit Sign"),
    (r"direction|wayfind|way\s*sign|signage|signs?\b", "Directional Signage"),
    (r"registration|reception|check[\s-]?in|welcome\s*desk", "Registration Desk"),
    (r"buffet|catering|refreshment|food", "Buffet Station"),
    (r"booth|exhibit|stall|kiosk", "Exhibition Booth (3x3m)"),
    (r"sofa|lounge|vip", "VIP Lounge Sofa"),
    (r"cocktail|high\s*table|standing\s*table|bar\s*table", "Cocktail High Table"),
    (r"rectangular|rectangle|long\s*table|trestle|banquet\s*long|8[\s-]?seater",
     "Rectangular Table (8-seater)"),
    (r"(?:large|big|main|huge)\s*(?:stage|platform)", "Stage Platform (Large)"),
    (r"stage|riser|podium|platform", "Stage Platform (Small)"),
    (r"chairs?\b|seats?\b", "Folding Chair"),
    (r"tables?\b|seating\b|rounds?\b", "Round Table (6-seater)"),
)

ASSET_NAMES = tuple(dict.fromkeys(name for _, name in ASSET_ALIASES))

ACTIONS = ("add", "remove", "move", "clear", "rearrange", "ask", "unknown")

WALLS = ("top", "bottom", "left", "right")
COMPASS = {"north": "top", "south": "bottom", "east": "right", "west": "left"}
REGIONS = ("front", "back", "centre", "left", "right")
DOORS = ("entrance", "exit")
LOCATION_KINDS = ("point", "near", "door", "wall", "region", "anywhere")

# Doorways are places too — a registration desk belongs by the entrance and an
# extinguisher by an exit, and neither is "near an asset".
DOOR_ALIASES = (
    (r"\bentrance|\bmain door|\bfront door|\bdoorway|\bpultahan", "entrance"),
    (r"\bexits?\b|\bfire exit|\begress|\blabasan", "exit"),
    (r"\bdoors?\b", "entrance"),
)

NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
    "fifteen": 15, "twenty": 20, "a couple of": 2, "a few": 3, "a pair of": 2,
}

# One turn may not add more than this. A planner who types "add tables" in a
# 600 sqm hall should get a sensible block they can look at, not 200 rows they
# have to undo.
MAX_PER_TURN = 24

_REARRANGE = r"re-?arrange|re-?generate|auto[\s-]?arrange|redo the layout|start over|from scratch|re-?do it|optimi[sz]e the layout|re-?solve|re-?plan"
_CLEAR = r"clear (?:the )?(?:canvas|room|floor|layout|plan|everything|all)|remove everything|delete everything|empty the room|wipe the"
_REMOVE = r"\b(?:remove|delete|take out|take away|get rid of|drop|clear)\b"
_MOVE = r"\b(?:move|relocate|shift|reposition|re-?place|slide|push)\b"
_ADD = r"\b(?:add|place|put|insert|set up|include|need|want|give me|more|another|fill|" \
       r"seat|sit|accommodate)\b"
_QUESTION = r"^(?:how|what|why|where|when|which|who|is|are|can|could|does|do|should|will|would|am|any)\b"


def _clean(text):
    return re.sub(r"\s+", " ", (text or "").strip().lower())


# Where the subject of a sentence ends and the place begins. "Add four tables
# near the stage" is about tables, not about a stage — without this split the
# asset lookup reads whichever noun the alias table happens to reach first.
_LOCATION_LEAD = re.compile(
    r"\b(?:near|nearest|beside|next\s+to|by|around|close\s+to|in\s+front\s+of|behind|"
    r"opposite|against|along|at|in|on|onto|to|towards?)\s+the\b|\b(?:here|there)\b")


# A leading imperative is a verb, not a noun. Without stripping it, "seat the
# remaining 90 guests" reads as a request for folding chairs, because "seat" is
# also the word for one.
_VERB_LEAD = re.compile(
    r"^(?:please\s+)?(?:can you\s+|could you\s+|i(?:'d like to| want to| need to)\s+|"
    r"let'?s\s+|we need to\s+)?"
    r"(?:add|place|put|insert|set\s+up|include|seat|sit|accommodate|fill|fit|"
    r"remove|delete|take\s+out|move|relocate|shift|clear)\b\s*")


def _subject(text):
    """The sentence with its verb and its location clause removed."""
    m = _LOCATION_LEAD.search(text)
    head = text[:m.start()] if m else text
    return _VERB_LEAD.sub("", head.strip()).strip()


def resolve_asset(text):
    """Library asset name a phrase refers to, or None."""
    for pattern, name in ASSET_ALIASES:
        if re.search(pattern, text):
            return name
    return None


def _count(text):
    """An explicit quantity in the sentence, or None for "unspecified".

    Returned as asked for, not as capped: a planner who types 40 should be told
    the cap applied, not quietly handed 24 and left to count them.
    """
    m = re.search(r"\b(\d{1,3})\b", text)
    if m:
        return max(1, int(m.group(1)))
    for word, n in NUMBER_WORDS.items():
        if re.search(rf"\b{re.escape(word)}\b", text):
            return n
    if re.search(r"\b(?:a|an|another|one more)\s+\w+", text):
        return 1
    return None


def _guests(text):
    """A headcount the sentence states, e.g. "rearrange for 150 guests"."""
    m = re.search(r"\b(\d{2,4})\s*(?:guests?|people|persons?|pax|attendees|heads?|tao)\b", text)
    if not m:
        m = re.search(r"\bfor\s+(\d{2,4})\b", text)
    if m:
        n = int(m.group(1))
        return n if 1 <= n <= 5000 else None
    return None


def parse_location(text, focus=None):
    """Where the planner pointed, in the grammar's terms.

    A bare "here" with nothing selected on the plan yields a point with no
    coordinates — the executor turns that into a request to click the plan
    rather than quietly dropping the asset somewhere arbitrary.
    """
    if re.search(r"\b(?:here|there|this (?:spot|point|area|position)|that spot)\b", text):
        return {"kind": "point", "point": list(focus) if focus else None}

    m = re.search(r"\b(?:near|nearest|beside|next to|by|around|close to|in front of|"
                  r"behind|opposite|against)\s+(?:the\s+)?([a-z0-9 ()\-]{2,32})", text)
    if m:
        phrase = m.group(1)
        # A doorway beats an asset here: "by the exit" is a door, even though
        # "exit sign" is a library asset.
        for pattern, door in DOOR_ALIASES:
            if re.search(pattern, phrase):
                return {"kind": "door", "door": door}
        target = resolve_asset(phrase)
        if target:
            return {"kind": "near", "target": target}

    m = re.search(r"\b(north|south|east|west|top|bottom|left|right|back|rear|front)\s+"
                  r"(?:side |end )?wall\b", text)
    if m:
        word = m.group(1)
        if word in ("front", "back", "rear"):
            return {"kind": "region", "region": "front" if word == "front" else "back"}
        return {"kind": "wall", "wall": COMPASS.get(word, word)}

    m = re.search(r"\b(?:at|in|on|to|towards?|near)\s+the\s+"
                  r"(front|back|rear|centre|center|middle|left|right)\b", text)
    if m:
        word = m.group(1)
        region = {"rear": "back", "center": "centre", "middle": "centre"}.get(word, word)
        return {"kind": "region", "region": region}

    return {"kind": "anywhere"}


def parse_command(text, focus=None, previous=None):
    """Deterministic parse. Always returns a command in the grammar.

    `focus` is the point the planner clicked on the plan, if any. `previous` is
    the command from the last turn, which supplies the asset for follow-ups
    like "add four more" — the assistant holds no server-side session, so the
    client hands its own last command back.
    """
    raw = _clean(text)
    if not raw:
        return {"action": "unknown", "asset": None, "count": None, "guests": None,
                "location": {"kind": "anywhere"}, "question": ""}

    # Subject and place are read separately: "add 4 tables near the stage" adds
    # tables, and "booth 3" in a place clause is not a quantity of three.
    subject = _subject(raw)
    asset = resolve_asset(subject)
    guests = _guests(raw)
    # A stated headcount is not a quantity of furniture: "seat 150 guests" asks
    # for as many tables as that needs, not for 150 tables.
    requested = None if guests else _count(subject)
    count = min(requested, MAX_PER_TURN) if requested else None
    location = parse_location(raw, focus)

    if re.search(_REARRANGE, raw):
        action = "rearrange"
    elif re.search(_CLEAR, raw) and not asset:
        action = "clear"
    elif re.search(_REMOVE, raw):
        action = "remove"
    elif re.search(_MOVE, raw):
        action = "move"
    elif re.search(_ADD, raw):
        action = "add"
    elif re.search(_QUESTION, raw) or raw.endswith("?"):
        action = "ask"
    elif asset and location["kind"] != "anywhere":
        # "tables here" — a bare noun and a place is an instruction, not a
        # question. Anything vaguer stays unknown rather than guessing.
        action = "add"
    else:
        action = "unknown"

    # "Seat the remaining 90 guests" names a headcount, not a piece of
    # furniture. Banquet rounds are the seating unit the solver plans in
    # (app/canvas/solver.py SEATS_PER_TABLE), so that is what a bare headcount
    # asks for.
    if action == "add" and not asset and guests:
        asset = "Round Table (6-seater)"

    # A follow-up ("four more", "one on the left wall") inherits the subject of
    # the previous command; without this every turn has to name the asset again.
    if action in ("add", "remove", "move") and not asset and previous:
        asset = previous.get("asset")
        # ...and the place, so "add two more" means two more where the last
        # ones went. A clicked point is deliberately excluded: it belongs to
        # the turn that used it, and reusing a stale one would put assets
        # somewhere the planner is no longer pointing.
        if location["kind"] == "anywhere":
            carried = previous.get("location") or {}
            if carried.get("kind") in ("near", "door", "wall", "region"):
                location = carried

    return {
        "action": action,
        "asset": asset,
        "count": count,
        "count_requested": requested,
        "guests": guests,
        "location": location,
        "question": text if action == "ask" else "",
    }


def coerce(candidate, fallback):
    """Validate a model-proposed command against the grammar.

    Anything outside the vocabulary — an unknown action, an asset that is not
    in the library, a location kind that does not exist — falls back to the
    pattern parser's reading rather than being repaired into something the
    planner did not ask for.
    """
    if not isinstance(candidate, dict):
        return fallback

    action = str(candidate.get("action", "")).lower().strip()
    if action not in ACTIONS or action == "unknown":
        return fallback

    asset = candidate.get("asset")
    asset = asset if asset in ASSET_NAMES else None
    if action in ("add", "remove", "move") and not asset:
        asset = fallback.get("asset")
        if not asset:
            return fallback

    count = candidate.get("count")
    try:
        requested = max(1, int(count)) if count is not None else None
    except (TypeError, ValueError):
        requested = fallback.get("count_requested")
    count = min(requested, MAX_PER_TURN) if requested else None

    guests = candidate.get("guests")
    try:
        guests = int(guests) if guests is not None and 1 <= int(guests) <= 5000 else None
    except (TypeError, ValueError):
        guests = fallback.get("guests")

    loc = candidate.get("location")
    location = {"kind": "anywhere"}
    if isinstance(loc, dict):
        kind = str(loc.get("kind", "")).lower()
        if kind == "point":
            # The model may say "the planner meant the spot they clicked"; it
            # may not invent the spot. Coordinates come from the click alone.
            location = dict(fallback["location"]) if fallback["location"]["kind"] == "point" \
                else {"kind": "point", "point": None}
        elif kind == "near" and loc.get("target") in ASSET_NAMES:
            location = {"kind": "near", "target": loc["target"]}
        elif kind == "door" and loc.get("door") in DOORS:
            location = {"kind": "door", "door": loc["door"]}
        elif kind == "wall" and loc.get("wall") in WALLS:
            location = {"kind": "wall", "wall": loc["wall"]}
        elif kind == "region" and loc.get("region") in REGIONS:
            location = {"kind": "region", "region": loc["region"]}

    return {
        "action": action,
        "asset": asset,
        "count": count,
        "count_requested": requested,
        "guests": guests,
        "location": location,
        "question": str(candidate.get("question") or "")[:400],
    }
