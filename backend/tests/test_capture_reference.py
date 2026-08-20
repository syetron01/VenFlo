"""Auto-detected calibration references: Gemini finds, OpenCV measures.

Gemini's detection output (which object, where) is cleaned in gemini.py and
turned into calibration candidates in references.py. Everything after the
model — the pixel span, the axis it is measured along, the ranking, the
guard rails — is deterministic and tested offline here.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.capture.gemini import (  # noqa: E402
    CaptureFailed,
    _clean_estimate,
    _clean_reference,
    _extract_json,
)
from app.capture.references import (  # noqa: E402
    BY_KEY,
    REFERENCES,
    estimated_candidates,
    reference_candidates,
)
from app.capture.vision import calibration_scale  # noqa: E402

IMAGE = (1600, 1200)          # (width, height) in pixels


def norm_rect(x0, y0, x1, y1, size=IMAGE):
    """Pixel rectangle -> Gemini's [y, x] polygon, normalised to 0-1000."""
    w, h = size
    return [[y / h * 1000, x / w * 1000]
            for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]


def detection(key="door", x0=700, y0=200, x1=1000, y1=1000,
              oblique=False, confidence="high"):
    """A cleaned detection, as _clean_reference emits them."""
    return {"key": key, "polygon": norm_rect(x0, y0, x1, y1), "box_2d": None,
            "oblique": oblique, "confidence": confidence}


def per_corner(objects, corner="Front-Left", notes=None):
    return {corner: {"corner": corner, "objects": objects, "notes": notes or []}}


SIZES = {c: IMAGE for c in ("Front-Left", "Front-Right", "Back-Right", "Back-Left")}


class TestCleanReference:
    def test_gemini_vocabulary_maps_to_reference_keys(self):
        assert _clean_reference({"type": "door_leaf",
                                 "polygon": norm_rect(0, 0, 100, 100)})["key"] == "door"
        assert _clean_reference({"type": "round_table",
                                 "polygon": norm_rect(0, 0, 100, 100)})["key"] == "table"

    def test_unknown_types_are_dropped_not_guessed(self):
        # Windows vary too much in size to calibrate against.
        assert _clean_reference({"type": "window",
                                 "polygon": norm_rect(0, 0, 100, 100)}) is None

    def test_an_outline_is_required(self):
        assert _clean_reference({"type": "door_leaf", "polygon": [[1, 2]]}) is None
        assert _clean_reference({"type": "door_leaf"}) is None

    def test_oblique_defaults_to_false(self):
        cleaned = _clean_reference({"type": "door_leaf",
                                    "polygon": norm_rect(0, 0, 100, 100)})
        assert cleaned["oblique"] is False


class TestReferenceCandidates:
    def test_a_door_is_measured_by_its_vertical_span(self):
        # Door drawn 800 px tall, 300 px wide: the standard is its HEIGHT.
        cands, _ = reference_candidates(per_corner([detection()]), SIZES)
        [c] = cands
        assert c["axis"] == "vertical"
        assert c["pixels"] == pytest.approx(800, abs=2)
        assert c["suggested_length_m"] == 2.03
        assert c["image_width"] == 1600 and c["image_height"] == 1200

    def test_a_table_is_measured_by_its_horizontal_span(self):
        cands, _ = reference_candidates(
            per_corner([detection(key="table", x0=200, y0=800, x1=950, y1=1000)]), SIZES)
        [c] = cands
        assert c["axis"] == "horizontal"
        assert c["pixels"] == pytest.approx(750, abs=2)
        assert c["suggested_length_m"] == 1.50

    def test_a_tiny_reference_is_refused_with_a_reason(self):
        # 40 px tall against a 1200 px frame: a ±2 px outline error would be a
        # ±5% error on every wall in the venue.
        cands, warnings = reference_candidates(
            per_corner([detection(y0=500, y1=540)]), SIZES)
        assert cands == []
        assert any("too small" in w for w in warnings)

    def test_face_on_beats_oblique_regardless_of_size(self):
        cands, _ = reference_candidates(per_corner([
            detection(oblique=True, y0=100, y1=1100),        # bigger but angled
            detection(oblique=False, y0=300, y1=900),        # smaller, face-on
        ]), SIZES)
        assert cands[0]["oblique"] is False

    def test_higher_model_confidence_ranks_first_among_face_on(self):
        cands, _ = reference_candidates(per_corner([
            detection(confidence="low", y0=100, y1=1100),
            detection(confidence="high", y0=300, y1=900),
        ]), SIZES)
        assert cands[0]["confidence"] == "high"

    def test_gemini_notes_reach_the_planner_with_their_corner(self):
        _, warnings = reference_candidates(
            per_corner([], notes=["The only door is behind a banner."]), SIZES)
        assert any("Front-Left" in w and "banner" in w for w in warnings)

    def test_a_candidate_feeds_the_same_scale_the_manual_tap_would(self):
        # End to end: detected span + confirmed standard = the calibration.
        [c], _ = reference_candidates(per_corner([detection()]), SIZES)
        scale = calibration_scale(c["suggested_length_m"], c["pixels"], c["image_width"])
        assert scale["metres_per_pixel"] == pytest.approx(2.03 / 800, rel=0.01)
        assert scale["ref_image_width"] == 1600

    def test_no_detections_yield_no_candidates(self):
        cands, warnings = reference_candidates(per_corner([]), SIZES)
        assert cands == [] and warnings == []


