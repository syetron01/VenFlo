"""Room dimensions from segmented wall polygons (Module 3).

This is the arithmetic half of venue capture, and deliberately the dumbest part
of it: pixel span times metres-per-pixel, aggregated across the four corner
photographs. Nothing here calls a model, nothing here is stochastic, and every
number it returns can be traced back to a polygon and a scale the planner
confirmed.

WHAT THE PROTOTYPE ESTABLISHED
------------------------------
The feasibility test (Test PhotoSnap) measured the same hall two ways. Method A
assumed a 3 m ceiling and scaled from the wall's pixel height; it produced
6.08 m for a wall that was obviously longer. Method B had the planner tap the
top and bottom of a door of known height and scaled from that; it produced
believable numbers. So the scale reference is not a nicety, it is the whole
basis of the measurement, and `metres_per_pixel` is required here.

FACING WALLS ONLY
-----------------
A pixel span converts to metres honestly only where the scale holds, and the
scale holds at one depth. A wall roughly parallel to the image plane has both
ends at about that depth, so its span is measurable. A wall receding from the
camera does not: its far end is smaller in frame than its near end, so its
pixel span always reads SHORT.

Under-reading a room is not a neutral error here. A smaller room means a lower
occupant load, which means RA 9514 demands fewer exits and less aisle width, so
a foreshortened wall silently relaxes the compliance verdict. That is why
receding walls are recorded as lower bounds and never set a dimension: if the
photographs only ever saw a wall obliquely, this module says so and lets the
planner enter that dimension instead of quietly guessing it low.
"""

from statistics import median

# Legacy photo-slot keys mapped to the wall each photo faces. The web capture
# asks for a centered photo of each wall, giving two samples per dimension.
CORNER_TARGETS = {
    "Front-Left": "back",     # look straight up the room
    "Front-Right": "left",    # look straight across it
    "Back-Right": "front",    # look straight back down the room
    "Back-Left": "right",     # look straight across it
}

# The front and back walls run along the room's width; the left and right walls
# run along its depth.
DIMENSION_OF = {"front": "width", "back": "width", "left": "depth", "right": "depth"}

# Same bounds the endpoint enforced before: below 1 m is not a function room,
# above 200 m is outside what a single-room capture is scoped to.
MIN_DIMENSION_M = 1.0
MAX_DIMENSION_M = 200.0

# Spread between the two samples of a dimension, as a fraction of their median.
# Two photographs of the same wall from opposite ends should agree closely; the
# wider they disagree, the less either one is worth.
TIGHT_AGREEMENT = 0.10
LOOSE_AGREEMENT = 0.25


def wall_measurements(per_corner_walls, scale):
    """Convert every segmented wall span into metres.

    `per_corner_walls` maps corner label -> the wall list from
    vision.wall_polygons. Returns one flat record per wall, each carrying
    enough context for the planner to see where the number came from.
    """
    metres_per_pixel = (scale or {}).get("metres_per_pixel")
    if not metres_per_pixel:
        return []
    ref_width = (scale or {}).get("ref_image_width")

    out = []
    for corner, walls in per_corner_walls.items():
        target = CORNER_TARGETS.get(corner)
        for wall in walls:
            span_px = wall["span"]["width_px"]
            # A pixel is a fixed length only within the image the reference was
            # tapped on. Photos shot at another resolution are rescaled by the
            # width ratio; without a recorded reference width, the raw ratio is
            # all there is to go on.
            photo_width = wall.get("image_width")
            factor = (ref_width / photo_width) if (ref_width and photo_width) else 1.0
            rectified_metres = wall.get("rectified_metres")
            out.append({
                "corner": corner,
                "label": wall["label"],
                "dimension": DIMENSION_OF.get(wall["label"]),
                "orientation": wall["orientation"],
                "is_target": wall["label"] == target,
                "clipped": wall.get("clipped") or [],
                "span_px": span_px,
                "metres": rectified_metres if rectified_metres is not None else round(span_px * metres_per_pixel * factor, 2),
                "perspective_corrected": rectified_metres is not None,
                "confirmed": bool(wall.get("confirmed")),
                "source": wall.get("source"),
                "model_confidence": wall.get("model_confidence"),
            })
    return out


