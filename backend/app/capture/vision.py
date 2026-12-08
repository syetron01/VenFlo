"""OpenCV geometry extraction for the four-corner venue capture (Module 3).

This is the measurable half of the pipeline. It does not guess room dimensions
— it produces the geometric evidence a dimension estimate has to rest on:

    * photo quality      blur variance, exposure, resolution
    * floor-wall boundary the lines where the floor meets each wall
    * corner vertex      where those two boundaries intersect
    * corner angle       how square the corner is, in image space
    * scale              metres per pixel from the calibration reference

KB `26-chapter3-technology-stack-specifications.md` assigns geometry extraction
to OpenCV and classification/segmentation to Gemini, and that split is real
here: everything in this file is deterministic and testable offline, with no
API key and no network.

WHY THE SCALE IS ONLY A HINT
----------------------------
A single photograph fixes shape, not size. The calibration reference gives
metres-per-pixel *at the depth the reference sits*, so it is accurate for
objects at that distance and increasingly wrong further away. Perspective is
recovered properly only with camera intrinsics or a known planar rectangle on
the floor, neither of which a planner can supply from a phone snap. So the
scale here is published as an estimate with its assumptions attached, and the
final dimension call is made by the estimator with all four corners in hand.
That is also why the KB caps this feature at "simple, single-room, rectangular
or near-rectangular venues" (05-chapter1-scope-and-limitations.md).
"""

import base64
import math

import cv2
import numpy as np

# Blur is ADVISORY, never blocking. Two reasons:
#
#   * Variance-of-Laplacian scores texture, and a function room is deliberately
#     low-texture — plain walls, plain carpet. A global threshold rejects sharp
#     photographs of exactly the venues this feature targets.
#   * Any threshold worth trusting has to be calibrated against real photos
#     from the devices planners actually use. That data does not exist yet, so
#     a hard gate here would be a number invented to look rigorous.
#
# The reliable signal is downstream: extract_floor_geometry either finds the
# floor-wall boundary or it does not, and that is what generation depends on.
# So a low score raises a hint, and failure to find the geometry is the thing
# that actually stops the flow.
BLUR_HINT = 40.0
DARK_FLOOR = 45.0        # mean luma below this loses the floor-wall contrast
BRIGHT_CEIL = 215.0      # blown-out highlights erase the boundary too
MIN_EDGE_PX = 640        # shorter edge; below this the geometry is too coarse

# Working resolution for line detection. Full phone resolution costs time
# without finding better lines, and normalising keeps thresholds meaningful
# across devices.
WORK_WIDTH = 1024


def _to_bgr(image_bytes):
    buf = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Not a decodable image")
    return img


def _resize(img):
    h, w = img.shape[:2]
    if w <= WORK_WIDTH:
        return img, 1.0
    scale = WORK_WIDTH / w
    return cv2.resize(img, (WORK_WIDTH, int(h * scale)), interpolation=cv2.INTER_AREA), scale


def assess_quality(image_bytes):
    """Blur / exposure / resolution report for one corner photo.

    Returned before any geometry is attempted so the planner can reshoot a bad
    corner immediately instead of discovering it after generation fails.
    """
    img = _to_bgr(image_bytes)
    h, w = img.shape[:2]
    small, _ = _resize(img)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)

    gx = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
    sharpness = float(np.percentile(cv2.magnitude(gx, gy), 99))
    blur = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    brightness = float(gray.mean())

    # Blocking: objective, content-independent reasons a photo cannot work.
    blocking = []
    if min(w, h) < MIN_EDGE_PX:
        blocking.append(f"Low resolution ({w}x{h}) — use at least {MIN_EDGE_PX}px on the short edge.")
    if brightness < DARK_FLOOR:
        blocking.append("Too dark — the floor-to-wall line cannot be found. Add light.")
    if brightness > BRIGHT_CEIL:
        blocking.append("Overexposed — avoid shooting into windows or lights.")

    # Advisory: worth telling the planner, not worth refusing the photo over.
    advisories = []
    if sharpness < BLUR_HINT:
        advisories.append("This may be blurred — if the outline comes out wrong, reshoot it.")

    return {
        "width": w, "height": h,
        "edge_sharpness": round(sharpness, 1),
        "blur_variance": round(blur, 1),
        "brightness": round(brightness, 1),
        "usable": not blocking,
        "warnings": blocking,
        "advisories": advisories,
    }


