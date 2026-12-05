"""Obstructed exit regions must not crash JuPedSim or invent an escape route."""

from pathlib import Path
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
pytest.importorskip("jupedsim")

import jupedsim as jps
from app.simulation import engine_jupedsim as adapter, router
from app.simulation.quality import SimulationGeometryError


DOORS = [
    {"id": "d1", "wall": "bottom", "position": 8.72, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15, "width": 0.91, "type": "exit"},
]
STATION = {"x": 8.52, "y": 14.6, "w": 0.4, "h": 0.3,
           "name": "Fire Extinguisher Station", "rotation": 0}
INPUTS = {"width": 20, "height": 15, "occupancy": 10, "doors": DOORS,
          "placements": [STATION]}
CONFIG = {"phase": "Evacuation", "zone_distribution": {"exit": 100},
          "speed_multiplier": 1, "spawn_points": []}


def test_project_14_exit_obstruction_runs_jupedsim_without_fallback(monkeypatch):
    def forbidden(*args):
        pytest.fail("The obstructed stage must not cause an engine fallback")

    monkeypatch.setattr(router, "run_simulation_jupedsim", adapter.run_simulation)
    monkeypatch.setattr(router, "run_simulation_builtin", forbidden)
    result = router._run_engine(INPUTS, CONFIG)
    assert result["engine"].startswith("jupedsim-")
    assert "engine_fallback" not in result
    assert result["blocked_exits"] == ["d1"]
    assert result["usable_exit_count"] == 1
    assert result["metrics"]["exited_count"] == 10
    assert result["metrics"]["ejected_count"] == 0
    assert any("Exit d1" in line for line in result["quality"]["warnings"])


@pytest.mark.parametrize("wall,position,obstacle", [
    ("bottom", 10, {"x": 9.5, "y": 14.9, "w": 1, "h": 0.1}),
    ("top", 10, {"x": 9.5, "y": 0, "w": 1, "h": 0.1}),
    ("left", 7.5, {"x": 0, "y": 7, "w": 0.1, "h": 1}),
    ("right", 7.5, {"x": 19.9, "y": 7, "w": 0.1, "h": 1}),
])
def test_partial_obstructions_keep_both_clear_sides_and_native_stages(wall, position, obstacle):
    door = {"id": "partial", "wall": wall, "position": position, "width": 3, "type": "exit"}
    walkable, _ = adapter._build_geometry(20, 15, [obstacle])
    # The obstacle lies between the inset exit stage and the physical wall.
    # The stage alone is clear, but its obstructed middle must not be usable.
    assert walkable.covers(adapter._exit_stage_polygon(door, 20, 15))
    regions, obstructed = adapter._exit_stage_regions(door, 20, 15, walkable)
    assert obstructed and len(regions) == 2
    sim = jps.Simulation(model=jps.SocialForceModel(), geometry=walkable, dt=0.01)
    for region in regions:
        assert walkable.contains(region)
        assert walkable.contains(region.centroid)
        assert sim.add_exit_stage(region) > 0
        if wall in ("top", "bottom"):
            assert not (region.bounds[0] < 10 < region.bounds[2])
        else:
            assert not (region.bounds[1] < 7.5 < region.bounds[3])


def test_all_obstructed_exits_raise_a_layout_error_instead_of_fallback(monkeypatch):
    def forbidden(*args):
        pytest.fail("No usable exit must be a layout error, not a different solver")

    monkeypatch.setattr(router, "run_simulation_jupedsim", adapter.run_simulation)
    monkeypatch.setattr(router, "run_simulation_builtin", forbidden)
    with pytest.raises(SimulationGeometryError, match="No usable exit remains"):
        router._run_engine({**INPUTS, "doors": DOORS[:1]}, CONFIG)


def test_arrival_cannot_enter_through_an_obstructed_entrance():
    with pytest.raises(SimulationGeometryError, match="Entrance d1 is obstructed"):
        adapter.run_simulation(INPUTS, {**CONFIG, "phase": "Arrival & Settling", "zone_distribution": {}})


def test_door_proximity_does_not_count_as_reaching_an_exit_stage(monkeypatch):
    monkeypatch.setattr(adapter, "MAX_STEPS", 1)
    monkeypatch.setattr(adapter, "_standing_positions", lambda *args: [(19.2, 7.5)])
    inputs = {"width": 20, "height": 15, "occupancy": 1, "placements": [],
              "doors": [{"wall": "right", "position": 7.5, "width": 2, "type": "exit"}]}
    result = adapter.run_simulation(inputs, CONFIG)
    # Within the old 1 m shortcut, but still short of the real stage at x=19.55.
    assert result["metrics"]["exited_count"] == 0
    assert result["metrics"]["not_evacuated_count"] == 1
    assert result["metrics"]["evacuation_complete"] is False


def test_evacuees_route_around_obstacle_with_sub_body_wall_gap():
    # A stage 0.21 m from the right wall leaves a gap narrower than a 0.50 m
    # body diameter; evacuees below it must route around the stage, not stall.
    inputs = {
        "width": 11.6, "height": 13.0, "occupancy": 4,
        "doors": [
            {"id": "d_exit", "wall": "right", "position": 2.5, "width": 1.0, "type": "exit"},
            {"id": "d_entry", "wall": "left", "position": 6.5, "width": 1.8, "type": "entrance"},
        ],
        "placements": [
            {"id": 833, "x": 9.793, "y": 4.349, "w": 1.6, "h": 4.5, "rotation": 0,
             "name": "STAGE", "seats": 0, "role": "barrier"},
        ],
    }
    result = adapter.run_simulation(inputs, {
        **CONFIG,
        "initial_positions": [[10.2, 9.3], [10.8, 9.3], [10.2, 10.0], [10.8, 10.0]],
        "seed": 42,
    })
    assert result["metrics"]["exited_count"] == 4
    assert result["metrics"]["not_evacuated_count"] == 0
    assert result["metrics"]["evacuation_complete"] is True
