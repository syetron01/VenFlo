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

THE ONE SCOPED EXCEPTION: `set_room`
------------------------------------
A planner describing a venue they have actually stood in ("it is a 20 by 15
metre hall, entrance on the south wall") is stating a measurement, not asking
for one to be invented — and until that measurement exists there is no room for
the solver to place anything in. `set_room` is therefore the single action that
carries geometry, and it carries it only at ROOM level: width, height and the
openings in the walls. It is deliberately narrow:

  * asset positions are still never model-authored — `set_room` emits no x/y
    for anything placed inside the room;
  * every number on this path is bounded by `coerce` below against the same
    limits the Layout Editor enforces client-side, and a payload that breaks
    one is discarded whole rather than repaired;
  * `executor._plan_set_room` refuses to reshape a room that already has
    furniture in it, so this cannot silently move a checked layout.

The invariant "the model never emits coordinates or dimensions" therefore reads,
precisely: the model never emits a *position for an asset*, and never a
dimension the planner did not state.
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

DYNAMIC_ASSET_SPECS = {
    "dynamic-round-table": {"kind": "round", "default_chairs": 0, "max_chairs": 16, "supports_head_chairs": False},
    "dynamic-rectangular-table": {"kind": "rect", "default_chairs": 0, "max_chairs": 20, "supports_head_chairs": True},
    "dynamic-square-table": {"kind": "square", "default_chairs": 0, "max_chairs": 8, "supports_head_chairs": False},
    "dynamic-oval-table": {"kind": "oval", "default_chairs": 0, "max_chairs": 16, "supports_head_chairs": False},
}


def dynamic_spec_for_asset(name=None, category=None, artwork_key=None):
    """Return dynamic asset spec dict if this asset is a configurable Dynamic Asset, else None."""
    key = (artwork_key or "").strip().lower()
    if key in DYNAMIC_ASSET_SPECS:
        return DYNAMIC_ASSET_SPECS[key]
    low = (name or "").strip().lower()
    if category == "Dynamic Assets" or "dynamic" in low:
        if "rectangular" in low or "rect" in low:
            return DYNAMIC_ASSET_SPECS["dynamic-rectangular-table"]
        if "square" in low:
            return DYNAMIC_ASSET_SPECS["dynamic-square-table"]
        if "oval" in low:
            return DYNAMIC_ASSET_SPECS["dynamic-oval-table"]
        if "round" in low or "table" in low:
            return DYNAMIC_ASSET_SPECS["dynamic-round-table"]
    return None


def normalize_dynamic_config(config, name=None, category=None, artwork_key=None):
    """Normalize a dynamic placement config dict (`chairs`, `headChairs`) within spec bounds."""
    spec = dynamic_spec_for_asset(name=name, category=category, artwork_key=artwork_key)
    if not spec:
        return None
    raw = config if isinstance(config, dict) else {}
    try:
        chairs = int(raw.get("chairs", spec["default_chairs"]))
    except (TypeError, ValueError):
        chairs = spec["default_chairs"]
    chairs = max(0, min(spec["max_chairs"], chairs))
    head_chairs = bool(raw.get("headChairs") or raw.get("head_chairs")) if spec["supports_head_chairs"] else False
    return {"chairs": chairs, "headChairs": head_chairs}


def seats_for_asset(name):
    """Seat capacity for a library asset, inferring from '<N>-seater' for custom items."""
    if not name:
        return 0
    if name in SEATS:
        return SEATS[name]
    m = re.search(r"\b(\d{1,2})[\s-]?seater\b", str(name), re.I)
    if m:
        return max(1, int(m.group(1)))
    low = str(name).lower()
    if "chair" in low or "stool" in low:
        return 1
    if "sofa" in low or "couch" in low:
        return 3
    if "cocktail" in low and "table" in low:
        return 4
    return 0


def seats_for_placement(placement):
    """Seat capacity for a placed asset, honoring dynamic `config.chairs` when present."""
    if not isinstance(placement, dict):
        return 0
    cfg = placement.get("config")
    if isinstance(cfg, dict) and cfg.get("chairs") is not None:
        try:
            return max(0, int(cfg["chairs"]))
        except (TypeError, ValueError):
            pass
    return seats_for_asset(placement.get("name", ""))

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

ACTIONS = (
    "add", "remove", "move", "rotate", "resize", "rename", "duplicate", "replace",
    "configure", "clear", "rearrange", "generate", "set_room", "edit_room",
    "fix_violations", "ask", "unknown",
)

WALLS = ("top", "bottom", "left", "right")
COMPASS = {"north": "top", "south": "bottom", "east": "right", "west": "left"}
REGIONS = ("front", "back", "centre", "left", "right")
CORNERS = ("top-left", "top-right", "bottom-left", "bottom-right")
SIDES = ("above", "below", "left", "right")
DOORS = ("entrance", "exit")
LOCATION_KINDS = ("point", "near", "door", "wall", "region", "corner", "anywhere")
ISSUES = ("blocking_exit", "blocking_entrance", "blocking_door", "violation", "outside")

# Door types the Layout Editor offers (Main Entrance / Emergency Exit /
# Standard Door). Only the first two are egress in the rule engine's eyes.
DOOR_TYPES = ("entrance", "exit", "standard")

# Room-definition bounds, mirrored from the venue-size inputs in
# venflo-web/src/features/canvas/LayoutEditor.jsx so the same sentence typed in
# chat cannot produce a room the editor would refuse to accept. Until now these
# were enforced client-side only; a `set_room` turn is the first write path that
# checks them on the server.
ROOM_MIN_M = 5.0     # LayoutEditor.jsx:149 — Math.max(5, …)
ROOM_MAX_M = 60.0    # LayoutEditor.jsx:149 — Math.min(60, …)
WALL_MARGIN = 0.5    # LayoutEditor.jsx:125 — clampToWall's margin
DOOR_WIDTH_MIN, DOOR_WIDTH_MAX = 0.6, 3.0
WINDOW_WIDTH_MIN, WINDOW_WIDTH_MAX = 0.3, 6.0

# Leaf widths matching the editor's default blueprint: a 1.2 m main entrance and
# a 0.91 m emergency exit (the RA 9514 minimum single-leaf egress width).
DEFAULT_DOOR_WIDTH = {"entrance": 1.2, "exit": 0.91, "standard": 0.91}

# At most this many openings may be described in one sentence. A planner listing
# more than that is describing a facade, not a function room.
MAX_DOORS = 8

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

_REARRANGE = (
    r"re-?arrange|re-?generate|auto[\s-]?arrange|redo the layout|start over|from scratch|"
    r"re-?do it|optimi[sz]e the layout|re-?solve|re-?plan|"
    r"(?:not\s+(?:properly\s+|correctly\s+)?placed?|improperly\s+placed?|badly\s+placed?|out\s+of\s+place)|"
    r"(?:fix|organi[sz]e|tidy|sort\s+out|re-?layout|arrange|ayusin)\s+(?:the\s+|ang\s+)?(?:mga\s+)?(?:current\s+|existing\s+)?"
    r"(?:assets?|furniture|items?|layout|floor\s*plan|room|mesa|upuan)|"
    r"place\s+(?:them|these|those|the\s+current\s+assets?|everything)\s+"
    r"(?:properly|correctly|better|nicely|for\s+(?:my|the)\s+event)"
)
_CLEAR = r"clear (?:the )?(?:canvas|room|floor|layout|plan|everything|all)|remove everything|delete everything|empty the room|wipe the"
_FIX_VIOLATIONS = (
    r"\b(?:fix|resolve|auto[\s-]?resolve|auto[\s-]?fix|repair|solve)\s+"
    r"(?:all\s+|the\s+|my\s+)?(?:fire\s+code\s+|compliance\s+|ra\s*9514\s+)?"
    r"(?:violations?|issues?|problems?|warnings?|errors?|failures?|non-?compliance)\b"
    r"|\bmake\s+(?:the\s+|this\s+|my\s+)?(?:layout|room|plan|venue)\s+(?:fully\s+)?compliant\b"
    r"|\bayusin\s+(?:ang\s+)?(?:mga\s+)?(?:violation|problema|issue)\b"
)
_ROTATE = r"\b(?:rotate|turn|spin|flip|orient|angle|ikot|paikutin)\b"
_RESIZE = (
    r"\b(?:resize|scale)\b"
    r"|\b(?:make|change|set)\s+(?:the\s+)?(?:selected\s+)?(?:[a-z0-9\s-]{1,30}?)\s+"
    r"(?:wider|narrower|bigger|smaller|larger|longer|shorter|size\s+to)\b"
)
_RENAME = r"\b(?:rename|relabel|label)\b"
_DUPLICATE = r"\b(?:duplicate|clone|copy)\b"
_CONFIGURE = (
    r"\b(?:set|change|update|configure|adjust|make)\b.*\b(?:chairs?|seaters?|seats?|head\s*chairs?)\b"
    r"|\b(?:chairs?|seaters?|seats?|head\s*chairs?)\b.*\b(?:make\s+(?:it|that)|change\s+(?:it|that)|set\s+(?:it|that)|to\s+\d+)\b"
    r"|\b(?:add|include|put|enable|remove|disable)\s+(?:\d+\s+)?(?:head\s*chairs?|chairs?)\s+(?:on|to|for|in)\b"
)
_REPLACE = r"\b(?:replace|swap|switch|convert)\b.*\b(?:with|to|for|into)\b"
_REMOVE = r"\b(?:remove|delete|take out|take away|get rid of|drop|clear|tanggalin|alisin|burahin)\b"
_MOVE = r"\b(?:move|relocate|shift|reposition|re-?place|slide|push|nudge|align|ilipat|lipat)\b"
_ADD = r"\b(?:add|place|put|insert|set up|include|need|want|give me|more|another|fill|" \
       r"seat|sit|accommodate|magdagdag|dagdag|lagay|ilagay)\b"
_QUESTION = r"^(?:how|what|why|where|when|which|who|is|are|can|could|does|do|should|will|would|am|any|ano|bakit|paano|saan|ilan)\b"

_SETUP = re.compile(
    r"\b(?:set|fill)\b(?:\s+up)?\s+"
    r"(?:it|this|these|things|everything|the\s+room|the\s+hall|the\s+ballroom|"
    r"the\s+venue|the\s+space|the\s+floor|our\s+room|my\s+room)\b(?:\s+up)?"
    r"|\b(?:furnish|prepare)\b[^.;]{0,30}\b(?:room|hall|ballroom|venue|space|floor)\b"
    r"|\b(?:set|prepare|plan)\b[^.;]{0,20}\bfor\s+(?:a|an|the)\s+"
    r"(?:gathering|event|function|party|reception|conference|convention|"
    r"expo|exhibition|trade\s*show|seminar|assembly)\b"
)

# ------------------------------------------------------------ room definition

# "20 by 15", "20x15m", "20 × 15 metres". Two numbers joined by a dimension
# separator — deliberately not enough on its own to mean a room, see
# `_room_size`.
_DIMENSIONS = re.compile(
    r"\b(\d{1,4}(?:\.\d+)?)\s*(m\b|meters?\b|metres?\b)?\s*(?:by|x|×|\*)\s*"
    r"(\d{1,4}(?:\.\d+)?)\s*(m\b|meters?\b|metres?\b)?")

# The nouns that make a pair of numbers a *venue* rather than a quantity —
# either by naming the place, or by naming the measurement itself ("change the
# dimensions to 29 x 33", which states no unit and no room noun).
_ROOM_WORD = re.compile(
    r"\b(?:room|hall|ballroom|venue|space|floor|area|function\s+room|"
    r"conference\s+room|exhibit(?:ion)?\s+hall|"
    r"dimensions?|measurements?|size|footprint)\b")

# Phrasings that announce a room description even before the numbers arrive
# ("it's a rectangular hall", "the venue is…"). These reach `set_room` with no
# size, which is answered by asking for one rather than by guessing.
_SET_ROOM_PHRASE = re.compile(
    r"\b(?:rectangular|rectangle|square|plain|simple|single)\s+"
    r"(?:room|hall|ballroom|venue|space|function\s+room)\b"
    r"|\b(?:the|my|our)\s+(?:room|hall|ballroom|venue|space)\s+(?:is|measures|has)\b"
    r"|\bresize\s+the\s+(?:room|hall|venue|space)\b")

# "entrance on the south wall", "two doors along the left wall", "the exit is
# located on the top side". The short filler run lets a verb or two sit between
# the opening and the wall it is on.
_DOOR_CLAUSE = re.compile(
    r"(?:(\d{1,2}|one|two|three|four|five|six)\s+)?"
    r"\b(entrances?|main\s+doors?|front\s+doors?|fire\s+exits?|emergency\s+exits?|"
    r"exit\s+doors?|exits?|doorways?|doors?)\b"
    r"(?:\s+\w+){0,3}?\s+(?:on|at|along|in|to|by)\s+(?:the\s+)?"
    # "wall" is optional: planners write "the exit is in the south" at least as
    # often as "on the south wall", and requiring the noun silently dropped the
    # door. A door word still has to come first, so "add tables in the south"
    # is not mistaken for one.
    r"(north|south|east|west|top|bottom|left|right)\b(?:\s*(?:side|end)?\s*wall)?\b")

# The same, for windows.
_WINDOW_CLAUSE = re.compile(
    r"(?:(\d{1,2}|one|two|three|four|five|six)\s+)?"
    r"\b(?:windows?|glass\s+panels?)\b"
    r"(?:\s+\w+){0,3}?\s+(?:on|at|along|in|to|by)\s+(?:the\s+)?"
    r"(north|south|east|west|top|bottom|left|right)\b\s*(?:side\s+|end\s+)?(?:wall|side)\b")

# A sentence whose subject is an opening rather than a piece of furniture. Used
# to stop "add two doors on the south wall" being read as a furniture `add` with
# no asset — which, with a previous turn to inherit from, used to place tables.
_OPENING_SUBJECT = re.compile(r"\b(?:doors?|doorways?|entrances?|exits?|windows?|walls?)\b")


def wall_length(wall, width, height):
    """How long the named wall is, in metres."""
    return width if wall in ("top", "bottom") else height


def _room_size(text):
    """A room's width and height as stated, or None.

    Two bare numbers joined by "by" are not a room — "add 4 tables by 3 booths"
    would qualify. A unit, or a venue noun somewhere in the sentence, is what
    makes the pair a measurement.
    """
    m = _DIMENSIONS.search(text)
    if not m:
        return None
    if not (m.group(2) or m.group(4) or _ROOM_WORD.search(text)):
        return None
    return float(m.group(1)), float(m.group(3))


def _opening_count(word):
    if not word:
        return 1
    if word.isdigit():
        return max(1, int(word))
    return NUMBER_WORDS.get(word, 1)


def _space_wall_openings(group, length):
    """Place a wall's openings evenly without overlapping each other."""
    n = len(group)
    placed = []
    for i, op in enumerate(group):
        span = length * (i + 1) / (n + 1)
        low = WALL_MARGIN + op["width"] / 2
        high = length - WALL_MARGIN - op["width"] / 2
        pos = span if low > high else min(high, max(low, span))
        placed.append((op, pos, low, high))

    # Ensure adjacent openings on the same wall never overlap even on short walls.
    min_gap = 0.05
    for idx in range(1, len(placed)):
        prev_op, prev_pos, _, _ = placed[idx - 1]
        cur_op, cur_pos, low, high = placed[idx]
        min_pos = prev_pos + (prev_op["width"] + cur_op["width"]) / 2 + min_gap
        if cur_pos < min_pos:
            placed[idx] = (cur_op, min(high, max(low, min_pos)), low, high)

    for op, pos, _, _ in placed:
        op["position"] = round(pos, 2)


def _distribute(openings, width, height):
    """Space each wall's openings evenly along it, inside the 0.5 m margin.

    The planner said *which wall*; how far along it is a placement decision, and
    an even spread is the one that keeps the openings clear of the corners and
    of each other. Same margin the editor clamps to (LayoutEditor.jsx:125).
    """
    out = []
    by_wall = {}
    for op in openings:
        by_wall.setdefault(op["wall"], []).append(op)
    for wall, group in by_wall.items():
        _space_wall_openings(group, wall_length(wall, width, height))
        out.extend(group)
    return out


def _resolve_opening_overlaps(doors, windows, width, height):
    """Separate any doors and windows that overlap on the same wall."""
    by_wall = {}
    for op in doors:
        by_wall.setdefault(op["wall"], []).append(op)
    for op in windows:
        by_wall.setdefault(op["wall"], []).append(op)
    for wall, group in by_wall.items():
        if len(group) < 2:
            continue
        ordered = sorted(group, key=lambda o: float(o.get("position", 0)))
        has_overlap = any(
            float(a["position"]) + float(a["width"]) / 2 >= float(b["position"]) - float(b["width"]) / 2 - 0.01
            for a, b in zip(ordered, ordered[1:])
        )
        if has_overlap:
            _space_wall_openings(ordered, wall_length(wall, width, height))
    return doors, windows


def parse_room(text, width=None, height=None):
    """The openings a room description names, positioned along their walls.

    Returns `(doors, windows)`. Both may be empty: a planner who gives only a
    size gets the editor's default openings from `executor._plan_set_room`,
    which says so in its reply rather than leaving a room with no egress and no
    explanation.
    """
    if not width or not height:
        return [], []

    doors = []
    for m in _DOOR_CLAUSE.finditer(text):
        noun = m.group(2)
        dtype = "exit" if "exit" in noun else "entrance"
        wall = COMPASS.get(m.group(3), m.group(3))
        for _ in range(_opening_count(m.group(1))):
            doors.append({"wall": wall, "type": dtype, "width": DEFAULT_DOOR_WIDTH[dtype]})

    windows = []
    for m in _WINDOW_CLAUSE.finditer(text):
        wall = COMPASS.get(m.group(2), m.group(2))
        for _ in range(_opening_count(m.group(1))):
            windows.append({"wall": wall, "width": 1.5})

    doors = doors[:MAX_DOORS]
    windows = windows[:MAX_DOORS]
    by_wall = {}
    for op in doors:
        by_wall.setdefault(op["wall"], []).append(op)
    for op in windows:
        by_wall.setdefault(op["wall"], []).append(op)
    for wall, group in by_wall.items():
        _space_wall_openings(group, wall_length(wall, width, height))
    return doors, windows


def _clean(text):
    return re.sub(r"\s+", " ", (text or "").strip().lower())


# Where the subject of a sentence ends and the place begins. "Add four tables
# near the stage" is about tables, not about a stage — without this split the
# asset lookup reads whichever noun the alias table happens to reach first.
_LOCATION_LEAD = re.compile(
    r"\b(?:near|nearest|beside|next\s+to|by|around|close\s+to|in\s+front\s+of|behind|"
    r"opposite|against|along|at|in|on|onto|to|towards?)\s+the\b"
    r"|\b(?:that\s+is\s+)?(?:blocking|obstructing|covering|crowding)\s+(?:the\s+)?\b"
    r"|\b(?:here|there)\b")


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


def live_asset_regex(name):
    """Build a word-bounded regex matching a library asset name with flexible separators/plurals.

    Allows spaces/hyphens/parentheses differences (e.g. "Round Table (8-seater)"
    matches "round table (8 seater)" or "round tables 8-seater").
    """
    tokens = re.findall(r"[a-z0-9]+", (name or "").lower())
    if not tokens:
        return None
    parts = [
        f"{re.escape(tok)}s?" if (tok.isalpha() and len(tok) >= 3 and not tok.endswith("s")) else re.escape(tok)
        for tok in tokens
    ]
    body = r"[\s\-_()]+".join(parts)
    if (name or "").rstrip().endswith(")"):
        body += r"(?:\s*\))?"
    return rf"(?<!\w){body}(?!\w)"


def _asset_area(asset_obj) -> float:
    if asset_obj is None:
        return 0.0
    if isinstance(asset_obj, dict):
        w = float(asset_obj.get("Asset_Width") or asset_obj.get("width") or 0)
        h = float(asset_obj.get("Asset_Length") or asset_obj.get("height") or 0)
        return w * h
    w = float(getattr(asset_obj, "Asset_Width", 0) or 0)
    h = float(getattr(asset_obj, "Asset_Length", 0) or 0)
    return w * h


def _fallback_live_family_asset(canonical: str, text_lower: str, assets_by_name: dict) -> str | None:
    if not assets_by_name:
        return None
    c_low = (canonical or "").lower()
    family_words = (
        "stage", "table", "chair", "sofa", "booth", "desk", "buffet",
        "extinguisher", "sign", "speaker", "podium", "bar", "bench",
    )
    matched_word = next((w for w in family_words if w in c_low), None)
    if not matched_word:
        return None
    candidates = [name for name in assets_by_name if name and matched_word in name.lower()]
    if not candidates:
        return None
    # For generic "table" requests, prefer seating tables over service/buffet tables
    # unless the planner specifically mentioned buffet/cocktail.
    if matched_word == "table" and not re.search(r"\b(?:buffet|cocktail|high|registration)\b", text_lower):
        seating_tables = [
            n for n in candidates
            if not re.search(r"\b(?:buffet|cocktail|high|registration)\b", n.lower())
        ]
        if seating_tables:
            candidates = seating_tables
    # Prefer shape qualifier if mentioned ("round", "rectangular", "square", "oval").
    for shape in ("round", "rect", "square", "oval"):
        if shape in text_lower:
            shaped = [n for n in candidates if shape in n.lower()]
            if shaped:
                candidates = shaped
                break
    # Prefer largest/smallest when size qualifier is mentioned.
    if re.search(r"\b(?:large|big|main|grand)\b", text_lower):
        return max(candidates, key=lambda n: (_asset_area(assets_by_name.get(n)), len(n)))
    if re.search(r"\b(?:small|mini|compact)\b", text_lower):
        return min(candidates, key=lambda n: (_asset_area(assets_by_name.get(n)) or 1e9, len(n)))
    return candidates[0]


def resolve_asset(text, assets_by_name=None):
    """Library asset name a phrase refers to, or None.

    Matches live `assets_by_name` keys (exact case-insensitive, then longest
    flexible word-bounded match) before falling back to hardcoded `ASSET_ALIASES`.
    """
    lower = (text or "").strip().lower()
    if assets_by_name and lower:
        for name in assets_by_name:
            if name and name.lower() == lower:
                return name
        for name in sorted(assets_by_name, key=lambda n: len(n or ""), reverse=True):
            if not name:
                continue
            pattern = live_asset_regex(name)
            if pattern and re.search(pattern, lower):
                return name
    for pattern, name in ASSET_ALIASES:
        if re.search(pattern, lower):
            if assets_by_name and name not in assets_by_name:
                live_match = _fallback_live_family_asset(name, lower, assets_by_name)
                if live_match:
                    return live_match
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


def _normalize_corner(raw):
    val = re.sub(r"[\s_]+", "-", str(raw or "").strip().lower())
    v_map = {"upper": "top", "front": "top", "north": "top", "lower": "bottom", "back": "bottom", "rear": "bottom", "south": "bottom"}
    h_map = {"west": "left", "east": "right"}
    parts = [p for p in val.split("-") if p and p != "corner"]
    if len(parts) == 2:
        v = v_map.get(parts[0], parts[0])
        h = h_map.get(parts[1], parts[1])
        cand = f"{v}-{h}"
        if cand in CORNERS:
            return cand
    return val if val in CORNERS else None


def _normalize_side(raw):
    val = str(raw or "").strip().lower()
    mapping = {
        "above": "above", "top": "above", "over": "above", "north": "above", "up": "above",
        "below": "below", "under": "below", "underneath": "below", "bottom": "below", "south": "below", "down": "below",
        "left": "left", "west": "left",
        "right": "right", "east": "right",
    }
    return mapping.get(val)


def parse_location(text, focus=None, assets_by_name=None):
    """Where the planner pointed, in the grammar's terms.

    A bare "here" with nothing selected on the plan yields a point with no
    coordinates — the executor turns that into a request to click the plan
    rather than quietly dropping the asset somewhere arbitrary.
    """
    if re.search(r"\b(?:here|there|this (?:spot|point|area|position)|that spot)\b", text):
        return {"kind": "point", "point": list(focus) if focus else None}

    coord_m = re.search(
        r"\b(?:at|to)\s*(?:\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)|"
        r"x\s*=?\s*(\d+(?:\.\d+)?)\s*,?\s*y\s*=?\s*(\d+(?:\.\d+)?))",
        text,
    )
    if coord_m:
        x_s = coord_m.group(1) or coord_m.group(3)
        y_s = coord_m.group(2) or coord_m.group(4)
        return {"kind": "point", "point": [round(float(x_s), 2), round(float(y_s), 2)]}

    dir_m = re.search(
        r"\b(?:(above|over|below|under|underneath)|"
        r"(?:to|on|at)\s+the\s+(left|right|top|bottom)\s+of|"
        r"(left|right)\s+of)\s+"
        r"(?:the\s+)?([a-z0-9 ()\-]{2,32})",
        text,
    )
    if dir_m:
        raw_side = dir_m.group(1) or dir_m.group(2) or dir_m.group(3)
        side = _normalize_side(raw_side)
        phrase = dir_m.group(4)
        for pattern, door in DOOR_ALIASES:
            if re.search(pattern, phrase):
                return {"kind": "door", "door": door}
        target = resolve_asset(phrase, assets_by_name=assets_by_name)
        if target:
            loc = {"kind": "near", "target": target}
            if side:
                loc["side"] = side
            return loc

    m = re.search(r"\b(?:near|nearest|beside|next to|by|around|close to|in front of|"
                  r"behind|opposite|against|blocking|obstructing|covering|crowding)\s+"
                  r"(?:the\s+)?([a-z0-9 ()\-]{2,32})", text)
    if m:
        phrase = m.group(1)
        # A doorway beats an asset here: "by the exit" is a door, even though
        # "exit sign" is a library asset.
        for pattern, door in DOOR_ALIASES:
            if re.search(pattern, phrase):
                return {"kind": "door", "door": door}
        target = resolve_asset(phrase, assets_by_name=assets_by_name)
        if target:
            return {"kind": "near", "target": target}

    corner_m = re.search(
        r"\b(top|upper|front|north|bottom|lower|back|rear)[-\s]+(left|right|west|east)"
        r"(?:\s+corner)?\b",
        text,
    )
    if corner_m:
        corner = _normalize_corner(f"{corner_m.group(1)}-{corner_m.group(2)}")
        if corner:
            return {"kind": "corner", "corner": corner}

    m = re.search(r"\b(north|south|east|west|top|bottom|left|right|back|rear|front)\s+"
                  r"(?:side |end )?wall\b", text)
    if m:
        word = m.group(1)
        if word in ("front", "back", "rear"):
            return {"kind": "region", "region": "front" if word == "front" else "back"}
        return {"kind": "wall", "wall": COMPASS.get(word, word)}

    m = re.search(r"\b(?:at|in|on|to|towards?|near)\s+the\s+"
                  r"(front|back|rear|centre|center|middle|left|right|top|bottom)\b", text)
    if m:
        word = m.group(1)
        if word in ("top", "bottom"):
            return {"kind": "wall", "wall": word}
        region = {"rear": "back", "center": "centre", "middle": "centre"}.get(word, word)
        return {"kind": "region", "region": region}

    if re.search(r"\b(?:above|at\s+the\s+top|upper\s+area|top\s+part)\b", text):
        return {"kind": "wall", "wall": "top"}
    if re.search(r"\b(?:below|at\s+the\s+bottom|lower\s+area|bottom\s+part)\b", text):
        return {"kind": "wall", "wall": "bottom"}
    if re.search(r"\b(?:left\s+side|on\s+the\s+left|to\s+the\s+left)\b", text):
        return {"kind": "region", "region": "left"}
    if re.search(r"\b(?:right\s+side|on\s+the\s+right|to\s+the\s+right)\b", text):
        return {"kind": "region", "region": "right"}

    return {"kind": "anywhere"}


def _parse_issue(text, location):
    """Detect whether the planner is targeting an item by a compliance/spatial issue."""
    blocking = bool(re.search(
        r"\b(?:block(?:s|ing|ed)?|obstruct(?:s|ing|ed)?|crowding|too close to|in front of|covering)\b",
        text,
    ))
    if blocking:
        if re.search(r"\bexits?\b|\bfire exit|\begress|\blabasan", text):
            return "blocking_exit"
        if re.search(r"\bentrance|\bmain door|\bfront door|\bpultahan", text):
            return "blocking_entrance"
        if re.search(r"\bdoors?\b|\bdoorway", text) or location.get("kind") == "door":
            door_type = location.get("door")
            if door_type == "exit":
                return "blocking_exit"
            if door_type == "entrance":
                return "blocking_entrance"
            return "blocking_door"
    if re.search(r"\b(?:outside|out of bounds|overlapping wall|extending outside)\b", text):
        return "outside"
    if re.search(r"\b(?:violat(?:ing|ion|es)?|offending|non-?compliant|flagged|failing|problem|issue)\b", text):
        return "violation"
    return None


def _parse_angle(text):
    """Extract a rotation delta in degrees from a rotate command (default +90)."""
    m = re.search(r"(-?\d{1,3})\s*(?:deg(?:rees?)?|°)\b", text)
    if m:
        val = int(m.group(1))
        if re.search(r"\b(?:counter[\s-]?clockwise|anti[\s-]?clockwise|ccw|left)\b", text) and val > 0:
            val = -val
        return val
    m = re.search(r"\b(?:rotate|turn|spin|flip|angle|ikot|paikutin)\b.*?\b(-?\d{1,3})\b", text)
    if m:
        val = int(m.group(1))
        if val in (45, 90, 180, 270, -45, -90, -180, -270) or 1 <= abs(val) <= 360:
            if re.search(r"\b(?:counter[\s-]?clockwise|anti[\s-]?clockwise|ccw|left)\b", text) and val > 0:
                val = -val
            return val
    if re.search(r"\bflip\b|\baround\b|\b180\b", text):
        return 180
    if re.search(r"\b(?:counter[\s-]?clockwise|anti[\s-]?clockwise|ccw|left)\b", text):
        return -90
    return 90


def _parse_item_size(text):
    """Extract target width x height (in metres) or relative scale for an asset resize."""
    m = _DIMENSIONS.search(text)
    if m:
        w, h = float(m.group(1)), float(m.group(3))
        if 0.2 <= w <= 30.0 and 0.2 <= h <= 30.0:
            return round(w, 2), round(h, 2), None
    if re.search(r"\b(?:bigger|larger|wider|longer)\b", text):
        return None, None, 1.25
    if re.search(r"\b(?:smaller|narrower|shorter)\b", text):
        return None, None, 0.8
    return None, None, None


def _parse_rename(raw_original):
    """Extract (target_label_or_none, new_label) from a rename/label command."""
    # e.g. "rename Table 1 to VIP Table" or "label this Registration"
    m = re.search(r"\b(?:rename|relabel|label)\s+(.+?)\s+(?:to|as)\s+[\"']?([^\"',.;]+)[\"']?$", raw_original, re.I)
    if m:
        target_part = m.group(1).strip()
        new_label = m.group(2).strip()
        target_label = None if re.fullmatch(r"(?:this|that|it|the\s+selected(?:\s+\w+)?)", target_part, re.I) else target_part
        return target_label, new_label[:120]
    m2 = re.search(r"\b(?:label|rename|relabel)\s+(?:this|that|it|the\s+selected(?:\s+\w+)?)\s+[\"']?([^\"',.;]+)[\"']?$", raw_original, re.I)
    if m2:
        return None, m2.group(1).strip()[:120]
    return None, None


_CHAIR_QUALIFIER = re.compile(
    r"\(\s*\d{1,2}[\s-]?(?:chairs?|seaters?|seats?)\s*\)"
    r"|\b(?:with|of|to|for|at|have|set(?:\s+to)?)\s+\d{1,2}[\s-]?(?:chairs?|seaters?|seats?)\b"
    r"|\b\d{1,2}[\s-]?seaters?\b"
)


def _parse_chairs(raw):
    """Extract dynamic chair count and optional headChairs flag from a command."""
    chairs = None
    m_rev = None
    if re.search(r"\b(?:chairs?|seaters?|seats?)\b", raw):
        m_rev = re.search(
            r"\b(?:make\s+(?:it|that)|change\s+(?:it|that)\s+to|set\s+(?:it|that)\s+to|instead\s+use)\s+(\d{1,2})\b",
            raw,
        )
    if m_rev:
        val = int(m_rev.group(1))
        if 0 <= val <= 20:
            chairs = val
    else:
        m = re.search(r"\b(?:with|to|for|at|have|set(?:\s+to)?)\s+(\d{1,2})[\s-]?(?:chairs?|seaters?|seats?)\b", raw)
        if not m:
            m = re.search(r"\b(\d{1,2})[\s-]?(?:chairs?|seaters?|seats?)\b", raw)
        if m:
            val = int(m.group(1))
            if 0 <= val <= 20:
                chairs = val
    head_chairs = None
    if re.search(r"\b(?:with|add|enable|include)\s+head\s*chairs?\b", raw):
        head_chairs = True
    elif re.search(r"\b(?:no|without|remove|disable)\s+head\s*chairs?\b", raw):
        head_chairs = False
    return chairs, head_chairs


def _parse_replace_assets(raw, assets_by_name=None):
    """Extract (source_asset, target_asset) from 'replace X with Y'."""
    m = re.search(r"\b(?:replace|swap|switch|convert)\s+(.+?)\s+(?:with|to|for|into)\s+(.+)$", raw)
    if not m:
        return None, None
    src = resolve_asset(_ROOM_WORD.sub(" ", m.group(1)), assets_by_name=assets_by_name)
    dst = resolve_asset(_ROOM_WORD.sub(" ", m.group(2)), assets_by_name=assets_by_name)
    return src, dst


def _parse_move_offset(raw):
    """Extract relative directional move [dx, dy] in metres, e.g. '2m left' -> [-2.0, 0.0]."""
    m = re.search(
        r"\b(\d+(?:\.\d+)?)\s*(?:m\b|meters?\b|metres?\b)\s*(?:to\s+the\s+)?"
        r"(left|right|up|down|north|south|east|west|forward|back|backward)\b",
        raw,
    )
    if not m:
        m = re.search(
            r"\b(left|right|up|down|north|south|east|west|forward|back|backward)\s+"
            r"(?:by\s+)?(\d+(?:\.\d+)?)\s*(?:m\b|meters?\b|metres?\b)\b",
            raw,
        )
        if not m:
            return None
        direction, dist = m.group(1), float(m.group(2))
    else:
        dist, direction = float(m.group(1)), m.group(2)

    if not (0.1 <= dist <= 40.0):
        return None
    if direction in ("left", "west"):
        return [-round(dist, 2), 0.0]
    if direction in ("right", "east"):
        return [round(dist, 2), 0.0]
    if direction in ("up", "north", "back", "backward"):
        return [0.0, -round(dist, 2)]
    if direction in ("down", "south", "forward"):
        return [0.0, round(dist, 2)]
    return None


def _parse_target_label(raw_original):
    """Extract an explicit numbered/named asset label like 'Table 1', 'Stage 1', 'Booth 2'."""
    m = re.search(
        r"\b((?:round\s+|rectangular\s+|cocktail\s+)?(?:table|stage|booth|buffet|chair|sofa|desk|registration|sign|extinguisher)\s+#?\d+)\b",
        raw_original,
        re.I,
    )
    return m.group(1).replace("#", "").strip() if m else None


def _extract_wall(raw):
    m = re.search(r"\b(north|south|east|west|top|bottom|left|right)\b", raw)
    if not m:
        return None
    w = m.group(1)
    return COMPASS.get(w, w)


def _parse_edit_room(raw, subject="", issue=None):
    """Parse incremental blueprint edits: add/remove/widen doors or windows, or expand/resize room."""
    if issue:
        return None
    # Expand/resize existing room with furniture inside
    if re.search(r"\b(?:expand|enlarge|shrink|resize)\s+(?:the\s+|this\s+|my\s+)?(?:room|hall|ballroom|venue|space)\b", raw):
        sz = _room_size(raw)
        if sz:
            return {"room_op": "resize_room", "width": sz[0], "height": sz[1]}

    # Never treat "remove the asset blocking the exit" as editing the door itself
    if re.search(r"\b(?:assets?|items?|furniture|blocking|obstructing|crowding|near|beside|by)\b", subject or raw):
        if not re.search(r"\b(?:widen|narrow)\b", raw):
            return None

    # Widen / resize an existing door or exit
    if re.search(r"\b(?:widen|narrow|resize|change\s+(?:the\s+)?width\s+of)\b", raw) and _OPENING_SUBJECT.search(raw):
        wm = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:m\b|meters?\b|metres?\b)?\b", raw)
        door_w = float(wm.group(1)) if wm else None
        door_type = "exit" if re.search(r"\b(?:fire\s+|emergency\s+)?exits?\b", raw) else (
            "entrance" if re.search(r"\b(?:main\s+|front\s+)?entrances?\b", raw) else None
        )
        wall = _extract_wall(raw)
        return {"room_op": "widen_door", "door_type": door_type, "wall": wall, "door_width": door_w}

    # Remove a door or window
    if re.search(_REMOVE, raw) and _OPENING_SUBJECT.search(subject or raw):
        kind = "window" if re.search(r"\bwindows?\b", subject or raw) else "door"
        door_type = "exit" if re.search(r"\b(?:fire\s+|emergency\s+)?exits?\b", subject or raw) else (
            "entrance" if re.search(r"\b(?:main\s+|front\s+)?entrances?\b", subject or raw) else None
        )
        wall = _extract_wall(raw)
        return {"room_op": f"remove_{kind}", "door_type": door_type, "wall": wall}

    # Add a door, exit, entrance, or window
    if re.search(_ADD, raw) and _OPENING_SUBJECT.search(subject or raw):
        kind = "window" if re.search(r"\bwindows?\b", subject or raw) else "door"
        door_type = "exit" if re.search(r"\b(?:fire\s+|emergency\s+)?exits?\b", subject or raw) else (
            "entrance" if re.search(r"\b(?:main\s+|front\s+)?entrances?\b", subject or raw) else "standard"
        )
        wall = _extract_wall(raw)
        cnt = _count(subject or raw) or 1
        wm = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:m\b|meters?\b|metres?\b)\s*(?:wide)?\b", raw)
        door_w = float(wm.group(1)) if wm else None
        return {
            "room_op": f"add_{kind}",
            "door_type": door_type,
            "wall": wall,
            "count": min(cnt, 4),
            "door_width": door_w,
        }
    return None


