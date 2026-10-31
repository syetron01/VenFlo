"""Evidence checks for AI blueprint drafts. Valid topology is not image fidelity."""
import re
from difflib import SequenceMatcher

import cv2
import numpy as np


def _name(value):
    return " ".join(re.findall(r"[a-z0-9]+", str(value or "").lower()))


def _same_room(left, right):
    a, b = _name(left), _name(right)
    return bool(a and b) and (a == b or SequenceMatcher(None, a, b).ratio() >= .82)


def _box(value):
    if not isinstance(value, (list, tuple)) or len(value) != 4:
        return None
    try:
        coords = [float(v) for v in value]
    except (TypeError, ValueError):
        return None
    x0, y0, x1, y1 = coords
    if not (0 <= x0 < x1 <= 1000 and 0 <= y0 < y1 <= 1000):
        return None
    return [round(v, 1) for v in coords]


def _area_m2(text):
    value = str(text or "").lower().replace(",", "")
    match = re.search(r"\b(\d+(?:\.\d+)?)\s*(sq\.?\s*ft\.?|sqft|ft\s*2|ft²|square\s*feet|sq\.?\s*m\.?|sqm|m\s*2|m²|square\s*met(?:er|re)s?)\b", value)
    if not match:
        return None
    number = float(match.group(1))
    if not 0 < number < 1_000_000:
        return None
    unit = match.group(2)
    return round(number * (0.09290304 if "ft" in unit or "feet" in unit else 1), 2)


def clean_evidence(raw):
    """Keep only visible, positioned source labels; never trust model-made areas."""
    if not isinstance(raw, dict):
        return {"rooms": [], "openings": [], "plan_bounds": None,
                "issues": ["Source labels could not be read."]}
    rooms = []
    seen = set()
    for item in raw.get("rooms", [])[:100] if isinstance(raw.get("rooms"), list) else []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()[:100]
        bounds = _box(item.get("box"))
        if not name or not bounds:
            continue
        key = (_name(name), tuple(bounds))
        if key in seen:
            continue
        seen.add(key)
        area_text = str(item.get("area_text") or "").strip()[:80]
        rooms.append({"name": name, "box": bounds, "area_text": area_text,
                      "area_m2": _area_m2(area_text)})
    issues = raw.get("issues") if isinstance(raw.get("issues"), list) else []
    openings = []
    for item in raw.get("openings", [])[:200] if isinstance(raw.get("openings"), list) else []:
        if isinstance(item, dict) and item.get("kind") in ("door", "window", "passage"):
            bounds = _box(item.get("box"))
            if bounds:
                openings.append({"kind": item["kind"], "box": bounds})
    return {"rooms": rooms, "openings": openings, "plan_bounds": _box(raw.get("plan_bounds")),
            "issues": [str(item)[:300] for item in issues[:20]]}