def _line_angle(x1, y1, x2, y2):
    return math.degrees(math.atan2(y2 - y1, x2 - x1))


def _intersect(a, b):
    """Intersection of two lines given as endpoint pairs, or None if parallel."""
    (x1, y1, x2, y2), (x3, y3, x4, y4) = a, b
    den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if abs(den) < 1e-6:
        return None
    px = ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / den
    py = ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / den
    return (px, py)


def extract_floor_geometry(image_bytes):
    """Find the two floor-wall boundary lines and the corner they form.

    The floor meets the walls along lines that are the strongest near-horizontal
    edges in the lower half of the frame; where two of them converge, the image
    contains a room corner.

    This is a photo-usability signal, not the measurement path — dimensions come
    from the segmented wall planes (measure.py). What it establishes is that the
    frame actually contains a room's floor line rather than a wall close-up, a
    window, or a ceiling, which is the common way a corner photo is unusable
    while still being sharp and well exposed.

    Returns a dict with `found`, and when found the two lines, their
    intersection, and the included angle in degrees. Never raises on a photo it
    cannot read — an unusable corner is a result, not an error.
    """
    img = _to_bgr(image_bytes)
    small, scale = _resize(img)
    h, w = small.shape[:2]
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    gray = cv2.bilateralFilter(gray, 7, 50, 50)     # keep edges, drop texture
    edges = cv2.Canny(gray, 50, 150, apertureSize=3)

    # The floor-wall boundary lives in the lower part of the frame. Masking the
    # top removes ceiling lines, which are just as strong and would otherwise
    # win the vote.
    mask = np.zeros_like(edges)
    mask[int(h * 0.35):, :] = 255
    edges = cv2.bitwise_and(edges, mask)

    segments = cv2.HoughLinesP(edges, 1, np.pi / 180, threshold=60,
                               minLineLength=int(w * 0.18), maxLineGap=20)
    if segments is None:
        return {"found": False, "reason": "No straight edges detected in the lower frame."}

    # Keep near-horizontal runs: a floor-wall line recedes toward a vanishing
    # point, so it is shallow in the image even when the wall is not.
    left, right = [], []
    for seg in segments[:, 0]:
        x1, y1, x2, y2 = (float(v) for v in seg)
        ang = _line_angle(x1, y1, x2, y2)
        if abs(ang) > 55:                       # too steep to be a floor line
            continue
        length = math.hypot(x2 - x1, y2 - y1)
        (left if ang <= 0 else right).append((length, (x1, y1, x2, y2)))

    if not left or not right:
        return {"found": False,
                "reason": "Only one floor-wall edge found. Keep the full wall and its "
                          "adjoining edges in frame."}

    a = max(left)[1]
    b = max(right)[1]
    vertex = _intersect(a, b)
    angle = abs(_line_angle(*b) - _line_angle(*a))
    inv = 1.0 / scale if scale else 1.0
    return {
        "found": True,
        "line_a": [round(v * inv, 1) for v in a],
        "line_b": [round(v * inv, 1) for v in b],
        "corner": [round(vertex[0] * inv, 1), round(vertex[1] * inv, 1)] if vertex else None,
        "corner_angle_deg": round(angle, 1),
        # Image-space angle, not the real one — perspective skews it. Useful as
        # a sanity signal (a near-0 or near-180 reading means the two "walls"
        # are really the same line) rather than as a measurement.
        "looks_like_a_corner": bool(vertex and 20.0 < angle < 160.0),
    }


# --------------------------------------------------------------------------
# Gemini segmentation -> measurable wall polygons
#
# Ported from the feasibility prototype (Test PhotoSnap/extract_gemini_
# annotations.py). There, Gemini painted each wall plane with a solid colour
# and OpenCV recovered the polygon by HSV-masking the fill, taking the largest
# contour and simplifying it with approxPolyDP. Over the API the fill arrives
# as a mask or a point list instead of a painted image, but the rest of the
# step is unchanged, including the approxPolyDP tolerance the prototype tuned.
# --------------------------------------------------------------------------

