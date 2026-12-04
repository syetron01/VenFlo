"""Unit tests for the Space Syntax Engine and its compliance/auto-resolve hooks."""

import time
from shapely.geometry import Polygon

from app.compliance.autoresolve import _find_spot
from app.compliance.router import _evaluate
from app.compliance.space_syntax import analyze_space_syntax, sightline_corridor_penalty


def _sample_doors():
    return [
        {"id": "d1", "type": "exit", "wall": "top", "position": 10.0, "width": 1.8},
    ]


def test_open_room_has_high_exit_visibility_and_integration():
    res = analyze_space_syntax(20.0, 15.0, _sample_doors(), placements=[])
    assert res["exit_visibility_pct"] >= 95.0
    assert res["mean_integration"] > 0.5
    assert res["walkable_cells"] > 0
    assert len(res["exit_sightlines"]) == 1


def test_obstructed_room_reduces_exit_visibility():
    open_res = analyze_space_syntax(20.0, 15.0, _sample_doors(), placements=[])
    # Wide stage/partition right across the middle blocks sightlines to the top exit.
    barrier = [
        {"id": "p1", "category": "booth", "x": 3.0, "y": 4.0, "w": 14.0, "h": 1.5, "rotation": 0},
    ]
    blocked_res = analyze_space_syntax(20.0, 15.0, _sample_doors(), placements=barrier)
    assert blocked_res["exit_visibility_pct"] < open_res["exit_visibility_pct"] - 20.0
    assert blocked_res["mean_integration"] < open_res["mean_integration"]


def test_non_convex_floor_polygon_clips_sightlines_and_walkable_area():
    # L-shaped room where the bottom-right wing cannot see the top-left exit.
    l_floor = Polygon([(0, 0), (10, 0), (10, 8), (20, 8), (20, 15), (0, 15)])
    doors = [{"id": "d1", "type": "exit", "wall": "top", "position": 5.0, "width": 1.5}]
    res = analyze_space_syntax(20.0, 15.0, doors, placements=[], floor=l_floor)
    assert 30.0 < res["exit_visibility_pct"] < 90.0


def test_autoresolve_prefers_spot_outside_exit_sightline():
    doors = [{"id": "d1", "type": "exit", "wall": "top", "position": 10.0, "width": 2.0}]
    # Place asset slightly overlapping the door clearance zone; verify penalty is higher in front of door.
    p = {"id": "a1", "category": "furniture", "label": "Table", "x": 9.0, "y": 0.5, "w": 2.0, "h": 1.5, "rotation": 0}
    in_cone = sightline_corridor_penalty(9.0, 2.2, p, doors, 20.0, 15.0)
    out_cone = sightline_corridor_penalty(4.0, 2.2, p, doors, 20.0, 15.0)
    assert in_cone > out_cone

    spot = _find_spot(p, [], doors, 20.0, 15.0, aisle_min=1.1, clearance_min=1.5)
    assert spot is not None


def test_evaluate_attaches_space_syntax_to_summary_and_stays_fast():
    inputs = {
        "width": 20.0,
        "height": 15.0,
        "doors": _sample_doors(),
        "rules": {},
        "placements": [
            {"id": "b1", "category": "Structures", "label": "Buffet Station", "x": 3.0, "y": 4.0, "w": 14.0, "h": 1.5, "rotation": 0},
        ],
        "occupancy": 50,
    }
    t0 = time.perf_counter()
    _violations, summary = _evaluate(1, inputs)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert "space_syntax" in summary
    assert 0.0 <= summary["space_syntax"]["exit_visibility_pct"] < 80.0
    assert 0.0 <= summary["space_syntax"]["mean_integration"] <= 1.0
    assert elapsed_ms < 500.0
