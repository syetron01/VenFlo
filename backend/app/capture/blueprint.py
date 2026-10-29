"""Blueprint image transforms and reviewed scale. Pure, deterministic, no I/O."""
import copy
import io
import math

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
from shapely.geometry import Polygon

from app.venue_types import validate_venue_type
from app.venue_geometry import enrich_opening

MAX_PIXELS = 24_000_000
WORK_SIZE = 2000
UNIT_METRES = {"m": 1, "cm": .01, "mm": .001, "ft": .3048, "in": .0254}
REFERENCE_TOLERANCE = .05


def number(value):
    if isinstance(value, bool):
        raise ValueError("Enter a finite number.")
    try:
        result = float(value)
    except (ValueError, TypeError):
        raise ValueError("Enter a finite number.") from None
    if not math.isfinite(result):
        raise ValueError("Enter a finite number.")
    return result


def point(value, width, height):
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        raise ValueError("A point needs X and Y coordinates.")
    x, y = map(number, value)
    if not (0 <= x <= width and 0 <= y <= height):
        raise ValueError("Keep points inside the prepared image.")
    return [x, y]


def decode_image(data, *, resize=True):
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ("JPEG", "PNG", "WEBP"):
                raise ValueError("Upload JPEG, PNG or WebP.")
            w, h = source.size
            if w * h > MAX_PIXELS or w < 100 or h < 100:
                raise ValueError("Use an image at least 100 px per side and at most 24 megapixels.")
            source.load()
            image = ImageOps.exif_transpose(source).convert("RGB")
            if resize:
                image.thumbnail((WORK_SIZE, WORK_SIZE))
            return np.array(image)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise ValueError("This file cannot be decoded as an image. Upload JPEG, PNG or WebP.") from None


def encode_image(image):
    output = io.BytesIO()
    Image.fromarray(image).save(output, "PNG")
    return output.getvalue()


def prepare_image(image, *, crop=None, rotation=0, corners=None, aspect=None):
    """Operate on the current working image; callers retain the original/history.

    Perspective correction requires four ordered sheet corners AND its known
    width/height ratio. Four arbitrary hall corners cannot establish that ratio.
    """
    h, w = image.shape[:2]
    if corners is not None:
        if len(corners) != 4:
            raise ValueError("Select sheet corners clockwise: top left, top right, bottom right, bottom left.")
        pts = np.array([point(p, w, h) for p in corners], dtype=np.float32)
        polygon = Polygon(pts)
        ratio = number(aspect)
        if not polygon.is_valid or polygon.area < 100 or not polygon.equals(polygon.convex_hull):
            raise ValueError("Sheet corners must form a convex quadrilateral in clockwise order.")
        if not .1 <= ratio <= 10:
            raise ValueError("Enter the known sheet width divided by its height (0.1–10).")
        target_w = min(WORK_SIZE, round(math.sqrt(polygon.area * ratio)))
        target_h = round(target_w / ratio)
        if target_h > WORK_SIZE:
            target_h, target_w = WORK_SIZE, round(WORK_SIZE * ratio)
        if min(target_w, target_h) < 100:
            raise ValueError("The selected sheet is too small. Use a clearer image.")
        target = np.float32([[0, 0], [target_w-1, 0], [target_w-1, target_h-1], [0, target_h-1]])
        matrix = cv2.getPerspectiveTransform(pts, target)
        image = cv2.warpPerspective(image, matrix, (target_w, target_h), borderValue=(255, 255, 255))
        transform = {"perspective": matrix.tolist(), "corners": pts.tolist(), "aspect": ratio}
    else:
        transform = {}
    if crop is not None:
        if len(crop) != 4:
            raise ValueError("Crop needs left, top, width and height.")
        x, y, cw, ch = map(number, crop)
        h, w = image.shape[:2]
        if min(cw, ch) < 100 or x < 0 or y < 0 or x+cw > w or y+ch > h:
            raise ValueError("Crop must fit the image and be at least 100 px per side.")
        image = image[round(y):round(y+ch), round(x):round(x+cw)]
        transform["crop"] = [x, y, cw, ch]
    angle = number(rotation)
    if not -180 <= angle <= 180:
        raise ValueError("Rotation must be between -180 and 180 degrees.")
    if angle:
        # Pillow expand keeps every rotated pixel, including non-right-angle deskew.
        image = np.array(Image.fromarray(image).rotate(-angle, expand=True, fillcolor="white"))
        transform["rotation"] = angle
    if image.shape[0] * image.shape[1] > MAX_PIXELS:
        raise ValueError("Prepared image is too large. Crop it before rotating again.")
    return image, transform