def parse_command(text, focus=None, previous=None, assets_by_name=None):
    """Deterministic parse. Always returns a command in the grammar.

    `focus` is the point the planner clicked on the plan, if any. `previous` is
    the command from the last turn, which supplies the asset for follow-ups
    like "add four more" — the assistant holds no server-side session, so the
    client hands its own last command back.
    """
    raw = _clean(text)
    if not raw:
        return {"action": "unknown", "asset": None, "count": None, "guests": None,
                "location": {"kind": "anywhere"}, "width": None, "height": None,
                "doors": [], "windows": [], "question": ""}

    # Subject and place are read separately: "add 4 tables near the stage" adds
    # tables, and "booth 3" in a place clause is not a quantity of three.
    subject = _subject(raw)
    # The words naming the *venue* are not the words naming the furniture, and
    # two of them collide: "rectangular hall" would otherwise resolve to the
    # 8-seater rectangular table and "exhibition hall" to an exhibition booth.
    # None of the venue nouns is a library asset, so removing them before the
    # lookup is safe — "add a rectangular table" and "add exhibition booths"
    # name no venue and are untouched.
    asset = resolve_asset(
        _ROOM_WORD.sub(" ", _SET_ROOM_PHRASE.sub(" ", subject)),
        assets_by_name=assets_by_name,
    )
    guests = _guests(raw)
    # A stated headcount or chair/seater qualifier is not a quantity of tables:
    # "add an oval table with 3 seaters" asks for 1 table with 3 chairs, not 3 tables.
    count_subject = _CHAIR_QUALIFIER.sub(" ", subject)
    requested = None if guests else _count(count_subject)
    count = min(requested, MAX_PER_TURN) if requested else None
    location = parse_location(raw, focus, assets_by_name=assets_by_name)
    issue = _parse_issue(raw, location)

    size = _room_size(raw)
    edit_room = None
    if not asset:
        edit_room = _parse_edit_room(raw, subject=subject, issue=issue)

    angle = None
    item_width = item_height = item_scale = None
    target_label = _parse_target_label(text)
    new_label = None
    target_asset = None
    offset = None
    chairs, head_chairs = _parse_chairs(raw)

    if re.search(_FIX_VIOLATIONS, raw):
        action = "fix_violations"
    elif re.search(_REARRANGE, raw):
        action = "rearrange"
    elif re.search(_CLEAR, raw) and not asset:
        action = "clear"
    elif edit_room and (edit_room["room_op"] == "resize_room" or not size):
        action = "edit_room"
    elif (size or _SET_ROOM_PHRASE.search(raw)) and not asset:
        # Ahead of `_ADD`, because "the hall is 20 by 15, add two doors on the
        # south wall" is a room description with a verb in it, not a request for
        # furniture with no asset named. Behind `asset`, so "add a rectangular
        # table to the 20 by 15 room" still adds a table.
        action = "set_room"
    elif re.search(_SETUP, raw) and not asset:
        action = "generate"
    elif re.search(_REPLACE, raw) and not _ROOM_WORD.search(raw):
        action = "replace"
        src_a, dst_a = _parse_replace_assets(raw, assets_by_name=assets_by_name)
        if src_a:
            asset = src_a
        target_asset = dst_a
    elif re.search(_RENAME, raw):
        action = "rename"
        rn_target, new_label = _parse_rename(text)
        if rn_target:
            target_label = rn_target
            resolved_rn = resolve_asset(_ROOM_WORD.sub(" ", rn_target.lower()), assets_by_name=assets_by_name)
            if resolved_rn and not asset:
                asset = resolved_rn
    elif re.search(_ROTATE, raw):
        action = "rotate"
        angle = _parse_angle(raw)
    elif re.search(_CONFIGURE, raw) and (chairs is not None or head_chairs is not None):
        action = "configure"
        if asset == "Folding Chair" and not re.search(r"\bfolding\s+chairs?\b", raw):
            asset = None
        count = None
        requested = None
    elif re.search(_DUPLICATE, raw):
        action = "duplicate"
    elif (re.search(_RESIZE, raw) or (_DIMENSIONS.search(raw) and re.search(r"\b(?:make|set|change)\b", raw))) and not _ROOM_WORD.search(raw):
        action = "resize"
        item_width, item_height, item_scale = _parse_item_size(raw)
    elif re.search(_REMOVE, raw):
        action = "remove"
    elif re.search(_MOVE, raw):
        action = "move"
        offset = _parse_move_offset(raw)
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

    # "Add two doors on the south wall" with no size stated is about the room's
    # openings, and there is no furniture answer to it. Without this it fell
    # through to `add` with no asset, inherited the previous turn's asset below,
    # and placed tables — so an opening named with no asset named is `unknown`,
    # and the router says what it needs instead.
    if action in ("add", "remove", "move") and not asset and not issue and _OPENING_SUBJECT.search(subject):
        action = "unknown"

    # The assistant asked how many guests the setup is for and the planner
    # answered with just that. After that question a bare number is the answer
    # to it, not a command of its own.
    if action == "unknown" and previous and previous.get("action") == "generate":
        if guests:
            action = "generate"
            count = requested = None
        else:
            bare = re.fullmatch(r"\d{1,4}", raw)
            if bare and 1 <= int(bare.group(0)) <= 5000:
                guests = int(bare.group(0))
                action = "generate"
                count = requested = None

    # "Seat the remaining 90 guests" names a headcount, not a piece of
    # furniture. Banquet rounds are the seating unit the solver plans in
    # (app/canvas/solver.py SEATS_PER_TABLE), so that is what a bare headcount
    # asks for.
    if action == "add" and not asset and guests:
        asset = "Round Table (6-seater)"

    # A follow-up ("four more", "one on the left wall") inherits the subject of
    # the previous command. A new vague request such as "place some assets for
    # an event" must not silently inherit the last table or chair instead.
    refers_to_previous = bool(re.search(
        r"\b(?:more|another|same|those|them|one|two|three|four|five|six|"
        r"seven|eight|nine|ten|\d+)\b", raw)) and not re.search(
            r"\b(?:assets?|items?|furniture|event|conference|banquet|exhibition)\b", raw)
    if action in ("add", "remove", "move") and not asset and previous and refers_to_previous:
        asset = previous.get("asset")
        # ...and the place, so "add two more" means two more where the last
        # ones went. A clicked point is deliberately excluded: it belongs to
        # the turn that used it, and reusing a stale one would put assets
        # somewhere the planner is no longer pointing.
        if location["kind"] == "anywhere":
            carried = previous.get("location") or {}
            if carried.get("kind") in ("near", "door", "wall", "region"):
                location = carried

    # The assistant may have just asked which asset the planner wants. A short
    # answer like "round tables" or "4 chairs" completes that request.
    if (action == "unknown" and asset and previous
            and previous.get("action") in ("add", "remove", "move")
            and not previous.get("asset")):
        action = previous["action"]

    # Room geometry travels only on a `set_room` command. Every other action
    # carries the fields as None/empty so nothing downstream can read a stale
    # dimension off a command that was never about the room.
    width = height = None
    doors, windows = [], []
    if action == "set_room" and size:
        width, height = size
        doors, windows = parse_room(raw, width, height)

    return {
        "action": action,
        "asset": asset,
        "count": count,
        "count_requested": requested,
        "guests": guests,
        "location": location,
        "issue": issue,
        "width": width,
        "height": height,
        "doors": doors,
        "windows": windows,
        "question": text if action == "ask" else "",
        "angle": angle,
        "item_width": item_width,
        "item_height": item_height,
        "item_scale": item_scale,
        "target_label": target_label,
        "new_label": new_label,
        "target_asset": target_asset,
        "offset": offset,
        "edit_room": edit_room if action == "edit_room" else None,
        "chairs": chairs,
        "head_chairs": head_chairs,
    }