def estimate(label="free-throw lane width", length=4.9, y0=600, x0=400, y1=600, x1=900,
             confidence="high", basis="FIBA free-throw lane is 4.9 m wide",
             standard=True):
    """A cleaned estimate, as _clean_estimate emits them ([y, x] 0-1000)."""
    w, h = IMAGE
    return {"label": label, "estimated_length_m": length, "basis": basis,
            "reasoning": "Measured across the painted lane.", "standard": standard,
            "from": [y0 / h * 1000, x0 / w * 1000],
            "to": [y1 / h * 1000, x1 / w * 1000],
            "confidence": confidence}


def per_corner_est(estimates, corner="Front-Left", notes=None):
    return {corner: {"corner": corner, "estimates": estimates, "notes": notes or []}}


class TestJsonExtraction:
    def test_a_code_fence_is_stripped(self):
        assert _extract_json('```json\n{"a": 1}\n```') == {"a": 1}

    def test_a_trailing_comma_is_repaired_not_rejected(self):
        """Seen from the live model. Failing a whole capture over a stray
        character in otherwise complete data is the worse outcome."""
        assert _extract_json('{"objects": [{"type": "door_leaf"},], }') == {
            "objects": [{"type": "door_leaf"}]}

    def test_genuinely_broken_json_still_fails(self):
        with pytest.raises(CaptureFailed):
            _extract_json('{"objects": [oh dear}')

    def test_no_json_at_all_fails(self):
        with pytest.raises(CaptureFailed):
            _extract_json("I could not analyse this photograph.")


class TestCleanEstimate:
    def test_a_length_without_endpoints_is_unusable(self):
        assert _clean_estimate({"estimated_length_m": 4.9}) is None

    def test_endpoints_without_a_length_are_unusable(self):
        assert _clean_estimate({"from": [0, 0], "to": [500, 500]}) is None

    def test_a_zero_length_span_is_rejected(self):
        assert _clean_estimate({"estimated_length_m": 4.9,
                                "from": [500, 500], "to": [500, 500]}) is None

    def test_an_absurd_length_is_rejected(self):
        assert _clean_estimate({"estimated_length_m": 5000,
                                "from": [0, 0], "to": [500, 500]}) is None

    def test_a_good_estimate_survives_with_its_basis(self):
        got = _clean_estimate({"estimated_length_m": 3.05, "label": "rim height",
                               "basis": "A basketball ring sits 3.05 m up",
                               "from": [200, 500], "to": [800, 500],
                               "confidence": "high"})
        assert got["estimated_length_m"] == 3.05
        assert "3.05" in got["basis"]


class TestEstimatedCandidates:
    def test_the_span_is_the_distance_between_the_two_endpoints(self):
        cands, _ = estimated_candidates(per_corner_est([estimate()]), SIZES)
        [c] = cands
        assert c["pixels"] == pytest.approx(500, abs=2)     # x 400 -> 900
        assert c["suggested_length_m"] == 4.9
        assert c["estimated"] is True

    def test_a_diagonal_reference_is_measured_along_its_own_line(self):
        cands, _ = estimated_candidates(
            per_corner_est([estimate(y0=300, x0=400, y1=600, x1=800)]), SIZES)
        assert cands[0]["pixels"] == pytest.approx(500, abs=2)   # 3-4-5

    def test_a_tiny_reference_is_refused(self):
        cands, warnings = estimated_candidates(
            per_corner_est([estimate(x0=400, x1=430)]), SIZES)
        assert cands == []
        assert any("magnifies" in w for w in warnings)

    def test_longer_references_rank_above_shorter_at_equal_confidence(self):
        cands, _ = estimated_candidates(per_corner_est([
            estimate(label="short", x0=400, x1=700),
            estimate(label="long", x0=200, x1=1400),
        ]), SIZES)
        assert cands[0]["label"] == "long"

    def test_a_code_backed_reference_beats_a_longer_rule_of_thumb(self):
        """Length only dilutes endpoint error. It does nothing for a length
        that is wrong at source, and 'an adult is about 1.7 m' is wrong at
        source by up to 15% before anyone touches the photograph."""
        cands, _ = estimated_candidates(per_corner_est([
            estimate(label="standing adult height", length=1.72, standard=False,
                     x0=200, x1=1400, basis="Average adult male height"),
            estimate(label="guardrail height", length=1.07, standard=True,
                     x0=500, x1=800, basis="IBC 1015 requires 1.07 m"),
        ]), SIZES)
        assert cands[0]["label"] == "guardrail height"
        assert cands[0]["standard"] is True

    def test_it_feeds_the_same_scale_machinery_but_flagged_estimated(self):
        [c], _ = estimated_candidates(per_corner_est([estimate()]), SIZES)
        scale = calibration_scale(c["suggested_length_m"], c["pixels"],
                                  c["image_width"], estimated=True)
        assert scale["metres_per_pixel"] == pytest.approx(4.9 / 500, rel=0.01)
        assert scale["estimated"] is True


class TestReferenceTable:
    def test_every_measurable_reference_declares_its_axis(self):
        for ref in REFERENCES:
            if ref["length_m"] is not None:
                assert ref["axis"] in ("vertical", "horizontal"), ref["key"]

    def test_ceiling_is_offered_manually_but_never_auto_detected(self):
        """Auto-detecting 'the ceiling' and assuming 3 m is exactly the
        prototype's discredited Method A. It stays available for a planner who
        genuinely knows their ceiling height, and nothing else."""
        from app.capture.gemini import REFERENCE_TYPES
        assert "ceiling" in BY_KEY
        assert "ceiling" not in REFERENCE_TYPES.values()
