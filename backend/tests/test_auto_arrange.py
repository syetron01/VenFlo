"""Tests for improved Auto-Arrange feature with minimal-moves goal.

Acceptance criteria:
- Running Auto-Arrange on a valid, already distributed layout does not collapse its tables into rows along one wall.
- A layout with a fixable obstruction previews a limited set of moves that improves the relevant check.
- An unfixable venue issue is reported without unnecessary furniture movement.
- Cancel makes no changes; Apply saves exactly the previewed positions.
- A changed layout invalidates an old preview (stale detection).
- Asset count and identity remain unchanged.
"""

import math
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest
from app.canvas.solver import arrange_placements
from app.compliance.router import _evaluate

class FakeRule:
    def __init__(self, value, rid=6, title="Rule", level="mandatory"):
        self.Frcode_Value = value
        self.Frcode_ComplianceLevel = level
        self.Frcode_Section = "RA 9514 RIRR 2019"
        self.Frcode_ID = rid
        self.Frcode_Title = title

RULES = {
    "Aisle_Width_Min": FakeRule(1.12, 1, "Minimum Aisle Width"),
    "Exit_Clearance_Min": FakeRule(1.5, 2, "Exit Clearance Zone"),
    "Exit_Width_Min": FakeRule(0.915, 3, "Minimum Exit Width"),
    "Extinguisher_Spacing_Max": FakeRule(15.0, 4, "Fire Extinguisher Placement"),
    "Extinguisher_Travel_Strict_Max": FakeRule(10.0, 5, "Extinguisher Strict Travel"),
}

DOORS = [
    {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15.0, "width": 1.0, "type": "exit"},
]

W, H = 20.0, 15.0


def make_distributed_conference_layout():
    """17 tables + 1 stage distributed across a 20x15m room."""
    stage = {
        "id": 1, "x": 8.0, "y": 0.5, "w": 4.0, "h": 3.0, "rotation": 0,
        "label": "Main Stage", "category": "Structures", "name": "Stage Platform (Small)"
    }
    tables = []
    tid = 2
    for row in range(3):
        y = 5.0 + row * 3.0
        for col in range(6):
            if len(tables) >= 17:
                break
            x = 2.0 + col * 2.8
            tables.append({
                "id": tid, "x": x, "y": y, "w": 1.5, "h": 1.5, "rotation": 0,
                "label": f"Table {tid - 1}", "category": "Furniture & Seating", "name": "Round Table (6-seater)"
            })
            tid += 1
    return [stage] + tables


def test_distributed_conference_layout_does_not_collapse_or_move():
    """Auto-Arrange on a valid, already distributed layout does not collapse its tables into rows along one wall."""
    layout = make_distributed_conference_layout()
    assert len(layout) == 18

    arranged, notes = arrange_placements(W, H, DOORS, layout, RULES)

    # Asset count and identity must remain exactly identical
    assert len(arranged) == 18
    assert [p["id"] for p in arranged] == [p["id"] for p in layout]
    assert [p["label"] for p in arranged] == [p["label"] for p in layout]

    # No useful changes needed: 0 moves, all untouched
    assert notes["moved"] == 0
    assert notes["unchanged"] == 18
    assert notes["no_useful_changes"] is True
    assert all(not p.get("moved") for p in arranged)

    # Tables MUST NOT collapse to the top wall (y < 3.0)
    table_ys = [p["y"] for p in arranged if "Table" in p["label"]]
    assert max(table_ys) >= 11.0, "Tables must remain distributed across the room!"
    assert sorted(table_ys) == sorted(p["y"] for p in layout if "Table" in p["label"])


