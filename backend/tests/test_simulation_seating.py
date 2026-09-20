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
    _closest_point_on_rect,
    _in_rect,
    _project_out_of_rect,
    _seat_ring,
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
    # A stage is an obstacle. A booth is one too in v1 — dwell_s round-trips so
    # an authored rule survives, but no phase consumes it yet.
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


@pytest.mark.parametrize("phase,dist,expected", [
    ("Registration", {"food": 90, "comfort": 5, "exit": 5}, {"queue": 100}),
    ("Lunch Break", {"food": 60, "comfort": 25, "exit": 15},
     {"food": 60, "comfort": 25, "exit": 15}),
    ("Keynote Rush", {"stage": 90, "seated": 10}, {"stage": 90, "seated": 10}),
    ("Event Close", {"exit": 95, "seated": 5}, {"exit": 95, "seated": 5}),
])
def test_phase_buckets(phase, dist, expected):
    assert phase_buckets(phase, dist, 100) == expected


@pytest.mark.parametrize("phase,expected", [
    ("Keynote Rush", {"stage": 100, "seated": 0}),
    ("Event Close", {"exit": 100, "seated": 0}),
])
def test_legacy_payloads_map_to_full_participation(phase, expected):
    # Pre-fix runs stored {food, comfort, exit} for every phase; in these two it
    # encoded ORIGINS and the whole room took part.
    assert phase_buckets(phase, {"food": 10, "comfort": 10, "exit": 80}, 100) == expected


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
    result = _run("Keynote Rush", {"stage": 0, "seated": 100})
    m = result["metrics"]
    assert m["participant_count"] == 0
    assert m["seated_static_count"] == 40
    assert m["occupant_load"] == 40, "seated occupants still count toward occupant load"
    assert result["heatmap"]["max"] == 0.0
    assert m["crowd_reach_percent"] is None, "no participants means no percentage to report"


def test_participation_split_is_honoured():
    m = _run("Keynote Rush", {"stage": 40, "seated": 60})["metrics"]
    assert (m["participant_count"], m["seated_static_count"]) == (16, 24)


def test_occupants_who_stay_seated_do_not_evacuate():
    m = _run("Event Close", {"exit": 50, "seated": 50})["metrics"]
    assert m["seated_static_count"] == 20
    assert m["exited_count"] <= 20
    # the ones who stayed put are neither successes nor failures
    assert m["participant_count"] == 20


def test_seated_occupants_are_drawn_but_not_counted_as_density():
    result = _run("Keynote Rush", {"stage": 50, "seated": 50})
    frame = result["timesteps"]["frames"][0]
    assert len(frame) // 2 == 40, "every occupant in the room is drawn"
    assert result["metrics"]["seated_static_count"] == 20
    assert result["per_minute"][-1]["seated"] >= 20


def test_seating_cuts_peak_density_versus_an_unseated_room():
    dist = {"food": 60, "comfort": 25, "exit": 15}
    seated = _run("Lunch Break", dist, occupancy=32, seats=8)
    unseated = _run("Lunch Break", dist, occupancy=32, seats=0)
    assert seated["metrics"]["seat_capacity"] == 32
    assert unseated["metrics"]["unseated_count"] == 32
    assert seated["heatmap"]["max"] < unseated["heatmap"]["max"]


def test_overflow_occupants_are_reported_not_hidden():
    m = _run("Lunch Break", {"food": 50, "comfort": 50, "exit": 0},
             occupancy=40, seats=4)["metrics"]
    assert m["seat_capacity"] == 16
    assert m["unseated_count"] == 24
    assert m["occupant_load"] == 40


def test_registration_ignores_the_distribution():
    a = _run("Registration", {})
    b = _run("Registration", {"food": 90, "comfort": 5, "exit": 5})
    assert a["metrics"] == b["metrics"]
    assert a["heatmap"]["grid"] == b["heatmap"]["grid"]


def test_runs_are_byte_identical():
    a = _run("Lunch Break", {"food": 60, "comfort": 25, "exit": 15})
    b = _run("Lunch Break", {"food": 60, "comfort": 25, "exit": 15})
    assert a["metrics"] == b["metrics"]
    assert a["timesteps"]["frames"] == b["timesteps"]["frames"]
    assert a["heatmap"]["grid"] == b["heatmap"]["grid"]
