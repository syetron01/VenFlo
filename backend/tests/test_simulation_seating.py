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
    build_zone_cell_map,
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
    ("Evacuation", {"exit": 95, "seated": 5}, {"exit": 95, "stay": 5}),
])
def test_phase_buckets(scenario, dist, expected):
    assert phase_buckets(scenario, dist, 100) == expected


@pytest.mark.parametrize("scenario,expected", [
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


def test_occupants_who_stay_do_not_evacuate():
    m = _run("Evacuation", {"exit": 50, "seated": 50})["metrics"]
    assert m["seated_static_count"] == 20
    assert m["exited_count"] <= 20
    # the ones who stayed put are neither successes nor failures
    assert m["participant_count"] == 20


def test_seated_occupants_are_drawn_but_not_counted_as_density():
    result = _run("Evacuation", {"exit": 50, "stay": 50})
    frame = result["timesteps"]["frames"][0]
    assert len(frame) // 2 == 40, "every occupant in the room is drawn"
    assert result["metrics"]["seated_static_count"] == 20
    assert result["per_minute"][-1]["seated"] >= 20


def test_overflow_occupants_are_reported_not_hidden():
    m = _run("Evacuation", {"exit": 100}, occupancy=40, seats=4)["metrics"]
    assert m["seat_capacity"] == 16
    assert m["unseated_count"] == 24
    assert m["occupant_load"] == 40


def test_registration_ignores_the_distribution():
    a = _run("Arrival & Settling", {})
    b = _run("Arrival & Settling", {"food": 90, "comfort": 5, "exit": 5})
    assert a["metrics"] == b["metrics"]
    assert a["heatmap"]["grid"] == b["heatmap"]["grid"]


def test_runs_are_byte_identical():
    a = _run("Evacuation", {"exit": 100})
    b = _run("Evacuation", {"exit": 100})
    assert a["metrics"] == b["metrics"]
    assert a["timesteps"]["frames"] == b["timesteps"]["frames"]
    assert a["heatmap"]["grid"] == b["heatmap"]["grid"]


def test_booth_sequence_is_a_permutation_from_the_nearest():
    from app.simulation.engine import booth_sequence  # noqa: E402
    for count in (1, 2, 3, 6, 7, 13, 24):
        for start in (0, count // 2, count - 1):
            order = booth_sequence(start, count)
            assert order[0] == start, "the tour starts at the nearest booth"
            assert sorted(order) == list(range(count)), "every booth is visited once"


def test_zone_snapshot_counts_membership_near_any_anchor():
    # Several buffets are one "food" zone, and each walker belongs to exactly
    # one zone in the shared cell map the heat overlay uses.
    anchors = {"food": (2.0, 2.0), "comfort": (18.0, 13.0),
               "registration": (10.0, 15.0), "stage": (10.0, 3.0), "booth": (10.0, 7.5)}
    assets = {z: [] for z in anchors}
    assets["food"] = [(2.0, 2.0), (18.0, 12.0)]
    sources = {z: "asset" for z in anchors}
    zone_map = build_zone_cell_map(
        20.0, 15.0, 20, 15, anchors, assets, sources, [], "Arrival & Settling")
    ag = _Agent(18.5, 12.5, [(18.0, 12.0, None, "food")])
    snap = _zone_snapshot([ag], zone_map["map"], 20, 15, 1.0)
    assert snap["zones"]["food"] == 1
    assert snap["zones"]["booth"] == 0
    assert sum(snap["zones"].values()) == 1


def test_walker_steers_around_anchored_seated_occupant_in_jupedsim():
    import math
    jupedsim = pytest.importorskip("app.simulation.engine_jupedsim")

    inputs = {
        "width": 12.0,
        "height": 8.0,
        "doors": [
            {"id": "d1", "wall": "left", "position": 4.0, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "right", "position": 4.0, "width": 1.2, "type": "exit"},
        ],
        "placements": [
            {
                "id": 1, "x": 5.5, "y": 3.5, "w": 1.0, "h": 1.0, "rotation": 0,
                "name": "Table", "seats": 1, "seat_radius": 0.55, "role": "seating",
            },
        ],
        "occupancy": 2,
    }
    res = jupedsim.run_simulation(inputs, {
        "phase": "Evacuation",
        "zone_distribution": {"exit": 50, "stay": 50},
        "seed": 42,
    })
    frames = res["timesteps"]["frames"]
    frame_ids = res["timesteps"]["frame_ids"]
    assert frames
    # Track the anchored sit_out occupant (stays in every frame) and check
    # separation whenever both agents are present.
    static_uid = frame_ids[0][1]
    pos_by_frame = [
        {ids[k]: (f[k * 2], f[k * 2 + 1]) for k in range(len(ids))}
        for f, ids in zip(frames, frame_ids)
    ]
    sx0, sy0 = pos_by_frame[0][static_uid]
    two_agent_frames = [m for m in pos_by_frame if len(m) == 2]
    assert two_agent_frames
    min_dist = min(
        math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])
        for p in (list(m.values()) for m in two_agent_frames)
    )
    max_seat_drift = max(
        math.hypot(m[static_uid][0] - sx0, m[static_uid][1] - sy0)
        for m in pos_by_frame if static_uid in m
    )
    assert min_dist >= 0.45
    assert max_seat_drift <= 0.15
