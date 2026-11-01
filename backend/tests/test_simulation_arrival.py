"""Arrival overflow must clear the entrance and account for every requested person."""

import math
import sys
from pathlib import Path

import pytest
from shapely.geometry import Point, box

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation import engine
from app.simulation.arrival import arrival_space, standing_destinations, door_point
from app.simulation.quality import SimulationGeometryError
from app.simulation.progress import reporting

DOORS = [{"id": "d1", "wall": "bottom", "position": 12.5, "width": 1.2, "type": "entrance"},
         {"id": "d2", "wall": "top", "position": 18.75, "width": .91, "type": "exit"}]
CONFIG = {"phase": "Arrival & Settling", "arrival_window_s": 120,
          "seed": 42, "desired_speed_mps": 1.3, "speed_std_mps": .15}


def reported_layout():
    # Run 58: four six-seat tables, a chair, and a long table configured as a
    # barrier. Preserve its effective behavior rather than inventing 180 seats.
    rows = [(21.46, .1, 1.5, 1.5, 6), (5.44, 2.77, 1.5, 1.5, 6),
            (8.11, 2.77, 1.5, 1.5, 6), (21.46, 2.77, 1.5, 1.5, 6),
            (.1, 7.1, 8, 4, 0), (5.6, .1, 3, .8, 0),
            (14, 17.5, .4, .3, 0), (24.5, .1, .4, .3, 0),
            (.1, 3.23, .4, .3, 0), (18.6, 0, .3, .2, 0),
            (11.27, 5.27, 10, 4, 0), (.1, .1, 3, 3, 0),
            (12.61, .1, 3, 3, 0), (9.82, .1, .45, .45, 1)]
    return {"width": 25, "height": 18, "occupancy": 201, "doors": DOORS,
            "placements": [{"id": i, "x": x, "y": y, "w": w, "h": h,
                            "seats": seats, "role": "seating" if seats else "barrier"}
                           for i, (x, y, w, h, seats) in enumerate(rows)]}


def test_standing_destinations_are_unique_clear_and_seeded():
    room = box(0, 0, 25, 18).difference(box(10, 5, 20, 9))
    space = arrival_space(room, DOORS[0], 25, 18)
    spots = standing_destinations(space, DOORS, 25, 18, [(5, 5)], 180, 42)
    assert len(spots) == len(set(spots)) == 180
    assert spots == standing_destinations(space, DOORS, 25, 18, [(5, 5)], 180, 42)
    assert spots != standing_destinations(space, DOORS, 25, 18, [(5, 5)], 180, 43)
    assert all(space.contains(Point(p)) for p in spots)
    assert all(math.dist(p, door_point(d, 25, 18)) >= 3 for p in spots for d in DOORS)
    assert min(math.dist(a, b) for i, a in enumerate(spots) for b in spots[i+1:]) >= 1 - 1e-9


def test_destinations_never_cross_a_gap_too_narrow_for_a_body():
    # The drawing is connected by a 0.4 m opening, but the destination floor
    # after body clearance has two components. Guests enter the left side.
    room = box(0, 0, 12, 10).difference(box(5, 0, 6, 4.8).union(box(5, 5.2, 6, 10)))
    door = {"wall": "left", "position": 5}
    space = arrival_space(room, door, 12, 10)
    spots = standing_destinations(space, [door], 12, 10, [], 200, 42)
    assert 0 < len(spots) < 200
    assert all(x < 5 for x, _ in spots)


@pytest.mark.parametrize("solver", ["builtin", "jupedsim"])
def test_overflow_arrivals_walk_into_separate_standing_space(solver):
    run = engine.run_simulation
    if solver == "jupedsim":
        pytest.importorskip("jupedsim")
        from app.simulation.engine_jupedsim import run_simulation
        run = run_simulation
    inputs = {"width": 25, "height": 18, "occupancy": 40, "doors": DOORS,
              "placements": [{"x": 5, "y": 5, "w": 1.5, "h": 1.5, "seats": 6}]}
    result = run(inputs, CONFIG)
    counts = result["arrival"]
    assert counts["admitted"] == 40
    assert counts["waiting_to_enter"] == 0
    assert counts["lost"] == 0
    assert counts["standing"] >= 30
    assert counts["admitted"] == sum(counts[k] for k in ("seated", "standing", "settling", "lost"))
    assert result["metrics"]["reach_denominator"] == 40
    assert result["metrics"]["crowd_reach_percent"] == round(
        100 * (counts["seated"] + counts["standing"]) / 40, 2)


def test_reported_201_person_run_no_longer_stops_after_43_arrivals():
    pytest.importorskip("jupedsim")
    from app.simulation.engine_jupedsim import run_simulation
    result = run_simulation(reported_layout(), CONFIG)
    # Debug output omits the asset seat-radius rules, so only the reported
    # geometry and seat declarations can be reconstructed exactly here.
    assert 20 <= result["metrics"]["seat_capacity"] <= 25
    assert result["arrival"]["admitted"] == 201
    assert result["arrival"]["waiting_to_enter"] == 0
    assert result["arrival"]["lost"] == 0
    assert result["arrival"]["standing"] >= 160


