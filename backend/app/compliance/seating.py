"""Row-seating classification shared by the aisle and seating-row checks.

The Admin assigns every asset a Simulation behavior (`Asset_BehaviorRules`), and
that is the authoritative statement of whether the asset provides seats at all.
It is not enough on its own: the simulation's "seating" role also covers tables
whose seats are arranged around them, while RA 9514 RIRR 2019 §10.2.8.2 para
H.1.a governs the 305 mm accessway between rows of seats. A table's footprint
must therefore stay on fr2's 1.12 m aisle rule instead of becoming a seat row.

The classifier is deliberately shared: fr2 (aisle width), d3 (seating rows), and
Auto-Resolve must agree on what a seat row is, or the engine proposes moves its
own verdict does not need. Results are cached per asset identity because
Auto-Resolve asks the same question again for every candidate position.
"""

import json
import re
from functools import lru_cache

SEATING_CATEGORIES = ("Furniture & Seating", "Dynamic Assets")

# Categories that the admin can give a seat role still have to name the physical
# seat type; this is the legacy fallback for rows saved before behavior rules.
ROW_SEAT_RE = re.compile(
    r"\b(chair|seat|seating|bench|pew|sofa|couch|armchair|settee|stool)s?\b",
    re.IGNORECASE,
)

# Behavior roles that describe something other than a seat. An admin who marks
# an asset as an obstacle, queue, booth or stage means it is not seating.
_NON_SEAT_ROLES = ("queue", "dwell", "attract", "barrier")


def behavior_rules(placement):
    """Parsed `Asset_BehaviorRules` for a placement (dict, JSON string or None)."""
    raw = placement.get("behavior_rules")
    if isinstance(raw, dict):
        return raw
    return _parse_behavior(raw if isinstance(raw, str) else "")


def _behavior_key(raw):
    """Hashable form of the rules for the classification cache."""
    if isinstance(raw, dict):
        try:
            return json.dumps(raw, sort_keys=True)
        except (TypeError, ValueError):
            return ""
    return raw if isinstance(raw, str) else ""


def _parse_behavior(raw):
    if not raw.strip():
        return {}
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _declared_seats(rules):
    try:
        return int(rules.get("seats") or 0)
    except (TypeError, ValueError):
        return 0


def _looks_like_table(name, label):
    return "table" in f"{name} {label}".lower()


def is_row_seating(placement):
    """True when the placement is a seat in a seating row (chair/bench/sofa...).

    Precedence:
      1. An explicit `arrangement` (row/table) wins. It is not edited by the
         current Admin form yet, but it lets a seating asset be classified
         without the name heuristic.
      2. A declared non-seat role (barrier/queue/dwell/attract) is not seating.
      3. Seating behavior or declared seats classify the asset, unless its name
         says it is a table (seats around a table are not a row of seats).
      4. Assets with no behavior rules keep the legacy name-based fallback.
    """
    if placement.get("category") not in SEATING_CATEGORIES:
        return False
    return _is_row_seating(
        placement.get("name") or "",
        placement.get("label") or "",
        _behavior_key(placement.get("behavior_rules")),
    )


@lru_cache(maxsize=4096)
def _is_row_seating(name, label, raw_behavior):
    rules = _parse_behavior(raw_behavior)
    arrangement = str(rules.get("arrangement") or "").strip().lower()
    if arrangement in ("row", "table"):
        return arrangement == "row"
    kind = str(rules.get("type") or "").strip().lower()
    if kind in _NON_SEAT_ROLES:
        return False
    if kind == "seating" or _declared_seats(rules) > 0:
        return not _looks_like_table(name, label)
    return bool(ROW_SEAT_RE.search(f"{name} {label}"))


def is_seating_pair(first, second):
    """Both placements are row seating, so fr2 leaves their spacing to d3."""
    return is_row_seating(first) and is_row_seating(second)


def seating_bounds(placement):
    """Axis-aligned footprint bounds (x0, y0, x1, y1) for 0/90/180/270 degrees.

    A chair turned 90 degrees is still a chair in a row. The aisle helper only
    recognises 0/180 as axis-aligned, which is why turned seating disappeared
    from the row check; this normalises the quarter turns instead.
    Returns None for an arbitrary angle.
    """
    try:
        rotation = int(round(float(placement.get("rotation") or 0))) % 360
        width = float(placement["w"])
        height = float(placement["h"])
        x = float(placement["x"])
        y = float(placement["y"])
    except (KeyError, TypeError, ValueError):
        return None
    if rotation % 90:
        return None
    cx, cy = x + width / 2.0, y + height / 2.0
    if rotation % 180:
        width, height = height, width
    return (cx - width / 2.0, cy - height / 2.0, cx + width / 2.0, cy + height / 2.0)
