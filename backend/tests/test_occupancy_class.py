"""Occupancy classification: which occupant-load rule the engine reads.

The load factor is the largest single lever on a compliance verdict — the same
room legitimately holds 461 people under A-1 and 214 under A-2 — so the rule
that governs a project must never be decided by row ordering.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.router import _rules_for_class  # noqa: E402
from app.occupancy import (  # noqa: E402
    DEFAULT_OCCUPANCY_CLASS,
    OCCUPANCY_CLASSES,
    normalize_occupancy_class,
    occupancy_label,
)


class _Rule:
    """Stand-in for a FireCodeRule row — the resolver only reads two fields."""

    def __init__(self, metric, value, occ_class=None):
        self.Frcode_Metric = metric
        self.Frcode_Value = value
        self.Frcode_OccupancyClass = occ_class


A1 = _Rule("Occupant_Load_Factor", 0.65, "A-1")
A2 = _Rule("Occupant_Load_Factor", 1.40, "A-2")
AISLE = _Rule("Aisle_Width_Min", 1.12, None)


class TestNormalize:
    def test_known_classes_pass_through(self):
        for code in OCCUPANCY_CLASSES:
            assert normalize_occupancy_class(code) == code

    def test_unknown_falls_back_rather_than_raising(self):
        # An old row or a bad payload must not take compliance checking offline.
        assert normalize_occupancy_class("Mercantile (M)") == DEFAULT_OCCUPANCY_CLASS
        assert normalize_occupancy_class(None) == DEFAULT_OCCUPANCY_CLASS
        assert normalize_occupancy_class("") == DEFAULT_OCCUPANCY_CLASS

    def test_default_is_the_stricter_floor_area(self):
        # A-1 allots less space per person, so defaulting to it never silently
        # grants a project more headroom than it asked for.
        assert DEFAULT_OCCUPANCY_CLASS == "A-1"

    def test_label_is_always_resolvable(self):
        assert occupancy_label("A-2").startswith("Assembly")
        assert occupancy_label("nonsense") == OCCUPANCY_CLASSES["A-1"]["label"]


class TestRulesForClass:
    def test_picks_the_matching_classification(self):
        rules = _rules_for_class([A1, A2], "A-2")
        assert rules["Occupant_Load_Factor"].Frcode_Value == 1.40

    def test_ignores_other_classifications(self):
        rules = _rules_for_class([A1, A2], "A-1")
        assert rules["Occupant_Load_Factor"].Frcode_Value == 0.65

    def test_unscoped_rules_apply_to_every_classification(self):
        for code in ("A-1", "A-2"):
            assert _rules_for_class([AISLE], code)["Aisle_Width_Min"].Frcode_Value == 1.12

    def test_scoped_rule_beats_the_catch_all_regardless_of_order(self):
        catch_all = _Rule("Occupant_Load_Factor", 0.65, None)
        # The scoped row must win whichever order the query returns them in.
        for rows in ([catch_all, A2], [A2, catch_all]):
            rules = _rules_for_class(rows, "A-2")
            assert rules["Occupant_Load_Factor"].Frcode_Value == 1.40

    def test_catch_all_used_when_no_scoped_rule_exists(self):
        catch_all = _Rule("Occupant_Load_Factor", 0.65, None)
        rules = _rules_for_class([catch_all], "A-2")
        assert rules["Occupant_Load_Factor"].Frcode_Value == 0.65

    def test_metric_absent_when_nothing_matches(self):
        assert "Occupant_Load_Factor" not in _rules_for_class([A2], "A-1")

    def test_max_occupancy_differs_by_more_than_2x(self):
        """The reason this plumbing exists at all."""
        area = 300.0
        a1 = int(area / _rules_for_class([A1, A2], "A-1")["Occupant_Load_Factor"].Frcode_Value)
        a2 = int(area / _rules_for_class([A1, A2], "A-2")["Occupant_Load_Factor"].Frcode_Value)
        assert a1 == 461 and a2 == 214
        assert a1 / a2 == pytest.approx(2.15, abs=0.01)
