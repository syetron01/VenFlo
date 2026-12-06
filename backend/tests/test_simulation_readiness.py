"""Pre-run findings explain deliberate layout choices without changing them."""

import asyncio
from copy import deepcopy
from pathlib import Path
import sys
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.schemas import SimulationCreate
from app.simulation import router

INPUTS = {
    "width": 20, "height": 15, "occupancy": 100,
    "doors": [
        {"id": "d1", "type": "entrance", "wall": "bottom", "position": 8.72, "width": 1.2},
        {"id": "d2", "type": "exit", "wall": "top", "position": 15, "width": 0.91},
    ],
    "placements": [{"id": 134, "name": "Fire Extinguisher Station", "x": 8.52,
                    "y": 14.6, "w": 0.4, "h": 0.3, "rotation": 0}],
}


def scenarios(inputs):
    return {s["name"]: s["readiness"] for s in router._build_capabilities(inputs)["scenarios"]}


def test_blocked_arrival_identifies_the_door_asset_and_recovery_without_moving_it():
    inputs = deepcopy(INPUTS)
    readiness = scenarios(inputs)
    arrival = readiness["Arrival & Settling"]
    assert arrival["ready"] is False
    issue = arrival["blockers"][0]
    assert issue["code"] == "blocked_entrance"
    assert issue["door_id"] == "d1"
    assert issue["asset_ids"] == [134]
    assert "Fire Extinguisher Station blocks entrance d1" in issue["message"]
    assert "Move" in issue["action"] and "d1" in issue["action"]
    assert issue["location"] == {"x": 8.72, "y": 15}
    assert inputs == INPUTS


@pytest.mark.parametrize("phase", ["Evacuation"])
def test_other_scenarios_stay_available_and_explain_the_lost_exit(phase):
    readiness = scenarios(INPUTS)[phase]
    assert readiness["ready"] is True
    assert readiness["blockers"] == []
    assert readiness["usable_exit_count"] == 1
    assert readiness["warnings"][0]["code"] == "blocked_exit"
    assert "other usable exits" in readiness["warnings"][0]["message"]


def test_clear_layout_has_no_blockers_or_obstruction_warnings():
    for readiness in scenarios({**INPUTS, "placements": []}).values():
        assert readiness["ready"] is True
        assert readiness["blockers"] == readiness["warnings"] == []
        assert readiness["usable_exit_count"] == 2


def test_partial_opening_warns_but_does_not_block_arrival():
    inputs = deepcopy(INPUTS)
    inputs["doors"][0]["width"] = 3
    readiness = scenarios(inputs)["Arrival & Settling"]
    assert readiness["ready"] is True
    assert readiness["warnings"][0]["code"] == "partially_obstructed_door"
    assert "partially blocks" in readiness["warnings"][0]["message"]


def test_no_usable_exit_blocks_each_scenario():
    inputs = {**INPUTS, "doors": INPUTS["doors"][:1]}
    for readiness in scenarios(inputs).values():
        assert readiness["ready"] is False
        assert readiness["blockers"]
        assert readiness["usable_exit_count"] == 0


def test_disconnected_room_is_a_pre_run_finding_instead_of_a_failed_capabilities_request():
    inputs = {**INPUTS, "placements": [{"id": 1, "x": 9, "y": 0, "w": 1, "h": 15}]}
    for readiness in scenarios(inputs).values():
        assert readiness["ready"] is False
        assert readiness["blockers"][0]["code"] == "invalid_walkable_area"


def test_rotated_asset_is_identified_using_its_drawn_footprint():
    inputs = deepcopy(INPUTS)
    inputs["placements"][0]["rotation"] = 90
    issue = scenarios(inputs)["Arrival & Settling"]["blockers"][0]
    assert issue["asset_ids"] == [134]


def test_server_rechecks_layout_before_running_or_persisting(monkeypatch):
    inputs = {**deepcopy(INPUTS), "project": object()}

    async def load(*args):
        return inputs

    async def owned(*args):
        return inputs["project"]

    def forbidden(*args):
        pytest.fail("A blocked scenario must not run or persist")

    monkeypatch.setattr(router, "_load_simulation_inputs", load)
    monkeypatch.setattr(router, "get_owned_project", owned)
    monkeypatch.setattr(router, "_run_engine", forbidden)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(router.create_simulation(
            14, SimulationCreate(Sim_EventPhase="Arrival & Settling"),
            current_user=SimpleNamespace(User_ID=1), db=SimpleNamespace(add=forbidden)))
    assert exc.value.status_code == 422
    assert "Fire Extinguisher Station blocks entrance d1" in exc.value.detail


def test_critical_compliance_violations_mark_all_scenarios_unready():
    inputs = {
        **deepcopy(INPUTS),
        "placements": [],
        "critical_violations": [
            {"id": 7, "description": "Exit aisle width below 1.2m minimum", "placement_id": 55}
        ],
    }
    for readiness in scenarios(inputs).values():
        assert readiness["ready"] is False
        blocker = next(b for b in readiness["blockers"] if b["code"] == "critical_compliance_violations")
        assert "1 unresolved critical compliance violation" in blocker["message"]
        assert "Exit aisle width below 1.2m minimum" in blocker["message"]
        assert blocker["asset_ids"] == [55]


