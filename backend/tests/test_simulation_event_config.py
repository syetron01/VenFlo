"""Scenario timing must reach both production solvers and the saved evidence."""

from pathlib import Path
import asyncio
import sys
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import run_simulation as run_builtin
from app.simulation.event_config import desired_speed, release_tick, run_horizon_s
from app.simulation.quality import SimulationGeometryError
from app.schemas import SimulationCreate
from app.simulation import router


INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 3,
    "doors": [{"wall": "right", "position": 7.5, "width": 2.0, "type": "exit"}],
    "placements": [],
}
BASE = {"phase": "Evacuation", "zone_distribution": {"exit": 100},
        "speed_multiplier": 1, "spawn_points": []}


@pytest.fixture(params=["builtin", "jupedsim"])
def solver(request):
    if request.param == "builtin":
        return run_builtin
    return pytest.importorskip("app.simulation.engine_jupedsim").run_simulation


def test_timing_schedule_and_horizon_are_deterministic():
    assert [release_tick(i, 3, 20, 0.1) for i in range(3)] == [1, 101, 201]
    assert [release_tick(i, 3, None, 0.1, legacy_arrival=True) for i in range(3)] == [1, 1, 2]
    assert run_horizon_s({"arrival_window_s": 600}) == 900
    assert run_horizon_s({}) == 300
    assert desired_speed({"desired_speed_mps": 1.7}, 1.3) == 1.7
    with pytest.raises(SimulationGeometryError):
        desired_speed({"desired_speed_mps": 3}, 1.3)


def test_pre_movement_delay_is_saved_and_not_mistaken_for_travel(solver):
    baseline = solver(INPUTS, BASE)["metrics"]["last_exit_time"]
    config = {**BASE, "pre_movement_delay_s": 5, "desired_speed_mps": 1.3}
    result = solver(INPUTS, config)
    metrics = result["metrics"]
    assert metrics["evacuation_complete"] is True
    assert metrics["last_exit_time"] > 5
    assert metrics["last_exit_time"] - baseline == pytest.approx(5, abs=0.2)
    assert metrics["evacuation_travel_time"] == round(metrics["last_exit_time"] - 5, 2)
    assert result["reproducibility"]["config"]["pre_movement_delay_s"] == 5
    assert result["reproducibility"]["parameters"]["max_duration_s"] == 305
    assert result["quality"]["venue_validated"] is False


def test_api_prepares_calibration_and_timing_for_evacuation(monkeypatch):
    inputs = {**INPUTS, "occupancy": 3, "project": object()}

    async def load(*_args):
        return inputs

    async def owned(*_args):
        return inputs["project"]

    monkeypatch.setattr(router, "_load_simulation_inputs", load)
    monkeypatch.setattr(router, "get_owned_project", owned)
    prepared_inputs, config = asyncio.run(router._prepare_simulation(
        14, SimulationCreate(Sim_EventPhase="Evacuation",
                             Sim_Occupancy=3, Sim_PreMovementDelayS=15,
                             Sim_DesiredSpeedMps=1.3, Sim_Seed=77, Sim_TrialCount=3,
                             Sim_SpeedStdMps=.2, Sim_PersonalSpaceScale=1.4,
                             Sim_CalibrationSource="observations", Sim_CalibrationNotes="Drill, 20 samples"),
        current_user=SimpleNamespace(User_ID=1), db=SimpleNamespace()))
    assert prepared_inputs["occupancy"] == 3
    assert config["phase"] == "Evacuation"
    assert config["pre_movement_delay_s"] == 15
    assert config["max_duration_s"] == 315
    assert config["seed"] == 77 and config["trial_count"] == 3
    assert config["speed_std_mps"] == .2 and config["personal_space_scale"] == 1.4
    assert config["calibration_source"] == "observations"
    assert config["calibration_notes"] == "Drill, 20 samples"


def test_people_are_visible_outside_within_2_meters_for_arrival_and_evacuation(solver):
    # Entrance on bottom wall (y = 15), exit on right wall (x = 20).
    inputs = {
        "width": 20.0, "height": 15.0, "occupancy": 4,
        "doors": [
            {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "right", "position": 7.5, "width": 1.2, "type": "exit"},
        ],
        "placements": [],
    }
    arrival = solver(inputs, {"phase": "Arrival & Settling", "arrival_window_s": 60, "seed": 42})
    prep = arrival["timesteps"]["prepared_frame"]
    prep_ys = [prep[i + 1] for i in range(0, len(prep), 2)]
    assert any(15.0 < y <= 17.1 for y in prep_ys), f"Expected arrival staging 0..2m outside bottom entrance, got {prep_ys}"
    assert arrival["arrival"]["admitted"] == 4

    evac_inputs = {
        **inputs,
        "doors": [{"id": "d2", "wall": "right", "position": 7.5, "width": 1.2, "type": "exit"}],
    }
    evac = solver(evac_inputs, {"phase": "Evacuation", "zone_distribution": {"exit": 100}, "seed": 42})
    all_evac_xs = [f[i] for f in evac["timesteps"]["frames"] for i in range(0, len(f), 2)]
    assert any(20.0 < x <= 22.1 for x in all_evac_xs), f"Expected evacuees visible 0..2m outside right exit, got max x={max(all_evac_xs)}"
    assert evac["metrics"]["evacuation_complete"] is True


def test_evacuation_uses_initial_positions_from_arrival(solver):
    initial = [[3.2, 4.4], [12.6, 9.8]]
    result = solver(
        {**INPUTS, "occupancy": 2},
        {**BASE, "phase": "Evacuation", "initial_positions": initial},
    )
    prep = result["timesteps"]["prepared_frame"]
    starts = {(round(prep[i], 1), round(prep[i + 1], 1)) for i in range(0, len(prep), 2)}
    assert starts == {(3.2, 4.4), (12.6, 9.8)}
    assert result["metrics"]["evacuation_complete"] is True


def test_api_rejects_population_over_solver_limit_before_running(monkeypatch):
    async def load(*_args):
        return {**INPUTS, "occupancy": 601, "project": object()}

    async def owned(*_args):
        return object()

    monkeypatch.setattr(router, "_load_simulation_inputs", load)
    monkeypatch.setattr(router, "get_owned_project", owned)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(router.create_simulation(
            14, SimulationCreate(Sim_EventPhase="Evacuation"),
            current_user=SimpleNamespace(User_ID=1), db=SimpleNamespace()))
    assert exc.value.status_code == 422
    assert "at most 600" in exc.value.detail
