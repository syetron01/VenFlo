"""Auto-Arrange — pinned, because nothing else pins it.

`solve_layout` is the one placement path in VenFlo that produces a properly
spaced event floor, and until this file it had no test at all. That mattered
the moment its table-grid closure was lifted to a module-level helper so the
Layout Assistant could use the same spacing: a refactor of working, uncovered
code is a blind edit.

These are characterisation tests. They assert what the solver does *today*, not
what it ideally should do — their job is to fail loudly if the lift changed a
single coordinate. The properties further down (pitch, legality) are the parts
that are genuinely meaningful and worth keeping if the fixed coordinates are
ever deliberately revised.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import itertools
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.canvas.solver import AISLE_SLACK, solve_layout  # noqa: E402
from app.compliance.autoresolve import _clears_doors, _clears_neighbours  # noqa: E402
from app.compliance.router import _rect_gap  # noqa: E402

AISLE, CLEARANCE = 1.12, 1.5


class FakeRule:
    def __init__(self, value):
        self.Frcode_Value = value


RULES = {
    "Aisle_Width_Min": FakeRule(AISLE),
    "Exit_Clearance_Min": FakeRule(CLEARANCE),
    "Extinguisher_Spacing_Max": FakeRule(23.0),
}

# (asset_id, width, length, category) — the shape `lib()` unpacks.
ASSETS = {
    "Stage Platform (Small)": (6, 4.0, 3.0, "Structures"),
    "Stage Platform (Large)": (7, 8.0, 4.0, "Structures"),
    "Registration Desk": (9, 2.0, 0.6, "Structures"),
    "Buffet Station": (10, 3.0, 0.8, "Structures"),
    "Round Table (6-seater)": (1, 1.5, 1.5, "Furniture & Seating"),
    "Fire Extinguisher Station": (12, 0.4, 0.3, "Signage & Safety"),
    "Emergency Exit Sign": (13, 0.6, 0.2, "Signage & Safety"),
}

DOORS = [
    {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
]

W, H = 20.0, 15.0

# Exactly what the solver emits today for (20 x 15 m, 60 guests, DOORS above).
EXPECTED = [
    ("Main Stage", "Stage Platform (Small)", 0.1, 6.1),
    ("Buffet", "Buffet Station", 4.35, 0.1),
    ("Registration", "Registration Desk", 2.6, 14.1),
    ("Table 1", "Round Table (6-seater)", 0.1, 0.1),
    ("Table 2", "Round Table (6-seater)", 10.78, 0.1),
    ("Table 3", "Round Table (6-seater)", 0.1, 2.77),
    ("Table 4", "Round Table (6-seater)", 2.77, 2.77),
    ("Table 5", "Round Table (6-seater)", 5.44, 2.77),
    ("Table 6", "Round Table (6-seater)", 8.11, 2.77),
    ("Table 7", "Round Table (6-seater)", 10.78, 2.77),
    ("Table 8", "Round Table (6-seater)", 13.45, 2.77),
    ("Table 9", "Round Table (6-seater)", 16.12, 2.77),
    ("Table 10", "Round Table (6-seater)", 5.44, 5.44),
    ("Fire Ext. 1", "Fire Extinguisher Station", 9.8, 14.6),
    ("Exit Sign A", "Emergency Exit Sign", 9.7, 14.8),
    ("Exit Sign B", "Emergency Exit Sign", 14.7, 0.0),
]


def solve(w=W, h=H, occupancy=60, doors=None):
    return solve_layout(w, h, doors if doors is not None else DOORS,
                        occupancy, ASSETS, RULES)


class TestAutoArrangeIsUnchanged:
    """The lift must not move a single asset."""

    def test_every_placement_is_where_it_was(self):
        solved, _ = solve()
        got = [(s["label"], s["name"], s["x"], s["y"]) for s in solved]
        assert got == EXPECTED

    def test_the_notes_are_what_they_were(self):
        _, notes = solve()
        assert notes["tables"] == 10
        assert notes["seated"] == 60
        assert notes["requested_seats"] == 60
        assert notes["grid_capacity"] == 26
        assert notes["skipped"] == []

    def test_it_is_deterministic(self):
        first, _ = solve()
        second, _ = solve()
        assert [(s["label"], s["x"], s["y"]) for s in first] \
            == [(s["label"], s["x"], s["y"]) for s in second]


class TestAutoArrangeProperties:
    """The parts that are meaningful rather than merely current.

    If the fixed coordinates above are ever deliberately revised, these are the
    assertions that should survive the revision.
    """

    @staticmethod
    def _floor(solved):
        """Everything that forms an aisle — signage is wall-mounted and exempt."""
        return [s for s in solved if s["category"] in ("Furniture & Seating", "Structures")]

    def test_the_table_grid_is_pitched_a_legal_aisle_apart(self):
        """The property the assistant was missing: a real gap, not a slab."""
        tables = [s for s in solve()[0] if s["name"] == "Round Table (6-seater)"]
        xs = sorted({t["x"] for t in tables})
        gaps = [round(xs[i + 1] - (xs[i] + 1.5), 2) for i in range(len(xs) - 1)]
        assert gaps, "expected more than one column"
        for gap in gaps:
            assert gap >= AISLE, f"column gap {gap} m is under the {AISLE} m aisle"
        # Deliberately above the threshold, not on it — see AISLE_SLACK.
        assert min(gaps) >= AISLE + AISLE_SLACK - 0.01

    def test_nothing_on_the_floor_touches_anything_else(self):
        floor = self._floor(solve()[0])
        for a, b in itertools.combinations(floor, 2):
            gap = _rect_gap(a["x"], a["y"], a["w"], a["h"],
                            b["x"], b["y"], b["w"], b["h"])
            if gap is not None:
                assert gap >= AISLE, f"{a['label']} and {b['label']} are {gap} m apart"

    def test_every_floor_asset_clears_the_doors(self):
        for s in self._floor(solve()[0]):
            assert _clears_doors(s["x"], s["y"], s, DOORS, W, H, CLEARANCE), \
                f"{s['label']} sits in a doorway"

    def test_every_floor_asset_is_inside_the_room(self):
        for s in self._floor(solve()[0]):
            assert 0 <= s["x"] and s["x"] + s["w"] <= W
            assert 0 <= s["y"] and s["y"] + s["h"] <= H

    def test_the_aisle_rule_is_satisfied_against_all_neighbours(self):
        floor = self._floor(solve()[0])
        for i, s in enumerate(floor):
            others = floor[:i] + floor[i + 1:]
            assert _clears_neighbours(s["x"], s["y"], s, others, AISLE), \
                f"{s['label']} breaks the aisle rule"

    def test_a_bigger_headcount_seats_more_people(self):
        _, small = solve(occupancy=30)
        _, large = solve(occupancy=90, w=30.0, h=20.0)
        assert large["tables"] > small["tables"]

    def test_a_room_too_small_reports_a_shortfall_rather_than_overfilling(self):
        _, notes = solve(w=8.0, h=6.0, occupancy=200)
        assert notes["seated"] < notes["requested_seats"]
        assert notes["seating_shortfall"]["seats_short"] > 0