def clean_detection(raw, width, height):
    """Strict model boundary: all points use [x,y], normalized to 0–1000."""
    if not isinstance(raw, dict):
        raise ValueError("AI returned no structured drawing. Trace the outline or retry.")
    def pt(p):
        x, y = point(p, 1000, 1000)
        return [x * width / 1000, y * height / 1000]
    outline = raw.get("outline", [])
    if not isinstance(outline, list) or not 3 <= len(outline) <= 64:
        raise ValueError("AI did not identify a usable hall outline. Trace it manually or retry.")
    result = {"outline": [pt(p) for p in outline], "doors": [], "windows": [], "columns": [], "partitions": []}
    fitting_notes = []
    if not Polygon(result["outline"]).is_valid or Polygon(result["outline"]).area < 100:
        raise ValueError("AI returned an invalid outline. Trace the hall manually or retry.")
    for kind, limit in [("doors", 100), ("windows", 100)]:
        items = raw.get(kind, [])
        if not isinstance(items, list) or len(items) > limit:
            raise ValueError(f"AI returned an invalid {kind} list.")
        for i, item in enumerate(items):
            result[kind].append({"id": f"{kind[0]}{i+1}", "start": pt(item["start"]), "end": pt(item["end"])})
    for i, item in enumerate(raw.get("columns", [])):
        if i >= 200:
            raise ValueError("Too many columns in the drawing.")
        a, b = pt(item["start"]), pt(item["end"])
        if item.get("shape") not in ("rectangle", "circle") or b[0] <= a[0] or b[1] <= a[1]:
            raise ValueError("AI returned an unsupported column. Correct it manually.")
        cw, ch = b[0]-a[0], b[1]-a[1]
        x, y = a
        if item["shape"] == "circle":
            if max(cw,ch)/min(cw,ch) > 1.25:
                raise ValueError("A circular column appears distorted. Correct perspective or trace and add it manually.")
            diameter = (cw+ch)/2
            x, y = (a[0]+b[0]-diameter)/2, (a[1]+b[1]-diameter)/2
            cw = ch = diameter
            fitting_notes.append(f"Column c{i+1} uses a fitted circular footprint; verify its diameter.")
        result["columns"].append({"id": f"c{i+1}", "x": x, "y": y, "width": cw, "height": ch, "shape": item["shape"]})
    for i, item in enumerate(raw.get("partitions", [])):
        if i >= 100:
            raise ValueError("Too many partitions in the drawing.")
        a, b = pt(item["start"]), pt(item["end"])
        length = math.dist(a, b)
        if length < 1 or min(abs(b[0]-a[0]), abs(b[1]-a[1])) > 2:
            raise ValueError("A detected partition is diagonal or ambiguous. Trace the outline and add it manually.")
        # Snap only sub-2px extraction noise; explicit unsupported geometry fails.
        if abs(b[0]-a[0]) > abs(b[1]-a[1]): b[1] = a[1]
        else: b[0] = a[0]
        gaps = []
        for j, gap in enumerate(item.get("openings", [])):
            ga, gb = pt(gap["start"]), pt(gap["end"])
            u = [(b[k]-a[k])/math.dist(a,b) for k in (0,1)]
            positions = [sum((p[k]-a[k])*u[k] for k in (0,1)) for p in (ga,gb)]
            gaps.append({"id": f"gap{j+1}", "position": sum(positions)/2, "width": abs(positions[1]-positions[0])})
        thickness = number(item["thickness"]) * width / 1000
        if thickness <= 0:
            raise ValueError("A partition has no measured thickness. Correct it manually.")
        result["partitions"].append({"id": f"p{i+1}", "x1": a[0], "y1": a[1], "x2": b[0], "y2": b[1], "thickness": thickness, "openings": gaps})
    suggestions = []
    for item in raw.get("dimensions", [])[:20]:
        suggestions.append({"start": pt(item["start"]), "end": pt(item["end"]), "text": str(item.get("text", ""))[:100]})
    issues = raw.get("issues", [])
    if not isinstance(issues, list):
        raise ValueError("AI returned invalid review notes.")
    return result, suggestions, [str(s)[:500] for s in issues[:30]] + fitting_notes


def calibrate(draft, references):
    if not isinstance(references, list) or not 1 <= len(references) <= 5:
        raise ValueError("Confirm at least one known measurement (at most five).")
    scales, clean = [], []
    for ref in references:
        a, b = point(ref["start"], draft["width"], draft["height"]), point(ref["end"], draft["width"], draft["height"])
        length = number(ref["length"])
        if ref.get("unit") not in UNIT_METRES or length <= 0 or math.dist(a,b) < 5:
            raise ValueError("Select two endpoints at least 5 px apart and enter a positive length and unit.")
        scale = length * UNIT_METRES[ref["unit"]] / math.dist(a,b)
        scales.append(scale)
        clean.append({"start": a, "end": b, "length": length, "unit": ref["unit"]})
    mean = sum(scales)/len(scales)
    if max(abs(s/mean-1) for s in scales) > REFERENCE_TOLERANCE:
        raise ValueError("Reference measurements disagree by more than 5%. Correct perspective or the measured endpoints.")
    if (draft.get("source_kind") == "photo" or draft.get("perspective_detected")) and not draft.get("rectified"):
        raise ValueError("Correct the photographed sheet's perspective with its known aspect ratio before confirming scale.")
    return {"metres_per_pixel": mean, "references": clean}


