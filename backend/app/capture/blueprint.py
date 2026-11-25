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


import re as _re

_KIND_MAP = {
    "door": "door", "single_door": "door", "double_door": "door", "sliding_door": "door",
    "entrance": "door", "exit": "door", "fire_exit": "door", "emergency_exit": "door",
    "window": "window", "glazing": "window", "glass": "window", "casement": "window",
    "passage": "passage", "archway": "passage", "opening": "passage", "cased_opening": "passage",
    "open_passage": "passage", "corridor_opening": "passage", "gap": "passage",
}
_ROLE_MAP = {
    "entrance": "entrance", "main_entrance": "entrance", "entry": "entrance", "foyer_entry": "entrance",
    "exit": "exit", "fire_exit": "exit", "emergency_exit": "exit", "egress": "exit",
    "standard": "standard", "internal": "standard", "interior": "standard",
}
_STYLE_MAP = {
    "single": "single", "single_door": "single", "hinged": "single",
    "double": "double", "double_door": "double", "french": "double", "pair": "double",
    "sliding": "sliding", "sliding_door": "sliding", "pocket": "sliding", "folding": "sliding", "bifold": "sliding",
}
_FEATURE_MAP = {
    "column": "column", "pillar": "column", "post": "column", "structural_column": "column",
    "pier": "pier", "pilaster": "pier", "wall_pier": "pier",
    "stage": "stage", "podium": "stage", "platform": "stage", "dais": "stage", "riser": "stage",
    "ramp": "ramp", "slope": "ramp", "incline": "ramp", "access_ramp": "ramp",
    "obstacle": "obstacle", "obstruction": "obstacle", "stairs": "obstacle", "staircase": "obstacle",
    "stair": "obstacle", "elevator": "obstacle", "lift": "obstacle", "escalator": "obstacle",
    "booth": "obstacle", "counter": "obstacle", "bar": "obstacle", "shaft": "obstacle",
    "cabinet": "obstacle", "partition_wall": "obstacle",
}
_USE_MAP = {
    "event": "event", "hall": "event", "ballroom": "event", "function": "event", "function_room": "event",
    "conference": "event", "meeting": "event", "banquet": "event", "auditorium": "event", "exhibition": "event",
    "main_hall": "event", "plenary": "event",
    "foyer": "foyer", "lobby": "foyer", "prefunction": "foyer", "pre-function": "foyer", "pre_function": "foyer",
    "reception": "foyer", "vestibule": "foyer", "atrium": "foyer",
    "corridor": "corridor", "hallway": "corridor", "passage": "corridor", "walkway": "corridor", "concourse": "corridor",
    "support": "support", "storage": "support", "kitchen": "support", "restroom": "support", "toilet": "support",
    "wc": "support", "office": "support", "utility": "support", "mechanical": "support", "backstage": "support",
    "pantry": "support", "dressing": "support", "control_room": "support", "service": "support",
    "outdoor": "outdoor", "terrace": "outdoor", "balcony": "outdoor", "patio": "outdoor", "courtyard": "outdoor",
    "exterior": "outdoor", "deck": "outdoor",
}


def _safe_float(val, default=None):
    if isinstance(val, bool) or val is None:
        return default
    try:
        res = float(val)
        return res if math.isfinite(res) else default
    except (TypeError, ValueError):
        return default


def _safe_xy(val):
    if isinstance(val, dict):
        x, y = _safe_float(val.get("x")), _safe_float(val.get("y"))
        return [round(x, 4), round(y, 4)] if x is not None and y is not None else None
    if isinstance(val, (list, tuple)) and len(val) >= 2:
        x, y = _safe_float(val[0]), _safe_float(val[1])
        return [round(x, 4), round(y, 4)] if x is not None and y is not None else None
    return None