MASK_THRESHOLD = 127          # Gemini masks are probability maps, 0-255
POLY_EPSILON_FRAC = 0.02      # approxPolyDP tightness, as in the prototype
MIN_WALL_AREA_FRAC = 0.004    # a "wall" under 0.4% of the frame is noise


def _denorm_point(point, width, height):
    """Gemini's [y, x] in 0-1000 -> (x, y) in image pixels."""
    y, x = float(point[0]), float(point[1])
    return (x / 1000.0 * width, y / 1000.0 * height)


def _denorm_box(box, width, height):
    """Gemini's [y0, x0, y1, x1] in 0-1000 -> (x0, y0, x1, y1) in pixels."""
    y0, x0, y1, x1 = (float(v) for v in box)
    px0, py0 = x0 / 1000.0 * width, y0 / 1000.0 * height
    px1, py1 = x1 / 1000.0 * width, y1 / 1000.0 * height
    return (min(px0, px1), min(py0, py1), max(px0, px1), max(py0, py1))


def polygon_from_points(points, image_size):
    """Denormalise a Gemini point list into an image-pixel polygon."""
    width, height = image_size
    if not isinstance(points, (list, tuple)) or len(points) < 3:
        return None
    try:
        if any(len(p) != 2 or not all(0 <= float(v) <= 1000 for v in p) for p in points):
            return None
        pts = [_denorm_point(p, width, height) for p in points]
    except (TypeError, ValueError, OverflowError, KeyError):
        return None
    return np.array(pts, dtype=np.float32)


def polygon_from_mask(mask_b64, box, image_size):
    """Decode a Gemini segmentation mask into an image-pixel polygon.

    The mask is a PNG probability map covering only the wall's bounding box, so
    it is thresholded, scaled to that box, and read back as a contour in
    full-image coordinates. Largest-contour-then-approxPolyDP is the prototype's
    step verbatim: it recovers the wall's true corner points, where a bounding
    box would have squared off every perspective edge.
    """
    width, height = image_size
    try:
        raw = base64.b64decode(mask_b64, validate=False)
    except (ValueError, TypeError):
        return None
    mask = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    if mask is None or mask.size == 0:
        return None

    x0, y0, x1, y1 = _denorm_box(box, width, height)
    box_w, box_h = int(round(x1 - x0)), int(round(y1 - y0))
    if box_w < 2 or box_h < 2:
        return None
    mask = cv2.resize(mask, (box_w, box_h), interpolation=cv2.INTER_NEAREST)
    _, binary = cv2.threshold(mask, MASK_THRESHOLD, 255, cv2.THRESH_BINARY)

    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    largest = max(contours, key=cv2.contourArea)
    if cv2.contourArea(largest) < MIN_WALL_AREA_FRAC * width * height:
        return None
    approx = cv2.approxPolyDP(largest, POLY_EPSILON_FRAC * cv2.arcLength(largest, True), True)
    poly = approx.reshape(-1, 2).astype(np.float32)
    if len(poly) < 3:
        return None
    poly[:, 0] += x0                      # box-local -> full-image pixels
    poly[:, 1] += y0
    return poly


def polygon_span(polygon):
    """Pixel extents of a wall polygon.

    `width_px` is the horizontal extent, which is the span the prototype
    converted into metres. For a wall roughly parallel to the image plane it is
    the wall's run along the floor; for a receding wall it is foreshortened,
    which is exactly why measure.py only trusts the facing ones.
    """
    if polygon is None or len(polygon) < 3:
        return None
    xs, ys = polygon[:, 0], polygon[:, 1]
    return {
        "width_px": round(float(xs.max() - xs.min()), 1),
        "height_px": round(float(ys.max() - ys.min()), 1),
        "area_px": round(float(abs(cv2.contourArea(polygon.astype(np.float32)))), 1),
        "points": [[round(float(x), 1), round(float(y), 1)] for x, y in polygon],
    }


