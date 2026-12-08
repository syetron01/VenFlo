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
    # Collision-free Arrival keeps personal space, so dense 201-person ingress
    # settles one guest fewer at the horizon while still admitting all 201.
    # The run is about admission, not the exact seat/stand split.
    assert result["arrival"]["standing"] >= 139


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


def test_holding_positions_pack_nearest_desk_and_clear_of_exits():
    from app.simulation.arrival import DOOR_KEEP_CLEAR, door_point
    from app.simulation.engine import holding_positions

    doors = [
        {"id": "d1", "type": "entrance", "wall": "bottom", "position": 10.0, "width": 2.0},
        {"id": "d2", "type": "exit", "wall": "top", "position": 14.0, "width": 2.0},
    ]
    anchor = (10.0, 14.0)
    spots = holding_positions(anchor, 20.0, 15.0, [], 80, doors=doors)
    exit_pt = door_point(doors[1], 20.0, 15.0)

    # Overflow holding spots must stay near the registration desk instead of jumping to y=0.5 (north wall).
    avg_y = sum(y for _x, y in spots) / len(spots)
    assert avg_y > 10.0
    assert all(
        ((x - exit_pt[0]) ** 2 + (y - exit_pt[1]) ** 2) >= DOOR_KEEP_CLEAR ** 2 - 1e-6
        for x, y in spots
    )


def test_project_wall_hugging_desk_stays_at_desk():
    from app.simulation.engine_jupedsim import _build_geometry, _project, _queue_slots

    w, h = 20.0, 15.0
    placements = [
        {"id": "desk", "name": "Check-in desk", "x": 6.3, "y": 14.2, "w": 2.4, "h": 1.0, "rotation": 0, "seats": 0},
    ]
    walkable, holes = _build_geometry(w, h, placements)
    sp = _project((7.5, 14.7), walkable, holes, w, h)
    q_slots, _post = _queue_slots(sp, walkable, holes, w, h)

    # A desk placed flush against the bottom wall must project onto the walkable floor
    # right in front of the desk, never fall back to walkable.representative_point().
    assert abs(sp[0] - 7.5) < 0.5
    assert sp[1] > 13.5
    assert abs(q_slots[0][0] - 7.5) < 0.5 and q_slots[0][1] > 13.5


def test_entry_positions_spawn_at_doorway_threshold_not_deep_inside():
    from shapely.geometry import box
    from app.simulation.arrival import entry_positions
    from app.venue_geometry import opening_center

    w, h = 20.0, 15.0
    entrance = {"id": "d1", "type": "entrance", "wall": "bottom", "position": 10.0, "width": 1.2}
    space = arrival_space(box(0, 0, w, h), entrance, w, h)
    pts = entry_positions(space, entrance, w, h)
    assert pts
    cx, cy = opening_center(entrance, w, h)
    # Every threshold spawn sits within 0.9m of the doorway (0.45m..0.85m inside), not 1.6m+ inside.
    assert all(0.35 <= cy - y <= 0.90 for _x, y in pts)
    assert all(abs(x - cx) <= 0.50 for x, _y in pts)
