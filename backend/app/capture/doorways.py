"""Locate detected thresholds on the rectangular capture plan."""

import math

from app.capture.measure import CORNER_TARGETS
from app.capture.vision import polygon_vertical_bounds

PLAN_WALL = {"front": "bottom", "back": "top", "left": "left", "right": "right"}
PHOTO_DOOR_PREFIX = "photo-door-"


def _threshold_fractions(floor_span, base, size):
    width, height = size

    def pixels(point):
        y, x = point
        return x * width / 1000, y * height / 1000

    (x0, y0), (x1, y1) = map(pixels, sorted(floor_span, key=lambda point: point[1]))
    dx, dy = x1 - x0, y1 - y0
    length = math.hypot(dx, dy)
    if dx < 0.1 * width:
        return None
    fractions = []
    for x, y in map(pixels, base):
        offset = abs((x - x0) * dy - (y - y0) * dx) / length
        fraction = ((x - x0) * dx + (y - y0) * dy) / length**2
        if offset > min(length * 0.08, height * 0.025) or not 0 <= fraction <= 1:
            return None
        fractions.append(fraction)
    return sorted(fractions)


def _outline_fractions(points, base, size):
    """Use the visible face-on wall outline if floor junction marks are missing."""
    width, height = size
    left = min(x for x, _ in points)
    right = max(x for x, _ in points)
    span = right - left
    if span < width * 0.1:
        return None
    fractions = []
    for y, x in base:
        px, py = x * width / 1000, y * height / 1000
        bounds = polygon_vertical_bounds(points, px)
        if bounds is None or abs(bounds[1] - py) > height * 0.035:
            return None
        fractions.append((px - left) / span)
    return sorted(fractions)


def _overlaps(first, second):
    if first.get("wall") != second.get("wall"):
        return False
    try:
        return abs(first["position"] - second["position"]) < (first["width"] + second["width"]) / 2
    except (KeyError, TypeError):
        return False


def locate_doorways(segmentation, per_photo_walls, sizes, width, depth):
    """Map complete, face-on thresholds to distances along their host walls."""
    candidates = []
    walls_needing_review = set()
    for slot, photo in segmentation.items():
        spans = {wall["label"]: wall.get("floor_span") for wall in photo["walls"]}
        facing_walls = {wall["label"]: wall["span"]["points"] for wall in per_photo_walls[slot]
                        if wall["orientation"] == "facing" and not wall["clipped"]}
        for detected in photo.get("doorways", []):
            wall = detected["wall"]
            span = spans.get(wall)
            fractions = None
            if wall in facing_walls:
                if span:
                    fractions = _threshold_fractions(span, detected["base"], sizes[slot])
                else:
                    fractions = _outline_fractions(facing_walls[wall], detected["base"], sizes[slot])
            wall_length = width if wall in ("front", "back") else depth
            opening_width = round((fractions[1] - fractions[0]) * wall_length, 2) if fractions else 0
            if not 0.4 <= opening_width <= 5:
                walls_needing_review.add(wall)
                continue
            center = sum(fractions) / 2
            if wall in ("front", "left"):
                center = 1 - center
            position = round(center * wall_length, 2)
            position = min(wall_length - opening_width / 2, max(opening_width / 2, position))
            candidates.append((wall != CORNER_TARGETS[slot], {
                "wall": PLAN_WALL[wall], "position": position, "width": opening_width,
                "type": "standard", "style": detected["style"], "hinge": "left", "swing": "inward",
            }))

    doors = []
    # Prefer the shot aimed at that wall when multiple photos show an opening.
    for _, candidate in sorted(candidates, key=lambda entry: entry[0]):
        if not any(_overlaps(candidate, door) for door in doors):
            doors.append(candidate)
    doors.sort(key=lambda door: (door["wall"], door["position"]))
    for index, door in enumerate(doors, 1):
        door["id"] = f"{PHOTO_DOOR_PREFIX}{door['wall']}-{index}"
    return doors, sorted(walls_needing_review)


def apply_doorways(custom, detected):
    """Replace photo-generated doors and keep planner-authored openings."""
    existing = custom.get("doors") or []
    provenance = custom.get("capture_provenance")
    if isinstance(provenance, dict) and provenance.get("kind") == "photos":
        old_width = float(custom.get("width") or 0)
        legacy = {
            "d1": ("bottom", round(old_width / 2, 2), 1.2, "entrance", "inward"),
            "d2": ("top", round(old_width * 0.75, 2), 0.91, "exit", "outward"),
        }
        fields = ("wall", "position", "width", "type", "swing")
        existing = [door for door in existing
                    if not str(door.get("id", "")).startswith(PHOTO_DOOR_PREFIX)
                    and tuple(door.get(field) for field in fields) != legacy.get(door.get("id"))]
    return [*existing, *(door for door in detected
                         if not any(_overlaps(door, saved) for saved in existing))]
