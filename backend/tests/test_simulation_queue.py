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
INPUTS_NO_DESK = {**INPUTS, "placements": [
    {"id": 2, "x": 5.0, "y": 7.0, "w": 1.5, "h": 1.5, "rotation": 0,
     "label": "Round Table", "name": "Round Table", "seats": 6,
     "seat_radius": 0.55, "behavior": "seating", "role": "seating",
     "role_zone": None, "service_s": None, "dwell_s": None},
]}

# Circulation & Activity food queue: no buffet is placed, so the food share
# queues at the geometric fallback anchor and the balk model still ends the
# wait. Unseated diners walk to the queue's post point (the comfort anchor)
# once served or balked, so that zone is how the gradual drain is observed.
FOOD_INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 100,
    "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
              {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"}],
    "placements": [],
}
FOOD_CONFIG = {"phase": "Circulation & Activity", "zone_distribution": {"food": 100},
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
    # With a registration desk the arrivals must queue and settle, not leave:
    # a pre-rework engine pushed the canonical scenario into the Event Close
    # fallback and 99 of 100 walked out through the exits, which the reach bar
    # alone cannot see (evacuating scores 100%). exited_count is the queue
    # regression lock; the reach bar then guards that the holding area keeps
    # the flow moving instead of jamming.
    result = run_simulation(INPUTS, CONFIG)
    m = result["metrics"]
    assert m["exited_count"] == 0
    assert m["ejected_count"] == 0
    assert m["spawn_failed_count"] == 0
    assert (m["crowd_reach_percent"] or 0) >= 80.0


def test_arrival_without_a_checkin_asset_settles_without_queueing():
    # Design: "No check-in asset: walk straight to seats." With no
    # registration point nobody queues, so the flow cannot need a 15-slot
    # line's service time: occupants with a seat walk to it, the unseated
    # step aside to the post point, and everyone is reached well inside the
    # cap. Determinism must hold on this path too.
    a = run_simulation(INPUTS_NO_DESK, CONFIG)
    b = run_simulation(INPUTS_NO_DESK, CONFIG)
    m = a["metrics"]
    assert a["zone_sources"]["registration"] == "fallback"
    assert m["participant_count"] == 100
    assert m["seat_capacity"] == 6 and m["unseated_count"] == 94
    assert (m["crowd_reach_percent"] or 0) >= 80.0
    assert m["sim_seconds"] < 120.0, "a queued arrival would run to the 5-minute cap"
    assert a["timesteps"]["frames"] == b["timesteps"]["frames"]
    assert a["metrics"] == b["metrics"]


def test_circulation_food_queue_balks_without_a_stampede():
    # The buffet queue keeps the balk model after the scenario rename: with no
    # seats placed everyone is unseated, nobody is routed to a door, and the
    # queue drains in staggered waves — a single 5 s snapshot must not gain a
    # crowd (the pre-spread engine emptied the line in one synchronized wave).
    result = run_simulation(FOOD_INPUTS, FOOD_CONFIG)
    m = result["metrics"]
    assert m["participant_count"] == 100
    assert m["seat_capacity"] == 0
    assert m["unseated_count"] == 100
    assert m["exited_count"] == 0
    assert (m["crowd_reach_percent"] or 0) >= 80.0
    series = [s["zones"]["comfort"] for s in result["per_minute"]]
    jumps = [b - a for a, b in zip(series, series[1:])]
    assert max(jumps) <= 10, f"largest single-snapshot jump was {max(jumps)}"
    # The spread must stagger the balk, not suppress it.
    assert series[-1] > series[0] + 20
