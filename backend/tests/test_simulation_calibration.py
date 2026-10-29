"""Production calibration, deterministic trials and honest summary semantics."""

from copy import deepcopy
import asyncio
from pathlib import Path
import sys

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.schemas import SimulationCreate
from app.simulation.engine import run_simulation as run_builtin
from app.simulation.event_config import WalkingSpeeds, validate_calibration
from app.simulation.execution import execute
from app.simulation.progress import reporting
from app.simulation.quality import SimulationGeometryError
from app.simulation.trials import summarize_trials

INPUTS = {"width": 20, "height": 15, "occupancy": 4, "placements": [],
          "doors": [{"id": "exit-1", "wall": "right", "position": 7.5, "width": 2, "type": "exit"}]}
CONFIG = {"phase": "Evacuation", "zone_distribution": {"exit": 100}, "seed": 42,
          "desired_speed_mps": 1.3, "speed_std_mps": .15, "personal_space_scale": 1}


def test_speed_sampler_is_seeded_bounded_and_preserves_uniform_legacy_model():
    a, b = WalkingSpeeds(CONFIG, 1.3), WalkingSpeeds(CONFIG, 1.3)
    values = [a.sample() for _ in range(100)]
    assert values == [b.sample() for _ in range(100)]
    assert len(set(values)) > 1
    other = WalkingSpeeds({**CONFIG, "seed": 43}, 1.3)
    assert values != [other.sample() for _ in range(100)]
    extreme = WalkingSpeeds({**CONFIG, "desired_speed_mps": .3, "speed_std_mps": .5}, 1.3)
    assert all(.3 <= extreme.sample() <= 2.2 for _ in range(1000))
    uniform = WalkingSpeeds({"seed": 7, "speed_multiplier": 1.5}, 1.3)
    assert uniform.sample() == 1.3 * 1.5


@pytest.fixture(params=["builtin", "jupedsim"])
def solver(request):
    return run_builtin if request.param == "builtin" else pytest.importorskip("app.simulation.engine_jupedsim").run_simulation


def test_both_production_solvers_repeat_exactly_and_seeds_change_real_trajectories(solver):
    a = solver(deepcopy(INPUTS), dict(CONFIG))
    assert a == solver(deepcopy(INPUTS), dict(CONFIG))
    changed = solver(deepcopy(INPUTS), {**CONFIG, "seed": 43})
    assert a["timesteps"]["frames"] != changed["timesteps"]["frames"]
    assert a["metrics"]["exited_count"] == 4
    assert a["metrics"]["spawn_failed_count"] == a["metrics"]["ejected_count"] == 0
    assert a["reproducibility"]["parameters"]["seed"] == 42
    assert a["reproducibility"]["config"]["speed_std_mps"] == .15
    stronger = solver(deepcopy(INPUTS), {**CONFIG, "personal_space_scale": 1.5})
    assert a["timesteps"]["frames"] != stronger["timesteps"]["frames"]


def test_repeat_batch_retains_first_recording_and_every_trial_fingerprint(solver):
    events = []
    with reporting(lambda stage, details: events.append((stage, details))):
        result = execute(INPUTS, {**CONFIG, "trial_count": 3}, preferred=solver)
    first = solver(INPUTS, {**CONFIG, "trial_count": 1})
    assert result["timesteps"] == first["timesteps"]
    trials = result["trials"]
    assert trials["count"] == trials["complete_count"] == 3
    assert [row["seed"] for row in trials["records"]] == [42, 43, 44]
    assert len({row["input_sha256"] for row in trials["records"]}) == 3
    assert trials["summary"]["evacuation_elapsed_time"]["n"] == 3
    assert result["quality"]["venue_validated"] is False
    assert {details.get("trial_index") for stage, details in events if stage == "trial"} == {1, 2, 3}


def record(index, status="complete", engine="jupedsim-1.4.2", elapsed=10):
    return {"index": index, "seed": index, "engine": engine,
            "quality": {"status": status, "warnings": []}, "input_sha256": str(index),
            "metrics": {"evacuation_elapsed_time": elapsed}}