def sanitize_ai_geometry(geometry, notes=None):
    """Deterministically heal common LLM topological quirks in format-3 floorplan graphs
    (near-miss T-junctions, openings slightly overlapping or crossing junctions,
    unclosed interior partition spurs, out-of-bounds/duplicate room seeds, and
    flexible feature representations) while preserving all detected walls, doors,
    windows, spaces, and structural features."""
    if not isinstance(geometry, dict):
        return geometry
    geo = copy.deepcopy(geometry)
    if geo.get("floorplan") is None and isinstance(geo.get("nodes"), list) and isinstance(geo.get("walls"), list):
        geo["floorplan"] = {
            k: geo.pop(k) for k in ("nodes", "walls", "openings", "spaces", "features", "groups", "dimensions")
            if k in geo
        }
        geo["format"] = 3
    if not isinstance(geo.get("floorplan"), dict):
        return geo

    from shapely.geometry import LineString, MultiPoint, Point
    from shapely.ops import polygonize, unary_union

    fp = geo["floorplan"]
    note_list = notes if isinstance(notes, list) else []

    # 1. Collect and normalize nodes
    raw_nodes = fp.get("nodes") if isinstance(fp.get("nodes"), list) else []
    nodes = []
    node_lookup = {}
    used_node_ids = set()

    def add_or_find_node(pt, preferred_id=None, snap_tol=0.12):
        for existing in nodes:
            if math.dist((existing["x"], existing["y"]), pt) <= snap_tol:
                return existing["id"]
        nid = str(preferred_id or "").strip()[:100]
        if not nid or nid in used_node_ids:
            nid = f"n{len(nodes) + 1}"
            while nid in used_node_ids:
                nid = f"n{len(nodes) + 1}-{len(used_node_ids)}"
        used_node_ids.add(nid)
        entry = {"id": nid, "x": round(pt[0], 4), "y": round(pt[1], 4)}
        nodes.append(entry)
        node_lookup[nid] = [entry["x"], entry["y"]]
        return nid

    id_remap = {}
    for item in raw_nodes[:10000]:
        if not isinstance(item, dict):
            continue
        pt = _safe_xy([item.get("x"), item.get("y")])
        if not pt:
            continue
        raw_id = str(item.get("id") or "").strip()
        mapped = add_or_find_node(pt, preferred_id=raw_id or None, snap_tol=0.05)
        if raw_id:
            id_remap[raw_id] = mapped

    # Support inline wall start/end coordinates if the LLM supplied [x, y] directly
    raw_walls = fp.get("walls") if isinstance(fp.get("walls"), list) else []
    for w in raw_walls[:4000]:
        if not isinstance(w, dict):
            continue
        for end_key in ("start", "end"):
            val = w.get(end_key)
            pt = _safe_xy(val)
            if pt is not None:
                w[end_key] = add_or_find_node(pt, snap_tol=0.08)
            elif isinstance(val, str) and val.strip() in id_remap:
                w[end_key] = id_remap[val.strip()]

    if not nodes:
        return geo

    # Shift negative coordinates into positive space and ensure width/height cover all nodes
    min_x = min(n["x"] for n in nodes)
    min_y = min(n["y"] for n in nodes)
    shift_x = -min_x if min_x < 0 else 0.0
    shift_y = -min_y if min_y < 0 else 0.0
    if shift_x or shift_y:
        for n in nodes:
            n["x"] = round(n["x"] + shift_x, 4)
            n["y"] = round(n["y"] + shift_y, 4)
            node_lookup[n["id"]] = [n["x"], n["y"]]

    max_x = max(n["x"] for n in nodes)
    max_y = max(n["y"] for n in nodes)
    raw_w = _safe_float(geo.get("width"), max_x) or max_x
    raw_h = _safe_float(geo.get("height"), max_y) or max_y
    width = round(min(500.0, max(raw_w, max_x, 1.0)), 4)
    height = round(min(500.0, max(raw_h, max_y, 1.0)), 4)
    if max_x > 500.0 or max_y > 500.0:
        scale_down = 500.0 / max(max_x, max_y)
        for n in nodes:
            n["x"] = round(n["x"] * scale_down, 4)
            n["y"] = round(n["y"] * scale_down, 4)
            node_lookup[n["id"]] = [n["x"], n["y"]]
        width = round(min(500.0, max(n["x"] for n in nodes)), 4)
        height = round(min(500.0, max(n["y"] for n in nodes)), 4)
    geo["width"] = width
    geo["height"] = height

    # 2. Clean walls
    walls = []
    used_wall_ids = set()
    wall_id_remap = {}
    seen_pairs = {}
    for idx, entry in enumerate(raw_walls[:4000]):
        if not isinstance(entry, dict):
            continue
        a = id_remap.get(str(entry.get("start") or "").strip(), str(entry.get("start") or "").strip())
        b = id_remap.get(str(entry.get("end") or "").strip(), str(entry.get("end") or "").strip())
        if a not in node_lookup or b not in node_lookup or a == b:
            continue
        if math.dist(node_lookup[a], node_lookup[b]) < 0.05:
            continue
        raw_wid = str(entry.get("id") or f"wall-{idx + 1}").strip()[:100]
        pair = tuple(sorted((a, b)))
        if pair in seen_pairs:
            prev = seen_pairs[pair]
            wall_id_remap[raw_wid] = (prev["id"], prev["start"] != a)
            continue
        wid = raw_wid if raw_wid and raw_wid not in used_wall_ids else f"wall-{idx + 1}"
        while wid in used_wall_ids:
            wid = f"{wid}-{len(used_wall_ids)}"
        used_wall_ids.add(wid)
        thickness = _safe_float(entry.get("thickness"), 0.2)
        thickness = round(min(2.0, max(0.05, thickness)), 4)
        raw_kind = str(entry.get("kind") or "fixed").strip().lower()
        kind = "movable" if raw_kind in ("movable", "partition", "divider", "operable", "folding") else "fixed"
        raw_state = str(entry.get("state") or "deployed").strip().lower()
        state = "retracted" if raw_state in ("retracted", "open", "folded") else "deployed"
        raw_align = str(entry.get("alignment") or "center").strip().lower()
        alignment = "outside" if raw_align == "outside" else "center"
        wall = {
            "id": wid, "start": a, "end": b, "thickness": thickness,
            "kind": kind, "state": state, "alignment": alignment,
        }
        walls.append(wall)
        seen_pairs[pair] = wall
        wall_id_remap[raw_wid] = (wid, False)
        wall_id_remap[wid] = (wid, False)

    # 3. Snap near-miss degree-1 endpoints to nearby nodes or wall lines so T-junctions & corners close
    if walls:
        degree = {n["id"]: 0 for n in nodes}
        for w in walls:
            degree[w["start"]] = degree.get(w["start"], 0) + 1
            degree[w["end"]] = degree.get(w["end"], 0) + 1
        for n in nodes:
            if degree.get(n["id"], 0) != 1:
                continue
            pt = Point(n["x"], n["y"])
            incident_wall = next((w for w in walls if w["start"] == n["id"] or w["end"] == n["id"]), None)
            other_end = incident_wall["end"] if incident_wall and incident_wall["start"] == n["id"] else (incident_wall["start"] if incident_wall else None)
            best_node = None
            best_dist = 0.35
            for cand in nodes:
                if cand["id"] in (n["id"], other_end):
                    continue
                d = math.dist((n["x"], n["y"]), (cand["x"], cand["y"]))
                if d < best_dist:
                    best_dist = d
                    best_node = cand
            if best_node is not None:
                n["x"], n["y"] = best_node["x"], best_node["y"]
                node_lookup[n["id"]] = [n["x"], n["y"]]
                continue
            best_proj = None
            best_wall_dist = 0.35
            for w in walls:
                if w["start"] == n["id"] or w["end"] == n["id"]:
                    continue
                line = LineString([node_lookup[w["start"]], node_lookup[w["end"]]])
                d = line.distance(pt)
                if d < best_wall_dist:
                    proj_dist = line.project(pt)
                    if 0.05 < proj_dist < line.length - 0.05:
                        interp = line.interpolate(proj_dist)
                        best_wall_dist = d
                        best_proj = [round(max(0.0, min(width, interp.x)), 4), round(max(0.0, min(height, interp.y)), 4)]
            if best_proj is not None:
                n["x"], n["y"] = best_proj
                node_lookup[n["id"]] = best_proj

    # 4. Check polygonization and handle freestanding/dangling walls
    raw_features = list(fp.get("features") if isinstance(fp.get("features"), list) else [])
    for extra_key, extra_kind in (("columns", "column"), ("stages", "stage"), ("ramps", "ramp"), ("obstacles", "obstacle")):
        if isinstance(fp.get(extra_key), list):
            for item in fp[extra_key]:
                if isinstance(item, dict):
                    raw_features.append({**item, "kind": item.get("kind", extra_kind)})

    if walls:
        wall_lines = [LineString([node_lookup[w["start"]], node_lookup[w["end"]]]) for w in walls]
        faces = list(polygonize(unary_union(wall_lines)))
        if not faces:
            xs = [n["x"] for n in nodes]
            ys = [n["y"] for n in nodes]
            x0, y0 = round(max(0.0, min(xs)), 4), round(max(0.0, min(ys)), 4)
            x1, y1 = round(min(width, max(xs)), 4), round(min(height, max(ys)), 4)
            if x1 - x0 >= 1.0 and y1 - y0 >= 1.0:
                corners = [add_or_find_node([x0, y0], snap_tol=0.05),
                           add_or_find_node([x1, y0], snap_tol=0.05),
                           add_or_find_node([x1, y1], snap_tol=0.05),
                           add_or_find_node([x0, y1], snap_tol=0.05)]
                for ci in range(4):
                    ca, cb = corners[ci], corners[(ci + 1) % 4]
                    pair = tuple(sorted((ca, cb)))
                    if ca != cb and pair not in seen_pairs:
                        wid = f"perimeter-{ci + 1}"
                        while wid in used_wall_ids:
                            wid = f"{wid}-p"
                        used_wall_ids.add(wid)
                        w_obj = {"id": wid, "start": ca, "end": cb, "thickness": 0.2, "kind": "fixed", "state": "deployed", "alignment": "center"}
                        walls.append(w_obj)
                        seen_pairs[pair] = w_obj
                        wall_id_remap[wid] = (wid, False)
                note_list.append("Closed the outer perimeter wall loop automatically from the detected wall bounds; verify exterior walls in the Layout Editor.")
                wall_lines = [LineString([node_lookup[w["start"]], node_lookup[w["end"]]]) for w in walls]
                faces = list(polygonize(unary_union(wall_lines)))

        if faces:
            footprint = unary_union(faces)
            kept_walls = []
            for w in walls:
                line = LineString([node_lookup[w["start"]], node_lookup[w["end"]]])
                if footprint.buffer(0.008).covers(line):
                    kept_walls.append(w)
                else:
                    poly = line.buffer(max(0.08, w["thickness"] / 2), cap_style=2)
                    if footprint.intersects(poly) and poly.area >= 0.01:
                        raw_features.append({
                            "id": f"partition-{w['id']}",
                            "name": "Partial partition",
                            "kind": "obstacle",
                            "points": [list(p) for p in poly.exterior.coords[:-1]],
                            "walkable": False,
                            "height": 0,
                        })
            if kept_walls:
                walls = kept_walls

    used_nids = {nid for w in walls for nid in (w["start"], w["end"])}
    nodes = [n for n in nodes if n["id"] in used_nids]
    node_lookup = {n["id"]: [n["x"], n["y"]] for n in nodes}
    by_wall = {w["id"]: w for w in walls}

    wall_lines_map = {w["id"]: LineString([node_lookup[w["start"]], node_lookup[w["end"]]]) for w in walls}
    all_lines = list(wall_lines_map.values())
    all_pts = [Point(p) for p in node_lookup.values()]
    wall_cuts = {}
    for w in walls:
        line = wall_lines_map[w["id"]]
        cuts = {0.0, line.length}
        for pt in all_pts:
            if line.distance(pt) <= 0.006:
                cuts.add(line.project(pt))
        for other in all_lines:
            if other is line:
                continue
            inter = line.intersection(other)
            for p in ([inter] if inter.geom_type == "Point" else getattr(inter, "geoms", [])):
                if p.geom_type == "Point":
                    cuts.add(line.project(p))
        sorted_cuts = sorted(cuts)
        spans = [(lo, hi) for lo, hi in zip(sorted_cuts, sorted_cuts[1:]) if hi - lo >= 0.05]
        wall_cuts[w["id"]] = spans or [(0.0, line.length)]

    # 5. Clean and fit openings (doors, windows, passages)
    raw_openings = list(fp.get("openings") if isinstance(fp.get("openings"), list) else [])
    for extra_key, extra_kind in (("doors", "door"), ("windows", "window"), ("passages", "passage")):
        if isinstance(fp.get(extra_key), list):
            for item in fp[extra_key]:
                if isinstance(item, dict):
                    raw_openings.append({**item, "kind": item.get("kind", extra_kind)})

    openings_by_wall = {w["id"]: [] for w in walls}
    used_opening_ids = set()
    for idx, entry in enumerate(raw_openings[:2000]):
        if not isinstance(entry, dict) or not walls:
            continue
        raw_kind = str(entry.get("kind") or "door").strip().lower()
        kind = _KIND_MAP.get(raw_kind, "door")
        raw_role = str(entry.get("type") or ("exit" if "exit" in raw_kind else "entrance" if "entrance" in raw_kind else "standard")).strip().lower()
        role = _ROLE_MAP.get(raw_role, "standard")
        raw_style = str(entry.get("style") or ("double" if "double" in raw_kind else "sliding" if "sliding" in raw_kind else "single")).strip().lower()
        style = _STYLE_MAP.get(raw_style, "single")
        hinge = "right" if str(entry.get("hinge") or "left").strip().lower() == "right" else "left"
        swing = "outward" if str(entry.get("swing") or "inward").strip().lower() == "outward" else "inward"

        raw_wid = str(entry.get("wall_id") or "").strip()
        remapped = wall_id_remap.get(raw_wid)
        wid = remapped[0] if remapped and remapped[0] in by_wall else (raw_wid if raw_wid in by_wall else None)
        reversed_wall = remapped[1] if remapped else False

        pos = _safe_float(entry.get("position"))
        clear = _safe_float(entry.get("width"))

        if wid is None or pos is None:
            pt_start = _safe_xy(entry.get("start"))
            pt_end = _safe_xy(entry.get("end"))
            pt_center = _safe_xy(entry.get("center") or entry.get("point") or [entry.get("x"), entry.get("y")])
            if pt_start and pt_end:
                pt_center = [(pt_start[0] + pt_end[0]) / 2 + shift_x, (pt_start[1] + pt_end[1]) / 2 + shift_y]
                if clear is None:
                    clear = math.dist(pt_start, pt_end)
            elif pt_center:
                pt_center = [pt_center[0] + shift_x, pt_center[1] + shift_y]
            if pt_center is not None:
                probe = Point(pt_center)
                best_w = min(walls, key=lambda w: wall_lines_map[w["id"]].distance(probe))
                wid = best_w["id"]
                pos = wall_lines_map[wid].project(probe)
                reversed_wall = False

        if wid is None or wid not in by_wall:
            continue
        wall_len = wall_lines_map[wid].length
        if wall_len < 0.14:
            continue
        if clear is None or clear <= 0:
            clear = 1.5 if style == "double" or kind == "window" else 0.9
        clear = max(0.1, clear)
        if pos is None:
            pos = wall_len / 2.0
        elif reversed_wall:
            pos = wall_len - pos

        spans = [s for s in wall_cuts.get(wid, [(0.0, wall_len)]) if s[1] - s[0] >= 0.12]
        if not spans:
            continue
        chosen_lo, chosen_hi = min(spans, key=lambda s: 0.0 if s[0] <= pos <= s[1] else min(abs(pos - s[0]), abs(pos - s[1])))
        seg_len = chosen_hi - chosen_lo
        margin = 0.01
        max_clear = max(0.1, round(seg_len - 2 * margin, 4))
        fit_clear = round(min(clear, max_clear), 4)
        if fit_clear < 0.1:
            continue
        fit_pos = min(max(pos, chosen_lo + fit_clear / 2 + margin), chosen_hi - fit_clear / 2 - margin)

        oid = str(entry.get("id") or f"{kind}-{idx + 1}").strip()[:100]
        if not oid or oid in used_opening_ids:
            oid = f"{kind}-{idx + 1}-{len(used_opening_ids)}"
        used_opening_ids.add(oid)
        opening_height = _safe_float(entry.get("height"), 1.2 if kind == "window" else 2.0)
        opening_height = round(min(20.0, max(0.1, opening_height)), 4)
        openings_by_wall[wid].append({
            "id": oid,
            "wall_id": wid,
            "position": round(fit_pos, 4),
            "width": fit_clear,
            "height": opening_height,
            "kind": kind,
            "type": role,
            "style": style,
            "hinge": ("right" if hinge == "left" else "left") if reversed_wall else hinge,
            "swing": swing,
            "usable": entry.get("usable", True) is not False,
            "_span": (chosen_lo, chosen_hi),
        })

    clean_openings = []
    for wid, ops in openings_by_wall.items():
        if not ops:
            continue
        by_span = {}
        for op in ops:
            by_span.setdefault(op.pop("_span"), []).append(op)
        for (lo, hi), group in by_span.items():
            group.sort(key=lambda o: o["position"])
            placed = []
            cursor = lo + 0.01
            for op in group:
                avail = (hi - 0.01) - cursor
                if avail < 0.1:
                    continue
                w_val = round(min(op["width"], avail), 4)
                p_val = max(cursor + w_val / 2, min(hi - 0.01 - w_val / 2, op["position"]))
                if p_val - w_val / 2 < cursor - 1e-5:
                    p_val = cursor + w_val / 2
                if p_val + w_val / 2 > hi - 0.005:
                    continue
                op["width"] = w_val
                op["position"] = round(p_val, 4)
                cursor = op["position"] + op["width"] / 2 + 0.02
                placed.append(op)
            clean_openings.extend(placed)

    # 6. Clean features (columns, piers, stages, ramps, obstacles)
    clean_features = []
    used_feature_ids = set()
    for idx, entry in enumerate(raw_features[:1000]):
        if not isinstance(entry, dict):
            continue
        raw_kind = str(entry.get("kind") or "column").strip().lower()
        kind = _FEATURE_MAP.get(raw_kind, "obstacle")
        pts = []
        if isinstance(entry.get("points"), list) and len(entry["points"]) >= 3:
            for p in entry["points"][:128]:
                xy_pt = _safe_xy(p)
                if xy_pt:
                    pts.append([round(min(width + 1.9, max(-1.9, xy_pt[0] + shift_x)), 4),
                                round(min(height + 1.9, max(-1.9, xy_pt[1] + shift_y)), 4)])
        elif entry.get("center") is not None and (entry.get("radius") is not None or entry.get("diameter") is not None):
            c = _safe_xy(entry.get("center"))
            r = _safe_float(entry.get("radius")) or (_safe_float(entry.get("diameter"), 0.6) / 2.0)
            if c and r and r >= 0.05:
                cx, cy = c[0] + shift_x, c[1] + shift_y
                pts = [[round(cx + r * math.cos(i * math.pi / 12), 4),
                        round(cy + r * math.sin(i * math.pi / 12), 4)] for i in range(24)]
        else:
            start = _safe_xy(entry.get("start"))
            end = _safe_xy(entry.get("end"))
            if start and end:
                x0, x1 = sorted((start[0] + shift_x, end[0] + shift_x))
                y0, y1 = sorted((start[1] + shift_y, end[1] + shift_y))
                if x1 - x0 >= 0.06 and y1 - y0 >= 0.06:
                    pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
            else:
                fx = _safe_float(entry.get("x"))
                fy = _safe_float(entry.get("y"))
                fw = _safe_float(entry.get("width") or entry.get("w"), 0.5)
                fh = _safe_float(entry.get("height_m") or entry.get("depth") or entry.get("h"), fw)
                if fx is not None and fy is not None and fw and fh and fw >= 0.06 and fh >= 0.06:
                    x0, y0 = fx + shift_x, fy + shift_y
                    pts = [[x0, y0], [x0 + fw, y0], [x0 + fw, y0 + fh], [x0, y0 + fh]]
        if len(pts) < 3:
            continue
        poly = Polygon(pts)
        if not poly.is_valid:
            repaired = poly.buffer(0)
            if repaired.is_empty or repaired.geom_type != "Polygon":
                repaired = MultiPoint(pts).convex_hull
            poly = repaired if repaired.geom_type == "Polygon" else Polygon()
        if poly.is_empty or not poly.is_valid or poly.area < 0.0025:
            continue
        clean_pts = [[round(min(width + 1.9, max(-1.9, x)), 4), round(min(height + 1.9, max(-1.9, y)), 4)]
                     for x, y in list(poly.exterior.coords[:-1])[:128]]
        if len(clean_pts) < 3 or not Polygon(clean_pts).is_valid or Polygon(clean_pts).area < 0.0025:
            continue
        fid = str(entry.get("id") or f"{kind}-{idx + 1}").strip()[:100]
        if not fid or fid in used_feature_ids:
            fid = f"{kind}-{idx + 1}-{len(used_feature_ids)}"
        used_feature_ids.add(fid)
        default_name = {"column": "Column", "pier": "Wall pier", "stage": "Stage", "ramp": "Ramp", "obstacle": "Obstacle"}[kind]
        clean_features.append({
            "id": fid,
            "name": str(entry.get("name") or default_name)[:150],
            "kind": kind,
            "points": clean_pts,
            "walkable": bool(entry.get("walkable", kind == "ramp")),
            "height": max(0.0, _safe_float(entry.get("height"), 0.0) or 0.0),
        })

    # 7. Clean spaces (rooms) and match seeds to enclosed polygon faces
    final_lines = [LineString([node_lookup[w["start"]], node_lookup[w["end"]]]) for w in walls]
    faces = sorted(polygonize(unary_union(final_lines)), key=lambda p: (round(p.bounds[1], 4), round(p.bounds[0], 4), -p.area)) if final_lines else []
    raw_spaces = fp.get("spaces") if isinstance(fp.get("spaces"), list) else []
    parsed_spaces = []
    used_space_ids = set()
    for idx, entry in enumerate(raw_spaces[:1000]):
        if not isinstance(entry, dict):
            continue
        raw_use = str(entry.get("use") or "event").strip().lower()
        use = _USE_MAP.get(raw_use, "event")
        seed = _safe_xy(entry.get("seed") or entry.get("center") or entry.get("point"))
        if seed:
            seed = [round(seed[0] + shift_x, 4), round(seed[1] + shift_y, 4)]
        sid = str(entry.get("id") or f"space-{idx + 1}").strip()[:100]
        if not sid or sid in used_space_ids:
            sid = f"space-{idx + 1}-{len(used_space_ids)}"
        used_space_ids.add(sid)
        parsed_spaces.append({
            "id": sid,
            "name": str(entry.get("name") or f"Room {idx + 1}")[:150],
            "seed": seed,
            "use": use,
            "active": entry.get("active", use not in ("support", "outdoor")) is True,
            "occupancy_class": entry.get("occupancy_class"),
        })

    clean_spaces = []
    if faces:
        assigned_face = {}
        unplaced = []
        for sp in parsed_spaces:
            if sp["seed"]:
                pt = Point(sp["seed"])
                containing = [fi for fi, face in enumerate(faces) if face.contains(pt)]
                if len(containing) == 1 and containing[0] not in assigned_face:
                    rp = faces[containing[0]].representative_point()
                    if not faces[containing[0]].buffer(-0.01).contains(pt):
                        sp["seed"] = [round(rp.x, 4), round(rp.y, 4)]
                    assigned_face[containing[0]] = sp
                    continue
            unplaced.append(sp)
        for sp in unplaced:
            remaining = [fi for fi in range(len(faces)) if fi not in assigned_face]
            if not remaining:
                if sp["seed"]:
                    pt = Point(sp["seed"])
                    hit = next((fi for fi, face in enumerate(faces) if face.covers(pt)), None)
                    if hit is not None and sp["name"] not in assigned_face[hit]["name"]:
                        assigned_face[hit]["name"] = f"{assigned_face[hit]['name']} / {sp['name']}"[:150]
                continue
            if sp["seed"]:
                pt = Point(sp["seed"])
                chosen = min(remaining, key=lambda fi: faces[fi].distance(pt))
            else:
                chosen = remaining[0]
            rp = faces[chosen].representative_point()
            sp["seed"] = [round(rp.x, 4), round(rp.y, 4)]
            assigned_face[chosen] = sp
        clean_spaces = [assigned_face[fi] for fi in sorted(assigned_face)]
        if clean_spaces and not any(s["active"] and s["use"] != "outdoor" for s in clean_spaces):
            clean_spaces[0]["active"] = True
            if clean_spaces[0]["use"] == "outdoor":
                clean_spaces[0]["use"] = "event"
        elif not clean_spaces and faces:
            rp = faces[0].representative_point()
            clean_spaces.append({
                "id": "main-hall",
                "name": "Main Hall",
                "seed": [round(rp.x, 4), round(rp.y, 4)],
                "use": "event",
                "active": True,
                "occupancy_class": None,
            })

    valid_space_ids = {s["id"] for s in clean_spaces}
    raw_groups = fp.get("groups") if isinstance(fp.get("groups"), list) else []
    clean_groups = []
    used_group_ids = set()
    for idx, g in enumerate(raw_groups[:100]):
        if not isinstance(g, dict) or not isinstance(g.get("members"), list):
            continue
        members = [str(m).strip() for m in g["members"] if str(m).strip() in valid_space_ids]
        members = list(dict.fromkeys(members))
        if not members:
            continue
        gid = str(g.get("id") or f"group-{idx + 1}").strip()[:100]
        if not gid or gid in used_group_ids or gid in valid_space_ids:
            gid = f"group-{idx + 1}-{len(used_group_ids)}"
        used_group_ids.add(gid)
        clean_groups.append({"id": gid, "name": str(g.get("name") or "Space group")[:150], "members": members})

    raw_dims = fp.get("dimensions") if isinstance(fp.get("dimensions"), list) else []
    clean_dims = []
    for d in raw_dims[:500]:
        if not isinstance(d, dict):
            continue
        s_pt, e_pt = _safe_xy(d.get("start")), _safe_xy(d.get("end"))
        if not s_pt or not e_pt:
            continue
        clean_dims.append({
            "text": str(d.get("text") or "")[:150],
            "start": [round(s_pt[0] + shift_x, 4), round(s_pt[1] + shift_y, 4)],
            "end": [round(e_pt[0] + shift_x, 4), round(e_pt[1] + shift_y, 4)],
            "basis": d.get("basis") if d.get("basis") in ("drawing", "estimated", "edited") else "drawing",
        })

    fp["nodes"] = nodes
    fp["walls"] = walls
    fp["openings"] = clean_openings
    fp["spaces"] = clean_spaces
    fp["features"] = clean_features
    fp["groups"] = clean_groups
    fp["dimensions"] = clean_dims
    if not isinstance(fp.get("floor_color"), str) or not _re.fullmatch(r"#[0-9a-fA-F]{6}", fp["floor_color"]):
        fp["floor_color"] = "#FFFFFF"
    return geo


