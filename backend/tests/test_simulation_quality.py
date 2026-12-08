"""Safety semantics, production solver invariants, provenance and fallbacks."""

from copy import deepcopy
import asyncio
from pathlib import Path
import sys
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.schemas import SimulationCreate
from app.simulation import engine, router, storage
from app.simulation.quality import SimulationGeometryError, qualify_result


INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 10,
    "doors": [{"wall": "right", "position": 7.5, "width": 2, "type": "exit"}],
    "placements": [],
}
CONFIG = {"phase": "Evacuation", "zone_distribution": {"exit": 100},
          "speed_multiplier": 1, "spawn_points": []}


def raw_result(**changes):
    metrics = dict(requested_occupancy=10, agent_count=10, participant_count=10,
                   exited_count=10, reached_count=10, spawn_failed_count=0,
                   ejected_count=0, rset=15.0, aset=240.0)
    metrics.update(changes)
    return {"phase": "Evacuation", "metrics": metrics}


def qualify(result, inputs=None):
    return qualify_result(result, inputs or INPUTS, CONFIG,
                          engine="test-solver", parameters={"dt_s": 0.01})


def test_complete_travel_time_does_not_claim_full_rset_or_aset():
    result = qualify(raw_result())
    m = result["metrics"]
    assert m["evacuation_travel_time"] == 15
    assert m["evacuation_complete"] is True
    assert m["rset"] is None and m["aset"] is None
    assert result["quality"]["venue_validated"] is False


@pytest.mark.parametrize("changes", [
    {"exited_count": 9},
    {"requested_occupancy": 20},
    {"spawn_failed_count": 1},
    {"ejected_count": 1},
])
def test_partial_or_invalid_run_never_reports_a_complete_evacuation(changes):
    result = qualify(raw_result(**changes))
    assert result["metrics"]["evacuation_travel_time"] is None
    assert result["metrics"]["last_exit_time"] == 15
    assert result["metrics"]["evacuation_complete"] is False
    assert result["quality"]["status"] in ("incomplete", "invalid")


def test_stay_share_counts_against_all_requested_occupants():
    result = qualify(raw_result(participant_count=6, reached_count=6, exited_count=6))
    assert result["metrics"]["not_evacuated_count"] == 4
    assert result["quality"]["status"] == "incomplete"


def test_inconsistent_accounting_invalidates_a_complete_claim():
    result = qualify(raw_result(reached_count=5))
    assert result["quality"]["status"] == "invalid"
    assert result["metrics"]["evacuation_complete"] is False


def test_arrival_waiting_is_incomplete_not_invalid():
    result = qualify({
        "phase": "Arrival & Settling",
        "metrics": dict(
            requested_occupancy=100, agent_count=69, participant_count=69,
            exited_count=0, reached_count=38, spawn_failed_count=31,
            ejected_count=0, sim_seconds=900, run_aborted=False,
        ),
        "arrival": {
            "requested": 100, "admitted": 69, "seated": 38, "standing": 0,
            "settling": 31, "waiting_to_enter": 31, "lost": 0,
            "without_standing_target": 0,
        },
    })
    assert result["quality"]["status"] == "incomplete"
    assert not any("could not be placed" in warning for warning in result["quality"]["warnings"])
    assert any("still waiting to enter" in warning for warning in result["quality"]["warnings"])


def test_solver_abort_is_reported_as_a_run_failure_not_a_placement_shortfall():
    result = qualify(raw_result(
        agent_count=2, participant_count=2, exited_count=0, reached_count=0,
        spawn_failed_count=8, sim_seconds=1.3, run_aborted=True,
        abort_reason="RuntimeError: Point (14.2, 19.3) is outside of accessible area",
    ))
    assert result["quality"]["status"] == "invalid"
    warnings = result["quality"]["warnings"]
    assert any("solver stopped at 1.3s" in warning for warning in warnings)
    assert any("outside of accessible area" in warning for warning in warnings)


def test_snapshot_is_detached_and_fingerprint_changes_with_model_inputs():
    inputs = deepcopy(INPUTS)
    first = qualify(raw_result(), inputs)["reproducibility"]
    inputs["doors"][0]["width"] = 1
    second = qualify(raw_result(), inputs)["reproducibility"]
    assert first["inputs"]["doors"][0]["width"] == 2
    assert first["input_sha256"] != second["input_sha256"]
    reordered = dict(reversed(list(INPUTS.items())))
    assert qualify(raw_result(), reordered)["reproducibility"] == first


def test_unrepresented_polygon_invalidates_complete_travel_time():
    result = qualify(raw_result(), {**INPUTS, "boundary": {"kind": "polygon"}})
    assert result["quality"]["status"] == "invalid"
    assert result["metrics"]["evacuation_travel_time"] is None


def test_template_verification_note_does_not_claim_a_geometry_failure():
    result = qualify(raw_result(), {**INPUTS, "geometry_source": "template",
                                   "geometry_limitations": ["Verify the venue template on site."]})
    assert result["quality"]["status"] == "complete"
    assert result["quality"]["warnings"] == ["Verify the venue template on site."]


