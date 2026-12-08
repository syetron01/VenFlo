"""Regression for offset polygon rooms and wall-adjacent arrival queues.

Run 249 failed before this fix: the project canvas was 44.6 x 22.8 m, the
simulated room was the smaller offset polygon x 2.7-22.7, y 3.8-19.3, and the
registration desk sat against the top wall. Holding spots were clamped to the
project box, projected onto the room boundary, and rejected by JuPedSim.
"""

import math
import sys
from pathlib import Path

import pytest
from shapely.geometry import Point, box

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

pytest.importorskip("jupedsim")

from app.simulation.engine import holding_positions  # noqa: E402
from app.simulation.engine_jupedsim import _project, run_simulation  # noqa: E402

ROOM = box(2.7, 3.8, 22.7, 19.3)
BOUNDARY = {
    "kind": "polygon",
    "points": [[2.7, 3.8], [22.7, 3.8], [22.7, 19.3], [2.7, 19.3]],
    "walkable": {
        "type": "Polygon",
        "coordinates": [[[2.7, 3.8], [22.7, 3.8], [22.7, 19.3], [2.7, 19.3], [2.7, 3.8]]],
    },
}
DOORS = [
    {"id": "d1", "type": "entrance", "wall_id": "perimeter-2",
     "segment": [13.3, 19.3, 12.1, 19.3], "normal": [0, -1], "width": 1.2,
     "position": 10.0, "usable": True, "external": True},
    {"id": "d2", "type": "exit", "wall_id": "perimeter-0",
     "segment": [16.6749, 3.8, 17.6235, 3.8], "normal": [0, 1], "width": 0.9486,
     "position": 14.4492, "usable": True, "external": True},
]
DESK = {
    "id": 1012, "x": 14.2, "y": 18.5, "w": 2.0, "h": 0.6, "rotation": 0,
    "name": "Registration Desk", "label": "Registration Desk", "seats": 0,
    "role": "queue", "role_zone": "registration", "behavior": "queue",
    "service_s": 10.0,
}


def test_projection_never_returns_a_boundary_point():
    for point in ((2.7, 10.0), (22.7, 10.0), (10.0, 19.3), (10.0, 3.8), (2.7, 19.3)):
        projected = _project(point, ROOM, [], 44.6, 22.8)
        assert ROOM.contains(Point(projected)), (point, projected)
        assert ROOM.boundary.distance(Point(projected)) > 0.05, (point, projected)


def test_projection_keeps_a_waypoint_out_of_a_placement_hole():
    room = box(0, 0, 20, 15).difference(box(5, 5, 10, 10))
    hole = box(5, 5, 10, 10)
    projected = _project((7.5, 7.5), room, [hole], 20, 15)
    assert room.contains(Point(projected))
    assert hole.distance(Point(projected)) > 0.05


def test_holding_spots_stay_inside_an_offset_room_and_out_of_the_desk():
    rects = [(14.2, 18.5, 2.0, 0.6, 0.0)]
    spots = holding_positions((15.2, 18.8), 44.6, 22.8, rects, 80, doors=[], walkable=ROOM)
    assert len(spots) == 80
    for x, y in spots:
        assert ROOM.contains(Point(x, y))
        assert not (14.2 <= x <= 16.2 and 18.5 <= y <= 19.1)
    assert min(math.dist(a, b) for i, a in enumerate(spots) for b in spots[i + 1:]) >= 0.5 - 1e-9


def test_arrival_admits_everyone_when_the_room_is_smaller_than_the_canvas():
    inputs = {
        "width": 44.6, "height": 22.8, "occupancy": 8,
        "doors": DOORS, "placements": [DESK], "boundary": BOUNDARY,
    }
    config = {
        "phase": "Arrival & Settling", "arrival_window_s": 15, "seed": 42,
        "desired_speed_mps": 1.3, "speed_std_mps": 0, "zone_distribution": {},
        "spawn_points": [],
    }
    result = run_simulation(inputs, config)
    metrics = result["metrics"]
    assert result["engine_model"] == "collision-free-speed-v2"
    assert metrics["agent_count"] == 8
    assert metrics["participant_count"] == 8
    assert metrics["spawn_failed_count"] == 0
    assert metrics["ejected_count"] == 0
    assert metrics["run_aborted"] is False
    assert result["quality"]["status"] == "complete", result["quality"]
    # The failed run showed 12 rendered agents while only 2 were tracked.
    assert len(result["timesteps"]["frames"][-1]) // 2 == metrics["agent_count"]


def test_evacuation_keeps_the_social_force_model():
    inputs = {
        "width": 20.0, "height": 15.0, "occupancy": 2,
        "doors": [{"id": "d2", "wall": "right", "position": 7.5, "width": 2.0, "type": "exit"}],
        "placements": [],
    }
    result = run_simulation(inputs, {
        "phase": "Evacuation", "zone_distribution": {"exit": 100},
        "spawn_points": [], "seed": 42,
    })
    assert result["engine_model"] == "social-force-model"
    assert result["reproducibility"]["parameters"]["agent_model"] == "social-force-model"
