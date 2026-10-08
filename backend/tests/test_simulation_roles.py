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


from app.simulation.engine import resolve_zone_anchors  # noqa: E402


W, H = 20.0, 15.0
DOORS = [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
         {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"}]


def _placement(pid, x, y, w, h, role="barrier", zone=None, **kw):
    return {"id": pid, "x": x, "y": y, "w": w, "h": h, "rotation": 0,
            "label": "", "name": "", "seats": 0, "seat_radius": 0.55,
            "behavior": role, "role": role, "role_zone": zone,
            "service_s": kw.get("service_s"), "dwell_s": kw.get("dwell_s")}


def test_multiple_buffets_produce_multiple_anchors_in_id_order():
    placements = [
        _placement(1, 2.0, 2.0, 3.0, 0.8, role="queue", zone="food"),
        _placement(2, 12.0, 11.0, 3.0, 0.8, role="queue", zone="food"),
    ]
    r = resolve_zone_anchors(W, H, DOORS, placements, [])
    assert r["assets"]["food"] == [(3.5, 2.4), (13.5, 11.4)]
    assert r["zones"]["food"] == (3.5, 2.4)         # primary = first in id order
    assert r["sources"]["food"] == "asset"
    assert r["assets"]["booth"] == [] and r["sources"]["booth"] == "fallback"


def test_override_replaces_the_whole_anchor_list():
    placements = [_placement(1, 2.0, 2.0, 3.0, 0.8, role="queue", zone="food")]
    r = resolve_zone_anchors(W, H, DOORS, placements,
                             [{"zone": "food", "x": 7.0, "y": 7.0}])
    assert r["assets"]["food"] == [(7.0, 7.0)]
    assert r["zones"]["food"] == (7.0, 7.0)
    assert r["sources"]["food"] == "override"


def test_missing_zone_falls_back_to_the_geometric_default():
    r = resolve_zone_anchors(W, H, DOORS, [], [])
    assert r["sources"]["food"] == "fallback"
    assert r["zones"]["food"] == (W * 0.8, H * 0.2)
    assert r["zones"]["comfort"] == (W * 0.2, H * 0.85)
    assert r["zones"]["booth"] == (W * 0.5, H * 0.5)


def test_exit_doors_include_entrances():
    r = resolve_zone_anchors(W, H, DOORS, [], [])
    assert len(r["exit_centers"]) == 2


from app.simulation.engine import placement_behavior  # noqa: E402


def test_placement_behavior_prefers_the_router_role():
    p = _placement(1, 2.0, 2.0, 3.0, 0.8, role="dwell", zone="booth", dwell_s=90)
    p["behavior"] = "barrier"          # a stale direct-call field must not win
    b = placement_behavior(p)
    assert (b["type"], b["zone"], b["dwell_s"]) == ("dwell", "booth", 90.0)


def test_placement_behavior_discards_a_role_with_an_unusable_zone():
    # A role pointed at a zone it cannot claim must not flow through as a
    # phantom anchor: the asset name re-classifies it...
    misplaced = _placement(1, 2.0, 2.0, 3.0, 0.8, role="queue", zone="stage")
    misplaced["name"] = "Buffet Station"
    assert (placement_behavior(misplaced)["type"],
            placement_behavior(misplaced)["zone"]) == ("queue", "food")
    # ...and a name that matches nothing is a barrier, not a floating role.
    stray = _placement(2, 2.0, 2.0, 3.0, 0.8, role="dwell", zone=None)
    assert placement_behavior(stray)["type"] == "barrier"


def test_unknown_behavior_type_still_classifies_by_name():
    # An unrecognized non-empty type must not skip the name-keyword fallback.
    rules = parse_behavior_rules('{"type": "vendor stall"}', "Registration Desk")
    assert (rules["type"], rules["zone"]) == ("queue", "registration")
    assert parse_behavior_rules('{"type": "vendor stall"}',
                                "Fire Extinguisher Station")["type"] == "barrier"
