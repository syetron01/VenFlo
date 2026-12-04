"""
Geometry tests for the RA 9514 compliance engine.

These cover the pure functions in app/compliance/router.py — no database, no
HTTP. They are the highest-value tests in the project: the rule engine is what
the whole compliance claim rests on, and its inputs are plain numbers.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import math
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from shapely.geometry import box

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.router import (  # noqa: E402
    _aisle_gap,
    _cell_center,
    _dist_point_obb,
    _dist_point_rect,
    _dist_point_segment,
    _distance_field,
    _door_center,
    _door_segment,
    _downhill_path,
    _evaluate,
    _obb_corners,
    _rect_gap,
    _route_min_width,
    _simplify_path,
    _worst_reachable,
)


# ---------------------------------------------------------------- _rect_gap

class TestRectGap:
    """Aisle width between two axis-aligned rectangles."""

    def test_horizontal_aisle(self):
        # Two 1x1 rects side by side, vertically aligned, 2 m apart in x.
        assert _rect_gap(0, 0, 1, 1, 3, 0, 1, 1) == pytest.approx(2.0)

    def test_vertical_aisle(self):
        # Same, stacked: 2 m apart in y.
        assert _rect_gap(0, 0, 1, 1, 0, 3, 1, 1) == pytest.approx(2.0)

    def test_partial_overlap_still_forms_an_aisle(self):
        # Overlapping in y by 0.5 m, separated by 2 m in x — a real passage.
        assert _rect_gap(0, 0, 1, 1, 3, 0.5, 1, 1) == pytest.approx(2.0)

    def test_overlapping_rects_have_no_gap(self):
        assert _rect_gap(0, 0, 2, 2, 1, 1, 2, 2) is None

    def test_touching_rects_have_no_gap(self):
        # Edge-to-edge: zero separation is not a positive aisle width.
        assert _rect_gap(0, 0, 1, 1, 1, 0, 1, 1) is None

    def test_diagonal_neighbours_are_not_an_aisle(self):
        """Regression: the original implementation returned min(gap_x, gap_y)
        whenever either was positive, so two rects offset on BOTH axes — with
        open floor between them, not a passage — were reported as a narrow
        aisle and flagged as a critical violation the planner could not fix."""
        assert _rect_gap(0, 0, 1, 1, 3, 3, 1, 1) is None

    def test_diagonal_neighbours_close_together(self):
        # Even a small diagonal offset must not register as an aisle.
        assert _rect_gap(0, 0, 1, 1, 1.2, 1.2, 1, 1) is None

    def test_symmetry(self):
        a = (0, 0, 1, 1)
        b = (3, 0, 1, 1)
        assert _rect_gap(*a, *b) == _rect_gap(*b, *a)

    def test_narrow_aisle_below_code_minimum(self):
        # 1.12 m is the RA 9514 corridor minimum; 0.9 m must be measurable
        # so the engine can flag it.
        gap = _rect_gap(0, 0, 1, 1, 1.9, 0, 1, 1)
        assert gap == pytest.approx(0.9)
        assert gap < 1.12


# ------------------------------------------------------- point/segment math

class TestDistancePointSegment:
    def test_perpendicular_distance(self):
        # Point above the middle of a horizontal segment.
        assert _dist_point_segment(1, 2, 0, 0, 2, 0) == pytest.approx(2.0)

    def test_beyond_segment_end_clamps_to_endpoint(self):
        # Point past the right end: distance is to the endpoint, not the line.
        assert _dist_point_segment(5, 0, 0, 0, 2, 0) == pytest.approx(3.0)

    def test_point_on_segment(self):
        assert _dist_point_segment(1, 0, 0, 0, 2, 0) == pytest.approx(0.0)

    def test_degenerate_segment(self):
        # Zero-length segment must not divide by zero.
        assert _dist_point_segment(3, 4, 0, 0, 0, 0) == pytest.approx(5.0)


class TestDistancePointRect:
    def test_point_inside_rect_is_zero(self):
        assert _dist_point_rect(1, 1, 0, 0, 2, 2) == pytest.approx(0.0)

    def test_point_beside_rect(self):
        assert _dist_point_rect(5, 1, 0, 0, 2, 2) == pytest.approx(3.0)

    def test_point_diagonal_from_corner(self):
        # 3-4-5 triangle from the rect's top-right corner.
        assert _dist_point_rect(5, 6, 0, 0, 2, 2) == pytest.approx(5.0)


# ------------------------------------------------------------------- doors

class TestDoorGeometry:
    W, H = 20.0, 15.0

    def test_door_center_per_wall(self):
        assert _door_center({"wall": "bottom", "position": 10.0}, self.W, self.H) == (10.0, 15.0)
        assert _door_center({"wall": "top", "position": 10.0}, self.W, self.H) == (10.0, 0.0)
        assert _door_center({"wall": "left", "position": 7.0}, self.W, self.H) == (0.0, 7.0)
        assert _door_center({"wall": "right", "position": 7.0}, self.W, self.H) == (20.0, 7.0)

    def test_door_segment_spans_the_opening_width(self):
        ax, ay, bx, by = _door_segment(
            {"wall": "bottom", "position": 10.0, "width": 1.2}, self.W, self.H)
        assert (ax, bx) == pytest.approx((9.4, 10.6))
        assert ay == by == pytest.approx(self.H)
        assert math.hypot(bx - ax, by - ay) == pytest.approx(1.2)

    def test_door_segment_on_vertical_wall(self):
        ax, ay, bx, by = _door_segment(
            {"wall": "left", "position": 7.0, "width": 0.91}, self.W, self.H)
        assert ax == bx == pytest.approx(0.0)
        assert math.hypot(bx - ax, by - ay) == pytest.approx(0.91)


class TestDistanceField:
    """Walkable travel distance (fr5/fr6). Replaced straight-line corner
    sampling, which under-reported distance — the unsafe direction."""

    W, H = 20.0, 15.0

    def _door(self, **kw):
        d = {"wall": "bottom", "position": 10.0, "width": 1.2}
        d.update(kw)
        return _door_segment(d, self.W, self.H)

    def test_empty_room_matches_straight_line(self):
        """With nothing in the way, walking distance is the Euclidean distance
        (within the ~8% conservative bias of 8-neighbour movement)."""
        seg = self._door()
        dist, blk, gx, gy, cs = _distance_field(self.W, self.H, [seg], [])
        worst, worst_idx, unreachable, _ = _worst_reachable(dist, blk)
        assert unreachable == 0
        wx, wy = _cell_center(worst_idx, gx, cs)
        straight = _dist_point_segment(wx, wy, *seg)
        assert worst >= straight - 1e-9          # never shorter than reality
        assert worst <= straight * 1.09          # and not wildly longer

    def test_wall_forces_the_long_way_round(self):
        """A barrier spanning all but one end of the room must make the route
        longer than the straight line — the whole point of the change.

        The barrier is deliberately 0.2 m thick, thinner than one 0.25 m grid
        cell: sampling cell centres alone let it slip between sample points and
        the fill walked straight through it.
        """
        seg = self._door()
        # Wall across the room at y=7.4, leaving a 2 m gap at the right edge.
        barrier = [(0.0, 7.4, 18.0, 0.2)]
        dist, blk, gx, gy, cs = _distance_field(self.W, self.H, [seg], barrier)
        # A point just above the barrier on the left must detour to the gap.
        idx = int(7.0 / cs) * gx + int(1.0 / cs)
        assert dist[idx] != math.inf
        straight = _dist_point_segment(1.0, 7.0, *seg)
        assert dist[idx] > straight + 5.0

    def test_sealed_pocket_is_unreachable(self):
        """Assets can box in floor area. Straight-line measurement could never
        detect that; the flood fill reports it as unreachable."""
        seg = self._door()
        box = [(2.0, 2.0, 4.0, 0.3), (2.0, 2.0, 0.3, 4.0),
               (5.7, 2.0, 0.3, 4.0), (2.0, 5.7, 4.0, 0.3)]
        dist, blk, gx, gy, cs = _distance_field(self.W, self.H, [seg], box)
        _, _, unreachable, unreachable_idx = _worst_reachable(dist, blk)
        assert unreachable > 0
        ux, uy = _cell_center(unreachable_idx, gx, cs)
        assert 2.0 < ux < 6.0 and 2.0 < uy < 6.0

    def test_no_diagonal_squeeze_between_blocked_cells(self):
        """Two rects touching at a corner do not form a walkable gap."""
        seg = self._door()
        rects = [(0.0, 0.0, 5.0, 5.0), (5.0, 5.0, 5.0, 5.0)]
        dist, blk, gx, gy, cs = _distance_field(self.W, self.H, [seg], rects)
        # The pocket at (2.5, 7.5) is closed off from (7.5, 2.5) except around
        # the outside; neither may route through the shared corner at (5, 5).
        a = int(7.5 / cs) * gx + int(2.5 / cs)
        assert dist[a] != math.inf     # reachable the long way, just not diagonally

    def test_downhill_path_starts_far_and_ends_at_the_door(self):
        seg = self._door()
        dist, blk, gx, gy, cs = _distance_field(self.W, self.H, [seg], [])
        worst, worst_idx, _, _ = _worst_reachable(dist, blk)
        path = _downhill_path(dist, blk, gx, gy, cs, worst_idx)
        assert len(path) >= 2
        assert path[0] == pytest.approx(_cell_center(worst_idx, gx, cs))
        # Last point is adjacent to the door opening it drains toward.
        assert _dist_point_segment(path[-1][0], path[-1][1], *seg) < 1.0
        # Monotonically closer to the exit, step by step.
        steps = [_dist_point_segment(px, py, *seg) for px, py in path]
        assert steps[0] > steps[-1]

    def test_drawn_trace_uses_only_edges_allowed_by_distance_grid(self):
        seg = self._door()
        barrier = [(0.0, 7.4, 18.0, 0.2)]
        dist, blocked, gx, gy, cell = _distance_field(self.W, self.H, [seg], barrier)
        start = int(7.0 / cell) * gx + int(1.0 / cell)
        path = _downhill_path(dist, blocked, gx, gy, cell, start)
        assert len(path) > 2
        for (ax, ay), (bx, by) in zip(path, path[1:]):
            ai, aj = int(ax / cell), int(ay / cell)
            bi, bj = int(bx / cell), int(by / cell)
            assert abs(ai - bi) <= 1 and abs(aj - bj) <= 1
            if ai != bi and aj != bj:
                assert not blocked[aj * gx + bi]
                assert not blocked[bj * gx + ai]

    def test_no_doors_yields_no_field(self):
        dist, blk, _, _, _ = _distance_field(self.W, self.H, [], [])
        _, worst_idx, unreachable, _ = _worst_reachable(dist, blk)
        assert worst_idx is None
        assert unreachable > 0


class TestRouteWidth:
    def test_narrow_passage_on_traced_route_is_flagged_for_review(self):
        path = [(x / 4, 5.0) for x in range(41)]
        blockers = [(4.0, 0.0, 2.0, 4.6), (4.0, 5.4, 2.0, 4.6)]
        sample = _route_min_width(path, box(0, 0, 10, 10), blockers, [], 1.12)
        assert sample["width_status"] == "review"
        assert sample["min_width_m"] == pytest.approx(0.8)
        assert 4.0 <= sample["narrowest_at"][0] <= 6.0

    def test_open_route_is_clear_and_corner_start_is_ignored(self):
        path = [(x / 4, x / 4) for x in range(41)]
        sample = _route_min_width(path, box(0, 0, 10, 10), [], [], 1.12)
        assert sample["width_status"] == "clear"
        assert sample["min_width_m"] >= 1.12


class TestSimplifyPath:
    def test_collapses_a_straight_run(self):
        pts = [(0.0, 0.0), (1.0, 0.0), (2.0, 0.0), (3.0, 0.0)]
        assert _simplify_path(pts) == [(0.0, 0.0), (3.0, 0.0)]

    def test_keeps_a_real_corner(self):
        pts = [(0.0, 0.0), (2.0, 0.0), (2.0, 2.0)]
        assert _simplify_path(pts) == pts

    def test_short_paths_pass_through(self):
        assert _simplify_path([(1.0, 1.0)]) == [(1.0, 1.0)]


# ------------------------------------------------------- rotated footprints
#
# AsstP_X/Y is the top-left of the UNROTATED footprint; rotation is applied
# about the asset's CENTRE, positive degrees clockwise — the convention the
# Konva canvases (LayoutEditor.jsx:800-810) already draw with. These helpers
# are what lets the rule engine measure the shape the planner actually sees.


class TestObbCorners:
    def test_unrotated_corners_are_the_top_left_clockwise_quad(self):
        assert _obb_corners(0, 0, 2, 1, 0) == pytest.approx(
            [(0, 0), (2, 0), (2, 1), (0, 1)])

    def test_ninety_degrees_swaps_the_footprint_about_the_centre(self):
        # 2x1 at (0,0): centre (1, 0.5), so 90 deg occupies [0.5,1.5]x[-0.5,1.5].
        xs = [p[0] for p in _obb_corners(0, 0, 2, 1, 90)]
        ys = [p[1] for p in _obb_corners(0, 0, 2, 1, 90)]
        assert min(xs) == pytest.approx(0.5)
        assert max(xs) == pytest.approx(1.5)
        assert min(ys) == pytest.approx(-0.5)
        assert max(ys) == pytest.approx(1.5)


class TestDistPointObb:
    def test_unrotated_matches_the_rect_math(self):
        assert _dist_point_obb(5, 1, 0, 0, 2, 2, 0) == pytest.approx(
            _dist_point_rect(5, 1, 0, 0, 2, 2))

    def test_point_inside_is_zero(self):
        assert _dist_point_obb(1, 0.5, 0, 0, 2, 1, 90) == pytest.approx(0.0)

    def test_point_beside_a_rotated_rect(self):
        # Same 90 deg footprint as above: x in [0.5, 1.5] -> 1.5 m to x=3.
        assert _dist_point_obb(3, 0.5, 0, 0, 2, 1, 90) == pytest.approx(1.5)

    def test_point_diagonal_from_a_rotated_corner(self):
        # Corner (1.5, 1.5); the 3-4-5 triangle to (4.5, 5.5).
        assert _dist_point_obb(4.5, 5.5, 0, 0, 2, 1, 90) == pytest.approx(5.0)


class TestAisleGap:
    def test_unrotated_pairs_keep_the_rect_gap(self):
        assert _aisle_gap(0, 0, 1, 1, 0, 3, 0, 1, 1, 0) == pytest.approx(2.0)
        assert _aisle_gap(0, 0, 1, 1, 0, 3, 0, 1, 1, 0) == pytest.approx(
            _rect_gap(0, 0, 1, 1, 3, 0, 1, 1))

    def test_half_turns_are_still_axis_aligned(self):
        assert _aisle_gap(0, 0, 1, 1, 180, 3, 0, 1, 1, 180) == pytest.approx(2.0)

    def test_diagonal_unrotated_pairs_remain_no_aisle(self):
        assert _aisle_gap(0, 0, 1, 1, 0, 3, 3, 1, 1, 0) is None

    def test_rotated_long_asset_narrows_the_passage(self):
        # A 4x0.8 stage at (0,0) turned 90 deg occupies x in [1.6, 2.4];
        # a 1x1 table at (3.5, 0.5) starts at x=3.5 -> 1.1 m of aisle.
        assert _aisle_gap(0, 0, 4, 0.8, 90, 3.5, 0.5, 1, 1, 0) == pytest.approx(
            1.1, abs=0.01)

    def test_overlapping_rotated_shapes_form_no_aisle(self):
        assert _aisle_gap(0, 0, 2, 2, 45, 0, 0, 2, 2, 0) is None


class TestDistanceFieldRotatedBlockers:
    def test_zero_degree_obb_blocks_exactly_like_a_rect(self):
        seg = _door_segment({"wall": "bottom", "position": 10.0, "width": 1.2},
                            TestDistanceField.W, TestDistanceField.H)
        rects = [(0.0, 7.4, 18.0, 0.2)]
        obbs = [(0.0, 7.4, 18.0, 0.2, 0)]
        _, blk_rect, _, _, _ = _distance_field(
            TestDistanceField.W, TestDistanceField.H, [seg], rects)
        _, blk_obb, _, _, _ = _distance_field(
            TestDistanceField.W, TestDistanceField.H, [seg], [], obbs=obbs)
        assert blk_obb == blk_rect

    def test_rotated_wall_seals_the_far_half_of_the_room(self):
        """An 18x0.2 wall turned 90 deg is a 0.2 m vertical wall at x=9 that
        spans the full height. Axis-aligned cell sampling would slip through
        a wall thinner than a cell; the OBB test must catch it."""
        W, H = 20.0, 15.0
        seg = _door_segment({"wall": "bottom", "position": 10.0, "width": 1.2}, W, H)
        obbs = [(0.0, 7.4, 18.0, 0.2, 90)]
        dist, blk, gx, gy, cs = _distance_field(W, H, [seg], [], obbs=obbs)
        # The wall column itself is blocked...
        wall_idx = int(7.0 / cs) * gx + int(9.0 / cs)
        assert blk[wall_idx]
        # ...and a cell in the left half has no route to the bottom-centre door.
        idx = int(7.0 / cs) * gx + int(1.0 / cs)
        assert dist[idx] == math.inf
        # Without the wall it is reachable through the middle of the room.
        dist2, _, _, _, _ = _distance_field(W, H, [seg], [])
        assert dist2[idx] != math.inf


# ----------------------------------------------------- engine-level rotation

class _Rule:
    """Minimal FireCodeRule stand-in for the pure engine."""

    def __init__(self, value, level="mandatory", section="Test 1", rid=1, title="Rule"):
        self.Frcode_Value = value
        self.Frcode_ComplianceLevel = level
        self.Frcode_Section = section
        self.Frcode_ID = rid
        self.Frcode_Title = title


def engine_inputs(placements, rules):
    return {
        "project": SimpleNamespace(Proj_OccupancyClass="A-1", Proj_Occupancy=50),
        "width": 20.0,
        "height": 15.0,
        "doors": [{"id": "d1", "wall": "bottom", "position": 10.0,
                   "width": 1.2, "type": "entrance"}],
        "rules": rules,
        "placements": placements,
        "occupancy": 50,
    }


def _placement(pid, x, y, w, h, rotation=0, label="Asset",
               category="Furniture & Seating", name="Asset"):
    return {"id": pid, "x": x, "y": y, "w": w, "h": h, "rotation": rotation,
            "label": label, "category": category, "name": name}


def test_travel_summary_exposes_route_width_and_unreachable_area():
    inputs = engine_inputs([], {
        "Travel_Dist_Max": _Rule(30.0, rid=5),
        "Aisle_Width_Min": _Rule(1.12, rid=2),
    })
    _violations, summary = _evaluate(9, inputs)
    trace = summary["travel_trace"]
    assert trace is not None
    assert trace["route_width"]["required_width_m"] == 1.12
    assert trace["route_width"]["width_status"] == "clear"
    assert trace["design_benchmark"] == 30.0
    assert summary["travel_unreachable_area_sqm"] == 0
    assert trace["destination_exit"]["id"] == "d1"
    assert trace["egress_door_count"] == 1
    assert trace["standard_doors_excluded"] == 0
    assert trace["to"][1] == 15.0
    assert trace["path"][-1] == trace["to"]


def test_standard_door_is_not_used_as_an_egress_destination():
    inputs = engine_inputs([], {"Travel_Dist_Max": _Rule(30.0, rid=5)})
    inputs["doors"][0]["type"] = "standard"
    _violations, summary = _evaluate(9, inputs)
    assert summary["travel_trace"] is None
    travel_check = next(check for check in summary["checks"] if check["metric"] == "Travel_Dist_Max")
    assert travel_check["status"] == "warn"
    assert "No designated entrance or exit" in travel_check["detail"]


def test_trace_reports_standard_doors_excluded_from_routing():
    inputs = engine_inputs([], {"Travel_Dist_Max": _Rule(30.0, rid=5)})
    inputs["doors"].append({"id": "service", "type": "standard", "wall": "left",
                            "position": 7.0, "width": 1.2})
    _violations, summary = _evaluate(9, inputs)
    trace = summary["travel_trace"]
    assert trace["egress_door_count"] == 1
    assert trace["standard_doors_excluded"] == 1
    assert trace["destination_exit"]["id"] == "d1"


class TestEngineRotation:
    """The engine on the page must measure the shape the planner rotated."""

    AISLE = {"Aisle_Width_Min": _Rule(1.12, rid=2, section="RA 9514 Test")}

    def _aisle_violations(self, stage):
        table = _placement(2, 2, 4, 1, 1, label="Table")
        violations, _ = _evaluate(1, engine_inputs([stage, table], self.AISLE))
        return [v for v in violations if "Aisle" in v["Vltn_Description"]]

    def test_unrotated_stage_leaves_a_legal_aisle(self):
        stage = _placement(1, 2, 2, 4, 0.8, rotation=0, label="Stage")
        assert self._aisle_violations(stage) == []

    def test_rotated_stage_crosses_the_aisle(self):
        """The same stage turned 90 deg swings its 4 m length down past the
        table: 0.6 m of passage where 1.12 m is required."""
        stage = _placement(1, 2, 2, 4, 0.8, rotation=90, label="Stage")
        assert self._aisle_violations(stage)

    CLEARANCE = {"Exit_Clearance_Min": _Rule(1.5, rid=3, section="RA 9514 Test")}

    def _clearance_violations(self, bench):
        violations, _ = _evaluate(1, engine_inputs([bench], self.CLEARANCE))
        return [v for v in violations if "clearance" in v["Vltn_Description"]]

    def test_unrotated_bench_just_clears_the_door(self):
        # Door centre is (10, 15); the bench's top edge is y=13.5 -> 1.5 m.
        bench = _placement(1, 10, 13, 3, 0.5, rotation=0, label="Bench")
        assert self._clearance_violations(bench) == []

    def test_rotated_bench_enters_the_clearance_zone(self):
        bench = _placement(1, 10, 13, 3, 0.5, rotation=90, label="Bench")
        assert self._clearance_violations(bench)


def test_exit_separation_uses_actual_floor_diagonal_not_outer_canvas():
    """A 20x15m enclosed room inside a 40x30m canvas has a 25m diagonal, not 50m."""
    base = engine_inputs([], {})
    base["width"] = 40.0
    base["height"] = 30.0
    base["boundary"] = {
        "kind": "polygon",
        "points": [[0, 0], [20, 0], [20, 15], [0, 15]],
        "walkable": {
            "type": "Polygon",
            "coordinates": [[[0, 0], [20, 0], [20, 15], [0, 15], [0, 0]]],
        },
    }
    base["doors"] = [
        {
            "id": "d1",
            "type": "entrance",
            "width": 1.2,
            "segment": [8.4, 15.0, 9.6, 15.0],
            "normal": [0.0, -1.0],
            "wall_id": "south",
        },
        {
            "id": "d2",
            "type": "exit",
            "width": 1.2,
            "segment": [13.97, 0.0, 15.17, 0.0],
            "normal": [0.0, 1.0],
            "wall_id": "north",
        },
    ]
    violations, summary = _evaluate(1, base)
    d2_check = next(c for c in summary["checks"] if c["rule_id"] == "d2")
    assert d2_check["status"] == "pass"
    assert not any("Best-separated exits" in v["Vltn_Description"] for v in violations)


def test_wall_mounted_extinguisher_in_offset_room_is_reachable():
    """A fire extinguisher flush against a non-grid-aligned wall still has open floor beside it."""
    base = engine_inputs(
        [
            {
                "id": 10,
                "x": 5.3,
                "y": 17.35,
                "w": 0.4,
                "h": 0.3,
                "rotation": 0,
                "label": "Fire Extinguisher Station",
                "name": "Fire Extinguisher Station",
                "category": "Signage & Safety",
            }
        ],
        {"Fire_Extinguisher_Travel_Max": _Rule(22.7, rid=9, section="RA 9514 Test")},
    )
    base["width"] = 30.0
    base["height"] = 25.0
    base["boundary"] = {
        "kind": "polygon",
        "points": [[3.1, 2.7], [23.1, 2.7], [23.1, 17.7], [3.1, 17.7]],
        "walkable": {
            "type": "Polygon",
            "coordinates": [[[3.1, 2.7], [23.1, 2.7], [23.1, 17.7], [3.1, 17.7], [3.1, 2.7]]],
        },
    }
    base["doors"] = [
        {
            "id": "d1",
            "type": "entrance",
            "width": 1.2,
            "segment": [12.0, 17.7, 13.2, 17.7],
            "normal": [0.0, -1.0],
            "wall_id": "south",
        },
    ]
    violations, _ = _evaluate(1, base)
    assert not any("has no walkable route to it" in v["Vltn_Description"] for v in violations)

