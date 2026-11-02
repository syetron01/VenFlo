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


def test_departure_window_staggers_participants_and_preserves_stayers(solver):
    config = {**BASE, "phase": "Disperse", "zone_distribution": {"exit": 66.67, "stay": 33.33},
              "departure_window_s": 100}
    result = solver(INPUTS, config)
    metrics = result["metrics"]
    assert metrics["seated_static_count"] == 1
    assert metrics["exited_count"] == 2
    assert metrics["sim_seconds"] >= 100
    assert metrics["evacuation_complete"] is None


def test_short_stationary_run_has_prepared_positions_and_playback(solver):
    result = solver(INPUTS, {**BASE, "phase": "Circulation & Activity",
                             "zone_distribution": {"seated": 100}})
    recording = result["timesteps"]
    assert len(recording["prepared_frame"]) == 2 * INPUTS["occupancy"]
    assert len(recording["frames"]) >= 1
    assert recording["frames"][0] == recording["prepared_frame"]
    assert len(recording["frame_times"]) == len(recording["frames"])
    assert recording["frame_times"][0] >= 0
    assert recording["frame_times"][-1] > 0
    assert recording["frame_times"] == sorted(recording["frame_times"])
    assert recording["frame_times"][-1] == pytest.approx(result["metrics"]["sim_seconds"], abs=0.01)
    assert result["heatmap"]["max"] == 0


def test_api_converts_activity_counts_to_exact_engine_shares(monkeypatch):
    inputs = {**INPUTS, "occupancy": 3, "project": object(), "placements": [
        {"id": 1, "x": 2, "y": 2, "w": 2, "h": 1, "rotation": 0,
         "name": "Buffet", "behavior": "queue", "role_zone": "food", "service_s": 8},
    ]}

    async def load(*_args):
        return inputs

    async def owned(*_args):
        return inputs["project"]

    monkeypatch.setattr(router, "_load_simulation_inputs", load)
    monkeypatch.setattr(router, "get_owned_project", owned)
    prepared_inputs, config = asyncio.run(router._prepare_simulation(
        14, SimulationCreate(Sim_EventPhase="Circulation & Activity",
                             Sim_Occupancy=3, Sim_ActivityCounts={"food": 1},
                             Sim_DesiredSpeedMps=1.3, Sim_Seed=77, Sim_TrialCount=3,
                             Sim_SpeedStdMps=.2, Sim_PersonalSpaceScale=1.4,
                             Sim_CalibrationSource="observations", Sim_CalibrationNotes="Drill, 20 samples"),
        current_user=SimpleNamespace(User_ID=1), db=SimpleNamespace()))
    assert prepared_inputs["occupancy"] == 3
    assert config["activity_counts"] == {"food": 1}
    assert config["zone_distribution"] == {"food": 100 / 3,
                                                         "booth": 0, "stage": 0,
                                                         "seated": 200 / 3}
    assert config["max_duration_s"] == 300
    assert config["seed"] == 77 and config["trial_count"] == 3
    assert config["speed_std_mps"] == .2 and config["personal_space_scale"] == 1.4
    assert config["calibration_source"] == "observations"
    assert config["calibration_notes"] == "Drill, 20 samples"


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