DETECTED_ASSET_DEFAULTS = {
    "round_table": {"label": "Round Table", "width": 1.5, "height": 1.5, "keywords": ("round table", "banquet", "round")},
    "rect_table": {"label": "Rectangular Table", "width": 2.4, "height": 0.9, "keywords": ("rectangular table", "rect table", "long table", "table")},
    "chair": {"label": "Folding Chair", "width": 0.45, "height": 0.45, "keywords": ("folding chair", "chair", "seat")},
    "stage": {"label": "Stage Platform", "width": 4.0, "height": 3.0, "keywords": ("stage platform", "stage", "platform", "podium")},
    "booth": {"label": "Exhibition Booth", "width": 3.0, "height": 3.0, "keywords": ("exhibition booth", "booth", "stall")},
    "registration": {"label": "Registration Desk", "width": 2.0, "height": 0.6, "keywords": ("registration desk", "registration", "desk", "counter")},
    "buffet": {"label": "Buffet Station", "width": 3.0, "height": 0.8, "keywords": ("buffet station", "buffet", "catering", "food")},
    "sofa": {"label": "VIP Lounge Sofa", "width": 2.0, "height": 0.8, "keywords": ("sofa", "lounge", "couch")},
    "cocktail_table": {"label": "Cocktail High Table", "width": 0.8, "height": 0.8, "keywords": ("cocktail", "high table", "bistro")},
    "exit_sign": {"label": "Emergency Exit Sign", "width": 0.3, "height": 0.2, "keywords": ("exit sign", "emergency exit")},
    "fire_extinguisher": {"label": "Fire Extinguisher Station", "width": 0.4, "height": 0.3, "keywords": ("fire extinguisher", "extinguisher")},
    "signage": {"label": "Directional Signage", "width": 0.3, "height": 0.1, "keywords": ("directional signage", "signage", "sign")},
}

