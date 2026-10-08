"""Arrival queue model: balking + dispersed holding (Module 5).

Run with:  .venv/Scripts/python.exe -m pytest tests/test_simulation_queue.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import run_simulation  # noqa: E402

INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 100,
    "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
              {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"}],
    "placements": [
        {"id": 1, "x": 9.0, "y": 11.0, "w": 2.0, "h": 0.6, "rotation": 0,
         "label": "Registration Desk", "name": "Registration Desk", "seats": 0,
         "seat_radius": 0.55, "behavior": "queue", "role": "queue",
         "role_zone": "registration", "service_s": 10.0, "dwell_s": None},
    ],
}
CONFIG = {"phase": "Arrival & Settling", "zone_distribution": {},
          "speed_multiplier": 1.0, "spawn_points": []}


def test_arrival_simulation_is_deterministic():
    a, b = run_simulation(INPUTS, CONFIG), run_simulation(INPUTS, CONFIG)
    assert a["timesteps"]["frames"] == b["timesteps"]["frames"]
    assert a["metrics"] == b["metrics"]


def test_arrival_nobody_is_lost_to_the_geometry():
    m = run_simulation(INPUTS, CONFIG)["metrics"]
    assert m["ejected_count"] == 0


def test_arrival_simulates_every_requested_occupant():
    m = run_simulation(INPUTS, CONFIG)["metrics"]
    assert m["agent_count"] == 100
    assert m["requested_occupancy"] == 100


def test_arrival_is_not_dependent_on_the_distribution():
    a = run_simulation(INPUTS, {**CONFIG, "zone_distribution": {"food": 90}})
    b = run_simulation(INPUTS, {**CONFIG, "zone_distribution": {}})
    assert a["metrics"]["participant_count"] == b["metrics"]["participant_count"]


def test_holding_area_keeps_the_arrival_flow_moving():
    # The old model packed 100 arrivals against a 15-slot line; with the
    # holding area the run completes the flow instead of jamming. Builtin
    # Arrival reached ~94% before the rework (old Registration notes), so the
    # regression bar sits well below that but far above a jam.
    result = run_simulation(INPUTS, CONFIG)
    m = result["metrics"]
    assert m["ejected_count"] == 0
    assert m["spawn_failed_count"] == 0
    assert (m["crowd_reach_percent"] or 0) >= 80.0
