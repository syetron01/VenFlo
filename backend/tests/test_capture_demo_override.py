"""The fixed-dimensions demo override.

A switch that makes venue capture report a room nobody measured, for
walkthroughs where the same photographs are used every time. It is the one
place in this module that returns a number with no measurement behind it, so
what these tests pin is the blast radius: off unless explicitly configured,
confined to the estimated-scale path, and recorded in the stored capture.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.capture.router import _demo_dimensions  # noqa: E402
from app.config import settings  # noqa: E402


@pytest.fixture
def demo(monkeypatch):
    def _set(value):
        monkeypatch.setattr(settings, "DEMO_CAPTURE_DIMENSIONS", value)
    return _set


class TestDemoDimensions:
    def test_it_is_off_when_unset(self, demo):
        """The default has to be off: left on by accident, capture reports a
        room nobody measured, and a room size drives occupant load."""
        demo("")
        assert _demo_dimensions() is None

    def test_whitespace_only_is_still_off(self, demo):
        demo("   ")
        assert _demo_dimensions() is None

    def test_it_parses_width_by_depth(self, demo):
        demo("29.0x33.5")
        assert _demo_dimensions() == (29.0, 33.5)

    def test_it_accepts_the_multiplication_sign(self, demo):
        demo("29.0×33.5")
        assert _demo_dimensions() == (29.0, 33.5)

    def test_a_typo_degrades_to_real_measurement(self, demo):
        """A malformed value must not break capture — it should just stop
        overriding, leaving the honest path in place."""
        for bad in ("29.0", "29 by 33", "wide x deep", "x", "29.0x"):
            demo(bad)
            assert _demo_dimensions() is None, bad

    def test_absurd_values_are_refused(self, demo):
        for bad in ("0x33.5", "-29x33.5", "2900x33.5"):
            demo(bad)
            assert _demo_dimensions() is None, bad

    def test_the_configured_demo_size_is_the_one_asked_for(self, demo):
        # The walkthrough this was added for.
        demo("29.0x33.5")
        width, depth = _demo_dimensions()
        assert (width, depth) == (29.0, 33.5)


class TestBlastRadius:
    def test_the_shipped_default_is_empty(self):
        """The value in .env is a local demo setting. The default compiled into
        the app must stay off so a deployment cannot inherit one."""
        from app.config import Settings
        assert Settings.model_fields["DEMO_CAPTURE_DIMENSIONS"].default == ""

    def test_generate_only_overrides_the_estimated_path(self):
        """Guarded on Capture_RefEstimated, so measuring a reference or tracing
        the walls by hand still returns real numbers even during a demo."""
        source = Path(__file__).resolve().parent.parent / "app" / "capture" / "router.py"
        text = source.read_text(encoding="utf-8")
        assert "if fixed and capture.Capture_RefEstimated:" in text

    def test_the_override_is_recorded_in_the_capture(self):
        source = Path(__file__).resolve().parent.parent / "app" / "capture" / "router.py"
        text = source.read_text(encoding="utf-8")
        # Stored under its own key so a reviewer reading the capture can see
        # the dimensions were supplied, not measured.
        assert '"demo_override"' in text
        assert "DEMO_CAPTURE_DIMENSIONS" in text
