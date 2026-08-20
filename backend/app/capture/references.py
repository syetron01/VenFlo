"""Calibration reference objects and detection candidates (Module 3).

The scale reference is the whole basis of the measurement — the feasibility
prototype's Method A (assume a 3 m ceiling) produced a 6.08 m reading for a
wall that was plainly longer, and Method B (measure a known-length object in
the photo) fixed it. This module owns two things:

  * REFERENCES — the objects with standard sizes a planner can calibrate
    against, served to the UI and used as the suggested lengths.
  * reference_candidates — turn Gemini's detections into concrete calibration
    offers: this object, in this photo, spans this many pixels, and its
    standard size is X — confirm or correct X.

Gemini only says WHERE the object is. The pixel span is measured from its
outline by the same polygon arithmetic the walls use (vision.polygon_span),
and the real length is the planner's word, prefilled with the standard. So a
saved calibration is three auditable facts — an object, a span, a confirmed
length — not a model's opinion.
"""

import math

from app.capture.room_types import ROOM_TYPES, plausible, typical_span
from app.capture.vision import (CLIP_TOLERANCE_FRAC, polygon_from_points,
                                polygon_span)

# `axis` is the direction the standard length runs in the photo: a door's
# standard is its HEIGHT (vertical span), a round table's is its DIAMETER
# (horizontal span). Measuring a door across its width against a height
# standard would be a silent 2.4x scale error.
REFERENCES = [
    {"key": "door", "label": "Standard door leaf (height)", "length_m": 2.03,
     "axis": "vertical"},
    {"key": "door_frame", "label": "Door frame (height)", "length_m": 2.10,
     "axis": "vertical"},
    {"key": "ceiling", "label": "Floor to ceiling", "length_m": 3.00,
     "axis": "vertical"},
    {"key": "table", "label": "Round banquet table (diameter)", "length_m": 1.50,
     "axis": "horizontal"},
    {"key": "custom", "label": "Something else — I'll enter the length",
     "length_m": None, "axis": None},
]

BY_KEY = {r["key"]: r for r in REFERENCES}

# A reference spanning under 5% of the frame is too small to calibrate against:
# a ±2 px outline error on a 40 px door is a ±5% error on every wall in the
# venue. Dropped with a warning rather than offered.
MIN_SPAN_FRAC = 0.05

_RANK = {"high": 2, "medium": 1, "low": 0}


def reference_candidates(detections, image_sizes):
    """Turn per-photo Gemini detections into ranked calibration candidates.

    `detections` maps corner label -> the dict from gemini.detect_references;
    `image_sizes` maps corner label -> (width, height) in pixels.

    Returns (candidates, warnings). Candidates are ranked best-first: face-on
    before oblique (an oblique reference is foreshortened, so it measures
    short and inflates every dimension calibrated from it), then by the
    model's confidence, then by span — a bigger reference carries a smaller
    relative outline error.
    """
    candidates, warnings = [], []
    for corner, det in (detections or {}).items():
        size = image_sizes.get(corner)
        if not size:
            continue
        width, height = size

        for obj in det.get("objects") or []:
            ref = BY_KEY.get(obj.get("key"))
            if not ref or not ref.get("length_m"):
                continue
            poly = polygon_from_points(obj.get("polygon"), size)
            if poly is None:
                continue
            span = polygon_span(poly)

            axis = ref["axis"]
            pixels = span["height_px"] if axis == "vertical" else span["width_px"]
            frame = height if axis == "vertical" else width
            if pixels < MIN_SPAN_FRAC * frame:
                warnings.append(
                    f"A {ref['label'].lower()} in the {corner} photo is too small in "
                    f"frame to calibrate against — a tiny reference magnifies every "
                    f"outline error across the whole venue.")
                continue

            candidates.append({
                "corner": corner,
                "key": ref["key"],
                "label": ref["label"],
                "suggested_length_m": ref["length_m"],
                "axis": axis,
                "pixels": round(float(pixels), 1),
                "image_width": width,
                "image_height": height,
                "polygon": span["points"],
                "confidence": obj.get("confidence", "medium"),
                "oblique": bool(obj.get("oblique")),
            })

        warnings.extend(f"{corner}: {n}" for n in det.get("notes") or [])

    candidates.sort(key=lambda c: (c["oblique"],
                                   -_RANK.get(c["confidence"], 0),
                                   -c["pixels"]))
    return candidates, warnings