# ------------------------------------------------------- compound instructions

# One message routinely carries several requests: "change the dimensions to
# 29 x 33, add 9 tables, and put a stage near the exit". Splitting on the words
# that join them is the first half of honouring all three; the second half is
# knowing which fragments are not instructions at all — see `parse_requests`.
_CLAUSE_SPLIT = re.compile(
    r"\s*(?:;|\.\s+|,\s*(?:and\s+|then\s+|also\s+|plus\s+|at\s+the\s+same\s+time\s+)?"
    r"|\s+at\s+the\s+same\s+time\s+|\s+and\s+then\s+|\s+and\s+also\s+|\s+then\s+|\s+and\s+|\s+plus\s+)\s*")

# Ceiling on how many instructions one message may carry. A planner writing
# more than this in a single breath is better served by being told the cap than
# by having a dozen writes applied to their layout at once.
MAX_COMMANDS = 6
MAX_BRIEF_COMMANDS = 15


def split_requests(text):
    """The clauses of a compound instruction, in the order they were written."""
    return [p for p in (c.strip(" .") for c in _CLAUSE_SPLIT.split(text or "")) if p]


def parse_requests(text, focus=None, previous=None, assets_by_name=None):
    """Deterministic parse of every instruction in one message.

    Always returns a non-empty list, so a caller can treat one request and six
    the same way.

    Not every clause is an instruction. "It is a 20 by 15 m hall, entrance on
    the south wall, exit on the north wall" splits into three, but the last two
    describe the first — on their own they mean nothing, and emitting them as
    commands would turn one room into three failed ones. So a clause that does
    not parse to anything is folded back into the clause it qualifies, and the
    group is re-read whole. Only clauses that stand on their own become
    separate commands.
    """
    raw = (text or "").strip()
    clauses = split_requests(raw)
    if len(clauses) < 2:
        return [parse_command(raw, focus=focus, previous=previous, assets_by_name=assets_by_name)]

    groups, buf = [], clauses[0]
    for clause in clauses[1:]:
        probe = parse_command(clause, focus=focus, assets_by_name=assets_by_name)
        buf_probe = parse_command(buf, focus=focus, assets_by_name=assets_by_name)
        is_opening_continuation = (
            probe["action"] == "unknown"
            and not probe["asset"]
            and buf_probe["action"] == "edit_room"
            and (buf_probe.get("edit_room") or {}).get("room_op") in ("add_window", "add_door", "remove_window", "remove_door")
            and _OPENING_SUBJECT.search(_clean(clause))
            and _extract_wall(_clean(clause)) is not None
        )
        # No action and no subject: this qualifies the previous clause rather
        # than asking for anything of its own (unless it's a second wall in an
        # incremental opening edit like "Add 2 windows on the right and 2 windows on the left").
        if probe["action"] == "unknown" and not probe["asset"] and not is_opening_continuation:
            buf = f"{buf}, {clause}"
        else:
            groups.append(buf)
            buf = clause
    groups.append(buf)

    out, prev = [], previous
    for group in groups[:MAX_COMMANDS]:
        cmd = parse_command(group, focus=focus, previous=prev, assets_by_name=assets_by_name)
        # "Add 2 window on the right and 2 windows on the left" — inherit the
        # add/remove opening verb from the previous edit_room clause.
        if (
            cmd["action"] == "unknown"
            and prev
            and prev.get("action") == "edit_room"
            and (prev.get("edit_room") or {}).get("room_op") in ("add_window", "add_door", "remove_window", "remove_door")
        ):
            prev_op = prev["edit_room"]["room_op"]
            verb = "add" if prev_op.startswith("add_") else "remove"
            cmd = parse_command(f"{verb} {group}", focus=focus, previous=prev, assets_by_name=assets_by_name)
        # "Add 4 tables and 2 chairs" — the second clause names a subject but
        # no verb, because the verb was written once for both. Inheriting the
        # action is confined to compound messages: a standalone "2 chairs"
        # stays unknown rather than silently placing furniture.
        if (cmd["action"] == "unknown" and cmd["asset"]
                and prev and prev.get("action") in ("add", "remove", "move")):
            cmd = dict(cmd, action=prev["action"])

        # A room's doors are routinely described in a different breath from its
        # size — "a dimension of 40 by 20 … the exit is in the south and the
        # entrance is in the north". Reading the openings from the whole message
        # rather than from the clause that happened to carry the numbers is what
        # stops those doors being silently replaced by the standard pair.
        if cmd["action"] == "set_room" and cmd["width"] and cmd["height"]:
            doors, windows = parse_room(_clean(raw), cmd["width"], cmd["height"])
            if len(doors) > len(cmd["doors"]):
                cmd = dict(cmd, doors=doors)
            if len(windows) > len(cmd["windows"]):
                cmd = dict(cmd, windows=windows)

        out.append(cmd)
        prev = cmd
    return out


