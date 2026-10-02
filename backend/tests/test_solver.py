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
import math
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.canvas.solver import AISLE_SLACK, arrange_placements, solve_layout  # noqa: E402
from app.compliance.autoresolve import (  # noqa: E402
    _clears_doors,
    _clears_neighbours,
    _coverage,
    extinguisher_blocks_approach,
    extinguisher_blocks_doorway,
    safe_wall_spot,
)
from app.compliance.router import _door_center, _evaluate, _rect_gap  # noqa: E402

AISLE, CLEARANCE = 1.12, 1.5
EXT_STRICT, EXT_CEILING = 10.0, 15.0


class FakeRule:
    def __init__(self, value, rid=6):
        self.Frcode_Value = value
        self.Frcode_ComplianceLevel = "mandatory"
        self.Frcode_Section = "RA 9514 RIRR 2019 §10.2.6.9.G.2 (Tests)"
        self.Frcode_ID = rid
        self.Frcode_Title = "Fire Extinguisher Travel Distance"


RULES = {
    "Aisle_Width_Min": FakeRule(AISLE),
    "Exit_Clearance_Min": FakeRule(CLEARANCE),
    "Extinguisher_Spacing_Max": FakeRule(EXT_CEILING),
    "Extinguisher_Travel_Strict_Max": FakeRule(EXT_STRICT, rid=7),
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
# The extinguisher coordinates were deliberately revised when the solver moved
# from an entrance seed to ranked safe-wall placement (see
# TestExtinguisherPlacement); everything else is unchanged.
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
    ("Fire Ext. 1", "Fire Extinguisher Station", 0.1, 4.6),
    ("Fire Ext. 2", "Fire Extinguisher Station", 19.35, 14.6),
    ("Fire Ext. 3", "Fire Extinguisher Station", 13.1, 0.1),
    ("Fire Ext. 4", "Fire Extinguisher Station", 0.1, 14.35),
    ("Fire Ext. 5", "Fire Extinguisher Station", 8.85, 14.6),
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


class TestExtinguisherPlacement:
    """Fire extinguishers go on safe wall space — never in a doorway — and are
    ranked by walkable coverage across the whole room, using every egress door.

    Solver coordinates are verified with the same predicates the compliance
    engine evaluates (extinguisher_blocks_doorway / _coverage / _evaluate), so
    these tests fail the moment placement and checking disagree.
    """

    @staticmethod
    def _ext(solved):
        return [s for s in solved if "extinguisher" in s["name"].lower()]

    def test_no_unit_sits_in_a_doorway_or_its_approach(self):
        solved, _ = solve()
        extinguishers = self._ext(solved)
        assert extinguishers
        for e in extinguishers:
            assert not extinguisher_blocks_doorway(e["x"], e["y"], e, DOORS, W, H), e["label"]
            assert not extinguisher_blocks_approach(e["x"], e["y"], e, DOORS, W, H), e["label"]

    def test_units_sit_along_normal_routes_near_the_egress_doors(self):
        solved, _ = solve()
        extinguishers = self._ext(solved)
        centers = [_door_center(d, W, H) for d in DOORS]
        for cx, cy in centers:
            nearest = min(
                math.hypot(e["x"] + e["w"] / 2 - cx, e["y"] + e["h"] / 2 - cy)
                for e in extinguishers)
            assert nearest <= EXT_STRICT, f"no extinguisher along a normal route near {(cx, cy)}"

    def test_an_occupied_entrance_wall_pushes_the_unit_elsewhere(self):
        door = {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"}
        # Both runs of the bottom wall are taken (the doorway itself stays
        # clear); the unit must not be forced into the doorway just because its
        # usual wall is full.
        blockers = [
            {"id": 98, "x": 0.0, "y": 14.2, "w": 9.0, "h": 0.8, "rotation": 0,
             "label": "Registration A", "category": "Structures", "name": "Registration Desk"},
            {"id": 99, "x": 11.0, "y": 14.2, "w": 9.0, "h": 0.8, "rotation": 0,
             "label": "Registration B", "category": "Structures", "name": "Registration Desk"},
        ]
        spot, _ = safe_wall_spot({"w": 0.4, "h": 0.3}, [], [door], W, H, blockers)
        assert spot is not None
        assert spot[2] != "bottom"
        assert not extinguisher_blocks_doorway(
            spot[0], spot[1], {"w": 0.4, "h": 0.3}, [door], W, H)

    @staticmethod
    def _wall_of(placement):
        x, y, w, h = placement["x"], placement["y"], placement["w"], placement["h"]
        if x <= 0.2:
            return "left"
        if x + w >= W - 0.2:
            return "right"
        if y <= 0.2:
            return "top"
        if y + h >= H - 0.2:
            return "bottom"
        return "?"

    def test_multiple_exits_are_all_considered(self):
        doors = [
            {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "top", "position": 5.0, "width": 0.91, "type": "exit"},
            {"id": "d3", "wall": "right", "position": 7.5, "width": 0.91, "type": "exit"},
        ]
        solved, _ = solve(doors=doors)
        extinguishers = self._ext(solved)
        assert extinguishers
        for d in doors:
            cx, cy = _door_center(d, W, H)
            nearest = min(
                math.hypot(e["x"] + e["w"] / 2 - cx, e["y"] + e["h"] / 2 - cy)
                for e in extinguishers)
            assert nearest <= EXT_STRICT, f"no extinguisher near the {d['wall']}-wall door"
            for e in extinguishers:
                assert not extinguisher_blocks_doorway(e["x"], e["y"], e, [d], W, H)
        # The units are spread around the room rather than clustered at the
        # main entrance.
        assert len({self._wall_of(e) for e in extinguishers}) >= 2

    def test_insufficient_wall_space_reports_and_preserves_identity(self):
        # A room smaller than the unit plus its margins has no safe wall run.
        tiny_w, tiny_h = 0.5, 0.4
        door = {"id": "d1", "wall": "bottom", "position": 0.25, "width": 0.3,
                "type": "entrance", "swing": "outward"}
        canvas = [
            {"id": 1, "x": 0.1, "y": 0.1, "w": 0.4, "h": 0.3, "rotation": 0,
             "label": "Fire Ext. A", "category": "Signage & Safety",
             "name": "Fire Extinguisher Station"},
            {"id": 2, "x": 0.05, "y": 0.05, "w": 0.4, "h": 0.3, "rotation": 0,
             "label": "Fire Ext. B", "category": "Signage & Safety",
             "name": "Fire Extinguisher Station"},
        ]
        arranged, notes = arrange_placements(tiny_w, tiny_h, [door], canvas, RULES)
        # Nothing is added or dropped: both units survive with their labels.
        assert len(arranged) == 2
        assert sorted(p["label"] for p in arranged) == ["Fire Ext. A", "Fire Ext. B"]
        assert sorted(notes["unplaced"]) == ["Fire Ext. A", "Fire Ext. B"]
        # And neither is reported as legally placed.
        assert all(p.get("moved") is not True for p in arranged)

    def test_placed_units_cover_the_room_within_the_strict_limit(self):
        solved, _ = solve()
        extinguishers = self._ext(solved)
        units = [(e["x"] + e["w"] / 2, e["y"] + e["h"] / 2) for e in extinguishers]
        worst, _wi, unreachable, _ui, _field = _coverage(units, solved, W, H)
        assert unreachable == 0
        assert worst <= EXT_STRICT + 0.5, f"worst walk {worst:.2f} m exceeds the strict limit"

    def test_compliance_engine_does_not_fail_the_solver_output(self):
        solved, _ = solve()
        inputs = {
            "project": SimpleNamespace(Proj_OccupancyClass="A-1", Proj_Occupancy=60),
            "width": W,
            "height": H,
            "doors": DOORS,
            "rules": RULES,
            "placements": solved,
            "occupancy": 60,
        }
        violations, summary = _evaluate(1, inputs)
        fr6 = next(c for c in summary["checks"] if c["rule_id"] == "fr6")
        # Inside the RIRR outer ceiling: a warning that names the unverifiable
        # hazard-specific limits, never a failure and never a flat pass.
        assert fr6["status"] == "warn"
        assert "hazard class" in fr6["detail"]
        assert not [v for v in violations
                    if "extinguisher" in v["Vltn_Description"].lower()]

    def test_missing_swing_geometry_is_reported_not_assumed(self):
        # DOORS carry no hinge/swing fields, so the solver cannot check the
        # swing and must say so rather than pretend it did.
        _, notes = solve()
        assert notes.get("limitations")
        assert any("swing" in line.lower() for line in notes["limitations"])