def estimated_candidates(estimates, image_sizes):
    """Turn estimated scale references into calibration candidates.

    Same shape as `reference_candidates`, so the endpoint, the UI and the
    stored calibration treat both alike — the only difference is that the
    length is a model's judgement rather than a published standard, and every
    candidate says so through `estimated`. Ranked longest first: on an
    estimated reference the placement of the two endpoints is the dominant
    error, and a longer span dilutes it.
    """
    candidates, warnings = [], []
    for corner, result in (estimates or {}).items():
        size = image_sizes.get(corner)
        if not size:
            continue
        width, height = size

        for est in result.get("estimates") or []:
            (y0, x0), (y1, x1) = est["from"], est["to"]
            px0, py0 = x0 / 1000.0 * width, y0 / 1000.0 * height
            px1, py1 = x1 / 1000.0 * width, y1 / 1000.0 * height
            pixels = math.hypot(px1 - px0, py1 - py0)
            if pixels < MIN_SPAN_FRAC * min(width, height):
                warnings.append(
                    f"{corner}: the {est['label']} spans too little of the frame to "
                    f"calibrate against — a short reference magnifies every endpoint "
                    f"error across the whole venue.")
                continue

            candidates.append({
                "corner": corner,
                "key": "custom",
                "label": est["label"],
                "suggested_length_m": est["estimated_length_m"],
                "axis": None,
                "pixels": round(pixels, 1),
                "image_width": width,
                "image_height": height,
                "polygon": [[round(px0, 1), round(py0, 1)], [round(px1, 1), round(py1, 1)]],
                "confidence": est["confidence"],
                "oblique": False,
                "estimated": True,
                "standard": est["standard"],
                "basis": est["basis"],
                "reasoning": est["reasoning"],
            })

        warnings.extend(f"{corner}: {n}" for n in result.get("notes") or [])

    # A code-mandated guardrail beats a longer but softer reference. Length
    # only dilutes endpoint-placement error; it does nothing for a length that
    # is wrong at source, and "an adult is about 1.7 m" is wrong at source by
    # up to 15% before anyone touches the photograph.
    candidates.sort(key=lambda c: (not c["standard"],
                                   -_RANK.get(c["confidence"], 0),
                                   -c["pixels"]))
    return candidates, warnings


