"""Segmentation -> polygon -> metres, the measuring half of venue capture.

Everything under test here is deterministic and offline: given a wall outline
and a calibration scale, the room's size is arithmetic, not inference. That is
the whole point of the pipeline ported from the feasibility prototype — the
model says which pixels are a wall, and nothing else.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import base64
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.capture.measure import (  # noqa: E402
    CORNER_TARGETS,
    estimate_room,
    wall_measurements,
)
from app.capture.vision import (  # noqa: E402
    calibration_scale,
    infer_orientation,
    polygon_from_mask,
    polygon_from_points,
    polygon_span,
    wall_polygons,
)
from app.capture.router import _wall_overlays  # noqa: E402

IMAGE = (1600, 1200)          # (width, height) in pixels

# A door leaf of 2.03 m spanning 406 px -> 0.005 m/px, so 1000 px of wall is
# exactly 5 m. Round numbers keep the assertions about the pipeline rather than
# about floating point.
SCALE = calibration_scale(2.03, 406.0)


def norm_rect(x0, y0, x1, y1, size=IMAGE):
    """Pixel rectangle -> Gemini's [y, x] polygon, normalised to 0-1000."""
    w, h = size
    return [[y / h * 1000, x / w * 1000]
            for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]


def test_review_overlays_normalize_the_wall_planes_in_photo_order():
    walls = wall_polygons({"walls": [
        {"label": "back", "orientation": "facing", "polygon": norm_rect(400, 240, 1200, 720)},
        {"label": "left", "orientation": "receding", "polygon": norm_rect(0, 200, 400, 800)},
        {"label": "right", "orientation": "receding", "polygon": norm_rect(1200, 200, 1600, 800)},
    ]}, IMAGE)
    overlays = _wall_overlays({"Front-Left": walls}, {"Front-Left": IMAGE})["Front-Left"]
    assert [overlay["position"] for overlay in overlays] == ["center", "side", "side"]
    assert overlays[0]["points"] == [[0.25, 0.2], [0.75, 0.2], [0.75, 0.6], [0.25, 0.6]]
    assert overlays[1]["points"][0][0] == 0
    assert overlays[2]["points"][1][0] == 1


def mask_png(width, height, fill):
    """A PNG probability mask with `fill` (a pixel rect) set to 255."""
    mask = np.zeros((height, width), np.uint8)
    x0, y0, x1, y1 = fill
    mask[y0:y1, x0:x1] = 255
    ok, buf = cv2.imencode(".png", mask)
    assert ok
    return base64.b64encode(buf.tobytes()).decode()


def wall(label, orientation="facing", x0=200, x1=1200, y0=300, y1=800,
         size=IMAGE, **extra):
    out = {"label": label, "orientation": orientation,
           "polygon": norm_rect(x0, y0, x1, y1, size), "mask": None, "box_2d": None,
           "confidence": "high"}
    out.update(extra)
    return out


class TestPolygonExtraction:
    def test_points_denormalise_to_image_pixels(self):
        poly = polygon_from_points(norm_rect(200, 300, 1200, 800), IMAGE)
        span = polygon_span(poly)
        assert span["width_px"] == pytest.approx(1000, abs=1)
        assert span["height_px"] == pytest.approx(500, abs=1)

    def test_a_mask_is_traced_back_to_its_place_in_the_frame(self):
        # Mask covers the left half of a box that sits at x=400..1400.
        box = [300 / 1200 * 1000, 400 / 1600 * 1000,
               900 / 1200 * 1000, 1400 / 1600 * 1000]
        poly = polygon_from_mask(mask_png(500, 300, (0, 0, 250, 300)), box, IMAGE)
        span = polygon_span(poly)
        # 250 of 500 mask columns -> half of the box's 1000 px width.
        assert span["width_px"] == pytest.approx(500, rel=0.05)
        # ...and it must land at the box's origin, not at the image's.
        assert min(p[0] for p in span["points"]) == pytest.approx(400, abs=20)

    def test_the_mask_wins_over_the_point_list_when_both_are_present(self):
        box = [300 / 1200 * 1000, 400 / 1600 * 1000,
               900 / 1200 * 1000, 1400 / 1600 * 1000]
        walls = wall_polygons({"walls": [wall(
            "back", mask=mask_png(500, 300, (0, 0, 250, 300)), box_2d=box)]}, IMAGE)
        assert walls[0]["source"] == "mask"
        assert walls[0]["span"]["width_px"] == pytest.approx(500, rel=0.05)

    def test_points_are_used_when_the_mask_is_unusable(self):
        walls = wall_polygons({"walls": [wall("back", mask="not-a-png", box_2d=[0, 0, 500, 500])]},
                              IMAGE)
        assert walls[0]["source"] == "polygon"

    def test_a_speck_is_not_a_wall(self):
        walls = wall_polygons({"walls": [wall("back", x0=10, x1=25, y0=10, y1=25)]}, IMAGE)
        assert walls == []

    def test_garbage_geometry_is_dropped_not_crashed(self):
        walls = wall_polygons({"walls": [
            {"label": "back", "orientation": "facing", "polygon": [[1, 2]],
             "mask": None, "box_2d": None},
        ]}, IMAGE)
        assert walls == []


