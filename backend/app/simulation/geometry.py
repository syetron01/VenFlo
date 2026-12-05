"""Geometry checks shared by the two production solvers."""
import math

from shapely.geometry import Polygon, box
from shapely.ops import unary_union

from app.simulation.quality import SimulationGeometryError
from app.venue_geometry import room_polygon, placement_polygon


def build_walkable_geometry(w, h, placements, corners, boundary=None):
    """Preserve every obstacle; never drop a room component to make a run work."""
    holes = []
    try:
        room = room_polygon(w, h, boundary)
        for placement in placements:
            p = placement
            hole = placement_polygon(p).intersection(room)
            if not hole.is_empty and hole.area > 1e-9:
                holes.extend(part for part in getattr(hole, "geoms", [hole]) if part.geom_type == "Polygon")
        walkable = room.difference(unary_union(holes)) if holes else room
        walkable = walkable.buffer(0)
        if walkable.geom_type == "MultiPolygon":
            raise SimulationGeometryError(
                "Obstacles split the venue into disconnected areas. Revise the layout; "
                "this engine cannot simulate all components in one run.")
        if walkable.is_empty or walkable.area < 1.0:
            raise SimulationGeometryError("The layout has less than 1 square metre of walkable area.")
        return walkable, holes
    except SimulationGeometryError:
        raise
    except ValueError as exc:
        raise SimulationGeometryError(str(exc)) from exc
    except Exception as exc:
        raise SimulationGeometryError("The obstacle geometry could not be constructed. Revise the layout.") from exc


def exit_stage_polygon(door, w, h):
    """The solver's inset exit rectangle, in the door's actual opening."""
    if door.get("segment") and not door.get("wall"):
        return _edge_region(door, .15, .45, .05)
    p, hw = door["position"], door["width"] / 2
    wall = door.get("wall", "bottom")
    length = w if wall in ("top", "bottom") else h
    lo, hi = max(0.15, p - hw + 0.05), min(length - 0.15, p + hw - 0.05)
    if hi <= lo:
        mid = min(max(p, 0.15), length - 0.15)
        lo, hi = mid - 0.2, mid + 0.2
    return {
        "bottom": box(lo, h - 0.45, hi, h - 0.15),
        "top": box(lo, 0.15, hi, 0.45),
        "left": box(0.15, lo, 0.45, hi),
        "right": box(w - 0.45, lo, w - 0.15, hi),
    }.get(wall)


def door_approach(door, w, h):
    """Strip from the inset exit rectangle through to the physical doorway."""
    if door.get("segment") and not door.get("wall"):
        return _edge_region(door, 0, .45, .05)
    nominal = exit_stage_polygon(door, w, h)
    if nominal is None:
        raise SimulationGeometryError("An exit has an unsupported wall position.")
    x0, y0, x1, y1 = nominal.bounds
    return {
        "bottom": box(x0, y0, x1, h), "top": box(x0, 0, x1, y1),
        "left": box(0, y0, x1, y1), "right": box(x0, y0, w, y1),
    }[door.get("wall", "bottom")]


def exit_stage_regions(door, w, h, walkable, agent_radius=0.25):
    """Use only full-depth clear segments that fit the model's body diameter.

    Shared by readiness and the actual solver: a clear inset pocket in front
    of an obstacle is not an escape route through the doorway behind it.
    """
    if door.get("segment") and not door.get("wall"):
        # Project to the opening's local tangent/inward coordinates and reuse
        # the same full-depth clearance test as legacy rectangular walls.
        from shapely.affinity import affine_transform
        x0, y0, x1, y1 = door["segment"]
        length = math.hypot(x1 - x0, y1 - y0)
        ux, uy = (x1 - x0) / length, (y1 - y0) / length
        nx, ny = door["normal"]
        local = affine_transform(walkable, [ux, uy, nx, ny, .15-ux*x0-uy*y0, -nx*x0-ny*y0])
        regions, obstructed = exit_stage_regions(
            {"wall": "top", "position": length / 2 + .15, "width": length}, length + .3, h, local, agent_radius)
        return [affine_transform(r, [ux, nx, uy, ny, x0-.15*ux, y0-.15*uy]) for r in regions], obstructed
    nominal = exit_stage_polygon(door, w, h)
    approach = door_approach(door, w, h)
    x0, y0, x1, y1 = nominal.bounds
    horizontal = door.get("wall", "bottom") in ("top", "bottom")
    lo, hi = (x0, x1) if horizontal else (y0, y1)
    obstruction = approach.difference(walkable)
    pieces = list(getattr(obstruction, "geoms", [obstruction]))
    intervals = []
    for piece in pieces:
        if piece.is_empty or piece.area < 1e-10:
            continue
        bounds = piece.bounds
        start, end = (bounds[0], bounds[2]) if horizontal else (bounds[1], bounds[3])
        intervals.append((max(lo, start - 1e-6), min(hi, end + 1e-6)))
    gaps, cursor = [], lo
    for start, end in sorted(intervals):
        if start > cursor:
            gaps.append((cursor, start))
        cursor = max(cursor, end)
    if cursor < hi:
        gaps.append((cursor, hi))
    regions = []
    for start, end in gaps:
        if end - start < 2 * agent_radius:
            continue
        region = box(start, y0, end, y1) if horizontal else box(x0, start, x1, end)
        if walkable.contains(region):
            regions.append(region)
    return regions, bool(intervals) or not regions