_ASSET_KIND_MAP = {
    "round_table": "round_table", "round table": "round_table", "circle_table": "round_table",
    "banquet_table": "round_table", "banquet table": "round_table", "circular_table": "round_table",
    "rect_table": "rect_table", "rectangular_table": "rect_table", "rectangular table": "rect_table",
    "rectangle_table": "rect_table", "long_table": "rect_table", "table": "rect_table",
    "chair": "chair", "folding_chair": "chair", "seat": "chair", "seating": "chair",
    "stage": "stage", "stage_platform": "stage", "platform": "stage", "podium": "stage", "dais": "stage", "riser": "stage",
    "booth": "booth", "exhibition_booth": "booth", "stall": "booth", "kiosk": "booth",
    "registration": "registration", "registration_desk": "registration", "reception_desk": "registration", "desk": "registration", "counter": "registration",
    "buffet": "buffet", "buffet_station": "buffet", "catering": "buffet", "bar": "buffet",
    "sofa": "sofa", "lounge": "sofa", "vip_sofa": "sofa", "couch": "sofa",
    "cocktail_table": "cocktail_table", "cocktail": "cocktail_table", "high_table": "cocktail_table", "bistro_table": "cocktail_table",
    "exit_sign": "exit_sign", "emergency_exit_sign": "exit_sign",
    "fire_extinguisher": "fire_extinguisher", "extinguisher": "fire_extinguisher",
    "signage": "signage", "directional_signage": "signage", "sign": "signage",
}