def coerce_all(candidates, fallbacks, assets_by_name=None, max_commands=MAX_COMMANDS):
    """Validate a model-proposed list of commands against the grammar.

    Paired with the deterministic reading by position, so a model command that
    breaks the grammar falls back to the pattern parser's reading of the same
    clause rather than to some other clause's. A model that finds more
    instructions than the patterns did is allowed to — those extra commands are
    simply validated with nothing to fall back to, so an invalid one drops to
    `unknown` instead of duplicating an earlier write.
    """
    if not isinstance(candidates, list) or not candidates:
        return fallbacks
    neutral = parse_command("")
    out = []
    for i, candidate in enumerate(candidates[:max_commands]):
        out.append(coerce(candidate, fallbacks[i] if i < len(fallbacks) else neutral,
                          assets_by_name=assets_by_name))
    return out or fallbacks


def _coerce_openings(raw, width, height, kind):
    """Validate model-proposed openings, or raise `_Rejected`.

    Bounds mirror the Layout Editor's own (`clampToWall`, LayoutEditor.jsx:124):
    every opening sits at least 0.5 m clear of both corners of its wall. A leaf
    outside those bounds is not clamped into range — a silently moved exit is
    the kind of change a planner would not notice and the rule engine would then
    score as if they had asked for it. The whole `set_room` payload is discarded
    instead, and the deterministic parse of the same sentence stands.
    """
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise _Rejected(f"{kind} is not a list")
    if len(raw) > MAX_DOORS:
        raise _Rejected(f"more than {MAX_DOORS} {kind}")

    lo, hi = (DOOR_WIDTH_MIN, DOOR_WIDTH_MAX) if kind == "doors" \
        else (WINDOW_WIDTH_MIN, WINDOW_WIDTH_MAX)
    out = []
    for item in raw:
        if not isinstance(item, dict):
            raise _Rejected(f"{kind} entry is not an object")
        wall = str(item.get("wall", "")).lower().strip()
        wall = COMPASS.get(wall, wall)
        if wall not in WALLS:
            raise _Rejected(f"unknown wall {item.get('wall')!r}")
        try:
            w = float(item["width"])
            position = float(item["position"])
        except (KeyError, TypeError, ValueError):
            raise _Rejected(f"{kind} entry has no numeric width/position")
        if not lo <= w <= hi:
            raise _Rejected(f"{kind} width {w} outside [{lo}, {hi}] m")
        length = wall_length(wall, width, height)
        if not WALL_MARGIN + w / 2 <= position <= length - WALL_MARGIN - w / 2:
            raise _Rejected(f"{kind} at {position} m does not fit the {wall} wall")

        entry = {"wall": wall, "position": round(position, 2), "width": round(w, 2)}
        if kind == "doors":
            dtype = str(item.get("type", "entrance")).lower().strip()
            if dtype not in DOOR_TYPES:
                raise _Rejected(f"unknown door type {item.get('type')!r}")
            entry["type"] = dtype
        out.append(entry)
    return out


