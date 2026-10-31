"""RA 9514 occupancy classifications VenFlo supports.

The occupant load factor — how many square metres of floor a single person is
allotted — is set by how the room is used, not by its size. RA 9514 RIRR 2019
Section 10.2.8.1.A specifies occupant load factors for assembly occupancies:

    Concentrated assembly without fixed seats: 0.65 sqm/person
    Less concentrated assembly (conference / exhibit): 1.40 sqm/person

Note: Standing or waiting space is listed separately under RA 9514 RIRR §10.2.8.1.A
at 0.28 m²/person and is omitted until spatial egress modeling is implemented.
"""

OCCUPANCY_CLASSES = {
    "A-1": {
        "code": "A-1",
        "label": "Concentrated assembly without fixed seats — 0.65 m²/person",
        "description": "Concentrated assembly without fixed seats — 0.65 m²/person",
        "load_factor": 0.65,
    },
    "A-2": {
        "code": "A-2",
        "label": "Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person",
        "description": "Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person",
        "load_factor": 1.40,
    },
}

DEFAULT_OCCUPANCY_CLASS = None


def normalize_occupancy_class(value):
    """Normalize to a known classification code, or None if unassessed or invalid.

    Unselected or unrecognized values return None rather than silently defaulting
    to concentrated assembly, preventing false compliance passes.
    """
    if not value:
        return None
    val_str = str(value).strip()
    return val_str if val_str in OCCUPANCY_CLASSES else None


def occupancy_label(value):
    """Return the statutory description for an occupancy classification, or None."""
    norm = normalize_occupancy_class(value)
    if norm is None:
        return None
    return OCCUPANCY_CLASSES[norm]["label"]
