"""Typical dimensions by room type — the last-resort scale prior (Module 3).

WHAT THIS IS
------------
A table of how big rooms of a given kind usually are. When a photograph
contains nothing whose size can be pinned down — no door, no banquet table, no
code-mandated guardrail — the room's own type is the only thing left to reason
from. Gemini classifies the venue, this table supplies the span that type
usually has, and the existing pixel arithmetic runs against it unchanged.

WHAT THIS IS NOT
----------------
A measurement of the room in front of the planner. Every other route in this
module measures something real and converts it; this one substitutes a
population average for the thing it could not see. Two gymnasia that are both
"typical" can differ by ten metres, so a dimension derived this way carries the
spread of the whole category, not the error of one reading.

That is why it sits last in the ranking (app/capture/references.py) and never
displaces a reference the tool could actually measure, and why the candidates
it produces are marked `estimated` like any other guess — a room sized from
this table is capped below high confidence by measure.py, and the audit trail
records which type was assumed.

The figures are planner-facing priors, not standards. Where a governing
dimension exists it is named, and the surrounding circulation is what varies:
a FIBA court is exactly 28 x 15 m, but the hall built around one is not.
"""

# long_m / short_m are the room's two runs, longest first — which of them is
# the "width" depends on which wall the planner photographed, so the caller
# picks by the side Gemini says it outlined.
#
# min/max bound what this type plausibly is. They are wide on purpose: their
# job is to catch a scale that is wrong by a factor, not to fine-tune one.
ROOM_TYPES = {
    "covered_court": {
        "label": "Barangay covered court",
        "long_m": 30.0, "short_m": 18.0,
        "long_range": (24.0, 36.0), "short_range": (14.0, 22.0),
        "basis": "A FIBA court is 28 x 15 m; a covered court adds roughly 2-3 m "
                 "of run-off on each side.",
    },
    "gymnasium": {
        "label": "School or sports gymnasium",
        "long_m": 32.0, "short_m": 19.0,
        "long_range": (25.0, 45.0), "short_range": (15.0, 26.0),
        "basis": "Built around a full 28 x 15 m court with run-off, seating and "
                 "circulation.",
    },
    "auditorium": {
        "label": "Auditorium or assembly hall",
        "long_m": 28.0, "short_m": 18.0,
        "long_range": (18.0, 45.0), "short_range": (12.0, 28.0),
        "basis": "Typical seated-assembly hall with a stage at one end.",
    },
    "exhibition_hall": {
        "label": "Exhibition hall",
        "long_m": 50.0, "short_m": 30.0,
        "long_range": (30.0, 90.0), "short_range": (20.0, 50.0),
        "basis": "Sized around 3 x 3 m booth grids with aisles between rows.",
    },
    "hotel_ballroom": {
        "label": "Hotel ballroom",
        "long_m": 30.0, "short_m": 20.0,
        "long_range": (18.0, 45.0), "short_range": (12.0, 28.0),
        "basis": "Banquet-capable room, usually divisible into thirds by "
                 "operable walls.",
    },
    "multipurpose_hall": {
        "label": "Multipurpose or social hall",
        "long_m": 24.0, "short_m": 15.0,
        "long_range": (15.0, 35.0), "short_range": (10.0, 22.0),
        "basis": "Flat-floor hall used for assemblies, dining and light sport.",
    },
    "function_room": {
        "label": "Function room",
        "long_m": 18.0, "short_m": 12.0,
        "long_range": (10.0, 26.0), "short_range": (7.0, 18.0),
        "basis": "Mid-size MICE room seating roughly 100-200 banquet-style.",
    },
    "small_function_room": {
        "label": "Small function room",
        "long_m": 12.0, "short_m": 8.0,
        "long_range": (7.0, 16.0), "short_range": (5.0, 11.0),
        "basis": "Breakout room seating roughly 30-60.",
    },
    "conference_room": {
        "label": "Conference or board room",
        "long_m": 11.0, "short_m": 7.0,
        "long_range": (6.0, 16.0), "short_range": (4.0, 10.0),
        "basis": "Built around a single table with 1 m of circulation around it.",
    },
    "classroom": {
        "label": "Classroom or seminar room",
        "long_m": 9.0, "short_m": 7.0,
        "long_range": (6.0, 12.0), "short_range": (5.0, 9.0),
        "basis": "Standard teaching room for roughly 40 students.",
    },
}

# What Gemini is allowed to answer with. Kept identical to the table's keys so
# an unrecognised classification is dropped rather than quietly defaulted — a
# wrong type here scales the entire venue.
ROOM_TYPE_KEYS = tuple(ROOM_TYPES)


def typical_span(room_type, side):
    """The run this type usually has along `side` ('long' or 'short').

    Returns (metres, label, basis), or None for a type outside the table.
    """
    entry = ROOM_TYPES.get(room_type)
    if not entry or side not in ("long", "short"):
        return None
    metres = entry["long_m"] if side == "long" else entry["short_m"]
    return (metres, entry["label"], entry["basis"])


def plausible(room_type, metres, side):
    """Whether `metres` is a believable run for this type along `side`.

    Used to catch a scale that is wrong by a factor rather than by a few
    percent — a gymnasium measured at 4 m across has a broken reference
    somewhere, and saying so is more use than reporting the number.
    """
    entry = ROOM_TYPES.get(room_type)
    if not entry or metres is None:
        return None
    low, high = entry["long_range"] if side == "long" else entry["short_range"]
    return low <= metres <= high
