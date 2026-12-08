"""RA 9514 RIRR 2019 assembly occupant load categories VenFlo supports.

The occupant load factor — how many square metres of net floor area a single
person is allotted — is set by how the room is used, not by its size. RA 9514
RIRR 2019 Rule 10, Division 8, Section 10.2.8.1 specifies occupant load factors
for places of assembly (gathering 50 or more persons per Division 3):

    Concentrated use without fixed seats (para 1): 0.65 m²/person (net)
    Less concentrated use — conference / dining / exhibit (para 2): 1.40 m²/person (net)

Note: Standing room or waiting space is listed under §10.2.8.1 para 3 at
0.28 m²/person and is omitted until dedicated waiting-zone modeling is added.
Internal keys "A-1" and "A-2" are VenFlo shorthand identifiers (RIRR 2019 does
not use A-1/A-2 codes).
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
