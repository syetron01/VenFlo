"""Occupancy classification: which occupant-load rule the engine reads.

The load factor is the largest single lever on a compliance verdict — the same
room legitimately holds 461 people under concentrated assembly (0.65 m²/person)
and 214 under less concentrated assembly (1.40 m²/person) — so the rule
that governs a project must never be decided by row ordering.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_occupancy_class.py -v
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
    """Stand-in for a FireCodeRule row — the resolver only reads three fields."""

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

    def test_unknown_or_empty_returns_none(self):
        # Missing, empty, or unknown values must return None rather than silently
        # defaulting to concentrated assembly, preventing false compliance passes.
        assert normalize_occupancy_class("Mercantile (M)") is None
        assert normalize_occupancy_class(None) is None
        assert normalize_occupancy_class("") is None

    def test_default_occupancy_class_is_none(self):
        assert DEFAULT_OCCUPANCY_CLASS is None

    def test_statutory_descriptions_and_labels(self):
        # Exact statutory descriptions required by RA 9514 (2019 RIRR §10.2.8.1)
        assert occupancy_label("A-1") == "Concentrated assembly without fixed seats — 0.65 m²/person"
        assert occupancy_label("A-2") == "Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person"
        assert occupancy_label(None) is None
        assert occupancy_label("nonsense") is None

    def test_standing_room_purged_from_concentrated_assembly(self):
        # 2019 RIRR §10.2.8.1.A defines standing room separately as 0.28 m²/person;
        # A-1 (0.65 m²/person) must not mention standing room.
        desc_a1 = OCCUPANCY_CLASSES["A-1"]["description"].lower()
        label_a1 = OCCUPANCY_CLASSES["A-1"]["label"].lower()
        assert "standing room" not in desc_a1
        assert "standing room" not in label_a1

    def test_official_labels_do_not_present_a1_a2_as_official(self):
        # A-1 and A-2 are internal legacy codes, not official RA 9514 headings.
        assert not OCCUPANCY_CLASSES["A-1"]["label"].startswith("A-1")
        assert not OCCUPANCY_CLASSES["A-2"]["label"].startswith("A-2")
        assert "(A-1)" not in OCCUPANCY_CLASSES["A-1"]["label"]
        assert "(A-2)" not in OCCUPANCY_CLASSES["A-2"]["label"]


class TestRulesForClass:
    def test_picks_the_matching_classification(self):
        rules = _rules_for_class([A1, A2], "A-2")
        assert rules["Occupant_Load_Factor"].Frcode_Value == 1.40

    def test_ignores_other_classifications(self):
        rules = _rules_for_class([A1, A2], "A-1")
        assert rules["Occupant_Load_Factor"].Frcode_Value == 0.65

    def test_unscoped_rules_apply_to_every_classification(self):
        for code in ("A-1", "A-2", None):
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

    def test_unassessed_classification_never_matches_occupant_load_factor(self):
        catch_all = _Rule("Occupant_Load_Factor", 0.65, None)
        rules = _rules_for_class([catch_all, A1, A2], None)
        assert "Occupant_Load_Factor" not in rules

        # Unscoped rules like aisle width still apply
        rules_with_aisle = _rules_for_class([catch_all, A1, AISLE], None)
        assert "Aisle_Width_Min" in rules_with_aisle
        assert "Occupant_Load_Factor" not in rules_with_aisle

    def test_max_occupancy_differs_by_more_than_2x(self):
        """The reason this plumbing exists at all."""
        area = 300.0
        a1 = int(area / _rules_for_class([A1, A2], "A-1")["Occupant_Load_Factor"].Frcode_Value)
        a2 = int(area / _rules_for_class([A1, A2], "A-2")["Occupant_Load_Factor"].Frcode_Value)
        assert a1 == 461 and a2 == 214
        assert a1 / a2 == pytest.approx(2.15, abs=0.01)
