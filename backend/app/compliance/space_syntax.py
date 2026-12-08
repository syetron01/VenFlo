"""Space Syntax Engine — visibility (isovist) and spatial integration analysis.

Provides fast, deterministic, grid-based Space Syntax metrics on top of the
existing venue geometry and placed obstacles:
  1. Exit Sightline Visibility (isovist line-of-sight from walkable cells to exits)
  2. Spatial Integration & Isolated Pocket Ratio (8-connected graph depth)
  3. Candidate placement sightline/corridor penalty for Heuristic Auto-Resolve
"""

from collections import deque
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

from app.venue_geometry import placement_polygon

# Categories that obstruct sightlines and walkable space when placed.
DEFAULT_OCCLUDING_CATEGORIES = frozenset({
    "Furniture & Seating", "Structures", "Dynamic Assets",
    "stage", "booth", "furniture", "equipment", "barrier",
})


def _door_segment(door, w, h):
    segment = door.get("segment")
    if isinstance(segment, (list, tuple)) and len(segment) == 4:
        return (
            float(segment[0]),
            float(segment[1]),
            float(segment[2]),
            float(segment[3]),
        )
    half = float(door.get("width", 1.0)) / 2.0
    pos = float(door.get("position", 0.0))
    wall = door.get("wall")
    if wall == "bottom":
        return (pos - half, h, pos + half, h)
    if wall == "top":
        return (pos - half, 0.0, pos + half, 0.0)
    if wall == "left":
        return (0.0, pos - half, 0.0, pos + half)
    return (w, pos - half, w, pos + half)


def _inward_exit_point(door, w, h, floor=None):
    """Return a point slightly inside the room at the exit door midpoint."""
    ax, ay, bx, by = _door_segment(door, w, h)
    mx = (ax + bx) * 0.5
    my = (ay + by) * 0.5
    dx, dy = bx - ax, by - ay
    seg_len = math.hypot(dx, dy)
    if seg_len < 1e-9:
        return (mx, my)
    # Two unit normals to the door segment; pick the one inside the room/floor.
    nx, ny = -dy / seg_len, dx / seg_len
    step = 0.25
    c1 = (mx + nx * step, my + ny * step)
    c2 = (mx - nx * step, my - ny * step)
    if floor is not None:
        if floor.covers(Point(c1)):
            return c1
        if floor.covers(Point(c2)):
            return c2
    if 0.0 <= c1[0] <= w and 0.0 <= c1[1] <= h:
        return c1
    if 0.0 <= c2[0] <= w and 0.0 <= c2[1] <= h:
        return c2
    return (mx, my)