def room_type_candidates(classifications, image_sizes):
    """Scale candidates from how large this kind of room usually is.

    The last resort, for a venue with nothing measurable in shot at all. The
    span being scaled is a whole wall and the length assigned to it comes from
    room_types.ROOM_TYPES rather than from anything in the photograph, so this
    is a population average standing in for a measurement — see that module.

    Marked `room_type` so the audit trail records which category was assumed,
    and sorted below every other route by the caller.

    Returns (candidates, bounds, warnings). `bounds` carries every classified
    wall including the ones too clipped to scale against — those still bound
    the room from below, which is what `rank_by_plausibility` needs.
    """
    candidates, bounds, warnings = [], [], []
    for corner, result in (classifications or {}).items():
        size = image_sizes.get(corner)
        cls = (result or {}).get("classification")
        if not size or not cls:
            warnings.extend(f"{corner}: {n}" for n in (result or {}).get("notes") or [])
            continue
        width, height = size

        span = typical_span(cls["room_type"], cls["side"])
        if not span:
            continue
        metres, label, basis = span

        (y0, x0), (y1, x1) = cls["from"], cls["to"]
        px0, py0 = x0 / 1000.0 * width, y0 / 1000.0 * height
        px1, py1 = x1 / 1000.0 * width, y1 / 1000.0 * height
        pixels = math.hypot(px1 - px0, py1 - py0)
        if pixels < MIN_SPAN_FRAC * min(width, height):
            continue

        # Verified here rather than taken on trust: an endpoint sitting on the
        # frame edge means the wall carries on out of shot whatever the model
        # said about it.
        margin = width * CLIP_TOLERANCE_FRAC
        at_edge = any(px <= margin or px >= width - margin for px in (px0, px1))
        complete = cls["full_run_visible"] and not at_edge

        # Either way the wall is recorded, because a clipped one still bounds
        # the room from below and that is enough to catch a scale derived from
        # something in the foreground. Only a complete wall can set a scale.
        bounds.append({"corner": corner, "room_type": cls["room_type"],
                       "side": cls["side"], "pixels": round(pixels, 1),
                       "complete": complete})
        if not complete:
            warnings.append(
                f"{corner}: the {label.lower()}'s {cls['side']} wall runs out of the "
                f"frame, so its typical size cannot be scaled against it here.")
            continue

        candidates.append({
            "corner": corner,
            "key": "custom",
            "label": f"{label} — {cls['side']} wall",
            "suggested_length_m": metres,
            "axis": None,
            "pixels": round(pixels, 1),
            "image_width": width,
            "image_height": height,
            "polygon": [[round(px0, 1), round(py0, 1)], [round(px1, 1), round(py1, 1)]],
            "confidence": cls["confidence"],
            "oblique": False,
            "estimated": True,
            "standard": False,
            "room_type": cls["room_type"],
            "basis": basis,
            "reasoning": cls["reasoning"],
        })

        warnings.extend(f"{corner}: {n}" for n in result.get("notes") or [])

    candidates.sort(key=lambda c: (-_RANK.get(c["confidence"], 0), -c["pixels"]))
    return candidates, bounds, warnings


def _below_minimum(room_type, metres, side):
    """Is this span shorter than the type's smallest plausible run?

    The half of `plausible` that survives a clipped wall: a partial wall can
    prove a room is too small to be what it claims to be, but never that it is
    too large, because the part out of shot could be any length.
    """
    entry = ROOM_TYPES.get(room_type)
    if not entry or metres is None:
        return False
    low = (entry["long_range"] if side == "long" else entry["short_range"])[0]
    return metres < low


def rank_by_plausibility(measured, by_type, bounds=None):
    """Order every scale candidate, using the room's type as a sanity filter.

    A reference can be a perfectly reliable length and still be the wrong
    scale, because a scale only holds at the depth its reference sits at. A
    code-mandated guardrail in the foreground is a trustworthy 1.07 m and a
    terrible basis for measuring a wall thirty metres behind it — the observed
    case being a gymnasium whose guardrail implied a room 9 m across.

    Where the room's type is known, that mismatch is now detectable: apply the
    candidate's scale to the wall the classifier outlined, and ask whether the
    resulting room could be a room of that kind at all. Anything implying an
    impossible venue drops below the typical-size fallback, which cannot suffer
    the same fault because its reference IS a wall, at exactly the depth being
    measured.

    Returns one ranked list, best first.
    """
    # Every classified wall, including ones too clipped to scale against. A
    # clipped wall spans FEWER pixels than the real one, so the room size it
    # implies is a floor: if even that floor is below what the type can be,
    # the scale is wrong beyond argument. If the floor clears the minimum the
    # test is inconclusive and nothing is demoted.
    walls = {b["corner"]: b for b in (bounds or [])}

    for cand in measured:
        wall = walls.get(cand["corner"])
        cand["implausible"] = False
        cand["implies_m"] = None
        if not wall or not cand["pixels"]:
            continue
        metres_per_pixel = cand["suggested_length_m"] / cand["pixels"]
        implied = round(wall["pixels"] * metres_per_pixel, 1)
        cand["implies_m"] = implied
        cand["implies_at_least"] = not wall["complete"]
        # Only ever demote on the lower bound being impossible; never promote
        # on it looking fine, because a clipped wall cannot vouch for an upper
        # limit it never saw.
        cand["implausible"] = plausible(wall["room_type"], implied, wall["side"]) is False \
            if wall["complete"] else _below_minimum(wall["room_type"], implied, wall["side"])

    ok = [c for c in measured if not c["implausible"]]
    bad = [c for c in measured if c["implausible"]]
    return ok + by_type + bad