def wall_image_support(geometry, bounds, image_data):
    """Estimate wall-to-ink agreement, without assuming a specific drawing style.

    This is advisory only: a wall centreline can be blank between double strokes,
    and some drawings use light or coloured lines.
    """
    if not bounds or not image_data or not geometry.get("floorplan"):
        return None
    graph = geometry["floorplan"]
    nodes = {node.get("id"): node for node in graph.get("nodes", []) if isinstance(node, dict)}
    walls = graph.get("walls") or []
    if not walls or not geometry.get("width") or not geometry.get("height"):
        return None
    pixels = cv2.imdecode(np.frombuffer(image_data, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    if pixels is None:
        return None
    image_h, image_w = pixels.shape
    dark = (pixels < 210).astype(np.uint8)
    distance = cv2.distanceTransform(1 - dark, cv2.DIST_L2, 3)
    x0, y0, x1, y1 = bounds
    left, right = x0 * image_w / 1000, x1 * image_w / 1000
    top, bottom = y0 * image_h / 1000, y1 * image_h / 1000
    tolerance = max(3, min(10, round(min(image_w, image_h) * .005)))
    sampled = supported = 0
    for wall in walls[:500]:
        a, b = nodes.get(wall.get("start")), nodes.get(wall.get("end"))
        if not a or not b:
            continue
        try:
            ax = left + float(a["x"]) / geometry["width"] * (right - left)
            ay = top + float(a["y"]) / geometry["height"] * (bottom - top)
            bx = left + float(b["x"]) / geometry["width"] * (right - left)
            by = top + float(b["y"]) / geometry["height"] * (bottom - top)
        except (TypeError, ValueError, ZeroDivisionError, KeyError):
            continue
        length = np.hypot(bx - ax, by - ay)
        if length < 30:
            continue
        count = min(100, max(8, int(length / 8)))
        for fraction in np.linspace(.08, .92, count):
            px = round(ax + (bx - ax) * fraction)
            py = round(ay + (by - ay) * fraction)
            if 0 <= px < image_w and 0 <= py < image_h:
                sampled += 1
                supported += distance[py, px] <= tolerance
    if sampled < 30:
        return None
    return {"fraction": round(supported / sampled, 2), "sample_count": sampled,
            "tolerance_px": tolerance}


def assess_blueprint(geometry, evidence, usable_area_m2, image_data=None):
    """Block gross omissions and contradictions; leave uncertain readings for review."""
    evidence = clean_evidence(evidence)
    graph = geometry.get("floorplan") or {}
    generated = graph.get("spaces") or []
    sources = evidence["rooms"]
    unique_sources = [room for room in sources if _name(room["name"])]
    matched = [source for source in unique_sources if any(_same_room(source["name"], room.get("name")) for room in generated)]
    blockers = []
    warnings = []
    missing = [room["name"] for room in unique_sources if room not in matched]
    if len(unique_sources) >= 4 and len(generated) < len(unique_sources) * .6:
        blockers.append({"code": "rooms_omitted", "message":
                         f"The source shows {len(unique_sources)} named spaces, but the draft contains only {len(generated)}. Add the missing rooms before using this plan."})
    elif len(unique_sources) >= 4 and len(matched) < len(unique_sources) * .5:
        blockers.append({"code": "room_labels_mismatch", "message":
                         "Most room names read from the source do not appear in the draft. Check the walls and room labels."})
    elif missing:
        warnings.append({"code": "room_labels_to_verify", "message":
                         f"Check these source labels against the draft: {', '.join(missing[:6])}."})

    usable = float(usable_area_m2 or 0)
    for source in unique_sources:
        area = source["area_m2"]
        if area is None or usable <= 0:
            continue
        matched_active = any(_same_room(source["name"], room.get("name")) and room.get("active", True)
                             for room in generated)
        if matched_active and area > usable * 1.25:
            blockers.append({"code": "printed_area_exceeds_draft", "message":
                             f"{source['name']} is labelled {source['area_text']} (about {area:g} m²), larger than the draft's {usable:g} m² available floor. Check the scale and room outline."})
            break
    if not sources:
        warnings.append({"code": "source_labels_unreadable", "message":
                         "Source room labels could not be checked automatically. Compare every room and dimension with the image."})
    if not evidence["plan_bounds"]:
        warnings.append({"code": "overlay_alignment_unverified", "message":
                         "The source-to-draft alignment could not be established automatically. Compare the two views side by side."})
    source_openings = evidence["openings"]
    draft_openings = graph.get("openings") or []
    if len(source_openings) >= 3 and len(draft_openings) < len(source_openings) * .6:
        warnings.append({"code": "openings_to_verify", "message":
                         f"The source pass identified {len(source_openings)} opening symbols, but the draft contains {len(draft_openings)}. Check doors, windows and passages against the drawing."})
    image_support = wall_image_support(geometry, evidence["plan_bounds"], image_data)
    if image_support and image_support["fraction"] < .35:
        warnings.append({"code": "wall_alignment_low", "message":
                         "Many traced walls do not line up with visible drawing strokes. Check the overlay and correct the wall positions."})
    return {"status": "blocked" if blockers else "needs_review" if warnings else "ready",
            "blockers": blockers, "warnings": warnings,
            "missing_room_names": missing,
            "source_room_count": len(unique_sources), "generated_room_count": len(generated),
            "source_opening_count": len(source_openings), "generated_opening_count": len(draft_openings),
            "evidence": evidence, "wall_image_support": image_support}
