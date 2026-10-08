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