def validate_geometry(geometry):
    if not isinstance(geometry, dict):
        raise ValueError("Review a valid floor plan before applying it.")
    geometry = copy.deepcopy(geometry)
    if geometry.get('floorplan') is not None:
        from app.floorplan import compile_floorplan
        return compile_floorplan(geometry['floorplan'],geometry.get('width'),geometry.get('height'))
    boundary = geometry.get("boundary") or {}
    if not isinstance(boundary, dict):
        raise ValueError("Boundary must be a rectangle or a polygon object.")
    if boundary.get("kind") == "rectangular":
        _, dims, structure, _, _ = validate_venue_type("Blueprint project", geometry, geometry, "rectangular", None)
        geometry = {**dims, **structure}
        w, h = number(geometry.get("width")), number(geometry.get("height"))
        geometry["boundary"] = {"kind":"polygon", "points":[[0,0],[w,0],[w,h],[0,h]], "edge_ids":["edge-0","edge-1","edge-2","edge-3"]}
        for kind in ("doors","windows"):
            for item in geometry.get(kind,[]):
                wall = item.get("wall","bottom")
                edge = {"top":0,"right":1,"bottom":2,"left":3}[wall]
                item["position"] = (w-number(item["position"]) if edge==2 else h-number(item["position"]) if edge==3 else number(item["position"]))
                item.update(edge=edge,edge_id=f"edge-{edge}")
                item.pop("wall",None)
    _, dims, structure, _, _ = validate_venue_type("Blueprint project", geometry, geometry, "irregular", None)
    return {**dims, **structure}


def to_geometry(drawing, scale):
    points = drawing["outline"]
    if len(points) < 3 or not Polygon(points).is_valid:
        raise ValueError("Trace a valid hall outline first.")
    ox, oy = min(p[0] for p in points), min(p[1] for p in points)
    s = scale["metres_per_pixel"]
    shifted = [[round((x-ox)*s,2), round((y-oy)*s,2)] for x,y in points]
    geometry = {"width": max(p[0] for p in shifted), "height": max(p[1] for p in shifted),
                "boundary": {"kind": "polygon", "points": shifted, "edge_ids": [f"edge-{i}" for i in range(len(points))]},
                "doors": [], "windows": [], "columns": [], "partitions": []}
    for kind in ("doors", "windows"):
        for item in drawing.get(kind, []):
            center = [(item["start"][k]+item["end"][k])/2 for k in (0,1)]
            options = []
            for i, a in enumerate(points):
                b = points[(i+1)%len(points)]
                length = math.dist(a,b)
                if length < .01: continue
                u = [(b[k]-a[k])/length for k in (0,1)]
                pos = sum((center[k]-a[k])*u[k] for k in (0,1))
                foot = [a[k]+min(max(pos,0),length)*u[k] for k in (0,1)]
                options.append((math.dist(center,foot), i, pos))
            distance, edge, pos = min(options)
            if distance*s > .3:
                raise ValueError("A detected opening is not on the outline. Correct it in the structure editor or trace manually.")
            geometry[kind].append({"id": item["id"], "edge": edge, "edge_id": f"edge-{edge}",
                                   "position": pos*s, "width": math.dist(item["start"],item["end"])*s,
                                   **({"type": item.get("type","standard"), "hinge": item.get("hinge","left"), "swing": item.get("swing","inward")} if kind=="doors" else {})})
    for item in drawing.get("columns", []):
        geometry["columns"].append({**item, "x": (item["x"]-ox)*s, "y": (item["y"]-oy)*s,
                                    "width": item["width"]*s, "height": item["height"]*s})
    for item in drawing.get("partitions", []):
        result = copy.deepcopy(item)
        for key in ("x1", "x2"): result[key] = (item[key]-ox)*s
        for key in ("y1", "y2"): result[key] = (item[key]-oy)*s
        result["thickness"] *= s
        result["openings"] = [{**o, "position": o["position"]*s, "width": o["width"]*s} for o in item.get("openings", [])]
        geometry["partitions"].append(result)
    return validate_geometry(geometry), [ox, oy]


def from_geometry(geometry, origin, calibration):
    """Retain manual structural corrections when the planner recalibrates."""
    s = calibration["metres_per_pixel"]
    def pt(p): return [origin[0]+p[0]/s, origin[1]+p[1]/s]
    drawing = {"outline":[pt(p) for p in geometry["boundary"]["points"]], "doors":[],"windows":[],"columns":[],"partitions":[]}
    for kind in ("doors","windows"):
        for item in geometry[kind]:
            segment = enrich_opening(item,geometry["width"],geometry["height"],geometry["boundary"])["segment"]
            drawing[kind].append({**item,"start":pt(segment[:2]),"end":pt(segment[2:])})
    for item in geometry["columns"]:
        x,y=pt([item["x"],item["y"]])
        drawing["columns"].append({**item,"x":x,"y":y,"width":item["width"]/s,"height":item["height"]/s})
    for item in geometry["partitions"]:
        a,b=pt([item["x1"],item["y1"]]),pt([item["x2"],item["y2"]])
        drawing["partitions"].append({**item,"x1":a[0],"y1":a[1],"x2":b[0],"y2":b[1],"thickness":item["thickness"]/s,
                                       "openings":[{**o,"position":o["position"]/s,"width":o["width"]/s} for o in item["openings"]]})
    return drawing