def _aggregate(samples):
    """Median of the trusted samples for one dimension, with its spread."""
    values = [s["metres"] for s in samples]
    if not values:
        return None
    value = round(median(values), 2)
    spread = round((max(values) - min(values)) / value, 3) if len(values) > 1 and value else 0.0

    if len(values) >= 2 and spread <= TIGHT_AGREEMENT:
        confidence = "high"
    elif len(values) >= 2 and spread <= LOOSE_AGREEMENT:
        confidence = "medium"
    elif len(values) == 1:
        confidence = "medium"
    else:
        confidence = "low"

    return {"metres": value, "samples": len(values), "spread": spread,
            "confidence": confidence, "from": values}


# Worst-wins: a room is only as trustworthy as its shakier side.
_RANK = {"high": 2, "medium": 1, "low": 0}


def estimate_room(per_corner_walls, scale, segmentation=None, manual_dimensions=None):
    """Derive the room's width and depth from the segmented walls.

    Returns a result dict with `ok`. When ok is False, `missing` names the
    dimensions no facing wall could supply — the caller asks the planner for
    those rather than substituting a foreshortened reading.
    """
    measurements = wall_measurements(per_corner_walls, scale)
    warnings = []

    trusted = [m for m in measurements
               if (m["orientation"] == "facing"
                   or m["perspective_corrected"]
                   or (m.get("source") == "planner" and m.get("confirmed")))
               and m["dimension"]
               and MIN_DIMENSION_M <= m["metres"] <= MAX_DIMENSION_M]

    # Recorded, reported, never used to set a dimension.
    lower_bounds = [m for m in measurements if m["orientation"] != "facing"
                    and not m["perspective_corrected"]
                    and not (m.get("source") == "planner" and m.get("confirmed"))
                    and m["dimension"]]

    out_of_range = [m for m in measurements
                    if (m["orientation"] == "facing"
                        or m["perspective_corrected"]
                        or (m.get("source") == "planner" and m.get("confirmed")))
                    and m["dimension"]
                    and not MIN_DIMENSION_M <= m["metres"] <= MAX_DIMENSION_M]
    for m in out_of_range:
        warnings.append(
            f"The {m['label']} wall measured {m['metres']} m from {m['corner']}, outside "
            f"the {MIN_DIMENSION_M:g}–{MAX_DIMENSION_M:g} m range this feature supports "
            f"— check the calibration reference.")

    chosen = []
    dimensions = {}
    for dim in ("width", "depth"):
        candidates = [m for m in trusted if m["dimension"] == dim]
        samples = [m for m in candidates if m["perspective_corrected"]] or candidates
        chosen.extend(samples)
        dimensions[dim] = _aggregate(samples)

    supplied = {}
    for dim, metres in (manual_dimensions or {}).items():
        if dim in dimensions and dimensions[dim] is None:
            dimensions[dim] = {
                "metres": metres, "samples": 0, "spread": 0,
                "confidence": "medium", "from": [], "source": "manual",
            }
            supplied[dim] = metres

    missing = [dim for dim, agg in dimensions.items() if agg is None]
    for dim in missing:
        obliques = [m for m in lower_bounds if m["dimension"] == dim]
        cut_off = [m for m in obliques if m["clipped"]]
        if cut_off:
            # Different fault, different fix: stepping back or turning wider
            # gets the whole wall in shot, where squaring up would not.
            best = max(m["metres"] for m in cut_off)
            warnings.append(
                f"Every {dim} wall runs out of the side of the frame, so its full run "
                f"was never in shot — at least {best} m, but the wall carries on past "
                f"the edge of the photograph. Step back far enough to get the whole "
                f"wall in, or enter the {dim} yourself.")
        elif obliques:
            best = max(m["metres"] for m in obliques)
            warnings.append(
                f"No photograph shows a {dim} wall square-on, so the {dim} could only be "
                f"read obliquely — at least {best} m, but foreshortened and certainly "
                f"short of the real figure. Reshoot that wall face-on or enter the "
                f"{dim} yourself.")
        else:
            warnings.append(
                f"No wall running along the room's {dim} was segmented in any "
                f"photograph, so the {dim} cannot be measured.")

    for dim, agg in dimensions.items():
        if agg and agg["samples"] == 1:
            warnings.append(
                f"The {dim} rests on a single wall — nothing cross-checks it.")
        elif agg and agg["spread"] > LOOSE_AGREEMENT:
            warnings.append(
                f"The two {dim} readings disagree by {agg['spread'] * 100:.0f}% "
                f"({', '.join(f'{v} m' for v in agg['from'])}) — the room may not be "
                f"rectangular, or a photograph is off-angle.")

    if segmentation:
        for corner, seg in segmentation.items():
            photo = f"{CORNER_TARGETS[corner].capitalize()} wall photo"
            warnings.extend(f"{photo}: {w}" for w in seg.get("warnings") or [])
            for obstruction in seg.get("obstructions") or []:
                warnings.append(f"{photo}: {obstruction} blocked a wall from view.")

    rectangular = all((seg.get("rectangular", True))
                      for seg in (segmentation or {}).values())

    ok = not missing
    confidence = min((agg["confidence"] for agg in dimensions.values() if agg),
                     key=lambda c: _RANK[c], default="low")
    corrected = any(m["perspective_corrected"] for m in trusted)
    if corrected and confidence == "high":
        confidence = "medium"

    confirmed_unideal = [
        m for m in chosen
        if m.get("source") == "planner" and m.get("confirmed")
        and m["orientation"] != "facing" and not m["perspective_corrected"]
    ]
    if confirmed_unideal:
        if any(m.get("clipped") for m in confirmed_unideal):
            confidence = "low" if confidence != "low" else confidence
        elif confidence == "high":
            confidence = "medium"
        for m in confirmed_unideal:
            warnings.append(
                f"The {m['label']} wall outline reaches the photo edge or is angled — "
                f"verify the {m['dimension']} ({m['metres']} m) before applying."
            )

    # An estimated scale multiplies through every dimension equally, so no
    # amount of agreement between the walls can vouch for it: four readings
    # off a reference that is 20% wrong agree beautifully and are all 20%
    # wrong. Cross-corner agreement measures consistency, never correctness,
    # so a room built on a guessed reference cannot be reported as high
    # confidence however tidy its numbers look.
    # Applies whenever anything was measured, not only when every dimension
    # resolved: a partial result still reports a figure, and that figure rests
    # on the estimate just as much as a complete one would.
    if (scale or {}).get("estimated") and any(not m["perspective_corrected"] for m in chosen):
        if confidence == "high":
            confidence = "medium"
        warnings.insert(0, (
            f"The scale came from an estimated reference "
            f"({scale.get('ref_length_m')} m), so dimensions derived from the photos "
            f"carry that estimate's error. Check the room against something "
            f"you can measure before filing this as a compliance record."))

    method = _method(measurements)
    if corrected:
        method += " OpenCV corrected traced walls using references marked on those walls."
    if supplied:
        entered = f"The planner entered the room's {' and '.join(supplied)}."
        method = entered if len(supplied) == len(dimensions) else f"{method} {entered}"

    return {
        "ok": ok,
        "width_m": dimensions["width"]["metres"] if dimensions["width"] else None,
        "depth_m": dimensions["depth"]["metres"] if dimensions["depth"] else None,
        "confidence": confidence,
        "rectangular": rectangular,
        "missing": missing,
        "dimensions": dimensions,
        "measurements": measurements,
        "manual_dimensions": supplied,
        "lower_bounds": lower_bounds,
        "warnings": warnings,
        "method": method,
    }


def _method(measurements):
    """One line on where the outlines came from.

    Provenance, not decoration: a dimension resting on a planner's own tracing
    and one resting on a model's segmentation carry different weight to whoever
    reviews the compliance record, so the distinction is stated rather than
    flattened into "AI-generated".
    """
    sources = {m.get("source") for m in measurements}
    drawn = sources & {"planner", "mask", "polygon"}
    if drawn == {"planner"}:
        origin = "Wall planes outlined by the planner"
    elif "planner" in drawn:
        origin = "Wall planes outlined partly by the planner and partly by segmentation"
    else:
        origin = "Wall planes segmented by Gemini"
    return (f"{origin}, measured by OpenCV, spans converted at the planner's "
            f"calibration scale.")