def sanitize_detected_assets(raw_assets, width, height):
    """Validate and clamp AI-detected or user-adjusted event assets in metres."""
    if not isinstance(raw_assets, list):
        return []
    w_bound = max(1.0, _safe_float(width, 20.0) or 20.0)
    h_bound = max(1.0, _safe_float(height, 15.0) or 15.0)
    cleaned = []
    used_ids = set()
    counts = {}
    for idx, item in enumerate(raw_assets[:200]):
        if not isinstance(item, dict):
            continue
        raw_kind = str(item.get("kind") or item.get("type") or "").strip().lower().replace("-", "_")
        kind = _ASSET_KIND_MAP.get(raw_kind) or _ASSET_KIND_MAP.get(raw_kind.replace("_", " "))
        if not kind:
            # Infer from label if kind was generic or missing
            label_lower = str(item.get("label") or "").strip().lower()
            for k, spec in DETECTED_ASSET_DEFAULTS.items():
                if any(kw in label_lower for kw in spec["keywords"]):
                    kind = k
                    break
        if not kind:
            continue
        spec = DETECTED_ASSET_DEFAULTS[kind]
        x = _safe_float(item.get("x"))
        y = _safe_float(item.get("y"))
        if x is None or y is None:
            continue
        aw = _safe_float(item.get("width"), spec["width"])
        ah = _safe_float(item.get("height"), spec["height"])
        aw = round(min(max(0.2, aw or spec["width"]), min(30.0, w_bound)), 2)
        ah = round(min(max(0.2, ah or spec["height"]), min(30.0, h_bound)), 2)
        x = round(min(max(0.05, x), max(0.05, w_bound - 0.05)), 2)
        y = round(min(max(0.05, y), max(0.05, h_bound - 0.05)), 2)
        rot = int(round((_safe_float(item.get("rotation"), 0.0) or 0.0))) % 360
        counts[kind] = counts.get(kind, 0) + 1
        aid = str(item.get("id") or f"asset-{idx + 1}").strip()[:100]
        if not aid or aid in used_ids:
            aid = f"asset-{idx + 1}-{len(used_ids)}"
        used_ids.add(aid)
        label = str(item.get("label") or f"{spec['label']} {counts[kind]}").strip()[:120]
        entry = {
            "id": aid,
            "kind": kind,
            "label": label or f"{spec['label']} {counts[kind]}",
            "x": x,
            "y": y,
            "width": aw,
            "height": ah,
            "rotation": rot,
        }
        if item.get("asset_id") is not None and not isinstance(item.get("asset_id"), bool):
            try:
                entry["asset_id"] = int(item["asset_id"])
            except (TypeError, ValueError):
                pass
        if isinstance(item.get("asset_name"), str) and item["asset_name"].strip():
            entry["asset_name"] = item["asset_name"].strip()[:150]
        cleaned.append(entry)
    return cleaned