class _Rejected(ValueError):
    """A model-proposed room that is out of bounds. Never leaves this module."""


def coerce(candidate, fallback, assets_by_name=None):
    """Validate a model-proposed command against the grammar.

    Anything outside the vocabulary — an unknown action, an asset that is not
    in the library, a location kind that does not exist — falls back to the
    pattern parser's reading rather than being repaired into something the
    planner did not ask for.

    `set_room` is the one action carrying geometry (see the module docstring),
    so it is the one place a model-proposed *number* is validated rather than
    just a *word*. This is also the only server-side check on room geometry that
    exists: `ProjectUpdate.Proj_CustomDimensions` is an untyped dict and
    `projects/router.py`'s update does a bare `setattr`, so the [5, 60] m size
    limit and the 0.5 m wall margin were until now enforced by the editor's own
    inputs and nowhere else.
    """
    if not isinstance(candidate, dict):
        return fallback

    action = str(candidate.get("action", "")).lower().strip()
    if action not in ACTIONS or action == "unknown":
        return fallback

    # A model may recognise a general setup request the patterns missed, but it
    # may not widen a specific instruction into a whole-room generate: when the
    # patterns read the sentence as a concrete add/move/remove, that reading wins.
    if action == "generate" and fallback.get("action") in ("add", "remove", "move"):
        return fallback

    width = height = None
    doors, windows = [], []
    if action == "set_room":
        try:
            size = candidate.get("width"), candidate.get("height")
            if size == (None, None):
                # The model recognised a room description without pinning a
                # size to it. The deterministic parse may have found one.
                width, height = fallback.get("width"), fallback.get("height")
                doors, windows = fallback.get("doors") or [], fallback.get("windows") or []
            else:
                width, height = float(size[0]), float(size[1])
                if not (ROOM_MIN_M <= width <= ROOM_MAX_M
                        and ROOM_MIN_M <= height <= ROOM_MAX_M):
                    raise _Rejected(f"room {width}×{height} m outside "
                                    f"[{ROOM_MIN_M}, {ROOM_MAX_M}] m")
                doors = _coerce_openings(candidate.get("doors"), width, height, "doors")
                windows = _coerce_openings(candidate.get("windows"), width, height, "windows")
                doors, windows = _resolve_opening_overlaps(doors, windows, width, height)
        except (_Rejected, TypeError, ValueError):
            # Reject the payload whole rather than keeping the parts that
            # happened to pass: a room with its exits dropped is not a smaller
            # version of what the planner described, it is a different room.
            return fallback

    issue = candidate.get("issue")
    issue = issue if issue in ISSUES else fallback.get("issue")

    allowed_assets = set(assets_by_name.keys()) if assets_by_name else set(ASSET_NAMES)
    loc = candidate.get("location")
    location = {"kind": "anywhere"}
    if isinstance(loc, dict):
        kind = str(loc.get("kind", "")).lower()
        if kind == "point":
            # Coordinates on `point` come from the user's click (`focus`) or
            # explicit coordinates the user typed (`fallback["location"]`).
            location = dict(fallback["location"]) if fallback["location"]["kind"] == "point" \
                else {"kind": "point", "point": None}
        elif kind == "near":
            raw_target = loc.get("target")
            target = raw_target if raw_target in allowed_assets else (
                resolve_asset(str(raw_target), assets_by_name=assets_by_name) if raw_target else None
            )
            if target in allowed_assets:
                location = {"kind": "near", "target": target}
                side = _normalize_side(loc.get("side"))
                if side:
                    location["side"] = side
                t_label = str(loc.get("target_label") or "").strip()
                if t_label:
                    location["target_label"] = t_label[:64]
        elif kind == "corner":
            corner = _normalize_corner(loc.get("corner"))
            if corner:
                location = {"kind": "corner", "corner": corner}
        elif kind == "door" and loc.get("door") in DOORS:
            location = {"kind": "door", "door": loc["door"]}
        elif kind == "wall" and COMPASS.get(str(loc.get("wall", "")).lower(), str(loc.get("wall", "")).lower()) in WALLS:
            w_val = str(loc.get("wall", "")).lower()
            location = {"kind": "wall", "wall": COMPASS.get(w_val, w_val)}
        elif kind == "region" and loc.get("region") in REGIONS:
            location = {"kind": "region", "region": loc["region"]}

    asset = candidate.get("asset")
    if asset not in allowed_assets and asset and assets_by_name:
        resolved = resolve_asset(str(asset), assets_by_name=assets_by_name)
        asset = resolved if resolved in allowed_assets else None
    else:
        asset = asset if asset in allowed_assets else None
    if action == "add" and not asset:
        asset = fallback.get("asset")
        if not asset:
            return fallback
    elif action in ("remove", "move") and not asset:
        asset = fallback.get("asset")
        has_spatial_or_issue = bool(issue) or location["kind"] != "anywhere" or bool(
            re.search(r"\b(?:this|that|it|selected)\b", str(candidate.get("question") or ""))
        )
        if not asset and not has_spatial_or_issue and fallback.get("action") != action:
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

    angle = candidate.get("angle")
    try:
        angle = int(angle) if angle is not None else fallback.get("angle")
    except (TypeError, ValueError):
        angle = fallback.get("angle")

    item_width = candidate.get("item_width")
    item_height = candidate.get("item_height")
    try:
        item_width = round(float(item_width), 2) if item_width is not None and 0.2 <= float(item_width) <= 30.0 else fallback.get("item_width")
        item_height = round(float(item_height), 2) if item_height is not None and 0.2 <= float(item_height) <= 30.0 else fallback.get("item_height")
    except (TypeError, ValueError):
        item_width, item_height = fallback.get("item_width"), fallback.get("item_height")

    item_scale = fallback.get("item_scale")
    target_label = candidate.get("target_label") or fallback.get("target_label")
    new_label = candidate.get("new_label") or fallback.get("new_label")
    if new_label:
        new_label = str(new_label).strip()[:120]

    target_asset = candidate.get("target_asset")
    target_asset = target_asset if target_asset in allowed_assets else fallback.get("target_asset")

    offset = candidate.get("offset")
    if isinstance(offset, (list, tuple)) and len(offset) == 2:
        try:
            dx, dy = float(offset[0]), float(offset[1])
            offset = [round(dx, 2), round(dy, 2)] if (-40.0 <= dx <= 40.0 and -40.0 <= dy <= 40.0) else fallback.get("offset")
        except (TypeError, ValueError):
            offset = fallback.get("offset")
    else:
        offset = fallback.get("offset")

    edit_room = candidate.get("edit_room") if isinstance(candidate.get("edit_room"), dict) else fallback.get("edit_room")

    chairs = candidate.get("chairs")
    try:
        chairs = max(0, min(20, int(chairs))) if chairs is not None else fallback.get("chairs")
    except (TypeError, ValueError):
        chairs = fallback.get("chairs")

    head_chairs = candidate.get("head_chairs")
    if not isinstance(head_chairs, bool):
        head_chairs = fallback.get("head_chairs")

    return {
        "action": action,
        "asset": asset,
        "count": count,
        "count_requested": requested,
        "guests": guests,
        "location": location,
        "issue": issue,
        "width": width,
        "height": height,
        "doors": doors,
        "windows": windows,
        "question": str(candidate.get("question") or "")[:400],
        "angle": angle,
        "item_width": item_width,
        "item_height": item_height,
        "item_scale": item_scale,
        "target_label": target_label,
        "new_label": new_label,
        "target_asset": target_asset,
        "offset": offset,
        "edit_room": edit_room if action == "edit_room" else None,
        "chairs": chairs,
        "head_chairs": head_chairs,
    }