def test_server_blocks_run_when_unresolved_critical_violations_exist(monkeypatch):
    import app.compliance.router as compliance_router

    inputs = {**deepcopy(INPUTS), "placements": [], "project": object()}

    async def load(*args):
        return inputs

    async def load_compliance(*args):
        return {"width": 20.0, "height": 15.0}

    def evaluate_live(*args):
        return (
            [{"Frcode_ID": 9, "Vltn_Severity": "critical", "Vltn_Description": "Blocked fire exit clearance"}],
            {},
        )

    async def owned(*args):
        return inputs["project"]

    def forbidden(*args):
        pytest.fail("A project with unresolved critical violations must not run or persist")

    class FakeDB:
        async def execute(self, stmt):
            raise AssertionError("Should not rely on persisted ComplianceViolation queries")

        add = staticmethod(forbidden)

    monkeypatch.setattr(router, "_load_simulation_inputs", load)
    monkeypatch.setattr(router, "get_owned_project", owned)
    monkeypatch.setattr(router, "_run_engine", forbidden)
    monkeypatch.setattr(compliance_router, "load_engine_inputs", load_compliance)
    monkeypatch.setattr(compliance_router, "evaluate_layout", evaluate_live)

    caps = asyncio.run(router.get_capabilities(14, current_user=SimpleNamespace(User_ID=1), db=FakeDB()))
    assert all(s["readiness"]["ready"] is False for s in caps["scenarios"])
    assert any(
        b["code"] == "critical_compliance_violations"
        for b in caps["scenarios"][0]["readiness"]["blockers"]
    )

    with pytest.raises(HTTPException) as exc:
        asyncio.run(router.create_simulation(
            14, SimulationCreate(Sim_EventPhase="Evacuation"),
            current_user=SimpleNamespace(User_ID=1), db=FakeDB()))
    assert exc.value.status_code == 422
    assert "unresolved critical compliance violation" in exc.value.detail
    assert "Blocked fire exit clearance" in exc.value.detail


def test_narrow_gap_trapped_pocket_blocks_evacuation_even_when_doors_are_clear():
    # Two barriers across x=10..11 leave only a 0.30m gap (< 0.50m body diameter)
    # between y=7.0 and y=7.3, so walkable.buffer(0) is one Polygon and both doors
    # are clear, but the left half (x < 10) has no body-clear route to either exit.
    inputs = {
        **deepcopy(INPUTS),
        "doors": [
            {"id": "d1", "type": "entrance", "wall": "bottom", "position": 15, "width": 1.2},
            {"id": "d2", "type": "exit", "wall": "top", "position": 15, "width": 1.2},
        ],
        "placements": [
            {"id": 201, "x": 10.0, "y": 0.0, "w": 1.0, "h": 7.0, "rotation": 0},
            {"id": 202, "x": 10.0, "y": 7.3, "w": 1.0, "h": 7.7, "rotation": 0},
        ],
    }
    evac = scenarios(inputs)["Evacuation"]
    assert evac["ready"] is False
    assert any(b["code"] == "trapped_walkable_area" for b in evac["blockers"])


def test_body_clear_passage_allows_evacuation():
    # Widening the gap to 0.70m (>= 0.50m body diameter) keeps both sides connected.
    inputs = {
        **deepcopy(INPUTS),
        "doors": [
            {"id": "d1", "type": "entrance", "wall": "bottom", "position": 15, "width": 1.2},
            {"id": "d2", "type": "exit", "wall": "top", "position": 15, "width": 1.2},
        ],
        "placements": [
            {"id": 201, "x": 10.0, "y": 0.0, "w": 1.0, "h": 7.0, "rotation": 0},
            {"id": 202, "x": 10.0, "y": 7.7, "w": 1.0, "h": 7.3, "rotation": 0},
        ],
    }
    evac = scenarios(inputs)["Evacuation"]
    assert evac["ready"] is True
    assert evac["blockers"] == []


def test_capabilities_and_simulation_enforce_venue_max_capacity(monkeypatch):
    inputs = {
        **deepcopy(INPUTS),
        "placements": [],
        "venue_max_capacity": 120,
        "venue_type_name": "Function Room",
        "project": object(),
    }
    caps = router._build_capabilities(inputs)
    assert caps["max_simulated_people"] == 120
    assert caps["venue_max_capacity"] == 120

    async def load(*args):
        return inputs

    async def owned(*args):
        return inputs["project"]

    def forbidden(*args):
        pytest.fail("Simulation above venue max capacity must not run or persist")

    monkeypatch.setattr(router, "_load_simulation_inputs", load)
    monkeypatch.setattr(router, "get_owned_project", owned)
    monkeypatch.setattr(router, "_run_engine", forbidden)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(router.create_simulation(
            14, SimulationCreate(Sim_EventPhase="Evacuation", Sim_Occupancy=200),
            current_user=SimpleNamespace(User_ID=1), db=SimpleNamespace(add=forbidden)))
    assert exc.value.status_code == 422
    assert "Function Room" in exc.value.detail
    assert "120" in exc.value.detail


def test_project_schema_and_capacity_helper_reject_excessive_occupancy():
    from pydantic import ValidationError
    from app.projects.router import _validate_venue_capacity
    from app.schemas import ProjectCreate, ProjectUpdate

    with pytest.raises(ValidationError):
        ProjectCreate(Proj_Name="Huge", Proj_Occupancy=100000)
    with pytest.raises(ValidationError):
        ProjectUpdate(Proj_Occupancy=100000)

    vt = SimpleNamespace(Vntyp_Name="Boardroom", Vntyp_MaxCapacity=30)
    _validate_venue_capacity(30, vt)
    with pytest.raises(HTTPException) as exc:
        _validate_venue_capacity(31, vt)
    assert exc.value.status_code == 422
    assert "Boardroom" in exc.value.detail
    assert "30" in exc.value.detail