# A wall parallel to the image plane has both ends at the same distance from
# the camera, so its left and right edges stand the same height in frame. A
# receding wall's near end towers over its far end. Beyond this ratio the wall
# is foreshortened enough that its horizontal span under-reads the true run.
#
# 1.35 corresponds to roughly a 4:3 depth ratio between the two ends — visibly
# angled, but still short of the point where the error is gross. Erring low is
# the safe direction: a wall wrongly called receding costs a reshoot, while one
# wrongly called facing silently shrinks the room, and a smaller room asks
# RA 9514 for fewer exits than the real one needs.
FACING_EDGE_RATIO = 1.35


# How far in from each end the wall is measured, as a fraction of its span.
# Not zero: a wall's end edge is rarely perfectly vertical, and at the exact
# extreme the sampling line can clip a single vertex and report no height.
EDGE_SAMPLE_INSET = 0.02


def polygon_vertical_bounds(polygon, x):
    """Top and bottom of the polygon at a given x.

    Reading the shape at a column rather than bucketing its vertices is what
    makes this work on the wall faces these venues actually have. A function
    hall's end wall is usually a gable — a pentagon rising to the roof apex —
    and splitting its vertices into left and right halves puts the apex in one
    bucket and not the other, which reads as violent foreshortening on a wall
    that is perfectly square-on.
    """
    ys = []
    n = len(polygon)
    for i in range(n):
        x1, y1 = float(polygon[i][0]), float(polygon[i][1])
        x2, y2 = float(polygon[(i + 1) % n][0]), float(polygon[(i + 1) % n][1])
        if x1 == x2:
            if abs(x1 - x) < 1e-9:
                ys.extend([y1, y2])
            continue
        lo, hi = (x1, x2) if x1 < x2 else (x2, x1)
        if lo - 1e-9 <= x <= hi + 1e-9:
            ys.append(y1 + (x - x1) / (x2 - x1) * (y2 - y1))
    if len(ys) < 2:
        return None
    return min(ys), max(ys)


def edge_heights(polygon):
    """Height of the wall at its left and right ends, in pixels."""
    if polygon is None or len(polygon) < 3:
        return None
    xs = polygon[:, 0]
    x_min, x_max = float(xs.min()), float(xs.max())
    span = x_max - x_min
    if span <= 0:
        return None
    inset = span * EDGE_SAMPLE_INSET
    left_bounds = polygon_vertical_bounds(polygon, x_min + inset)
    right_bounds = polygon_vertical_bounds(polygon, x_max - inset)
    if left_bounds is None or right_bounds is None:
        return None
    left = left_bounds[1] - left_bounds[0]
    right = right_bounds[1] - right_bounds[0]
    if not left or not right:
        return None
    return (left, right)


def infer_orientation(polygon):
    """Judge facing vs receding from the outline's own geometry.

    Independent of whoever drew the outline, which is the point: a model's
    self-reported orientation and a planner's impression are both opinions,
    while the ratio between the two edge heights is a measurement. Returns
    (orientation, ratio), or (None, None) when the polygon cannot support the
    judgement.
    """
    heights = edge_heights(polygon)
    if not heights:
        return (None, None)
    tall, short = max(heights), min(heights)
    if short <= 0:
        return ("receding", None)
    ratio = round(tall / short, 3)
    return ("facing" if ratio <= FACING_EDGE_RATIO else "receding", ratio)


# How close to the frame edge counts as touching it. Generous, because an
# outline traced against the edge of a photo rarely lands on the exact pixel.
CLIP_TOLERANCE_FRAC = 0.012


def _clipped_edges(polygon, width):
    """Which frame edges the outline runs off, as a list of 'left'/'right'."""
    margin = width * CLIP_TOLERANCE_FRAC
    xs = polygon[:, 0]
    edges = []
    if float(xs.min()) <= margin:
        edges.append("left")
    if float(xs.max()) >= width - margin:
        edges.append("right")
    return edges


