"""Capabilities + scenario validation for the asset-driven rework.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_simulation_capabilities.py -v
"""

import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.router import _build_capabilities, _validate_run_config  # noqa: E402


INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 120,
    "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
              {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"}],
    "placements": [
        {"id": 1, "x": 4.0, "y": 1.5, "w": 3.0, "h": 0.8, "rotation": 0,
         "label": "Buffet Station", "name": "Buffet Station", "seats": 0,
         "seat_radius": 0.55, "behavior": "queue", "role": "queue",
         "role_zone": "food", "service_s": 12.0, "dwell_s": None},
        {"id": 2, "x": 4.0, "y": 10.5, "w": 3.0, "h": 3.0, "rotation": 0,
         "label": "Exhibition Booth", "name": "Exhibition Booth", "seats": 0,
         "seat_radius": 0.55, "behavior": "dwell", "role": "dwell",
         "role_zone": "booth", "service_s": None, "dwell_s": 120.0},
        {"id": 3, "x": 10.0, "y": 10.5, "w": 3.0, "h": 3.0, "rotation": 0,
         "label": "Exhibition Booth", "name": "Exhibition Booth", "seats": 0,
         "seat_radius": 0.55, "behavior": "dwell", "role": "dwell",
         "role_zone": "booth", "service_s": None, "dwell_s": 120.0},
        {"id": 4, "x": 4.0, "y": 6.0, "w": 1.5, "h": 1.5, "rotation": 0,
         "label": "Round Table", "name": "Round Table (6-seater)", "seats": 6,
         "seat_radius": 0.55, "behavior": "seating", "role": "seating",
         "role_zone": None, "service_s": None, "dwell_s": None},
    ],
}


def test_capabilities_reports_asset_counts_and_gating():
    caps = _build_capabilities(INPUTS)
    circ = next(s for s in caps["scenarios"] if s["name"] == "Circulation & Activity")
    keys = {k["key"]: k for k in circ["keys"]}
    assert keys["food"]["count"] == 1 and keys["food"]["available"] is True
    assert keys["booth"]["count"] == 2 and keys["booth"]["dwell_s"] == 120.0
    assert keys["stage"]["available"] is False and keys["stage"]["source"] == "fallback"
    assert keys["exit"]["source"] == "doors"


def test_activity_groups_follow_placed_asset_behaviors_and_names():
    inputs = {**INPUTS, "placements": [*INPUTS["placements"],
        {**INPUTS["placements"][0], "id": 5, "label": "Coffee counter"}]}
    groups = {group["key"]: group for group in _build_capabilities(inputs)["activity_groups"]}
    assert set(groups) == {"food", "booth"}
    assert [asset["name"] for asset in groups["food"]["assets"]] == ["Buffet Station", "Coffee counter"]
    assert len(groups["booth"]["assets"]) == 2
    assert "nearest" in groups["food"]["routing"]
    assert "tour" in groups["booth"]["routing"]


def test_capabilities_explains_each_placed_assets_scenario_effect():
    effects = _build_capabilities(INPUTS)["asset_effects"]
    assert [effect["id"] for effect in effects] == [1, 2, 3, 4]
    assert effects[0]["role"] == "queue"
    assert effects[0]["activity_scenarios"] == ["Circulation & Activity"]
    assert "12 seconds" in effects[0]["activity_effect"]
    assert effects[1]["role"] == "dwell" and "120 seconds" in effects[1]["activity_effect"]
    assert effects[3]["role"] == "seating" and "6 seat(s)" in effects[3]["activity_effect"]
    assert all("blocks walking" in effect["physical_effect"] for effect in effects)


def test_explicit_obstacle_does_not_create_a_name_inferred_queue():
    desk = {**INPUTS["placements"][0], "name": "Registration Desk",
            "label": "Registration Desk", "behavior": "barrier", "role": "barrier",
            "role_zone": None, "service_s": None}
    caps = _build_capabilities({**INPUTS, "placements": [desk]})
    checkin = caps["scenarios"][0]["keys"][0]
    assert checkin["source"] == "fallback"
    assert caps["asset_effects"][0]["role"] == "barrier"
    assert caps["asset_effects"][0]["activity_scenarios"] == []


def test_capabilities_arrival_and_disperse_keys():
    caps = _build_capabilities(INPUTS)
    assert [s["name"] for s in caps["scenarios"]] == [
        "Arrival & Settling", "Circulation & Activity", "Disperse", "Evacuation"]
    arrive = next(s for s in caps["scenarios"] if s["name"] == "Arrival & Settling")
    assert arrive["keys"][0]["key"] == "checkin"
    disp = next(s for s in caps["scenarios"] if s["name"] == "Disperse")
    assert [k["key"] for k in disp["keys"]] == ["exit", "stay"]


def test_validate_run_config_accepts_canonical_and_aliases():
    assert _validate_run_config("Lunch Break", {"food": 100}) == "Circulation & Activity"
    assert _validate_run_config("Evacuation", {"exit": 95, "stay": 5}) == "Evacuation"
    assert _validate_run_config("Registration", {}) == "Arrival & Settling"


def test_validate_run_config_rejects_unknown_and_bad_keys():
    with pytest.raises(HTTPException) as exc:
        _validate_run_config("Nonsense", {})
    assert exc.value.status_code == 400
    with pytest.raises(HTTPException) as exc:
        _validate_run_config("Evacuation", {"food": 100})
    assert exc.value.status_code == 400
