"""RA 9514 occupancy classifications VenFlo supports.

The occupant load factor — how many square metres of floor a single person is
allotted — is set by how the room is used, not by its size. RA 9514 RIRR 2019
Section 10.2.8.1.A specifies occupant load factors for assembly occupancies, and the
gap between them is large enough to decide whether a layout passes:

    A-1  concentrated       0.65 sqm/person   standing, no tables
    A-2  less concentrated  1.40 sqm/person   tables and chairs

For a 300 sqm room that is 461 people versus 214.

Only these two are listed. VenFlo's scope is MICE events (conferences, trade
exhibitions), which are assembly occupancy; Mercantile and Business are out of
scope and have no seeded rule. A classification belongs here only once a
FireCodeRule backs it — offering one that nothing reads is exactly what made
the original Constraint Analysis dropdown inert.
"""

OCCUPANCY_CLASSES = {
    "A-1": {
        "code": "A-1",
        "label": "Assembly — Concentrated (A-1)",
        "description": "Standing room, or seating without tables — trade exhibition floors, standing receptions.",
    },
    "A-2": {
        "code": "A-2",
        "label": "Assembly — Less Concentrated (A-2)",
        "description": "Tables and chairs — conference sessions, banquet rounds.",
    },
}

DEFAULT_OCCUPANCY_CLASS = "A-1"


def normalize_occupancy_class(value):
    """Coerce to a known classification.

    Falls back rather than raising: an unrecognised value on an old row must
    not take a compliance check offline, and the default is the stricter of the
    two on floor area per person.
    """
    return value if value in OCCUPANCY_CLASSES else DEFAULT_OCCUPANCY_CLASS


def occupancy_label(value):
    return OCCUPANCY_CLASSES[normalize_occupancy_class(value)]["label"]