def order_quad_points(points):
    """Order 4+ [y, x] points (0-1000) into [top-left, top-right, bottom-right, bottom-left]."""
    if not isinstance(points, (list, tuple)) or len(points) < 3:
        return None
    pts = []
    for p in points:
        try:
            y, x = float(p[0]), float(p[1])
        except (TypeError, ValueError, IndexError):
            return None
        pts.append([max(0.0, min(1000.0, y)), max(0.0, min(1000.0, x))])
    arr = np.array(pts, dtype=np.float32)
    if len(arr) != 4:
        # Try simplifying to 4 vertices; fall back to bounding-box corners.
        peri = cv2.arcLength(arr[:, ::-1], True)
        for eps in (0.02, 0.04, 0.06, 0.1):
            approx = cv2.approxPolyDP(arr[:, ::-1], eps * peri, True)
            if len(approx) == 4:
                arr = approx.reshape(4, 2)[:, ::-1]
                break
        if len(arr) != 4:
            ys, xs = arr[:, 0], arr[:, 1]
            y0, y1 = float(ys.min()), float(ys.max())
            x0, x1 = float(xs.min()), float(xs.max())
            return [
                [round(y0, 1), round(x0, 1)],
                [round(y0, 1), round(x1, 1)],
                [round(y1, 1), round(x1, 1)],
                [round(y1, 1), round(x0, 1)],
            ]
    # Order clockwise starting top-left using y+x and y-x.
    s = arr[:, 0] + arr[:, 1]
    d = arr[:, 0] - arr[:, 1]
    tl = arr[int(np.argmin(s))]
    br = arr[int(np.argmax(s))]
    tr = arr[int(np.argmin(d))]
    bl = arr[int(np.argmax(d))]
    return [[round(float(p[0]), 1), round(float(p[1]), 1)] for p in (tl, tr, br, bl)]


def wall_polygons(segmentation, image_size):
    """Turn one photo's Gemini segmentation into measurable wall polygons.

    Prefers the mask, because a thresholded mask traced by OpenCV follows the
    wall's real edge, while the point list is the model's own simplification of
    it. Falls back to the points when there is no usable mask, so a model that
    returns outlines but not masks still produces a measurement.
    """
    width, height = image_size
    out = []
    for wall in segmentation.get("walls") or []:
        polygon, source = None, None
        if wall.get("traced"):
            # Drawn by the planner, not a model. Recorded because for a
            # compliance record, who drew the line is part of its provenance.
            polygon = polygon_from_points(wall.get("polygon"), image_size)
            source = "planner" if polygon is not None else None
        if polygon is None and wall.get("mask") and wall.get("box_2d"):
            polygon = polygon_from_mask(wall["mask"], wall["box_2d"], image_size)
            source = "mask" if polygon is not None else None
        if polygon is None and wall.get("polygon"):
            polygon = polygon_from_points(wall["polygon"], image_size)
            source = "polygon" if polygon is not None else None
        if polygon is None:
            continue

        span = polygon_span(polygon)
        if span is None or span["area_px"] < MIN_WALL_AREA_FRAC * width * height:
            continue

        # The outline's own geometry gets the last word on orientation. Whoever
        # drew it — a model reporting "facing", a planner who thought they were
        # square-on — is offering an opinion; the edge-height ratio is evidence.
        # Only ever used to demote, never to promote: something claimed oblique
        # stays oblique, because the claimant may have seen a reason the
        # outline does not show.
        claimed = wall["orientation"]
        geometric, ratio = infer_orientation(polygon)
        orientation = "receding" if (claimed == "receding" or geometric == "receding") \
            else (geometric or claimed)

        # A wall running out of the frame is not a measured wall. Its visible
        # span stops at the frame edge, so the number is a lower bound on a run
        # that continues out of shot — and a lower bound used as a dimension
        # shrinks the room, which asks RA 9514 for fewer exits than it needs.
        # Squares off the edge-ratio blind spot too: an outline stretched to
        # both frame edges has equal end heights and would otherwise sail
        # through as a perfectly square-on wall.
        clipped = _clipped_edges(polygon, width)
        if clipped:
            orientation = "receding"

        out.append({
            "label": wall["label"],
            "orientation": orientation,
            "claimed_orientation": claimed,
            "edge_ratio": ratio,
            "clipped": clipped,
            "model_confidence": wall.get("confidence", "medium"),
            "source": source,
            "confirmed": bool(wall.get("confirmed")) if source == "planner" else False,
            "span": span,
            "rectified_metres": wall.get("rectified_metres") if source == "planner" else None,
            # Carried so the calibration can be rescaled to this photo's own
            # resolution rather than assuming every shot matches the one the
            # reference was tapped on.
            "image_width": width,
        })
    return out


