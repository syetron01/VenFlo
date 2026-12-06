"""Arrival destinations and counts shared by both simulation solvers."""

import math
import random

from shapely.geometry import Point
from app.venue_geometry import opening_inside
from app.simulation.quality import SimulationGeometryError

STANDING_RADIUS = 0.55
STANDING_SPACING = 1.0
DOOR_KEEP_CLEAR = 3.0


def validate_arrival_capacity(requested, seats, standing):
    """Reject an impossible destination plan before spending time on physics.

    Standing spots are reserved for the run; they do not become available as
    people settle. Changing the release window cannot resolve this shortfall.
    This is model capacity under its spacing assumptions, not legal capacity.
    """
    capacity = seats + standing
    if requested > capacity:
        raise SimulationGeometryError(
            f"Arrival & Settling has destinations for only {capacity} of {requested} people "
            f"under the current simulation spacing ({seats} seats and {standing} standing spots). "
            f"{requested - capacity} people have no destination. Reduce the population to "
            f"{capacity} or adjust the layout to add accessible seating or clear standing space. "
            "Changing the Arrival Period will not add space.")


def door_point(door, w, h, inset=0.6):
    return opening_inside(door, w, h, inset)


def arrival_space(walkable, entrance, w, h):
    """Body-clear floor connected to the entrance, including around furniture.

    Erosion can split a connected drawing at an impassably narrow gap. Only
    the component touching the entrance's inside approach can receive guests.
    """
    safe = walkable.buffer(-0.35)
    approach = Point(door_point(entrance, w, h))
    components = [part for part in getattr(safe, "geoms", [safe])
                  if part.geom_type == "Polygon" and not part.is_empty]
    return next((part for part in components if part.covers(approach)), None)


def standing_destinations(space, doors, w, h, seats, count, seed):
    """Unique, reproducible spots; callers validate any capacity shortfall.

    Do not project inaccessible points across furniture or recycle an occupied
    spot. A seeded grid reserves a clear band around every opening and around
    seats. Grid spacing is a planning assumption, not a legal capacity rule.
    """
    if space is None or count <= 0:
        return []
    step = max(STANDING_SPACING, math.sqrt(space.area / 50000))
    x0, y0, x1, y1 = space.bounds
    openings = [door_point(door, w, h) for door in doors]
    candidates = []
    for row in range(int((y1 - y0) / step)):
        for col in range(int((x1 - x0) / step)):
            x, y = x0 + (col + 0.5) * step, y0 + (row + 0.5) * step
            if (space.contains(Point(x, y))
                    and all(math.hypot(x - dx, y - dy) >= DOOR_KEEP_CLEAR for dx, dy in openings)
                    and all(math.hypot(x - sx, y - sy) >= 0.8 for sx, sy in seats)):
                candidates.append((x, y))
    random.Random(seed).shuffle(candidates)
    return candidates[:count]


def entry_positions(space, entrance, w, h):
    """Doorway threshold entry slots just inside the body-clear walkable boundary."""
    if space is None:
        return []
    cx, cy = opening_inside(entrance, w, h, 0.0)
    nx, ny = entrance.get("normal") or {
        "top": (0.0, 1.0),
        "bottom": (0.0, -1.0),
        "left": (1.0, 0.0),
        "right": (-1.0, 0.0),
    }[entrance.get("wall", "bottom")]
    tx, ty = -ny, nx
    half_w = max(0.3, min(0.9, float(entrance.get("width") or 1.2) * 0.5 - 0.15))
    laterals = sorted(
        {0.0, -half_w * 0.5, half_w * 0.5, -half_w, half_w},
        key=lambda v: (abs(v), v),
    )
    points = [
        (cx + tx * along + nx * depth, cy + ty * along + ny * depth)
        for depth in (0.45, 0.65, 0.85)
        for along in laterals
        if space.contains(Point(cx + tx * along + nx * depth, cy + ty * along + ny * depth))
    ]
    if points:
        return points
    # Fallback slightly deeper only if an obstacle crowds the immediate threshold.
    bx, by = door_point(entrance, w, h, inset=0.6)
    return [
        (bx + dx, by + dy)
        for dy in (-0.3, 0.0, 0.3)
        for dx in (-0.3, 0.0, 0.3)
        if space.contains(Point(bx + dx, by + dy))
    ]


def arrival_counts(requested, admitted, seated, standing, lost=0, no_target=0):
    return {"requested": requested, "admitted": admitted, "seated": seated,
            "standing": standing, "settling": max(0, admitted - seated - standing - lost),
            "waiting_to_enter": max(0, requested - admitted), "lost": lost,
            "without_standing_target": no_target}
