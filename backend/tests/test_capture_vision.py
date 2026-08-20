"""OpenCV geometry extraction for venue capture.

The vision half runs with no API key and no network, so it is fully testable
offline — which matters, because it is the only part of the capture pipeline
that produces *measurements* rather than interpretation.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.capture.vision import (  # noqa: E402
    analyse_capture,
    assess_quality,
    calibration_scale,
    extract_floor_geometry,
)


def encode(img):
    ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 95])
    assert ok
    return buf.tobytes()


def corner_photo(w=1280, h=960, apex=(640, 620)):
    """Synthetic corner view: two floor-wall lines meeting at a vertex.

    Mimics standing in a corner facing into the room — wall above the lines,
    floor below, with texture so edge detection has something real to find.
    """
    img = np.full((h, w, 3), 150, np.uint8)
    ax, ay = apex
    # Floor below the two boundary lines, walls above them.
    floor = np.array([[0, h], [0, ay + 120], [ax, ay], [w, ay + 120], [w, h]], np.int32)
    cv2.fillPoly(img, [floor], (95, 95, 100))
    cv2.line(img, (0, ay + 120), (ax, ay), (35, 35, 35), 4)
    cv2.line(img, (ax, ay), (w, ay + 120), (35, 35, 35), 4)
    # Light texture so the image is not a flat gradient.
    for i in range(0, w, 90):
        cv2.line(img, (i, ay + 160), (i, h), (110, 110, 115), 1)
    return img


class TestQuality:
    def test_a_sharp_photo_is_usable(self):
        q = assess_quality(encode(corner_photo()))
        assert q["usable"] and q["warnings"] == []
        assert q["width"] == 1280 and q["height"] == 960

    def test_blur_is_advisory_not_blocking(self):
        """A plain function room is low-texture, so blur cannot be a hard gate
        without rejecting sharp photos of the very venues this targets."""
        blurred = cv2.GaussianBlur(corner_photo(), (51, 51), 0)
        q = assess_quality(encode(blurred))
        assert q["usable"], "blur must not block the upload"
        assert any("blur" in a.lower() for a in q["advisories"])

    def test_heavy_blur_loses_the_geometry_which_is_the_real_gate(self):
        # The reliable signal is downstream: the floor-wall boundary either
        # survives the blur or it does not.
        blurred = cv2.GaussianBlur(corner_photo(), (81, 81), 0)
        assert not extract_floor_geometry(encode(blurred)).get("looks_like_a_corner")

    def test_darkness_is_caught(self):
        dark = (corner_photo() * 0.12).astype(np.uint8)
        q = assess_quality(encode(dark))
        assert not q["usable"]
        assert any("dark" in warning.lower() for warning in q["warnings"])

    def test_low_resolution_is_caught(self):
        small = cv2.resize(corner_photo(), (320, 240))
        q = assess_quality(encode(small))
        assert any("resolution" in warning.lower() for warning in q["warnings"])

    def test_a_non_image_is_rejected_not_crashed(self):
        with pytest.raises(ValueError):
            assess_quality(b"this is not an image")


class TestFloorGeometry:
    def test_finds_the_corner_of_two_floor_wall_lines(self):
        g = extract_floor_geometry(encode(corner_photo(apex=(640, 620))))
        assert g["found"] and g["looks_like_a_corner"]
        # The detected vertex should sit near the apex we drew.
        assert abs(g["corner"][0] - 640) < 120
        assert abs(g["corner"][1] - 620) < 120

    def test_reports_a_flat_image_rather_than_inventing_a_corner(self):
        flat = np.full((900, 1200, 3), 140, np.uint8)
        g = extract_floor_geometry(encode(flat))
        assert not g["found"]
        assert g["reason"]

    def test_a_single_wall_is_not_a_corner(self):
        # One horizontal boundary only — the planner is facing a wall, not a
        # corner, so no vertex should be claimed.
        img = np.full((900, 1200, 3), 150, np.uint8)
        cv2.rectangle(img, (0, 560), (1200, 900), (95, 95, 100), -1)
        cv2.line(img, (0, 560), (1200, 560), (30, 30, 30), 4)
        g = extract_floor_geometry(encode(img))
        assert not g.get("looks_like_a_corner")


class TestCalibration:
    def test_scale_is_length_over_pixels(self):
        s = calibration_scale(2.03, 406.0)
        assert s["metres_per_pixel"] == pytest.approx(0.005, abs=1e-4)

    def test_missing_inputs_give_no_scale(self):
        assert calibration_scale(None, 400) is None
        assert calibration_scale(2.03, 0) is None
        assert calibration_scale(2.03, None) is None


class TestAnalyseCapture:
    def test_four_good_corners_are_ready(self):
        photos = {c: encode(corner_photo(apex=(600 + i * 20, 610)))
                  for i, c in enumerate(
                      ("front-left", "front-right", "back-right", "back-left"))}
        out = analyse_capture(photos)
        assert out["ready"]
        assert len(out["usable_photos"]) == 4
        assert len(out["corners_detected"]) == 4

    def test_one_bad_corner_blocks_readiness_and_is_named(self):
        photos = {c: encode(corner_photo()) for c in
                  ("front-left", "front-right", "back-right")}
        photos["back-left"] = encode((corner_photo() * 0.1).astype(np.uint8))
        out = analyse_capture(photos)
        assert not out["ready"]
        assert "back-left" not in out["usable_photos"]

    def test_geometry_is_skipped_for_unusable_photos(self):
        photos = {"front-left": encode((corner_photo() * 0.1).astype(np.uint8))}
        out = analyse_capture(photos)
        assert out["per_corner"]["front-left"]["geometry"]["found"] is False