def image_size(image_bytes):
    """(width, height) of an encoded image, in pixels."""
    img = _to_bgr(image_bytes)
    h, w = img.shape[:2]
    return (w, h)


# Longest edge sent to the segmentation model. A modern phone shoots 3-4k wide
# and uploading four of those is what pushes a generate past its timeout, while
# buying nothing: the model returns coordinates normalised to 0-1000, so the
# outline's precision is set by the model, not by how many pixels it was fed.
# Measurement still happens against the full-resolution original — only the
# copy sent over the wire is reduced.
UPLOAD_MAX_EDGE = 1280
UPLOAD_QUALITY = 85


def downscale_for_upload(image_bytes, max_edge=UPLOAD_MAX_EDGE):
    """A smaller JPEG of the same photo, for sending to the vision model.

    Returns (mime, bytes). Falls back to the original bytes if the image
    cannot be decoded or is already small enough.
    """
    try:
        img = _to_bgr(image_bytes)
    except ValueError:
        return (None, image_bytes)
    h, w = img.shape[:2]
    longest = max(w, h)
    if longest <= max_edge:
        return (None, image_bytes)
    scale = max_edge / longest
    small = cv2.resize(img, (round(w * scale), round(h * scale)),
                       interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", small, [int(cv2.IMWRITE_JPEG_QUALITY), UPLOAD_QUALITY])
    if not ok:
        return (None, image_bytes)
    return ("image/jpeg", buf.tobytes())


def calibration_scale(ref_length_m, ref_pixels, ref_image_width=None, estimated=False):
    """Metres per pixel at the reference object's depth.

    The first two inputs come from the planner: the length they entered or
    accepted, and the pixel span they tapped across. The third is the width of
    the photo they tapped on, because a pixel is only a fixed length within one
    image — the same wall spans twice as many pixels in a 4000px shot as in a
    2000px one. measure.py rescales per photo against it; when it is absent
    (captures calibrated before it was recorded) the raw ratio is used as-is.
    """
    if not ref_length_m or not ref_pixels or ref_pixels <= 0:
        return None
    return {
        "metres_per_pixel": round(float(ref_length_m) / float(ref_pixels), 6),
        "ref_length_m": float(ref_length_m),
        "ref_pixels": float(ref_pixels),
        "ref_image_width": int(ref_image_width) if ref_image_width else None,
        # Whether ref_length_m was a confirmed standard or the model's guess.
        # measure.py caps the room's confidence when it was a guess.
        "estimated": bool(estimated),
        "valid_at": "the depth of the reference object; accuracy falls off with distance",
    }


def analyse_capture(photos):
    """Run quality + geometry over every corner photo.

    `photos` maps corner label -> image bytes. Returns per-corner diagnostics
    and a rollup the estimator and the UI both read.
    """
    out = {}
    for corner, data in photos.items():
        try:
            quality = assess_quality(data)
            geometry = extract_floor_geometry(data) if quality["usable"] else {
                "found": False, "reason": "Skipped — photo quality too low."}
        except ValueError as exc:
            quality = {"usable": False, "warnings": [str(exc)]}
            geometry = {"found": False, "reason": str(exc)}
        out[corner] = {"quality": quality, "geometry": geometry}

    usable = [c for c, r in out.items() if r["quality"].get("usable")]
    with_corner = [c for c, r in out.items() if r["geometry"].get("looks_like_a_corner")]
    return {
        "per_corner": out,
        "usable_photos": sorted(usable),
        "corners_detected": sorted(with_corner),
        "ready": len(out) == 4 and len(with_corner) == 4,
    }
