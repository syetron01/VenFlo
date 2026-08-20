"""Hazard scenarios over the seated occupant model (Module 5).

The seam these cover did not exist on either side of the merge: hazard
scenarios were built without the seating model, and the seating model was
built without hazards. What matters is that they compose rather than
interfere — the hazard supplies the pre-travel term and decides which exits
are reachable, the seat model decides who is walking at all.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import run_simulation  # noqa: E402
from app.simulation.hazard import SCENARIOS, Hazard, parse_hazard  # noqa: E402


DOORS = [
    {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
]


def _room(occupancy=60, seated_tables=3):
    placements = [
        {"x": 3.0 + 4.0 * i, "y": 4.0, "w": 1.5, "h": 1.5,
         "label": "Round Table", "name": "Round Table (6-seater)",
         "seats": 6, "seat_radius": 0.55}
        for i in range(seated_tables)
    ]
    return {"width": 20.0, "height": 15.0, "occupancy": occupancy,
            "doors": [dict(d) for d in DOORS], "placements": placements}


def _run(hazard=None, distribution=None, occupancy=60):
    config = {"phase": "Event Close",
              "zone_distribution": distribution or {"exit": 100, "seated": 0},
              "speed_multiplier": 1.0,
              "hazard": hazard}
    return run_simulation(_room(occupancy), config)


# --------------------------------------------------------------- parse_hazard

def test_unknown_scenario_falls_back_to_none():
    assert parse_hazard({"scenario": "meteor"}).scenario == "none"


def test_garbage_input_is_a_no_op_hazard():
    for raw in (None, "fire", 42, []):
        h = parse_hazard(raw)
        assert h.scenario == "none" and not h.is_active


def test_numeric_fields_are_clamped():
    """This feeds a CPU-bound simulation; an unbounded delay must not be reachable."""
    h = parse_hazard({"scenario": "fire", "pre_movement_seconds": 10 ** 9,
                      "shelter_seconds": -5, "speed_modifier": 0.0})
    assert h.pre_movement_seconds <= 600.0
    assert h.shelter_seconds == 0.0
    assert h.speed_modifier >= 0.25


def test_blocked_exit_list_is_bounded_and_deduplicated():
    h = parse_hazard({"scenario": "fire", "blocked_exits": ["d1", "d1", "d2"] + ["x%d" % i for i in range(100)]})
    assert len(h.blocked_exits) == len(set(h.blocked_exits))
    assert len(h.blocked_exits) <= 32


def test_scenario_defaults_fill_unsupplied_fields():
    h = parse_hazard({"scenario": "earthquake"})
    assert h.shelter_seconds == SCENARIOS["earthquake"]["shelter_seconds"]
    assert h.speed_modifier == SCENARIOS["earthquake"]["speed_modifier"]


# ------------------------------------------------------------ RSET decomposition

def test_no_hazard_reports_travel_only():
    m = _run()["metrics"]
    assert m["rset_delay"] == 0.0
    assert m["rset"] == m["rset_travel"]


@pytest.mark.parametrize("scenario", ["fire", "earthquake"])
def test_rset_is_travel_plus_delay(scenario):
    """RSET = detection + alarm + pre-movement + travel. The engine measures
    travel; the hazard supplies the rest. Both must stay separately visible."""
    m = _run({"scenario": scenario})["metrics"]
    assert m["rset_delay"] > 0
    assert m["rset"] == pytest.approx(m["rset_travel"] + m["rset_delay"], abs=0.02)


def test_hazard_delay_does_not_alter_measured_travel():
    """Pre-movement is added after the run, so it must not move the travel term."""
    plain = _run()["metrics"]
    delayed = _run({"scenario": "fire", "pre_movement_seconds": 120})["metrics"]
    assert delayed["rset_travel"] == pytest.approx(plain["rset_travel"], abs=0.02)
    assert delayed["rset"] > plain["rset"]


def test_earthquake_slows_travel():
    plain = _run()["metrics"]
    quake = _run({"scenario": "earthquake"})["metrics"]
    assert SCENARIOS["earthquake"]["speed_modifier"] < 1.0
    assert quake["rset_travel"] > plain["rset_travel"]


# --------------------------------------------------------------- blocked exits

def test_blocking_one_exit_routes_everyone_through_the_other():
    blocked = _run({"scenario": "fire", "blocked_exits": ["d1"]})
    assert blocked["hazard"]["blocked_exits"] == ["d1"]
    assert blocked["metrics"]["exited_count"] > 0
    # Everyone funnels through one door, so travel cannot be shorter.
    assert blocked["metrics"]["rset_travel"] >= _run()["metrics"]["rset_travel"]


def test_blocking_every_exit_is_refused_and_reported():
    """A room with no reachable exit produces no information at all. The engine
    keeps the doors open — and must say that it did, or the stored run claims a
    scenario it never simulated."""
    r = _run({"scenario": "fire", "blocked_exits": ["d1", "d2"]})
    assert r["hazard"]["blocked_exits"] == []
    assert sorted(r["hazard"]["blocked_ignored"]) == ["d1", "d2"]
    assert r["metrics"]["exited_count"] > 0


def test_unknown_door_id_blocks_nothing():
    r = _run({"scenario": "fire", "blocked_exits": ["does-not-exist"]})
    assert r["metrics"]["exited_count"] > 0


# ------------------------------------------------------- composition with seats

def test_seated_occupants_are_still_reported_under_a_hazard():
    """For an evacuation, seated_static_count is the "did not evacuate" finding.
    A fire scenario makes that reading matter more, not less."""
    r = _run({"scenario": "fire"}, distribution={"exit": 50, "seated": 50})
    assert r["metrics"]["seated_static_count"] > 0
    assert r["metrics"]["occupant_load"] == 60


def test_speed_modifier_does_not_move_seated_occupants():
    """Seated agents are out of the physics, so a slower crowd must not change
    how many of them stayed put."""
    a = _run({"scenario": "none"}, distribution={"exit": 50, "seated": 50})
    b = _run({"scenario": "earthquake"}, distribution={"exit": 50, "seated": 50})
    assert a["metrics"]["seated_static_count"] == b["metrics"]["seated_static_count"]


def test_hazard_runs_stay_deterministic():
    hz = {"scenario": "fire", "blocked_exits": ["d1"]}
    first = _run(hz)["metrics"]
    second = _run(hz)["metrics"]
    assert first == second


def test_empty_run_still_carries_the_hazard():
    """A zero-occupancy run took an early return that dropped the hazard, so an
    empty fire run reported no scenario and no delay."""
    r = _run({"scenario": "fire"}, occupancy=0)
    assert r["hazard"]["scenario"] == "fire"
    assert r["metrics"]["rset_delay"] == SCENARIOS["fire"]["pre_movement_seconds"]


def test_default_hazard_shape_matches_an_active_one():
    """Both engines and the stored run read the same keys either way."""
    assert set(Hazard().to_dict()) == set(parse_hazard({"scenario": "fire"}).to_dict())
