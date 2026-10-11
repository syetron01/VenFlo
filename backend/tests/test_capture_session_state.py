"""Capture session integrity: what a replaced photo or a reset invalidates.

Calibration's pixel span belongs to one specific photo. These are the rules
that keep a scale from outliving its image — pure state, no database.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.capture.session_state import (  # noqa: E402
    clear_calibration,
    replace_photo,
    reset_capture,
    set_calibration_ref,
)


def capture(**overrides):
    base = dict(
        Capture_RefLengthM=2.03, Capture_RefPixels=800.0,
        Capture_RefImageWidth=1600, Capture_RefEstimated=False,
        Capture_RefLabel="Door leaf — found in Front-Right",
        Capture_RefCorner="Front-Right", Capture_DefaultHeightUsed=2.03,
        Capture_DerivedWidth=10.0, Capture_DerivedHeight=8.0,
        Capture_GeneratedPolygon="[]", Capture_OverallConfidence="High",
        Capture_Diagnostics={"analysis": {}},
        Capture_ManualWalls={"Front-Right": {"label": "left", "polygon": [[0, 0]]}},
        Capture_Status="Confirmed",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


class TestSetCalibrationRef:
    def test_it_records_the_corner_with_the_span(self):
        c = capture(Capture_RefCorner=None)
        set_calibration_ref(c, length_m=1.5, pixels=300.0, image_width=1600,
                            label="Round table", estimated=False, corner="Back-Left")
        assert c.Capture_RefCorner == "Back-Left"
        assert c.Capture_RefPixels == 300.0
        assert c.Capture_DefaultHeightUsed == 1.5


class TestClearCalibration:
    def test_every_ref_field_goes(self):
        c = capture()
        clear_calibration(c)
        assert (c.Capture_RefLengthM, c.Capture_RefPixels, c.Capture_RefImageWidth,
                c.Capture_RefLabel, c.Capture_RefCorner,
                c.Capture_DefaultHeightUsed) == (None,) * 6
        assert c.Capture_RefEstimated is False


class TestReplacePhoto:
    def test_retaking_the_reference_photo_clears_the_scale(self):
        c = capture()
        assert replace_photo(c, "Front-Right") is True
        assert c.Capture_RefLengthM is None
        assert c.Capture_RefPixels is None
        assert c.Capture_RefCorner is None
        assert c.Capture_DefaultHeightUsed is None

    def test_any_photo_change_drops_the_derived_room(self):
        c = capture()
        replace_photo(c, "Front-Left")
        assert c.Capture_DerivedWidth is None
        assert c.Capture_DerivedHeight is None
        assert c.Capture_OverallConfidence is None
        assert c.Capture_Diagnostics is None

    def test_retaking_another_corner_keeps_the_scale(self):
        c = capture()
        assert replace_photo(c, "Back-Left") is False
        assert c.Capture_RefLengthM == 2.03
        assert c.Capture_RefCorner == "Front-Right"

    def test_the_replaced_corners_trace_goes_but_others_stay(self):
        c = capture(Capture_ManualWalls={
            "Front-Right": {"label": "left", "polygon": [[0, 0]]},
            "Front-Left": {"label": "back", "polygon": [[1, 1]]},
        })
        replace_photo(c, "Front-Right")
        assert "Front-Right" not in c.Capture_ManualWalls
        assert "Front-Left" in c.Capture_ManualWalls

    def test_a_confirmed_capture_returns_to_pending_review(self):
        c = capture()
        replace_photo(c, "Front-Left")
        assert c.Capture_Status == "Pending Review"

    def test_a_legacy_capture_without_a_corner_keeps_its_scale(self):
        c = capture(Capture_RefCorner=None)
        assert replace_photo(c, "Front-Right") is False
        assert c.Capture_RefLengthM == 2.03


class TestResetCapture:
    def test_start_over_clears_the_scale_and_the_room(self):
        c = capture()
        reset_capture(c)
        assert c.Capture_RefLengthM is None
        assert c.Capture_RefCorner is None
        assert c.Capture_DerivedWidth is None
        assert c.Capture_ManualWalls is None
        assert c.Capture_Status == "Pending Review"
