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
    _corner_positions,
    _dist_point_rect,
    _dist_point_segment,
    _door_center,
    _door_segment,
    _rect_gap,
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


class TestCornerPositions:
    def test_returns_all_four_corners_including_origin(self):
        corners = _corner_positions(20.0, 15.0)
        assert len(corners) == 4
        # (0.0, 0.0) is a real corner the engine emits violations at — it must
        # survive serialization rather than being treated as "no coordinate".
        assert (0.0, 0.0) in corners
        assert (20.0, 15.0) in corners