@pytest.mark.parametrize("solver", ["builtin", "jupedsim"])
def test_no_standing_space_is_rejected_before_movement(solver):
    run = engine.run_simulation
    if solver == "jupedsim":
        pytest.importorskip("jupedsim")
        from app.simulation.engine_jupedsim import run_simulation
        run = run_simulation
    stages = []
    with reporting(lambda stage, details: stages.append(stage)):
        with pytest.raises(SimulationGeometryError, match="people have no destination"):
            run({"width": 5, "height": 5, "occupancy": 100, "placements": [],
                 "doors": [{"wall": "bottom", "position": 2.5, "width": 1.2, "type": "entrance"}]}, CONFIG)
    assert "simulating" not in stages


@pytest.mark.parametrize("solver", ["builtin", "jupedsim"])
def test_four_minute_500_person_shortfall_fails_before_physics(monkeypatch, solver):
    module = engine
    if solver == "jupedsim":
        pytest.importorskip("jupedsim")
        from app.simulation import engine_jupedsim
        module = engine_jupedsim
    # Reproduce the report's total capacity (358) and shortfall (142) without
    # its private geometry. This seat/standing split is a test fixture; the
    # report's seated count alone does not establish total seat capacity.
    seat_builder = "build_seats" if solver == "builtin" else "_build_seats"
    monkeypatch.setattr(module, seat_builder, lambda *args: [(5, 5)] * 61)
    monkeypatch.setattr(module, "standing_destinations", lambda *args: [(8, 8)] * 297)
    stages = []
    with reporting(lambda stage, details: stages.append(stage)):
        with pytest.raises(SimulationGeometryError) as error:
            module.run_simulation(
                {"width": 32.4, "height": 20.6, "occupancy": 500,
                 "doors": DOORS, "placements": []},
                {**CONFIG, "arrival_window_s": 240})
    assert "only 358 of 500" in str(error.value)
    assert "142 people have no destination" in str(error.value)
    assert "61 seats and 297 standing spots" in str(error.value)
    assert "simulating" not in stages


@pytest.mark.parametrize("solver", ["builtin", "jupedsim"])
def test_jammed_arrivals_cannot_be_force_completed(monkeypatch, solver):
    module = engine
    if solver == "jupedsim":
        pytest.importorskip("jupedsim")
        from app.simulation import engine_jupedsim
        module = engine_jupedsim
    monkeypatch.setattr(module, "MAX_STEPS", 5)
    monkeypatch.setattr(module, "FORCED_AFTER", 0)
    result = module.run_simulation(
        {"width": 25, "height": 18, "occupancy": 10, "doors": DOORS, "placements": []},
        {"phase": "Arrival & Settling", "seed": 42})
    assert result["metrics"]["reached_count"] == 0
    assert result["arrival"]["standing"] == 0
    assert result["arrival"]["settling"] > 0


def test_busy_entry_position_tries_another_clear_position(monkeypatch):
    pytest.importorskip("jupedsim")
    from app.simulation import engine_jupedsim as adapter
    native_add = adapter.jps.Simulation.add_agent
    refused = []
    attempts = []
    def add(sim, parameters):
        pos = tuple(parameters.position)
        attempts.append(pos)
        if not refused:
            refused.append(pos)
        if pos == refused[0]:
            raise RuntimeError("Entry position occupied")
        return native_add(sim, parameters)
    monkeypatch.setattr(adapter.jps.Simulation, "add_agent", add)
    monkeypatch.setattr(adapter, "MAX_STEPS", 5)
    result = adapter.run_simulation(
        {"width": 25, "height": 18, "occupancy": 1, "doors": DOORS, "placements": []},
        {"phase": "Arrival & Settling", "seed": 42})
    assert result["arrival"]["admitted"] == 1
    assert attempts[0] != attempts[1]


def test_saved_analytics_keeps_arrival_accounting(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from app.simulation import router
    counts = {"requested": 201, "admitted": 43, "seated": 21, "standing": 22,
              "settling": 0, "waiting_to_enter": 158, "lost": 0, "without_standing_target": 0}
    async def far(*_):
        return object()
    async def owned_run(*_):
        return SimpleNamespace(Proj_ID=2)
    async def inputs(*_):
        return {"width": 25, "height": 18, "doors": DOORS, "placements": []}
    monkeypatch.setattr(router, "_get_far", far)
    monkeypatch.setattr(router, "get_owned_run", owned_run)
    monkeypatch.setattr(router, "_load_simulation_inputs", inputs)
    monkeypatch.setattr(router, "_far_to_response", lambda _: {})
    monkeypatch.setattr(router, "_load_payload", lambda _: {
        "arrival": counts, "metrics": {"reached_count": 43, "reach_denominator": 201}})
    data = asyncio.run(router.get_flow_analytics(58, current_user=SimpleNamespace(User_ID=7), db=None))
    assert data["arrival"] == counts
    assert data["reach_denominator"] == 201
    assert data["reached_count"] == 43