@pytest.fixture(params=["builtin", "jupedsim"])
def solver(request):
    if request.param == "builtin":
        return engine
    return pytest.importorskip("app.simulation.engine_jupedsim")


def test_production_engine_conserves_crowd_and_is_reproducible(solver):
    a = solver.run_simulation(INPUTS, CONFIG)
    b = solver.run_simulation(INPUTS, CONFIG)
    assert a == b
    m = a["metrics"]
    assert m["agent_count"] + m["spawn_failed_count"] == INPUTS["occupancy"]
    assert m["exited_count"] + m["not_evacuated_count"] == INPUTS["occupancy"]
    assert m["exited_count"] == INPUTS["occupancy"]
    assert m["evacuation_complete"] is True
    assert m["evacuation_travel_time"] > 0
    assert m["rset"] is None and m["aset"] is None
    assert a["reproducibility"]["parameters"]["dt_s"] > 0


def test_production_engine_does_not_call_a_time_capped_run_complete(solver, monkeypatch):
    monkeypatch.setattr(solver, "MAX_STEPS", 1)
    result = solver.run_simulation(INPUTS, CONFIG)
    assert result["metrics"]["evacuation_complete"] is False
    assert result["metrics"]["evacuation_travel_time"] is None
    assert result["metrics"]["not_evacuated_count"] > 0


@pytest.mark.parametrize("placement", [
    {"x": 9, "y": 0, "w": 1, "h": 15},
    {"x": 0, "y": 0, "w": 20, "h": 15},
])
def test_production_engine_rejects_disconnected_or_filled_geometry(solver, placement):
    with pytest.raises(SimulationGeometryError):
        solver.run_simulation({**INPUTS, "placements": [placement]}, CONFIG)


def test_fallback_reports_the_actual_engine_and_reason(monkeypatch):
    def broken(*args):
        raise RuntimeError("native solver unavailable")
    monkeypatch.setattr(router, "run_simulation_jupedsim", broken)
    result = router._run_engine(INPUTS, CONFIG)
    assert result["engine"] == "builtin-sfm"
    assert result["engine_fallback"]["reason"] == "jupedsim-runtime-failure"
    assert any("fallback" in warning for warning in result["quality"]["warnings"])


def test_invalid_geometry_cannot_trigger_a_fallback(monkeypatch):
    def invalid(*args):
        raise SimulationGeometryError("disconnected room")
    def forbidden(*args):
        pytest.fail("Geometry errors must not run the fallback")
    monkeypatch.setattr(router, "run_simulation_jupedsim", invalid)
    monkeypatch.setattr(router, "run_simulation_builtin", forbidden)
    with pytest.raises(SimulationGeometryError):
        router._run_engine(INPUTS, CONFIG)


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -1, 101, None, "wrong"])
def test_invalid_distribution_values_are_rejected(value):
    with pytest.raises(HTTPException):
        router._validate_run_config("Evacuation", {"exit": value})


@pytest.mark.parametrize("value", [float("nan"), float("inf"), 0.1, 4])
def test_invalid_walking_speed_is_rejected(value):
    with pytest.raises(ValidationError):
        SimulationCreate(Sim_EventPhase="Evacuation", Sim_SpeedMultiplier=value)


@pytest.mark.parametrize("point", [[], {"zone": "unknown", "x": 1, "y": 1},
                                    {"zone": "food", "x": float("nan"), "y": 1},
                                    {"zone": "food", "x": 1}])
def test_invalid_activity_anchor_is_rejected(point):
    with pytest.raises(ValidationError):
        SimulationCreate(Sim_EventPhase="Evacuation", Sim_SpawnPoints=[point])


def test_legacy_payload_is_qualified_without_modifying_the_file(tmp_path, monkeypatch):
    import json
    payload = raw_result()
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    path = tmp_path / "run_1.json"
    text = json.dumps(payload)
    path.write_text(text, encoding="utf-8")
    loaded = storage.load_run_payload(1)
    assert loaded["quality"]["status"] == "unverified"
    assert loaded["metrics"]["rset"] is None and loaded["metrics"]["aset"] is None
    assert path.read_text(encoding="utf-8") == text


def test_assistant_does_not_compute_a_safety_margin_from_legacy_values():
    from app.assistant.router import _latest_simulation

    run = SimpleNamespace(Sim_EventPhase="Evacuation", Sim_RunAt=None)
    far = SimpleNamespace(Far_Rset=90, Far_Aset=180, Far_AvgTimeToZone=40,
                          Far_MaxCrowdCount=20, Far_CrowdReachPercent=100,
                          Far_NearestExitDist=6, Far_Bottleneck=None)

    class DB:
        async def execute(self, query):
            return SimpleNamespace(first=lambda: (run, far))

    result = asyncio.run(_latest_simulation(1, DB()))
    assert result["rset_s"] is result["aset_s"] is result["evac_margin_s"] is None