def analyze_space_syntax(
    w,
    h,
    doors,
    placements,
    floor=None,
    occluding_categories=DEFAULT_OCCLUDING_CATEGORIES,
):
    """Compute Space Syntax visibility and integration metrics for a venue layout.

    Returns a JSON-serializable summary dict:
      {
        "exit_visibility_pct": float,
        "mean_integration": float,
        "isolated_area_pct": float,
        "walkable_cells": int,
        "exit_sightlines": [{"id": str|None, "visibility_pct": float}, ...],
      }
    """
    w = max(float(w or 0.0), 1.0)
    h = max(float(h or 0.0), 1.0)
    cell = max(0.5, max(w, h) / 40.0)
    gx = max(1, int(math.ceil(w / cell)))
    gy = max(1, int(math.ceil(h / cell)))
    total_cells = gx * gy

    xs = (np.arange(gx, dtype=np.float64) + 0.5) * cell
    ys = (np.arange(gy, dtype=np.float64) + 0.5) * cell
    cx = np.tile(xs, gy)
    cy = np.repeat(ys, gx)
    half_c = cell * 0.5 - 1e-6
    cell_boxes = shapely.box(cx - half_c, cy - half_c, cx + half_c, cy + half_c)

    if floor is not None:
        shapely.prepare(floor)
        walkable = shapely.covers(floor, cell_boxes)
    else:
        walkable = (cx <= w) & (cy <= h)

    occluder_polys = [
        placement_polygon(p)
        for p in (placements or ())
        if p.get("category") in occluding_categories
    ]
    occluders = unary_union(occluder_polys) if occluder_polys else None
    if occluders is not None and not occluders.is_empty:
        shapely.prepare(occluders)
        walkable = walkable & (~shapely.intersects(occluders, cell_boxes))

    walkable_indices = np.flatnonzero(walkable)
    walkable_count = int(walkable_indices.size)
    if walkable_count == 0:
        return {
            "exit_visibility_pct": 0.0,
            "mean_integration": 0.0,
            "isolated_area_pct": 100.0,
            "walkable_cells": 0,
            "exit_sightlines": [],
        }

    # ---- 1. Exit Sightline Visibility (Isovist raycasting) ----
    exit_doors = [d for d in (doors or ()) if d.get("type") in ("entrance", "exit")]
    any_visible = np.zeros(walkable_count, dtype=bool)
    exit_sightlines = []
    w_cx = cx[walkable_indices]
    w_cy = cy[walkable_indices]

    floor_boundary = floor.boundary if floor is not None else None
    if floor_boundary is not None:
        shapely.prepare(floor_boundary)

    for idx_door, door in enumerate(exit_doors):
        ex, ey = _inward_exit_point(door, w, h, floor=floor)
        coords = np.empty((walkable_count, 2, 2), dtype=np.float64)
        coords[:, 0, 0] = w_cx
        coords[:, 0, 1] = w_cy
        coords[:, 1, 0] = ex
        coords[:, 1, 1] = ey
        rays = shapely.linestrings(coords)

        blocked_ray = np.zeros(walkable_count, dtype=bool)
        if occluders is not None and not occluders.is_empty:
            blocked_ray |= shapely.intersects(occluders, rays)
        if floor_boundary is not None:
            blocked_ray |= shapely.crosses(rays, floor_boundary)

        visible_here = ~blocked_ray
        any_visible |= visible_here
        vis_pct = round(float(visible_here.sum()) * 100.0 / walkable_count, 1)
        exit_sightlines.append({
            "id": door.get("id") or f"exit-{idx_door + 1}",
            "visibility_pct": vis_pct,
        })

    exit_visibility_pct = round(float(any_visible.sum()) * 100.0 / walkable_count, 1)

    # ---- 2. Spatial Integration & Dead-End Isolation (8-connected graph) ----
    depths = np.full(total_cells, -1, dtype=np.int32)
    queue = deque()
    if exit_doors:
        for door in exit_doors:
            ex, ey = _inward_exit_point(door, w, h, floor=floor)
            d2 = (w_cx - ex) ** 2 + (w_cy - ey) ** 2
            nearest_local = int(np.argmin(d2))
            seed_idx = int(walkable_indices[nearest_local])
            if depths[seed_idx] == -1:
                depths[seed_idx] = 0
                queue.append(seed_idx)
    else:
        seed_idx = int(walkable_indices[0])
        depths[seed_idx] = 0
        queue.append(seed_idx)

    neighbors = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1))
    while queue:
        cur = queue.popleft()
        ci, cj = cur % gx, cur // gx
        next_d = depths[cur] + 1
        for di, dj in neighbors:
            ni, nj = ci + di, cj + dj
            if 0 <= ni < gx and 0 <= nj < gy:
                n_idx = nj * gx + ni
                if walkable[n_idx] and depths[n_idx] == -1:
                    depths[n_idx] = next_d
                    queue.append(n_idx)

    w_depths = depths[walkable_indices]
    reachable = w_depths >= 0
    # Normalized topological closeness (1.0 near exits/hubs, 0.0 if unreachable),
    # weighted by local 8-neighbor connectivity so pinched 1-cell corridors drop
    # sharply instead of scoring as high as open rooms.
    closeness = np.where(
        reachable,
        1.0 / (1.0 + 0.08 * np.maximum(w_depths, 0) * cell),
        0.0,
    )

    # Local 8-neighbor degree per walkable cell to detect narrow/pinched corridors.
    degrees = np.zeros(walkable_count, dtype=np.float64)
    isolated_count = 0
    for pos_i, idx in enumerate(walkable_indices):
        if depths[idx] < 0:
            isolated_count += 1
            continue
        ci, cj = int(idx % gx), int(idx // gx)
        deg = 0
        for di, dj in neighbors:
            ni, nj = ci + di, cj + dj
            if 0 <= ni < gx and 0 <= nj < gy and walkable[nj * gx + ni]:
                deg += 1
        degrees[pos_i] = deg
        if deg <= 2:
            isolated_count += 1

    mean_integration = round(float((closeness * (degrees / 8.0)).mean()), 3)
    isolated_area_pct = round(isolated_count * 100.0 / walkable_count, 1)

    return {
        "exit_visibility_pct": exit_visibility_pct,
        "mean_integration": mean_integration,
        "isolated_area_pct": isolated_area_pct,
        "walkable_cells": walkable_count,
        "exit_sightlines": exit_sightlines,
    }


def sightline_corridor_penalty(x, y, placement, doors, w, h, floor=None):
    """Fast [0.0, 1.0] Space Syntax penalty for Auto-Resolve candidate scoring.

    Penalizes spots that sit inside an exit door's primary sightline cone
    (within 4.0 m of the exit opening) or bisect the room's central spine.
    """
    cand_poly = placement_polygon({**placement, "x": x, "y": y})
    penalty = 0.0
    exit_doors = [d for d in (doors or ()) if d.get("type") in ("entrance", "exit")]

    for door in exit_doors:
        ax, ay, bx, by = _door_segment(door, w, h)
        ex, ey = _inward_exit_point(door, w, h, floor=floor)
        # Project a 4.0m primary sightline cone inward from the door center.
        mx, my = (ax + bx) * 0.5, (ay + by) * 0.5
        vx, vy = ex - mx, ey - my
        vlen = math.hypot(vx, vy)
        if vlen > 1e-9:
            ux, uy = vx / vlen, vy / vlen
            sight_ray = LineString([(mx, my), (mx + ux * 4.0, my + uy * 4.0)])
            if cand_poly.intersects(sight_ray.buffer(max(0.45, float(door.get("width", 1.0)) * 0.45))):
                penalty += 0.7
                break

    # Light tie-breaker against sitting directly across the room's centerlines.
    pcx = x + float(placement.get("w", 1.0)) * 0.5
    pcy = y + float(placement.get("h", 1.0)) * 0.5
    if 0.35 * w <= pcx <= 0.65 * w and 0.35 * h <= pcy <= 0.65 * h:
        penalty += 0.15

    return min(1.0, penalty)
