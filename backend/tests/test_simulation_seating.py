"""
Seating model and Sim_ZoneDistribution semantics (Module 5 — Flow Analytics).

Covers the pure helpers plus the builtin SFM engine end-to-end on a small
scenario. No database, no HTTP, no jupedsim wheel — the jupedsim adapter shares
these helpers and is checked against the same promises by
`validation/verify_seating.py`.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import math
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import (  # noqa: E402
    SEAT_MIN_SPACING,
    build_seats,
    normalize_distribution,
    parse_behavior_rules,
    phase_buckets,
    run_simulation,
    seat_order,
    _Agent,
    _closest_point_on_rect,
    _in_rect,
    _project_out_of_rect,
    _seat_ring,
    _zone_snapshot,
)


# ------------------------------------------------------- parse_behavior_rules

def test_behavior_rules_reads_declared_seats():
    rules = parse_behavior_rules('{"seats": 10, "seat_radius": 0.6}')
    assert rules["seats"] == 10
    assert rules["seat_radius"] == 0.6
    assert rules["type"] == "seating"


def test_behavior_rules_falls_back_to_the_asset_name():
    assert parse_behavior_rules(None, "Round Table (6-seater)")["seats"] == 6
    assert parse_behavior_rules("", "Rectangular Table (8-seater)")["seats"] == 8


def test_barriers_and_booths_have_no_seats():
    # A stage is an obstacle. A booth is one too — its patrons stand for
    # dwell_s, so it contributes no seats to the plan.
    assert parse_behavior_rules('{"type": "barrier"}', "Stage (4-seater)")["seats"] == 0
    booth = parse_behavior_rules('{"type": "booth", "dwell_s": 120}')
    assert booth["seats"] == 0
    assert booth["dwell_s"] == 120.0


def test_behavior_rules_survives_garbage():
    for junk in (None, "", "not json", "[1, 2]", '{"seats": "lots"}', 12):
        assert parse_behavior_rules(junk)["seats"] == 0


def test_seat_radius_is_clamped():
    assert parse_behavior_rules('{"seats": 4, "seat_radius": 99}')["seat_radius"] == 2.0
    assert parse_behavior_rules('{"seats": 4, "seat_radius": 0.01}')["seat_radius"] == 0.2


# -------------------------------------------------------------- seat geometry

def test_seat_ring_sits_outside_the_footprint():
    ring = _seat_ring(4.0, 3.0, 1.5, 1.5, 8, 0.55)
    assert len(ring) == 8
    for x, y in ring:
        inside = 4.0 < x < 5.5 and 3.0 < y < 4.5
        assert not inside, "a seat landed inside the table"
        # every point is on the expanded rect's perimeter
        assert math.isclose(min(abs(x - 3.45), abs(x - 6.05),
                                abs(y - 2.45), abs(y - 5.05)), 0.0, abs_tol=1e-6)


def test_seat_ring_is_deterministic():
    assert _seat_ring(4.0, 3.0, 1.5, 1.5, 8, 0.55) == _seat_ring(4.0, 3.0, 1.5, 1.5, 8, 0.55)


def test_identical_tables_at_different_places_are_not_in_lockstep():
    a = _seat_ring(2.0, 2.0, 1.5, 1.5, 6, 0.55)
    b = _seat_ring(9.0, 7.0, 1.5, 1.5, 6, 0.55)
    offsets = {(round(x - 2.0, 4), round(y - 2.0, 4)) for x, y in a}
    assert offsets != {(round(x - 9.0, 4), round(y - 7.0, 4)) for x, y in b}


def test_overlapping_seats_reduce_capacity_instead_of_stacking():
    # Two tables shoulder to shoulder with a wide seat radius: the rings collide,
    # so capacity honestly falls rather than producing unsittable seats.
    placements = [
        {"x": 2.0, "y": 2.0, "w": 1.5, "h": 1.5, "seats": 8, "seat_radius": 1.0},
        {"x": 4.2, "y": 2.0, "w": 1.5, "h": 1.5, "seats": 8, "seat_radius": 1.0},
    ]
    rects = [(p["x"], p["y"], p["w"], p["h"]) for p in placements]
    seats = build_seats(placements, 20.0, 15.0, rects)
    assert len(seats) < 16
    closest = min(math.dist(seats[i], seats[j])
                  for i in range(len(seats)) for j in range(i + 1, len(seats)))
    assert closest >= SEAT_MIN_SPACING


def test_seat_order_is_a_permutation():
    for count in (0, 1, 6, 7, 10, 49, 600):
        order = seat_order(count)
        assert sorted(order) == list(range(count))


# ------------------------------------------------------- rotated obstacles

def test_rotated_seat_ring_turns_with_the_table():
    base = _seat_ring(4.0, 3.0, 2.0, 1.0, 8, 0.55)
    turned = _seat_ring(4.0, 3.0, 2.0, 1.0, 8, 0.55, 90)
    cx, cy = 5.0, 3.5                                  # rect centre

    def rot90(p):
        dx, dy = p[0] - cx, p[1] - cy
        return (cx - dy, cy + dx)

    assert turned == pytest.approx([rot90(p) for p in base])


def test_rotated_seat_ring_sits_outside_the_rotated_footprint():
    rects = [(4.0, 3.0, 2.0, 1.0, 90)]                 # x in [4.5,5.5], y in [2.5,4.5]
    ring = _seat_ring(4.0, 3.0, 2.0, 1.0, 8, 0.55, 90)
    for sx, sy in ring:
        assert not _in_rect(sx, sy, rects), "a seat landed inside the turned table"


def test_point_inside_a_rotated_obstacle_is_detected():
    rects = [(0.0, 0.0, 2.0, 1.0, 90)]                 # x in [0.5,1.5], y in [-0.5,1.5]
    assert _in_rect(1.0, 0.5, rects)
    assert not _in_rect(1.8, 0.5, rects)


def test_projection_escapes_a_rotated_obstacle():
    rects = [(0.0, 0.0, 2.0, 1.0, 90)]
    x, y = _project_out_of_rect((1.0, 0.5), rects, 20.0, 15.0)
    assert not _in_rect(x, y, rects)
    # Centre to outside face is 0.5 m, plus the 0.5 m nudge.
    assert math.hypot(x - 1.0, y - 0.5) == pytest.approx(1.0)


def test_closest_point_on_a_rotated_rect():
    # Rotated rect occupies x in [0.5,1.5]; the point to its right clamps onto
    # the right face, not onto the unrotated footprint's edge.
    assert _closest_point_on_rect(3.0, 0.5, 0.0, 0.0, 2.0, 1.0, 90) == \
        pytest.approx((1.5, 0.5))


def test_rotated_table_seats_its_occupants_outside_the_footprint():
    placements = [{"x": 4.0, "y": 3.0, "w": 3.0, "h": 1.0, "rotation": 90,
                   "seats": 6, "seat_radius": 0.55}]
    rects = [(p["x"], p["y"], p["w"], p["h"], p["rotation"]) for p in placements]
    seats = build_seats(placements, 20.0, 15.0, rects)
    assert len(seats) == 6
    for sx, sy in seats:
        assert not _in_rect(sx, sy, rects)


def test_obb_corners_match_the_compliance_engine():
    """The crowd engine and the rule engine must cut the same shape out of the
    room, or a layout could pass a check and still route a crowd through the
    furniture (or vice versa)."""
    from app.compliance.router import _obb_corners as compliance_corners
    from app.simulation.engine import _obb_corners as engine_corners
    assert engine_corners(4.0, 3.0, 2.0, 1.0, 90) == \
        pytest.approx(compliance_corners(4.0, 3.0, 2.0, 1.0, 90))



# ------------------------------------------------------- distribution parsing

def test_distribution_keys_are_kept_verbatim():
    assert normalize_distribution({"stage": 90, "seated": 10}) == {"stage": 90.0, "seated": 10.0}
    assert normalize_distribution({"exit": -5}) == {"exit": 0.0}
    assert normalize_distribution(None) == {}


@pytest.mark.parametrize("scenario,dist,expected", [
    ("Arrival & Settling", {"food": 90, "comfort": 5, "exit": 5}, {"queue": 100}),
    ("Circulation & Activity", {"food": 60, "comfort": 25, "exit": 15},
     {"food": 60, "booth": 0, "stage": 0, "comfort": 25, "exit": 15, "seated": 0}),
    ("Circulation & Activity", {"stage": 90, "seated": 10},
     {"food": 0, "booth": 0, "stage": 90, "comfort": 0, "exit": 0, "seated": 10}),
    ("Evacuation", {"exit": 95, "seated": 5}, {"exit": 95, "stay": 5}),
])
def test_phase_buckets(scenario, dist, expected):
    assert phase_buckets(scenario, dist, 100) == expected


@pytest.mark.parametrize("scenario,expected", [
    ("Circulation & Activity", {"food": 10, "booth": 0, "stage": 0,
                                "comfort": 10, "exit": 80, "seated": 0}),
    ("Evacuation", {"exit": 100, "stay": 0}),
])
def test_legacy_payloads_reroute_to_the_new_keys(scenario, expected):
    # Pre-fix runs stored {food, comfort, exit} for every phase; for Evacuation
    # those keys did not encode a destination split, so they route 100% to the
    # exit — the honest reproduction of what those runs simulated.
    assert phase_buckets(scenario, {"food": 10, "comfort": 10, "exit": 80}, 100) == expected


# ------------------------------------------------------------- engine outcomes

def _inputs(occupancy=40, seats=8):
    tables = [
        {"id": 10 + i, "x": x, "y": y, "w": 1.5, "h": 1.5, "label": "Round Table",
         "name": "Round Table", "category": "Furniture & Seating",
         "seats": seats, "seat_radius": 0.55}
        for i, (x, y) in enumerate(((4.0, 6.0), (9.0, 6.0), (14.0, 6.0), (9.0, 10.0)))
    ]
    return {
        "width": 20.0, "height": 15.0,
        "doors": [
            {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
        ],
        "windows": [],
        "placements": [
            {"id": 1, "x": 4.0, "y": 1.5, "w": 3.0, "h": 0.8, "label": "Buffet Station",
             "name": "Buffet Station", "category": "Structures", "seats": 0},
            {"id": 2, "x": 14.0, "y": 1.5, "w": 3.0, "h": 2.0, "label": "Stage",
             "name": "Stage", "category": "Structures", "seats": 0},
        ] + tables,
        "occupancy": occupancy,
    }


def _run(phase, dist, occupancy=40, seats=8):
    return run_simulation(_inputs(occupancy, seats),
                          {"phase": phase, "zone_distribution": dist,
                           "speed_multiplier": 1.0, "spawn_points": []})


def test_a_fully_seated_phase_produces_no_density():
    # Nobody stands up: the room is full, but nothing is congested.
    result = _run("Circulation & Activity", {"stage": 0, "seated": 100})
    m = result["metrics"]
    assert m["participant_count"] == 0
    assert m["seated_static_count"] == 40
    assert m["occupant_load"] == 40, "seated occupants still count toward occupant load"
    assert result["heatmap"]["max"] == 0.0
    assert m["crowd_reach_percent"] is None, "no participants means no percentage to report"


def test_participation_split_is_honoured():
    m = _run("Circulation & Activity", {"stage": 40, "seated": 60})["metrics"]
    assert (m["participant_count"], m["seated_static_count"]) == (16, 24)


def test_occupants_who_stay_do_not_evacuate():
    m = _run("Evacuation", {"exit": 50, "seated": 50})["metrics"]
    assert m["seated_static_count"] == 20
    assert m["exited_count"] <= 20
    # the ones who stayed put are neither successes nor failures
    assert m["participant_count"] == 20


def test_seated_occupants_are_drawn_but_not_counted_as_density():
    result = _run("Circulation & Activity", {"stage": 50, "seated": 50})
    frame = result["timesteps"]["frames"][0]
    assert len(frame) // 2 == 40, "every occupant in the room is drawn"
    assert result["metrics"]["seated_static_count"] == 20
    assert result["per_minute"][-1]["seated"] >= 20


def test_seating_cuts_peak_density_versus_an_unseated_room():
    dist = {"food": 60, "comfort": 25, "exit": 15}
    seated = _run("Circulation & Activity", dist, occupancy=32, seats=8)
    unseated = _run("Circulation & Activity", dist, occupancy=32, seats=0)
    assert seated["metrics"]["seat_capacity"] == 32
    assert unseated["metrics"]["unseated_count"] == 32
    assert seated["heatmap"]["max"] < unseated["heatmap"]["max"]


def test_overflow_occupants_are_reported_not_hidden():
    m = _run("Circulation & Activity", {"food": 50, "comfort": 50, "exit": 0},
             occupancy=40, seats=4)["metrics"]
    assert m["seat_capacity"] == 16
    assert m["unseated_count"] == 24
    assert m["occupant_load"] == 40


def test_registration_ignores_the_distribution():
    a = _run("Arrival & Settling", {})
    b = _run("Arrival & Settling", {"food": 90, "comfort": 5, "exit": 5})
    assert a["metrics"] == b["metrics"]
    assert a["heatmap"]["grid"] == b["heatmap"]["grid"]


def test_runs_are_byte_identical():
    a = _run("Circulation & Activity", {"food": 60, "comfort": 25, "exit": 15})
    b = _run("Circulation & Activity", {"food": 60, "comfort": 25, "exit": 15})
    assert a["metrics"] == b["metrics"]
    assert a["timesteps"]["frames"] == b["timesteps"]["frames"]
    assert a["heatmap"]["grid"] == b["heatmap"]["grid"]


# ------------------------------------------------------ booth tours / sources

def _booth(pid, x, y, dwell_s=60.0):
    return {"id": pid, "x": x, "y": y, "w": 3.0, "h": 3.0,
            "label": "Exhibition Booth", "name": "Exhibition Booth",
            "category": "Structures", "seats": 0, "seat_radius": 0.55,
            "behavior": "dwell", "role": "dwell", "role_zone": "booth",
            "service_s": None, "dwell_s": dwell_s}


def _run_with(placements, scenario, dist, occupancy=40):
    inputs = _inputs(occupancy)
    # keep the two non-table placements, then append the scenario's own assets
    inputs["placements"] = inputs["placements"][:2] + placements
    return run_simulation(inputs, {"phase": scenario, "zone_distribution": dist,
                                   "speed_multiplier": 1.0, "spawn_points": []})


def test_booth_tour_honours_dwell_and_moves():
    booths = [_booth(20, 4.0, 10.5), _booth(21, 10.0, 10.5), _booth(22, 16.0, 10.5)]
    result = _run_with(booths, "Circulation & Activity", {"booth": 100}, occupancy=40)
    m = result["metrics"]
    assert m["participant_count"] > 0
    assert m["avg_time_to_zone"] >= 60.0, "reached only after the first dwell completes"
    assert len(result["timesteps"]["frames"]) > 5, "a tour is movement, not a single hop"


def test_zone_sources_report_asset_vs_fallback():
    result = _run("Circulation & Activity", {"stage": 100})
    assert result["zone_sources"]["stage"] == "asset"       # _inputs has a Stage placement
    assert result["zone_sources"]["booth"] == "fallback"    # no booths placed


def test_booth_fallback_anchor_still_tours():
    # No booth placed: the geometric fallback anchor keeps the tour runnable,
    # and the dwell contract holds there too (reached only after dwell_s).
    result = _run("Circulation & Activity", {"booth": 100})
    m = result["metrics"]
    assert result["zone_sources"]["booth"] == "fallback"
    assert m["participant_count"] == 40
    assert (m["crowd_reach_percent"] or 0) == 100.0
    assert m["avg_time_to_zone"] >= 120.0, "the fallback booth takes the default dwell"


def test_zone_sources_override_wins():
    inputs = _inputs()
    inputs["placements"] = inputs["placements"][2:]          # tables only
    result = run_simulation(inputs, {
        "phase": "Circulation & Activity", "zone_distribution": {"stage": 100},
        "speed_multiplier": 1.0,
        "spawn_points": [{"zone": "stage", "x": 3.0, "y": 3.0}]})
    assert result["zone_sources"]["stage"] == "override"
    assert result["zone_anchors"]["stage"] == (3.0, 3.0)


def test_booth_sequence_is_a_permutation_from_the_nearest():
    from app.simulation.engine import booth_sequence  # noqa: E402
    for count in (1, 2, 3, 6, 7, 13, 24):
        for start in (0, count // 2, count - 1):
            order = booth_sequence(start, count)
            assert order[0] == start, "the tour starts at the nearest booth"
            assert sorted(order) == list(range(count)), "every booth is visited once"


def test_primary_zone_prefers_the_largest_bucket_and_earlier_keys():
    from app.simulation.engine import _primary_zone  # noqa: E402
    # Ties go to the earlier key in the booth, stage, food, comfort order...
    assert _primary_zone("Circulation & Activity",
                         {"booth": 40, "stage": 0, "food": 0, "comfort": 40,
                          "exit": 0, "seated": 0}) == "booth"
    assert _primary_zone("Circulation & Activity",
                         {"booth": 0, "stage": 30, "food": 30, "comfort": 0,
                          "exit": 20, "seated": 20}) == "stage"
    # ...and a fully seated room falls back to the exits.
    assert _primary_zone("Circulation & Activity",
                         {"booth": 0, "stage": 0, "food": 0, "comfort": 0,
                          "exit": 40, "seated": 60}) == "exit"


def test_zone_snapshot_counts_membership_near_any_anchor():
    # Several buffets are one "food" zone: standing by the second still reads
    # as food, and the new booth zone is reported alongside the others.
    anchors = {"food": (2.0, 2.0), "comfort": (18.0, 13.0),
               "registration": (10.0, 15.0), "stage": (10.0, 3.0), "booth": (10.0, 7.5)}
    assets = {z: [] for z in anchors}
    assets["food"] = [(2.0, 2.0), (18.0, 12.0)]
    ag = _Agent(18.5, 12.5, [(18.0, 12.0, None, "food")])
    snap = _zone_snapshot([ag], anchors, assets, [(10.0, 15.0)], 1.0)
    assert snap["zones"]["food"] == 1
    assert snap["zones"]["booth"] == 0


def test_disperse_crosses_doors_without_an_rset():
    m = _run("Disperse", {"exit": 100})["metrics"]
    assert m["exited_count"] > 0, "disperse still leaves through the doors"
    assert m["rset"] is None, "only an evacuation measures RSET"
