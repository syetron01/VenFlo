"""The typical-size fallback: classify the room, look its usual span up.

The weakest scale route in the module — it substitutes a population average
for a measurement of the room actually in front of the planner. These tests
pin the two things that make that acceptable: it never outranks something
measured, and it is always marked as an estimate.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.capture.gemini import _clean_classification  # noqa: E402
from app.capture.measure import estimate_room  # noqa: E402
from app.capture.references import (  # noqa: E402
    rank_by_plausibility,
    room_type_candidates,
)
from app.capture.room_types import (  # noqa: E402
    ROOM_TYPE_KEYS,
    ROOM_TYPES,
    plausible,
    typical_span,
)
from app.capture.vision import calibration_scale  # noqa: E402

IMAGE = (1600, 1200)
SIZES = {c: IMAGE for c in ("Front-Left", "Front-Right", "Back-Right", "Back-Left")}


def classification(room_type="covered_court", side="long", x0=200, x1=1400,
                   y=800, confidence="high", full=True):
    w, h = IMAGE
    return {"room_type": room_type, "side": side, "confidence": confidence,
            "full_run_visible": full,
            "reasoning": "Painted court markings and tiered bleachers.",
            "from": [y / h * 1000, x0 / w * 1000],
            "to": [y / h * 1000, x1 / w * 1000]}


def per_corner(cls, corner="Front-Left", notes=None):
    return {corner: {"corner": corner, "classification": cls, "notes": notes or []}}


class TestCatalogue:
    def test_every_type_declares_both_runs_and_a_basis(self):
        for key, entry in ROOM_TYPES.items():
            assert entry["long_m"] >= entry["short_m"], key
            assert entry["basis"], key

    def test_the_typical_size_sits_inside_its_own_plausible_range(self):
        for key, entry in ROOM_TYPES.items():
            assert plausible(key, entry["long_m"], "long"), key
            assert plausible(key, entry["short_m"], "short"), key

    def test_typical_span_picks_the_requested_side(self):
        long_m, label, _ = typical_span("covered_court", "long")
        short_m, _, _ = typical_span("covered_court", "short")
        assert long_m == 30.0 and short_m == 18.0
        assert "court" in label.lower()

    def test_an_unknown_type_has_no_span(self):
        assert typical_span("submarine", "long") is None
        assert typical_span("covered_court", "sideways") is None

    def test_a_gymnasium_measured_at_four_metres_is_implausible(self):
        """The blunder this table exists to catch: a scale wrong by a factor,
        not by a few percent."""
        assert plausible("gymnasium", 4.5, "long") is False
        assert plausible("gymnasium", 30.0, "long") is True


class TestCleanClassification:
    def test_an_unlisted_room_type_is_dropped_not_coerced(self):
        assert _clean_classification({"room_type": "aircraft_hangar",
                                      "wall": {"side": "long", "from": [0, 0],
                                               "to": [500, 500]}}) is None

    def test_a_null_room_type_is_accepted_as_no_answer(self):
        assert _clean_classification({"room_type": None}) is None

    def test_a_classification_without_a_wall_is_unusable(self):
        assert _clean_classification({"room_type": "gymnasium"}) is None

    def test_a_wall_without_a_side_is_unusable(self):
        assert _clean_classification({"room_type": "gymnasium",
                                      "wall": {"from": [0, 0], "to": [500, 500]}}) is None

    def test_a_good_classification_survives(self):
        got = _clean_classification({
            "room_type": "covered_court", "confidence": "high",
            "wall": {"side": "long", "from": [800, 100], "to": [800, 900]}})
        assert got["room_type"] == "covered_court" and got["side"] == "long"


class TestRoomTypeCandidates:
    def test_the_typical_span_becomes_the_reference_length(self):
        [c], _, _ = room_type_candidates(per_corner(classification()), SIZES)
        assert c["suggested_length_m"] == 30.0        # covered court, long side
        assert c["pixels"] == pytest.approx(1200, abs=2)
        assert c["room_type"] == "covered_court"

    def test_it_is_always_marked_an_estimate_and_never_a_standard(self):
        [c], _, _ = room_type_candidates(per_corner(classification()), SIZES)
        assert c["estimated"] is True
        assert c["standard"] is False

    def test_the_short_side_uses_the_short_span(self):
        [c], _, _ = room_type_candidates(
            per_corner(classification(side="short")), SIZES)
        assert c["suggested_length_m"] == 18.0

    def test_no_classification_yields_no_candidate(self):
        cands, bounds, _ = room_type_candidates(per_corner(None), SIZES)
        assert cands == [] and bounds == []

    def test_a_clipped_wall_sets_no_scale_but_is_still_recorded(self):
        """It cannot carry the typical size — but it still bounds the room from
        below, which is what catches a foreground reference."""
        cands, bounds, warnings = room_type_candidates(
            per_corner(classification(full=False)), SIZES)
        assert cands == []
        assert bounds and bounds[0]["complete"] is False
        assert any("runs out of the frame" in w for w in warnings)

    def test_an_endpoint_on_the_frame_edge_overrules_a_claim_of_completeness(self):
        # Model says the wall is whole; its own endpoints say otherwise.
        cands, bounds, _ = room_type_candidates(
            per_corner(classification(x0=0, x1=1600, full=True)), SIZES)
        assert cands == []
        assert bounds[0]["complete"] is False

    def test_it_produces_a_believable_scale_for_a_court(self):
        [c], _, _ = room_type_candidates(per_corner(classification()), SIZES)
        scale = calibration_scale(c["suggested_length_m"], c["pixels"],
                                  c["image_width"], estimated=True)
        # 30 m across 1200 px -> the 1600 px frame spans about 40 m.
        assert c["image_width"] * scale["metres_per_pixel"] == pytest.approx(40, abs=1)
        assert scale["estimated"] is True

    def test_a_room_sized_this_way_cannot_be_high_confidence(self):
        """Whatever the walls agree on, the length underneath them came from a
        table rather than from this room."""
        [c], _, _ = room_type_candidates(per_corner(classification()), SIZES)
        scale = calibration_scale(c["suggested_length_m"], c["pixels"],
                                  c["image_width"], estimated=True)
        from tests.test_capture_measure import four_corners
        room = estimate_room(four_corners(), scale)
        assert room["confidence"] != "high"
        assert any("estimated reference" in w for w in room["warnings"])


class TestPlausibilityRanking:
    """A reference can be a reliable length and still be the wrong scale,
    because a scale only holds at the depth its reference sits at."""

    def measured(self, label, length, pixels, standard=True, corner="Front-Left"):
        return {"corner": corner, "label": label, "suggested_length_m": length,
                "pixels": pixels, "confidence": "high", "standard": standard,
                "estimated": True}

    def test_a_foreground_reference_implying_an_impossible_room_is_demoted(self):
        """The observed gymnasium case: a trustworthy 1.07 m guardrail in the
        foreground implied a room 9 m across."""
        by_type, bounds, _ = room_type_candidates(
            per_corner(classification(room_type="gymnasium", x0=200, x1=1400)), SIZES)
        # 1.07 m over 235 px -> the 1200 px wall reads about 5.5 m.
        guardrail = self.measured("guardrail height", 1.07, 235.0)
        ranked = rank_by_plausibility([guardrail], by_type, bounds)
        assert ranked[0]["room_type"] == "gymnasium"
        assert ranked[-1]["label"] == "guardrail height"
        assert ranked[-1]["implausible"] is True

    def test_a_reference_implying_a_believable_room_keeps_its_lead(self):
        by_type, bounds, _ = room_type_candidates(
            per_corner(classification(room_type="gymnasium", x0=200, x1=1400)), SIZES)
        # 4.9 m over 200 px -> the 1200 px wall reads about 29 m. Believable.
        lane = self.measured("free-throw lane", 4.9, 200.0)
        ranked = rank_by_plausibility([lane], by_type, bounds)
        assert ranked[0]["label"] == "free-throw lane"
        assert ranked[0]["implausible"] is False
        assert ranked[0]["implies_m"] == pytest.approx(29.4, abs=1)

    def test_a_clipped_wall_still_convicts_a_hopeless_scale(self):
        """The gym's real case: no wall fits in frame, so the fallback cannot
        set a scale — but a partial wall reading 5 m still proves the room is
        not a gymnasium at that scale."""
        by_type, bounds, _ = room_type_candidates(
            per_corner(classification(room_type="gymnasium", x0=200, x1=1400,
                                      full=False)), SIZES)
        assert by_type == []
        guardrail = self.measured("guardrail height", 1.07, 235.0)
        ranked = rank_by_plausibility([guardrail], by_type, bounds)
        assert ranked[0]["implausible"] is True
        assert ranked[0]["implies_at_least"] is True

    def test_a_clipped_wall_never_convicts_a_scale_for_being_too_large(self):
        """The part out of shot could be any length, so a lower bound can only
        ever prove a room too small — never too big."""
        by_type, bounds, _ = room_type_candidates(
            per_corner(classification(room_type="classroom", x0=200, x1=1400,
                                      full=False)), SIZES)
        # 4.9 m over 100 px -> the 1200 px partial wall reads about 59 m, far
        # past a classroom's maximum. Still not demoted: unseen wall, no proof.
        huge = self.measured("something", 4.9, 100.0)
        ranked = rank_by_plausibility([huge], by_type, bounds)
        assert ranked[0]["implausible"] is False

    def test_without_a_classification_nothing_is_demoted(self):
        guardrail = self.measured("guardrail height", 1.07, 235.0)
        ranked = rank_by_plausibility([guardrail], [], [])
        assert ranked == [guardrail]
        assert guardrail["implausible"] is False


class TestPromptVocabulary:
    def test_the_prompt_offers_exactly_the_keys_the_table_defines(self):
        """A key Gemini can answer with but the table cannot price would be
        silently dropped, losing the classification for no visible reason."""
        assert set(ROOM_TYPE_KEYS) == set(ROOM_TYPES)
        for key in ROOM_TYPE_KEYS:
            assert typical_span(key, "long") is not None
