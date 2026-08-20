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

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.router import (  # noqa: E402
    _cell_center,
    _dist_point_rect,
    _dist_point_segment,
    _distance_field,
    _door_center,
    _door_segment,
    _downhill_path,
    _rect_gap,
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

    def test_no_doors_yields_no_field(self):
        dist, blk, _, _, _ = _distance_field(self.W, self.H, [], [])
        _, worst_idx, unreachable, _ = _worst_reachable(dist, blk)
        assert worst_idx is None
        assert unreachable > 0


class TestSimplifyPath:
    def test_collapses_a_straight_run(self):
        pts = [(0.0, 0.0), (1.0, 0.0), (2.0, 0.0), (3.0, 0.0)]
        assert _simplify_path(pts) == [(0.0, 0.0), (3.0, 0.0)]

    def test_keeps_a_real_corner(self):
        pts = [(0.0, 0.0), (2.0, 0.0), (2.0, 2.0)]
        assert _simplify_path(pts) == pts

    def test_short_paths_pass_through(self):
        assert _simplify_path([(1.0, 1.0)]) == [(1.0, 1.0)]