def test_summary_keeps_invalid_trials_and_excludes_them_from_ranges():
    rows = [record(1, elapsed=10), record(2, elapsed=20), record(3, status="invalid", elapsed=1)]
    result = summarize_trials(rows)
    assert len(result["records"]) == 3
    assert result["complete_count"] == 2
    assert result["summary"]["evacuation_elapsed_time"] == {"n": 2, "min": 10, "max": 20, "mean": 15, "p95": 19.5}
    assert summarize_trials([record(1, status="incomplete", elapsed=None)])["summary"] == {}


def test_summary_never_pools_different_solvers():
    result = summarize_trials([record(1), record(2, engine="builtin-sfm")])
    assert result["same_engine"] is False
    assert result["summary"] == {}


def test_batch_surfaces_partial_and_fallback_outcomes_without_relabelling_trial_one():
    def preferred(inputs, config):
        if config["seed"] == 43:
            raise RuntimeError("solver failed")
        result = run_builtin(inputs, config)
        result["engine"] = "test-primary"
        if config["seed"] == 44:
            result["quality"]["status"] = "incomplete"
        return result
    result = execute(INPUTS, {**CONFIG, "trial_count": 3}, preferred=preferred)
    assert result["engine"] == "test-primary"
    assert result["trials"]["complete_count"] == 2
    assert result["trials"]["records"][1]["engine_fallback"]["reason"] == "jupedsim-runtime-failure"
    assert result["trials"]["summary"] == {}
    assert len(result["quality"]["warnings"]) > len(result["trials"]["records"][0]["quality"]["warnings"])


@pytest.mark.parametrize("field,value", [("seed", -1), ("seed", True), ("seed", 2**32),
    ("trial_count", 2), ("trial_count", 3.0), ("speed_std_mps", float("nan")),
    ("personal_space_scale", 3)])
def test_direct_calls_reject_invalid_calibration_before_fallback(field, value):
    with pytest.raises(SimulationGeometryError):
        validate_calibration({field: value})
    with pytest.raises(SimulationGeometryError):
        execute(INPUTS, {**CONFIG, field: value}, preferred=lambda *_: pytest.fail("must not start solver"))


@pytest.mark.parametrize("overrides", [{"Sim_Seed": -1}, {"Sim_Seed": 1.5}, {"Sim_Seed": True},
    {"Sim_TrialCount": 2}, {"Sim_SpeedStdMps": .51}, {"Sim_PersonalSpaceScale": float("inf")},
    {"Sim_CalibrationSource": "observations", "Sim_CalibrationNotes": "  "},
    {"Sim_CalibrationNotes": "x" * 501}])
def test_api_rejects_invalid_calibration(overrides):
    with pytest.raises(ValidationError):
        SimulationCreate(Sim_EventPhase="Evacuation", **overrides)


def test_api_preserves_valid_calibration():
    data = SimulationCreate(Sim_EventPhase="Evacuation", Sim_Seed=0, Sim_TrialCount=5,
                            Sim_CalibrationSource="observations", Sim_CalibrationNotes=" Measured drill ")
    assert data.Sim_Seed == 0
    assert data.Sim_TrialCount == 5
    assert data.Sim_CalibrationNotes == "Measured drill"


def test_saved_analytics_endpoint_returns_trial_evidence(monkeypatch):
    from app.simulation import router
    payload = execute(INPUTS, {**CONFIG, "trial_count": 3}, preferred=run_builtin)
    async def far(*_args):
        return object()
    monkeypatch.setattr(router, "_get_far", far)
    monkeypatch.setattr(router, "_far_to_response", lambda _: {})
    monkeypatch.setattr(router, "_load_payload", lambda _: payload)
    from types import SimpleNamespace
    data = asyncio.run(router.get_flow_analytics(1, current_user=SimpleNamespace(User_ID=7), db=None))
    assert data["trials"] == payload["trials"]
    assert data["reproducibility"]["config"]["seed"] == 42