def trapezoid(x0, x1, left_h, right_h, top=300, size=IMAGE):
    """A wall whose two edges stand at different heights — the signature of
    perspective. Equal heights = parallel to the image plane."""
    w, h = size
    pts = ((x0, top), (x1, top + (left_h - right_h) // 2),
           (x1, top + (left_h - right_h) // 2 + right_h), (x0, top + left_h))
    return [[y / h * 1000, x / w * 1000] for x, y in pts]


class TestOrientationFromGeometry:
    """Whoever drew the outline is offering an opinion; the edge-height ratio
    is evidence. A wall parallel to the camera stands the same height at both
    ends — one running away from it does not."""

    def test_equal_edges_read_as_facing(self):
        poly = polygon_from_points(trapezoid(200, 1200, 500, 500), IMAGE)
        orientation, ratio = infer_orientation(poly)
        assert orientation == "facing"
        assert ratio == pytest.approx(1.0, abs=0.02)

    def test_a_strongly_foreshortened_wall_reads_as_receding(self):
        # Near edge twice the height of the far edge.
        poly = polygon_from_points(trapezoid(200, 1200, 600, 300), IMAGE)
        orientation, ratio = infer_orientation(poly)
        assert orientation == "receding"
        assert ratio == pytest.approx(2.0, rel=0.05)

    def test_a_slight_angle_is_still_measurable(self):
        poly = polygon_from_points(trapezoid(200, 1200, 520, 500), IMAGE)
        assert infer_orientation(poly)[0] == "facing"

    def test_geometry_demotes_a_wall_wrongly_claimed_facing(self):
        """The dangerous direction: a foreshortened wall passed off as square-on
        reads short, and a short room asks RA 9514 for fewer exits."""
        walls = wall_polygons({"walls": [
            {"label": "back", "orientation": "facing", "mask": None, "box_2d": None,
             "polygon": trapezoid(200, 1200, 600, 250), "confidence": "high"},
        ]}, IMAGE)
        assert walls[0]["orientation"] == "receding"
        assert walls[0]["claimed_orientation"] == "facing"

    def test_geometry_never_promotes_a_wall_claimed_receding(self):
        # The claimant may have seen a reason the outline cannot show.
        walls = wall_polygons({"walls": [
            {"label": "back", "orientation": "receding", "mask": None, "box_2d": None,
             "polygon": trapezoid(200, 1200, 500, 500), "confidence": "high"},
        ]}, IMAGE)
        assert walls[0]["orientation"] == "receding"

    def test_a_gable_end_wall_is_facing_despite_its_apex(self):
        """Regression, from a real Gemini segmentation of a function hall.

        The end wall of a pitched-roof hall is a pentagon rising to the roof
        apex. Bucketing its vertices into left and right halves drops the apex
        into one bucket only, which reads as violent foreshortening on a wall
        that is dead square-on — and the wall then gets discarded, leaving the
        room's width unmeasurable. The height has to be read at each end.
        """
        w, h = IMAGE
        gable = [[y / h * 1000, x / w * 1000] for x, y in
                 ((290, 700), (640, 600), (960, 700), (960, 1030), (290, 1030))]
        poly = polygon_from_points(gable, IMAGE)
        orientation, ratio = infer_orientation(poly)
        assert orientation == "facing", f"gable read as {orientation} (ratio {ratio})"
        assert ratio == pytest.approx(1.0, abs=0.1)

    def test_a_wall_with_a_slanted_end_edge_is_still_judged(self):
        # Sampled just inside each end, so a non-vertical end edge does not
        # collapse the reading to a single clipped vertex.
        w, h = IMAGE
        slanted = [[y / h * 1000, x / w * 1000] for x, y in
                   ((200, 320), (1200, 300), (1200, 800), (210, 820))]
        assert infer_orientation(polygon_from_points(slanted, IMAGE))[0] == "facing"

    def test_a_degenerate_outline_yields_no_judgement(self):
        assert infer_orientation(None) == (None, None)


class TestClippedWalls:
    """A wall running out of the side of the frame was never fully seen, so
    its span is a lower bound on a run that continues out of shot."""

    def test_a_wall_touching_both_frame_edges_is_not_measurable(self):
        walls = wall_polygons({"walls": [wall("back", x0=0, x1=IMAGE[0])]}, IMAGE)
        assert walls[0]["clipped"] == ["left", "right"]
        # Full-frame outlines have equal end heights, so the edge ratio alone
        # would wave this through as perfectly square-on.
        assert walls[0]["edge_ratio"] == pytest.approx(1.0, abs=0.05)
        assert walls[0]["orientation"] == "receding"

    def test_one_clipped_end_is_enough_to_demote(self):
        walls = wall_polygons({"walls": [wall("back", x0=0, x1=900)]}, IMAGE)
        assert walls[0]["clipped"] == ["left"]
        assert walls[0]["orientation"] == "receding"

    def test_a_wall_inside_the_frame_is_untouched(self):
        walls = wall_polygons({"walls": [wall("back", x0=200, x1=1200)]}, IMAGE)
        assert walls[0]["clipped"] == []
        assert walls[0]["orientation"] == "facing"

    def test_the_advice_is_step_back_not_square_up(self):
        per_corner = four_corners()
        for corner in ("Front-Right", "Back-Left"):
            target = CORNER_TARGETS[corner]
            per_corner[corner] = wall_polygons(
                {"walls": [wall(target, x0=0, x1=IMAGE[0])]}, IMAGE)
        room = estimate_room(per_corner, SCALE)
        assert not room["ok"] and room["missing"] == ["depth"]
        assert any("runs out of the side of the frame" in w for w in room["warnings"])
        assert not any("square-on" in w for w in room["warnings"])


class TestWallMeasurements:
    def test_metres_are_pixels_times_the_scale(self):
        walls = wall_polygons({"walls": [wall("back")]}, IMAGE)
        [m] = wall_measurements({"Front-Left": walls}, SCALE)
        assert m["metres"] == pytest.approx(5.0, abs=0.05)   # 1000 px at 0.005 m/px
        assert m["dimension"] == "width"

    def test_left_and_right_walls_measure_the_depth(self):
        walls = wall_polygons({"walls": [wall("left")]}, IMAGE)
        [m] = wall_measurements({"Front-Right": walls}, SCALE)
        assert m["dimension"] == "depth"

    def test_the_targeted_wall_is_flagged_as_such(self):
        # Front-Right is shot facing the left wall.
        walls = wall_polygons({"walls": [wall("left"), wall("back")]}, IMAGE)
        got = {m["label"]: m["is_target"] for m in wall_measurements({"Front-Right": walls}, SCALE)}
        assert got == {"left": True, "back": False}

    def test_no_scale_means_no_measurement_rather_than_a_bare_pixel_count(self):
        walls = wall_polygons({"walls": [wall("back")]}, IMAGE)
        assert wall_measurements({"Front-Left": walls}, None) == []

    def test_a_photo_at_another_resolution_measures_the_same_wall_the_same(self):
        """The reference is tapped on one photo and applied to four. A pixel is
        a fixed length only within one image, so the scale is rescaled by the
        width ratio — otherwise a half-resolution shot halves the room."""
        half = (IMAGE[0] // 2, IMAGE[1] // 2)
        full_walls = wall_polygons({"walls": [wall("back", x0=200, x1=1200)]}, IMAGE)
        # Same scene at half resolution: every pixel coordinate halves.
        half_walls = wall_polygons(
            {"walls": [wall("back", x0=100, x1=600, y0=150, y1=400, size=half)]}, half)

        scale = calibration_scale(2.03, 406.0, ref_image_width=IMAGE[0])
        [full] = wall_measurements({"Front-Left": full_walls}, scale)
        [halved] = wall_measurements({"Back-Right": half_walls}, scale)
        assert halved["metres"] == pytest.approx(full["metres"], rel=0.02)

    def test_without_a_recorded_reference_width_the_raw_ratio_is_used(self):
        # Captures calibrated before the width was recorded still measure.
        walls = wall_polygons({"walls": [wall("back")]}, IMAGE)
        [m] = wall_measurements({"Front-Left": walls}, calibration_scale(2.03, 406.0))
        assert m["metres"] == pytest.approx(5.0, abs=0.05)


def four_corners(width_px=800, depth_px=1200, orientation="facing"):
    """A capture where every corner framed its target wall as instructed.

    Spans sit well inside the 1600 px frame, because a wall that reaches the
    edge of the photograph has not been fully seen — see TestClippedWalls.
    At 0.005 m/px that is a 4 m x 6 m room.
    """
    per_corner = {}
    for corner, target in CORNER_TARGETS.items():
        px = width_px if target in ("front", "back") else depth_px
        per_corner[corner] = wall_polygons(
            {"walls": [wall(target, orientation=orientation, x0=200, x1=200 + px)]}, IMAGE)
    return per_corner


class TestEstimateRoom:
    def test_four_agreeing_walls_give_a_room_with_high_confidence(self):
        room = estimate_room(four_corners(), SCALE)
        assert room["ok"]
        assert room["width_m"] == pytest.approx(4.0, abs=0.05)
        assert room["depth_m"] == pytest.approx(6.0, abs=0.05)
        assert room["confidence"] == "high"
        assert room["dimensions"]["width"]["samples"] == 2

    def test_disagreeing_readings_lower_the_confidence_and_say_so(self):
        per_corner = four_corners()
        # Reshoot the back wall 40% shorter than the front wall.
        per_corner["Front-Left"] = wall_polygons(
            {"walls": [wall("back", x0=200, x1=700)]}, IMAGE)
        room = estimate_room(per_corner, SCALE)
        assert room["ok"]
        assert room["confidence"] == "low"
        assert any("disagree" in w for w in room["warnings"])

    def test_an_oblique_wall_never_sets_a_dimension(self):
        """A receding wall reads short, and a short room asks RA 9514 for
        fewer exits than the real one needs."""
        room = estimate_room(four_corners(orientation="receding"), SCALE)
        assert not room["ok"]
        assert sorted(room["missing"]) == ["depth", "width"]
        assert room["width_m"] is None and room["depth_m"] is None
        assert all(m["orientation"] == "receding" for m in room["lower_bounds"])

    def test_an_oblique_reading_is_reported_as_a_floor_not_a_figure(self):
        per_corner = four_corners()
        per_corner["Front-Right"] = wall_polygons(
            {"walls": [wall("left", orientation="receding", x0=200, x1=1400)]}, IMAGE)
        per_corner["Back-Left"] = wall_polygons(
            {"walls": [wall("right", orientation="receding", x0=200, x1=1400)]}, IMAGE)
        room = estimate_room(per_corner, SCALE)
        assert not room["ok"] and room["missing"] == ["depth"]
        assert any("at least 6.0 m" in w and "foreshortened" in w for w in room["warnings"])

    def test_one_sample_is_used_but_flagged_as_uncrosschecked(self):
        per_corner = four_corners()
        per_corner["Back-Right"] = []          # lose the second width reading
        room = estimate_room(per_corner, SCALE)
        assert room["ok"]
        assert room["dimensions"]["width"]["samples"] == 1
        assert room["confidence"] == "medium"
        assert any("single wall" in w for w in room["warnings"])

    def test_an_absurd_calibration_is_caught_rather_than_applied(self):
        # 2.03 m read across 4 px -> a 1000 px wall becomes 507 m.
        room = estimate_room(four_corners(), calibration_scale(2.03, 4.0))
        assert not room["ok"]
        assert any("calibration reference" in w for w in room["warnings"])

    def test_segmentation_warnings_reach_the_planner(self):
        room = estimate_room(four_corners(), SCALE, {
            "Front-Left": {"warnings": ["Strong glare on the back wall."],
                           "obstructions": ["A stacked chair trolley"],
                           "rectangular": True},
        })
        assert any("glare" in w for w in room["warnings"])
        assert any("chair trolley" in w for w in room["warnings"])

    def test_a_non_rectangular_room_is_passed_through(self):
        room = estimate_room(four_corners(), SCALE,
                             {"Front-Left": {"rectangular": False}})
        assert room["rectangular"] is False

    def test_a_fully_traced_capture_measures_with_no_model_involved(self):
        """The no-AI path: planner-drawn outlines, same arithmetic, same result."""
        per_corner = {}
        for corner, target in CORNER_TARGETS.items():
            px = 800 if target in ("front", "back") else 1200
            per_corner[corner] = wall_polygons({"walls": [
                dict(wall(target, x0=200, x1=200 + px), traced=True)]}, IMAGE)
        room = estimate_room(per_corner, SCALE)
        assert room["ok"]
        assert room["width_m"] == pytest.approx(4.0, abs=0.05)
        assert room["depth_m"] == pytest.approx(6.0, abs=0.05)
        assert {m["source"] for m in room["measurements"]} == {"planner"}
        assert room["method"].startswith("Wall planes outlined by the planner")

    def test_a_mixed_capture_says_so_rather_than_crediting_the_model(self):
        per_corner = four_corners()
        per_corner["Front-Left"] = wall_polygons(
            {"walls": [dict(wall("back", x0=200, x1=1000), traced=True)]}, IMAGE)
        room = estimate_room(per_corner, SCALE)
        assert "partly by the planner" in room["method"]

    def test_an_estimated_scale_cannot_produce_a_high_confidence_room(self):
        """Four walls agreeing perfectly says the readings are consistent, not
        that they are right — an estimate that is 20% off makes every one of
        them 20% off, in perfect agreement."""
        estimated = calibration_scale(2.03, 406.0, ref_image_width=IMAGE[0],
                                      estimated=True)
        room = estimate_room(four_corners(), estimated)
        assert room["ok"]
        assert estimate_room(four_corners(), SCALE)["confidence"] == "high"
        assert room["confidence"] == "medium"
        assert "estimated reference" in room["warnings"][0]

    def test_the_cap_applies_even_when_a_dimension_is_missing(self):
        """A partial result still reports a figure, and that figure rests on
        the estimate exactly as much as a complete one would."""
        estimated = calibration_scale(2.03, 406.0, ref_image_width=IMAGE[0],
                                      estimated=True)
        per_corner = four_corners()
        for corner in ("Front-Right", "Back-Left"):      # lose the depth walls
            per_corner[corner] = []
        room = estimate_room(per_corner, estimated)
        assert not room["ok"] and room["missing"] == ["depth"]
        assert room["width_m"] is not None
        assert room["confidence"] == "medium"
        assert any("estimated reference" in w for w in room["warnings"])

    def test_a_measured_scale_is_not_caveated(self):
        room = estimate_room(four_corners(), SCALE)
        assert not any("estimated reference" in w for w in room["warnings"])

    def test_no_walls_at_all_is_a_refusal_not_a_zero(self):
        room = estimate_room({c: [] for c in CORNER_TARGETS}, SCALE)
        assert not room["ok"]
        assert room["width_m"] is None
        assert sorted(room["missing"]) == ["depth", "width"]