def match_detected_assets_to_catalog(detected_assets, catalog_assets):
    """Attach matching catalog Asset_ID and Asset_Name to each detected asset."""
    if not detected_assets or not catalog_assets:
        return detected_assets
    by_id = {a.Asset_ID: a for a in catalog_assets}
    matched = []
    for item in detected_assets:
        entry = dict(item)
        if entry.get("asset_id") in by_id:
            cat = by_id[entry["asset_id"]]
            entry["asset_name"] = cat.Asset_Name
            matched.append(entry)
            continue
        kind = entry.get("kind", "")
        spec = DETECTED_ASSET_DEFAULTS.get(kind, {})
        keywords = spec.get("keywords", ())
        candidates = [
            a for a in catalog_assets
            if any(kw in (a.Asset_Name or "").lower() for kw in keywords)
        ]
        if not candidates and kind == "rect_table":
            candidates = [a for a in catalog_assets if "table" in (a.Asset_Name or "").lower()]
        chosen = None
        if candidates:
            # Prefer closest footprint size (e.g. Stage Platform Small vs Large)
            target_area = (entry.get("width") or 1.0) * (entry.get("height") or 1.0)
            chosen = min(
                candidates,
                key=lambda a: abs((float(a.Asset_Width or 1.0) * float(a.Asset_Length or 1.0)) - target_area),
            )
        if chosen is not None:
            entry["asset_id"] = chosen.Asset_ID
            entry["asset_name"] = chosen.Asset_Name
        matched.append(entry)
    return matched


def sanitize_ai_blueprint_result(result):
    """Sanitize a raw Gemini blueprint layout response before compilation."""
    if not isinstance(result, dict) or not isinstance(result.get("geometry"), dict):
        return result
    out = copy.deepcopy(result)
    notes = out.get("notes") if isinstance(out.get("notes"), list) else []
    out["geometry"] = sanitize_ai_geometry(out["geometry"], notes=notes)
    out["notes"] = notes
    w = out["geometry"].get("width", 20.0)
    h = out["geometry"].get("height", 15.0)
    out["detected_assets"] = sanitize_detected_assets(out.get("detected_assets"), w, h)
    return out