def body_clear_exit_connectivity(walkable, exit_regions, agent_radius=0.25, min_area=0.05):
    """Verify every body-clear walkable component can reach at least one usable exit.

    Eroding `walkable` by `agent_radius` pinches off gaps narrower than the
    agent body diameter (`2 * agent_radius`), catching trapped interior pockets
    and split room components that un-eroded `walkable.buffer(0)` misses.
    """
    if not exit_regions:
        return {"connected": False, "reason": "no_usable_exits", "trapped_count": 0, "location": None}
    eroded = walkable.buffer(-agent_radius)
    if eroded.is_empty:
        return {"connected": False, "reason": "no_body_clear_space", "trapped_count": 1, "location": None}
    components = [
        part for part in getattr(eroded, "geoms", [eroded])
        if part.geom_type == "Polygon" and not part.is_empty and part.area >= min_area
    ]
    if not components:
        return {"connected": False, "reason": "no_body_clear_space", "trapped_count": 1, "location": None}

    exits_union = unary_union(exit_regions)
    reachable = [c for c in components if c.buffer(1e-6).intersects(exits_union)]
    trapped = [c for c in components if not c.buffer(1e-6).intersects(exits_union)]
    if not reachable or trapped:
        target = max(trapped or components, key=lambda c: c.area)
        pt = target.representative_point()
        return {
            "connected": False,
            "reason": "trapped_area" if reachable else "no_reachable_exit",
            "trapped_count": len(trapped) if reachable else len(components),
            "location": {"x": round(float(pt.x), 2), "y": round(float(pt.y), 2)},
        }
    return {"connected": True, "reason": None, "trapped_count": 0, "location": None}


EXTERIOR_DOOR_DEPTH = 2.0


def _edge_region(door, near, far, trim):
    x0, y0, x1, y1 = door["segment"]
    length = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    nx, ny = door["normal"]
    a, b = (x0 + ux * trim, y0 + uy * trim), (x1 - ux * trim, y1 - uy * trim)
    return Polygon([(a[0]+nx*near, a[1]+ny*near), (b[0]+nx*near, b[1]+ny*near),
                    (b[0]+nx*far, b[1]+ny*far), (a[0]+nx*far, a[1]+ny*far)])


def door_exterior_apron(door, w, h, depth=EXTERIOR_DOOR_DEPTH + 0.3):
    """Straight 2 m exterior corridor matching the full doorway width."""
    if not door.get("segment") or not door.get("normal"):
        from app.venue_geometry import enrich_opening
        door = enrich_opening(door, w, h)
    return _edge_region(door, -depth, 0.2, 0.0)


def arrival_exterior_apron(door, w, h, depth=EXTERIOR_DOOR_DEPTH + 1.0, pad=1.0):
    """Funnel-shaped exterior staging area that tapers smoothly to the doorway."""
    if not door.get("segment") or not door.get("normal"):
        from app.venue_geometry import enrich_opening
        door = enrich_opening(door, w, h)
    x0, y0, x1, y1 = door["segment"]
    length = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    nx, ny = door["normal"]
    a_out = (x0 - ux * pad - nx * depth, y0 - uy * pad - ny * depth)
    b_out = (x1 + ux * pad - nx * depth, y1 + uy * pad - ny * depth)
    b_door = (x1, y1)
    b_in = (x1 + nx * 0.2, y1 + ny * 0.2)
    a_in = (x0 + nx * 0.2, y0 + ny * 0.2)
    a_door = (x0, y0)
    return Polygon([a_out, b_out, b_door, b_in, a_in, a_door]).buffer(0)


def exterior_entry_spawn_region(door, w, h, depth=EXTERIOR_DOOR_DEPTH):
    """Exterior staging zone 0.45 m..2.0 m outside the entrance inside the funnel."""
    apron = arrival_exterior_apron(door, w, h, depth=depth + 0.3)
    band = _edge_region(door, -(depth + 0.05), -0.5, -0.4)
    return band.intersection(apron)


def exterior_exit_stage_regions(door, w, h, interior_walkable, depth=EXTERIOR_DOOR_DEPTH, agent_radius=0.25):
    """Check interior doorway clearance, then place exit stage 2 m outside."""
    regions, obstructed = exit_stage_regions(door, w, h, interior_walkable, agent_radius)
    if not regions:
        return [], obstructed
    if not door.get("segment") or not door.get("normal"):
        from app.venue_geometry import enrich_opening
        door = enrich_opening(door, w, h)
    return [_edge_region(door, -(depth + 0.15), -(depth - 0.15), 0.05)], obstructed