def test_fixable_door_obstruction_moves_only_the_obstructed_asset():
    """A layout with a fixable obstruction previews a limited set of moves that improves the relevant check."""
    layout = make_distributed_conference_layout()

    # Intentionally move Table 10 into the door clearance zone of bottom door (y=15, clearance=1.5m)
    for p in layout:
        if p["label"] == "Table 10":
            p["x"] = 10.0
            p["y"] = 14.0

    arranged, notes = arrange_placements(W, H, DOORS, layout, RULES)

    # Exactly 1 asset moved: Table 10
    assert notes["moved"] == 1
    assert notes["unchanged"] == 17
    assert notes["no_useful_changes"] is False

    moved_assets = [p for p in arranged if p.get("moved")]
    assert len(moved_assets) == 1
    assert moved_assets[0]["label"] == "Table 10"

    # Table 10 moved just enough to clear the door, not across the room
    orig_t10 = next(p for p in layout if p["label"] == "Table 10")
    move_dist = math.hypot(moved_assets[0]["x"] - orig_t10["x"], moved_assets[0]["y"] - orig_t10["y"])
    assert move_dist < 5.0, f"Move distance {move_dist}m should be minimal and local!"

    # Verify that the layout now passes Exit Clearance check
    inputs = {
        "project": SimpleNamespace(Proj_OccupancyClass="A-1", Proj_Occupancy=100),
        "width": W, "height": H, "doors": DOORS, "rules": RULES, "placements": arranged, "occupancy": 100,
    }
    violations, summary = _evaluate(1, inputs)
    fr3 = next(c for c in summary["checks"] if c["rule_id"] == "fr3")
    assert fr3["status"] == "pass", "Exit clearance should now pass after moving the table!"


def test_unfixable_venue_issue_does_not_move_furniture():
    """An unfixable venue issue (narrow door width) is reported without unnecessary furniture movement."""
    layout = make_distributed_conference_layout()

    # Narrow door (0.75m < 0.915m)
    narrow_doors = [
        {"id": "d1", "wall": "bottom", "position": 10.0, "width": 0.75, "type": "entrance"},
        {"id": "d2", "wall": "top", "position": 15.0, "width": 1.0, "type": "exit"},
    ]

    arranged, notes = arrange_placements(W, H, narrow_doors, layout, RULES)

    # Furniture was not moved
    assert notes["moved"] == 0
    assert notes["unchanged"] == 18
    assert notes["no_useful_changes"] is True
    assert len(notes["venue_issues"]) > 0
    assert any("width" in issue.lower() for issue in notes["venue_issues"])


def test_asset_count_and_identity_remain_strictly_conserved():
    """Auto-Arrange works only with assets already on the canvas. Never adds, removes, or replaces."""
    layout = [
        {"id": 101, "x": 1.0, "y": 1.0, "w": 2.0, "h": 1.0, "rotation": 0, "label": "Desk A", "category": "Structures", "name": "Registration Desk"},
        {"id": 202, "x": 1.2, "y": 1.1, "w": 2.0, "h": 1.0, "rotation": 0, "label": "Desk B", "category": "Structures", "name": "Registration Desk"},
    ]

    arranged, notes = arrange_placements(W, H, DOORS, layout, RULES)

    assert len(arranged) == 2
    assert {p["id"] for p in arranged} == {101, 202}
    assert {p["label"] for p in arranged} == {"Desk A", "Desk B"}
    assert {p["name"] for p in arranged} == {"Registration Desk"}


def test_preserves_rotation_where_possible():
    """Auto-Arrange preserves rotation for rotated assets."""
    layout = [
        {"id": 1, "x": 5.0, "y": 5.0, "w": 2.0, "h": 1.0, "rotation": 45, "label": "Turned Table", "category": "Furniture & Seating", "name": "Table"},
        {"id": 2, "x": 12.0, "y": 5.0, "w": 2.0, "h": 1.0, "rotation": 90, "label": "Upright Desk", "category": "Structures", "name": "Desk"},
    ]
    arranged, notes = arrange_placements(W, H, DOORS, layout, RULES)
    p1 = next(p for p in arranged if p["id"] == 1)
    p2 = next(p for p in arranged if p["id"] == 2)
    assert p1["rotation"] == 45
    assert p2["rotation"] == 90
