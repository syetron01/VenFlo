"""Scenario vocabulary + asset-role parsing (Module 5 — asset-driven rework).

Run with:  .venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import (  # noqa: E402
    DEFAULT_SCENARIO, LEGACY_PHASE_ALIASES, SCENARIOS, parse_behavior_rules,
    phase_buckets, resolve_scenario,
)


def test_scenarios_are_the_four_generic_names():
    assert SCENARIOS == ("Arrival & Settling", "Circulation & Activity",
                         "Disperse", "Evacuation")


def test_resolve_scenario_maps_legacy_names():
    assert resolve_scenario("Registration") == "Arrival & Settling"
    assert resolve_scenario("Lunch Break") == "Circulation & Activity"
    assert resolve_scenario("Keynote Rush") == "Circulation & Activity"
    assert resolve_scenario("Event Close") == "Evacuation"
    assert set(LEGACY_PHASE_ALIASES) == {"Registration", "Lunch Break",
                                         "Keynote Rush", "Event Close"}


def test_resolve_scenario_strict_only_accepts_known_names():
    assert resolve_scenario("Evacuation", strict=True) == "Evacuation"
    assert resolve_scenario("Registration", strict=True) == "Arrival & Settling"
    assert resolve_scenario("Nonsense", strict=True) is None
    assert resolve_scenario(None, strict=False) == DEFAULT_SCENARIO


def test_queue_and_dwell_roles_parse_explicitly():
    desk = parse_behavior_rules('{"type": "queue", "zone": "registration", "service_s": 8}')
    assert (desk["type"], desk["zone"], desk["service_s"]) == ("queue", "registration", 8.0)
    buffet = parse_behavior_rules('{"type": "queue", "zone": "food"}')
    assert buffet["service_s"] == 12.0          # survey-calibrated default
    booth = parse_behavior_rules('{"type": "dwell", "zone": "booth", "dwell_s": 90}')
    assert (booth["type"], booth["zone"], booth["dwell_s"]) == ("dwell", "booth", 90.0)
    stage = parse_behavior_rules('{"type": "attract", "zone": "stage"}')
    assert (stage["type"], stage["zone"]) == ("attract", "stage")


def test_legacy_booth_rules_become_dwell():
    booth = parse_behavior_rules('{"type": "booth", "dwell_s": 120}')
    assert booth["type"] == "dwell"
    assert booth["zone"] == "booth"
    assert booth["dwell_s"] == 120.0


def test_barrier_and_missing_rules_fall_back_to_name_keywords():
    # Shipped catalog rows authored before migration 022 are plain barriers:
    # their identity must still classify them.
    desk = parse_behavior_rules('{"type": "barrier"}', "Registration Desk")
    assert (desk["type"], desk["zone"]) == ("queue", "registration")
    buffet = parse_behavior_rules(None, "Buffet Station")
    assert (buffet["type"], buffet["zone"]) == ("queue", "food")
    stage = parse_behavior_rules('{"type": "barrier"}', "Stage Platform (Large)")
    assert (stage["type"], stage["zone"]) == ("attract", "stage")
    ext = parse_behavior_rules('{"type": "barrier"}', "Fire Extinguisher Station")
    assert ext["type"] == "barrier"


def test_explicit_role_wins_over_name():
    # An admin who marks a table as a barrier keeps it a barrier.
    table = parse_behavior_rules('{"type": "barrier"}', "Round Table (6-seater)")
    assert table["type"] == "barrier" and table["seats"] == 0


def test_seating_rules_still_win_and_clamp():
    rules = parse_behavior_rules('{"seats": 10, "seat_radius": 0.6}')
    assert rules["seats"] == 10 and rules["type"] == "seating"
    assert rules["zone"] is None


def test_service_and_dwell_clamps():
    assert parse_behavior_rules('{"type": "queue", "zone": "food", "service_s": 999}')["service_s"] == 120.0
    assert parse_behavior_rules('{"type": "queue", "zone": "food", "service_s": 0}')["service_s"] == 1.0
    assert parse_behavior_rules('{"type": "dwell", "zone": "booth", "dwell_s": 1}')["dwell_s"] == 10.0
    assert parse_behavior_rules('{"type": "dwell", "zone": "booth", "dwell_s": 99999}')["dwell_s"] == 1800.0


def test_phase_buckets_circulation_and_legacy_keys():
    assert phase_buckets("Arrival & Settling", {}, 10) == {"queue": 10}
    # Legacy Lunch payload distributes food/comfort/exit; booth+stage stay 0.
    counts = phase_buckets("Circulation & Activity",
                           {"food": 60, "comfort": 25, "exit": 15}, 100)
    assert counts == {"food": 60, "booth": 0, "stage": 0,
                      "comfort": 25, "exit": 15, "seated": 0}
    # Legacy Keynote payload maps onto stage + seated.
    counts = phase_buckets("Circulation & Activity",
                           {"stage": 90, "seated": 10}, 100)
    assert counts == {"food": 0, "booth": 0, "stage": 90,
                      "comfort": 0, "exit": 0, "seated": 10}


def test_phase_buckets_evacuation_maps_legacy_seated_to_stay():
    assert phase_buckets("Evacuation", {"exit": 95, "seated": 5}, 100) == \
        {"exit": 95, "stay": 5}
    assert phase_buckets("Disperse", {"exit": 100}, 100) == {"exit": 100, "stay": 0}
