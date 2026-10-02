"""fr6 extinguisher placement against RA 9514 RIRR 2019.

The RIRR makes the required travel distance depend on the hazard class and the
extinguisher rating (Sec. 10.2.6.9.G.2 Tables 7-8), neither of which VenFlo
records. The engine may only fail what every row forbids and must warn — never
flat-pass — for the limits it cannot evaluate. These tests pin that contract,
plus the no-doorway / reachable-unit placement claims.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_extinguisher_rules.py -v
"""

import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.router import _evaluate  # noqa: E402

SECTION = "RA 9514 RIRR 2019 §10.2.6.9.G.2 (Tables 7-8)"


class _Rule:
    def __init__(self, value, rid=6, title="Fire Extinguisher Travel Distance"):
        self.Frcode_Value = value
        self.Frcode_ComplianceLevel = "mandatory"
        self.Frcode_Section = SECTION
        self.Frcode_ID = rid
        self.Frcode_Title = title


RULES = {
    "Extinguisher_Spacing_Max": _Rule(15.0),
    "Extinguisher_Travel_Strict_Max": _Rule(10.0, rid=7),
}


def ext(pid=1, x=2.8, y=0.1, label="Fire Ext. 1"):
    return {"id": pid, "x": x, "y": y, "w": 0.4, "h": 0.3, "rotation": 0,
            "label": label, "category": "Signage & Safety",
            "name": "Fire Extinguisher Station"}


def door(position=3.0, swing="outward"):
    d = {"id": "d1", "wall": "bottom", "position": position,
         "width": 1.2, "type": "entrance"}
    if swing is not None:
        d["swing"] = swing
    return d


def inputs(placements, rules=None, w=6.0, h=4.0, doors=None, occupancy=20):
    return {
        "project": SimpleNamespace(Proj_OccupancyClass="A-1", Proj_Occupancy=occupancy),
        "width": w,
        "height": h,
        "doors": doors if doors is not None else [door()],
        "rules": rules if rules is not None else RULES,
        "placements": placements,
        "occupancy": occupancy,
    }


def fr6(placements, **kw):
    violations, summary = _evaluate(1, inputs(placements, **kw))
    check = next(c for c in summary["checks"] if c["rule_id"] == "fr6")
    return check, violations


class TestCoverageBands:
    def test_beyond_the_outer_ceiling_fails(self):
        # A single unit in one corner cannot cover a 20 x 15 m room within 15 m.
        check, violations = fr6([ext(x=0.2, y=0.2)], w=20.0, h=15.0,
                                doors=[door(position=10.0)])
        assert check["status"] == "fail"
        assert "outer ceiling" in check["detail"]
        assert any("outer ceiling" in v["Vltn_Description"] for v in violations)

    def test_within_the_ceiling_warns_with_the_limitation(self):
        check, violations = fr6([ext()])
        assert check["status"] == "warn"
        assert "hazard class" in check["detail"]
        assert "ratings" in check["detail"]
        assert not [v for v in violations
                    if "extinguisher" in v["Vltn_Description"].lower()]

    def test_no_units_is_a_failure_not_a_silent_pass(self):
        check, violations = fr6([])
        assert check["status"] == "fail"
        assert "No extinguishers placed" in check["detail"]
        assert any("No fire extinguishers" in v["Vltn_Description"] for v in violations)

    def test_rule_absent_warns_instead_of_passing(self):
        check, _ = fr6([ext()], rules={})
        assert check["status"] == "warn"
        assert "not configured" in check["detail"]


class TestPlacementSafety:
    def test_a_unit_in_the_doorway_fails(self):
        # The compliance engine must flag the placement the old solver produced:
        # a unit centred on the bottom door.
        check, violations = fr6([ext(x=9.8, y=14.6)], w=20.0, h=15.0,
                                doors=[door(position=10.0)])
        assert check["status"] == "fail"
        assert any("door opening" in v["Vltn_Description"] for v in violations)

    def test_a_unit_sealed_off_by_furniture_fails(self):
        # A full-height partition splits the room; the unit behind it cannot be
        # reached from the door even though it is not overlapping anything.
        partition = {"id": 90, "x": 10.0, "y": 0.0, "w": 0.5, "h": 15.0,
                     "rotation": 0, "label": "Partition",
                     "category": "Structures", "name": "Exhibition Booth"}
        check, violations = fr6([ext(x=11.0, y=1.0), partition],
                                w=20.0, h=15.0, doors=[door(position=5.0)])
        assert check["status"] == "fail"
        assert any("no walkable route" in v["Vltn_Description"] for v in violations)

    def test_missing_swing_data_is_reported(self):
        check, _ = fr6([ext()], doors=[door(swing=None)])
        assert check["status"] == "warn"
        assert "Door-swing clearance was not checked" in check["detail"]
        assert "d1" in check["detail"]
