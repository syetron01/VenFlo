"""
Compliance endpoints — Fire Code Rules, Violations, Rule Engine, NLP, Preliminary RA 9514 Report.
Prefix: /compliance

The rule engine is deterministic and explainable (see COMPLIANCE-ENGINE.md):
every check reads the active FireCodeRule rows and the project's blueprint
(Proj_CustomDimensions) + placements, and emits violations with meter
coordinates on the floor plan.
"""

import heapq
import io
import json
import math
import re
from datetime import datetime, timezone

import anyio
import numpy as np
import shapely
try:
    from scipy.sparse import csr_matrix as _csr_matrix
    from scipy.sparse.csgraph import dijkstra as _scipy_dijkstra
except ImportError:
    _csr_matrix = None
    _scipy_dijkstra = None
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, or_
from sqlalchemy.exc import InvalidRequestError
from app.compliance.audit import collect_audit_data
from app.compliance.audit_pdf import build_audit_pdf
from app.compliance.space_syntax import analyze_space_syntax
from app.compliance.custom_rules import BUILTIN_METRICS, CUSTOM_METRIC_KEYS, evaluate_custom_rules
from app.compliance.deadend import analyze_dead_ends, dead_end_analysis_available
from app.compliance.seating import is_row_seating, seating_bounds
from app.models import (User, FireCodeRule, ComplianceViolation, Project, VenueType,
                        AssetPlacement, Asset, FireCodeArticle)
from app.schemas import FireCodeRuleOut, ViolationOut, AcknowledgeViolationRequest, NlpQueryRequest, NlpQueryResponse
from app.auth.middleware import get_current_user, require_premium
from app.occupancy import (OCCUPANCY_CLASSES, normalize_occupancy_class,
                           occupancy_label)
from app.ownership import get_owned_project
from app.venue_types import resolve_geometry
from app.venue_geometry import room_polygon, structural_floor, structural_placements, placement_polygon
from shapely.geometry import box, shape, Point, Polygon, LineString
from shapely.ops import unary_union
from database import get_db

router = APIRouter(prefix="/compliance", tags=["compliance"])


def _parse_json(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


# ========================================================================
# RULES
# ========================================================================
@router.get("/rules", response_model=list[FireCodeRuleOut])
async def list_rules(
    active_only: bool = True,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(FireCodeRule)
    if active_only:
        query = query.where(FireCodeRule.Frcode_IsActive == True)
    result = await db.execute(query.order_by(FireCodeRule.Frcode_Category, FireCodeRule.Frcode_Title))
    return [_rule_to_response(r) for r in result.scalars().all()]


@router.get("/occupancy-classes")
async def list_occupancy_classes(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Occupancy classifications the engine can actually check against.

    Each entry carries the live load factor from its FireCodeRule, so the UI can
    show a planner what the choice costs them in permitted occupancy instead of
    presenting four opaque labels. A classification with no active rule behind
    it is omitted rather than offered — an option nothing reads is how the
    original dropdown ended up inert.
    """
    result = await db.execute(
        select(FireCodeRule).where(
            FireCodeRule.Frcode_IsActive == True,
            FireCodeRule.Frcode_Metric == "Occupant_Load_Factor",
        )
    )
    factors = {r.Frcode_OccupancyClass: r for r in result.scalars().all()}
    out = []
    for code, meta in OCCUPANCY_CLASSES.items():
        rule = factors.get(code) or factors.get(None)
        if rule is None:
            continue
        out.append({
            **meta,
            "load_factor": float(rule.Frcode_Value),
            "unit": rule.Frcode_Unit,
            "citation": rule.Frcode_Section,
        })
    return out


# ========================================================================
# VIOLATIONS
# ========================================================================
@router.get("/projects/{proj_id}/violations", response_model=list[ViolationOut])
async def list_violations(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(ComplianceViolation).where(ComplianceViolation.Proj_ID == proj_id)
        .order_by(ComplianceViolation.Vltn_DetectedAt.desc())
    )
    return [_violation_to_response(v) for v in result.scalars().all()]


# ========================================================================
# RULE ENGINE
# ========================================================================

def _dist_point_segment(px, py, ax, ay, bx, by):
    """Distance from point (px,py) to segment (ax,ay)-(bx,by)."""
    abx, aby = bx - ax, by - ay
    apx, apy = px - ax, py - ay
    denom = abx * abx + aby * aby
    t = 0.0 if denom == 0 else max(0.0, min(1.0, (apx * abx + apy * aby) / denom))
    cx, cy = ax + t * abx, ay + t * aby
    return math.hypot(px - cx, py - cy)


def _dist_point_rect(px, py, rx, ry, rw, rh):
    """Distance from point to axis-aligned rectangle."""
    dx = max(rx - px, 0.0, px - (rx + rw))
    dy = max(ry - py, 0.0, py - (ry + rh))
    return math.hypot(dx, dy)


def _obb_axes(deg):
    """Cosine/sine of a placement's rotation.

    Positive degrees turn clockwise, matching Konva (y-down): the canvas draws
    `AsstP_Rotation` with the same matrix, so the engine measures the shape the
    planner sees.
    """
    r = math.radians(deg or 0.0)
    return math.cos(r), math.sin(r)


def _obb_corners(x, y, w, h, deg=0):
    """World corners of a placement's rotated footprint, top-left clockwise.

    AsstP_X/Y is the top-left of the UNROTATED box; rotation turns about the
    centre (LayoutEditor.jsx:800-810), so the corners are the local
    half-extents rotated into place around it.
    """
    cx, cy = x + w / 2.0, y + h / 2.0
    c, s = _obb_axes(deg)
    hw, hh = w / 2.0, h / 2.0
    return [
        (cx + dx * c - dy * s, cy + dx * s + dy * c)
        for dx, dy in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh))
    ]


def _dist_point_obb(px, py, x, y, w, h, deg=0):
    """Distance from a point to a rotated rectangle (0 inside)."""
    cx, cy = x + w / 2.0, y + h / 2.0
    c, s = _obb_axes(deg)
    dx, dy = px - cx, py - cy
    lx, ly = dx * c + dy * s, -dx * s + dy * c        # into the box's frame
    lx = min(max(lx, -w / 2.0), w / 2.0)
    ly = min(max(ly, -h / 2.0), h / 2.0)
    return math.hypot(px - (cx + lx * c - ly * s), py - (cy + lx * s + ly * c))


def _dist_segment_obb(ax, ay, bx, by, x, y, w, h, deg=0):
    """Exact minimum Euclidean distance from segment (ax,ay)-(bx,by) to a rotated rectangle."""
    cx, cy = x + w / 2.0, y + h / 2.0
    c, s = _obb_axes(deg)
    hw, hh = w / 2.0, h / 2.0

    # Transform segment endpoints into the OBB's local axis-aligned frame.
    dax, day = ax - cx, ay - cy
    dbx, dby = bx - cx, by - cy
    x0, y0 = dax * c + day * s, -dax * s + day * c
    x1, y1 = dbx * c + dby * s, -dbx * s + dby * c

    # Liang-Barsky slab intersection test against [-hw, hw] x [-hh, hh].
    sdx, sdy = x1 - x0, y1 - y0
    t0, t1 = 0.0, 1.0
    intersects = True
    for d, p, lo, hi in ((sdx, x0, -hw, hw), (sdy, y0, -hh, hh)):
        if abs(d) < 1e-12:
            if p < lo or p > hi:
                intersects = False
                break
        else:
            inv = 1.0 / d
            u0, u1 = (lo - p) * inv, (hi - p) * inv
            if u0 > u1:
                u0, u1 = u1, u0
            t0 = max(t0, u0)
            t1 = min(t1, u1)
            if t0 > t1:
                intersects = False
                break
    if intersects:
        return 0.0

    # Disjoint: min of endpoint-to-box distances and box-corner-to-segment distances.
    best = min(
        math.hypot(max(-hw - x0, 0.0, x0 - hw), max(-hh - y0, 0.0, y0 - hh)),
        math.hypot(max(-hw - x1, 0.0, x1 - hw), max(-hh - y1, 0.0, y1 - hh)),
    )
    for rx, ry in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)):
        d = _dist_point_segment(rx, ry, x0, y0, x1, y1)
        if d < best:
            best = d
    return best


def _project_poly(points, axis):
    dots = [px * axis[0] + py * axis[1] for px, py in points]
    return min(dots), max(dots)


def _obb_overlaps_cell(x0, y0, x1, y1, obb):
    """SAT test between an axis-aligned grid cell and a rotated rectangle.

    Strict separation (`<=`) deliberately matches the old axis-aligned overlap
    test, so a 0-degree OBB blocks exactly the cells a rect always blocked.
    """
    ox, oy, ow, oh, deg = obb
    c, s = _obb_axes(deg)
    poly = _obb_corners(ox, oy, ow, oh, deg)
    cell = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    for axis in ((1.0, 0.0), (0.0, 1.0), (c, s), (-s, c)):
        a0, a1 = _project_poly(poly, axis)
        b0, b1 = _project_poly(cell, axis)
        if a1 <= b0 or b1 <= a0:
            return False
    return True


def _polys_intersect(pa, pb):
    """Separating-axis test for two convex quads."""
    for poly in (pa, pb):
        n = len(poly)
        for i in range(n):
            x1, y1 = poly[i]
            x2, y2 = poly[(i + 1) % n]
            axis = (y1 - y2, x2 - x1)                 # edge normal
            a0, a1 = _project_poly(pa, axis)
            b0, b1 = _project_poly(pb, axis)
            if a1 <= b0 or b1 <= a0:
                return False
    return True


def _poly_min_distance(pa, pb):
    """Minimum distance between two convex quads (0 when they intersect)."""
    if _polys_intersect(pa, pb):
        return 0.0
    best = math.inf
    for poly, other in ((pa, pb), (pb, pa)):
        m = len(other)
        for px, py in poly:
            for i in range(m):
                ax, ay = other[i]
                bx, by = other[(i + 1) % m]
                d = _dist_point_segment(px, py, ax, ay, bx, by)
                if d < best:
                    best = d
    return best


def _aisle_gap(ax, ay, aw, ah, arot, bx, by, bw, bh, brot):
    """Width of the passage between two placements, rotation included.

    Axis-aligned pairs keep the exact `_rect_gap` semantics (diagonal
    neighbours form no aisle). A pair with a rotated partner is measured as the
    minimum clearance between the two footprints — the distance a person would
    actually have to squeeze through.
    """
    if int(round(arot or 0)) % 180 == 0 and int(round(brot or 0)) % 180 == 0:
        return _rect_gap(ax, ay, aw, ah, bx, by, bw, bh)
    d = _poly_min_distance(_obb_corners(ax, ay, aw, ah, arot),
                           _obb_corners(bx, by, bw, bh, brot))
    return None if d <= 1e-9 else d


def _door_center(door, w, h):
    segment = door.get("segment")
    if isinstance(segment, (list, tuple)) and len(segment) == 4:
        return ((float(segment[0]) + float(segment[2])) / 2.0,
                (float(segment[1]) + float(segment[3])) / 2.0)
    return {
        "bottom": (door["position"], h),
        "top": (door["position"], 0.0),
        "left": (0.0, door["position"]),
        "right": (w, door["position"]),
    }.get(door.get("wall"), (w / 2, h / 2))


def _door_segment(door, w, h):
    """Segment endpoints of the door opening along its wall.

    A template may place an opening on an irregular boundary edge; the loader
    enriches such doors with explicit `segment` endpoints, which win over the
    wall-name mapping so every check measures the real opening.
    """
    segment = door.get("segment")
    if isinstance(segment, (list, tuple)) and len(segment) == 4:
        return (float(segment[0]), float(segment[1]),
                float(segment[2]), float(segment[3]))
    half = door["width"] / 2
    p = door["position"]
    wall = door.get("wall")
    if wall == "bottom":
        return (p - half, h, p + half, h)
    if wall == "top":
        return (p - half, 0.0, p + half, 0.0)
    if wall == "left":
        return (0.0, p - half, 0.0, p + half)
    return (w, p - half, w, p + half)


def _closest_point_on_segment(px, py, segment):
    ax, ay, bx, by = segment
    length_sq = (bx - ax) ** 2 + (by - ay) ** 2
    if length_sq == 0:
        return ax, ay
    t = max(0.0, min(1.0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length_sq))
    return ax + t * (bx - ax), ay + t * (by - ay)


# ---- Travel-distance grid -------------------------------------------------
# 0.25 m cells: the narrowest legal aisle (1.12 m, fr2) is still four cells
# across, so the flood fill can path through any passage a person could
# actually use, and a 20x15 m room is only 80x60 = 4,800 cells.
TRAVEL_CELL = 0.25

# Placement categories that physically block walking. Wall-mounted signage and
# safety equipment do not obstruct a route — same rule fr2 and fr3 apply.
BLOCKING_CATEGORIES = ("Furniture & Seating", "Structures", "Dynamic Assets")

_NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1))


def _build_blocked_grid(w, h, rects, obbs=(), cell=TRAVEL_CELL, floor=None):
    """Rasterize floor boundaries, axis-aligned rects, and rotated OBBs into a (gy, gx) bool ndarray."""
    gx = max(1, int(math.ceil(w / cell)))
    gy = max(1, int(math.ceil(h / cell)))
    blocked = np.zeros((gy, gx), dtype=bool)

    if floor is not None:
        xs = np.arange(gx, dtype=np.float64) * cell
        ys = np.arange(gy, dtype=np.float64) * cell
        bx0 = np.tile(xs, gy) + 1e-7
        by0 = np.repeat(ys, gx) + 1e-7
        bx1 = bx0 + (cell - 2e-7)
        by1 = by0 + (cell - 2e-7)
        shapely.prepare(floor)
        floor_covered = shapely.covers(floor, shapely.box(bx0, by0, bx1, by1))
        blocked |= (~floor_covered).reshape(gy, gx)

    for rx, ry, rw, rh in rects:
        if rw <= 0 or rh <= 0:
            continue
        i0 = max(0, int(math.floor(rx / cell)))
        while i0 < gx and rx >= (i0 + 1) * cell:
            i0 += 1
        i1 = min(gx, int(math.ceil((rx + rw) / cell)))
        while i1 > i0 and rx + rw <= (i1 - 1) * cell:
            i1 -= 1
        j0 = max(0, int(math.floor(ry / cell)))
        while j0 < gy and ry >= (j0 + 1) * cell:
            j0 += 1
        j1 = min(gy, int(math.ceil((ry + rh) / cell)))
        while j1 > j0 and ry + rh <= (j1 - 1) * cell:
            j1 -= 1
        if i0 < i1 and j0 < j1:
            blocked[j0:j1, i0:i1] = True

    for o in obbs:
        corners = _obb_corners(*o)
        xs_c = [c[0] for c in corners]
        ys_c = [c[1] for c in corners]
        i0 = max(0, int(math.floor(min(xs_c) / cell)))
        i1 = min(gx, int(math.ceil(max(xs_c) / cell)) + 1)
        j0 = max(0, int(math.floor(min(ys_c) / cell)))
        j1 = min(gy, int(math.ceil(max(ys_c) / cell)) + 1)
        for j in range(j0, j1):
            y0, y1 = j * cell, (j + 1) * cell
            for i in range(i0, i1):
                if not blocked[j, i] and _obb_overlaps_cell(i * cell, y0, (i + 1) * cell, y1, o):
                    blocked[j, i] = True

    return blocked, gx, gy


def _seed_distances(sources, free_flat, gx, gy, cell):
    """Vectorized initial distances from source segments to all unblocked cell centers."""
    free_idx = np.flatnonzero(free_flat)
    if not sources or free_idx.size == 0:
        return np.empty(0, dtype=np.int32), np.empty(0, dtype=np.float64)
    cx = ((free_idx % gx) + 0.5) * cell
    cy = ((free_idx // gx) + 0.5) * cell
    min_d = np.full(free_idx.size, np.inf, dtype=np.float64)
    for ax, ay, bx, by in sources:
        abx, aby = bx - ax, by - ay
        denom = abx * abx + aby * aby
        if denom == 0.0:
            d = np.hypot(cx - ax, cy - ay)
        else:
            t = np.clip(((cx - ax) * abx + (cy - ay) * aby) / denom, 0.0, 1.0)
            d = np.hypot(cx - (ax + t * abx), cy - (ay + t * aby))
        np.minimum(min_d, d, out=min_d)
    mask = min_d <= cell * 1.5
    return free_idx[mask], min_d[mask]


def _distance_field(w, h, sources, rects, obbs=(), cell=TRAVEL_CELL, floor=None, precomputed_blocked=None):
    """Walking distance from every walkable point to the nearest source.

    RA 9514 s 10.2.6 measures travel distance along the *path of travel*, so a
    route that has to wrap around a stage must be measured the long way round.
    Straight-line distance always under-reports, which is the unsafe direction
    for a life-safety check: it passes layouts a real inspection would fail.

    `sources` are segments (x1, y1, x2, y2) — a door opening, or a degenerate
    point segment for something like an extinguisher.

    `rects` are axis-aligned (x, y, w, h) obstacles; `obbs` are rotated
    placements (x, y, w, h, rotation) — the same box model as
    `_load_engine_inputs`, blocked by SAT so a rotated wall is not slipped
    through by a cell grid that only knew rectangles.

    8-neighbour Dijkstra over a uniform grid, diagonal steps costing
    cell*sqrt(2). That overestimates a true Euclidean path by at most ~8% on a
    long diagonal run. The bias is conservative — it never reports a route as
    shorter than it is — which is the safe direction to be wrong in here.

    Returns (dist, blocked, gx, gy, cell). `dist` and `blocked` are flat gx*gy
    lists; dist holds metres, or math.inf where the cell is blocked or walled
    off from every source.
    """
    if precomputed_blocked is not None:
        blocked_2d = precomputed_blocked
        gy, gx = blocked_2d.shape
    else:
        blocked_2d, gx, gy = _build_blocked_grid(w, h, rects, obbs=obbs, cell=cell, floor=floor)

    total = gx * gy
    blocked_flat = blocked_2d.ravel()
    free_2d = ~blocked_2d
    seed_indices, seed_dists = _seed_distances(sources, free_2d.ravel(), gx, gy, cell)

    if seed_indices.size == 0:
        return [math.inf] * total, blocked_flat.tolist(), gx, gy, cell

    diag = cell * math.sqrt(2)

    if _csr_matrix is not None and _scipy_dijkstra is not None:
        idx_grid = np.arange(total, dtype=np.int32).reshape(gy, gx)
        src_parts = [np.full(seed_indices.size, total, dtype=np.int32)]
        dst_parts = [seed_indices.astype(np.int32, copy=False)]
        w_parts = [seed_dists]

        for di, dj, step_w in ((1, 0, cell), (-1, 0, cell), (0, 1, cell), (0, -1, cell)):
            x0, x1 = max(0, -di), gx - max(0, di)
            y0, y1 = max(0, -dj), gy - max(0, dj)
            if x0 >= x1 or y0 >= y1:
                continue
            valid = free_2d[y0:y1, x0:x1] & free_2d[y0 + dj:y1 + dj, x0 + di:x1 + di]
            s = idx_grid[y0:y1, x0:x1][valid]
            if s.size:
                src_parts.append(s)
                dst_parts.append(idx_grid[y0 + dj:y1 + dj, x0 + di:x1 + di][valid])
                w_parts.append(np.full(s.size, step_w, dtype=np.float64))

        for di, dj in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            x0, x1 = max(0, -di), gx - max(0, di)
            y0, y1 = max(0, -dj), gy - max(0, dj)
            if x0 >= x1 or y0 >= y1:
                continue
            valid = (
                free_2d[y0:y1, x0:x1]
                & free_2d[y0 + dj:y1 + dj, x0 + di:x1 + di]
                & free_2d[y0:y1, x0 + di:x1 + di]
                & free_2d[y0 + dj:y1 + dj, x0:x1]
            )
            s = idx_grid[y0:y1, x0:x1][valid]
            if s.size:
                src_parts.append(s)
                dst_parts.append(idx_grid[y0 + dj:y1 + dj, x0 + di:x1 + di][valid])
                w_parts.append(np.full(s.size, diag, dtype=np.float64))

        graph = _csr_matrix(
            (np.concatenate(w_parts), (np.concatenate(src_parts), np.concatenate(dst_parts))),
            shape=(total + 1, total + 1),
        )
        dist_arr = _scipy_dijkstra(graph, directed=True, indices=total)[:total]
        return dist_arr.tolist(), blocked_flat.tolist(), gx, gy, cell

    # Pure-Python fallback if scipy is unavailable.
    blocked = blocked_flat.tolist()
    dist = [math.inf] * total
    heap = []
    for idx, d0 in zip(seed_indices.tolist(), seed_dists.tolist()):
        dist[idx] = d0
        heap.append((d0, idx))
    heapq.heapify(heap)
    while heap:
        d, idx = heapq.heappop(heap)
        if d > dist[idx]:
            continue
        i, j = idx % gx, idx // gx
        for di, dj in _NEIGHBOURS:
            ni, nj = i + di, j + dj
            if not (0 <= ni < gx and 0 <= nj < gy):
                continue
            nidx = nj * gx + ni
            if blocked[nidx]:
                continue
            if di and dj and (blocked[j * gx + ni] or blocked[nj * gx + i]):
                continue
            nd = d + (diag if di and dj else cell)
            if nd < dist[nidx]:
                dist[nidx] = nd
                heapq.heappush(heap, (nd, nidx))
    return dist, blocked, gx, gy, cell


def _cell_center(idx, gx, cell):
    return (((idx % gx) + 0.5) * cell, ((idx // gx) + 0.5) * cell)


def _worst_reachable(dist, blocked):
    """Farthest walkable cell from the source set, and any walled-off area.

    Sampling only the four room corners misses the point that actually matters
    once furniture is in the way: an alcove behind a stage is routinely farther
    from an exit than any corner is. This scans every walkable cell instead.

    Returns (worst_distance, worst_idx, unreachable_count, unreachable_idx).
    """
    worst, worst_idx = 0.0, None
    unreachable, unreachable_idx = 0, None
    for idx, d in enumerate(dist):
        if blocked[idx]:
            continue
        if d == math.inf:
            unreachable += 1
            if unreachable_idx is None:
                unreachable_idx = idx
            continue
        if d > worst:
            worst, worst_idx = d, idx
    return worst, worst_idx, unreachable, unreachable_idx


def _downhill_path(dist, blocked, gx, gy, cell, start_idx):
    """Trace the actual egress route by walking the distance field downhill."""
    path, idx, seen = [], start_idx, set()
    while idx is not None and idx not in seen:
        seen.add(idx)
        path.append(_cell_center(idx, gx, cell))
        i, j = idx % gx, idx // gx
        best, best_idx = dist[idx], None
        for di, dj in _NEIGHBOURS:
            ni, nj = i + di, j + dj
            if not (0 <= ni < gx and 0 <= nj < gy):
                continue
            nidx = nj * gx + ni
            if blocked[nidx] or dist[nidx] == math.inf:
                continue
            if di and dj and (blocked[j * gx + ni] or blocked[nj * gx + i]):
                continue
            step = cell * (math.sqrt(2) if di and dj else 1)
            if dist[nidx] < best and abs(dist[nidx] + step - dist[idx]) <= 1e-6:
                best, best_idx = dist[nidx], nidx
        idx = best_idx
    return path


def _line_of_sight(p0, p1, blocked, gx, gy, cell, check_endpoint=True):
    """True when the straight segment from p0 to p1 stays inside unblocked cells."""
    x0, y0 = p0
    x1, y1 = p1
    dx, dy = x1 - x0, y1 - y0
    seg_len = math.hypot(dx, dy)
    if seg_len <= 1e-9:
        return True
    steps = max(1, int(math.ceil(seg_len / (cell * 0.25))))
    end_step = steps if check_endpoint else steps - 1
    for s in range(1, end_step + 1):
        t = s / steps
        x = x0 + dx * t
        y = y0 + dy * t
        i = int(x / cell)
        j = int(y / cell)
        if not (0 <= i < gx and 0 <= j < gy) or blocked[j * gx + i]:
            return False
    return True


def _smooth_path(points, blocked, gx, gy, cell):
    """String-pull a grid path using line-of-sight to remove 45-degree dog-legs."""
    if len(points) <= 2:
        return list(points)
    smoothed = [points[0]]
    anchor = 0
    last_idx = len(points) - 1
    while anchor < last_idx:
        # Walk backwards from the end to find the farthest visible vertex.
        next_idx = anchor + 1
        for candidate in range(last_idx, anchor + 1, -1):
            is_door_end = candidate == last_idx
            if _line_of_sight(points[anchor], points[candidate], blocked, gx, gy, cell,
                              check_endpoint=not is_door_end):
                next_idx = candidate
                break
        smoothed.append(points[next_idx])
        anchor = next_idx
    return smoothed


def _polyline_length(points):
    """Total Euclidean length of a polyline."""
    if len(points) < 2:
        return 0.0
    return sum(
        math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
        for i in range(1, len(points))
    )


def _simplify_path(points, tol=0.12):
    """Thin the traced route to a handful of vertices instead of one per cell.

    Ramer-Douglas-Peucker, not a local three-point filter: the route around an
    obstacle is often a gradual arc whose every individual vertex sits close to
    the line through its immediate neighbours. A local filter collapses that to
    a straight line that cuts through the very asset the detour avoided. RDP
    measures against the whole chord, so the arc survives.
    """
    if len(points) <= 2:
        return list(points)
    ax, ay = points[0]
    bx, by = points[-1]
    worst, wi = 0.0, 0
    for i in range(1, len(points) - 1):
        d = _dist_point_segment(points[i][0], points[i][1], ax, ay, bx, by)
        if d > worst:
            worst, wi = d, i
    if worst <= tol:
        return [points[0], points[-1]]
    return _simplify_path(points[:wi + 1], tol)[:-1] + _simplify_path(points[wi:], tol)


def _route_min_width(path, floor, rects, obbs, required, cell=TRAVEL_CELL):
    """Sample the free cross-section along a traced route, excluding endpoints.

    This describes the displayed route, not whether a different route could
    satisfy the aisle rule. The caller presents a narrow sample for review and
    leaves the statutory verdict to the dedicated aisle and exit checks.
    """
    margin = max(2, int(math.ceil(required / cell)))
    if len(path) <= margin * 2:
        return None
    obstacles = [box(x, y, x + w, y + h) for x, y, w, h in rects]
    obstacles.extend(Polygon(_obb_corners(x, y, w, h, rotation))
                     for x, y, w, h, rotation in obbs)
    free = floor.difference(unary_union(obstacles)) if obstacles else floor
    min_x, min_y, max_x, max_y = floor.bounds
    half_span = math.hypot(max_x - min_x, max_y - min_y) + required
    best = None

    def segments(geometry):
        if geometry.geom_type == "LineString":
            yield geometry
        elif hasattr(geometry, "geoms"):
            for part in geometry.geoms:
                yield from segments(part)

    for index in range(margin, len(path) - margin):
        x, y = path[index]
        dx = path[index + 1][0] - path[index - 1][0]
        dy = path[index + 1][1] - path[index - 1][1]
        length = math.hypot(dx, dy)
        if length == 0:
            continue
        nx, ny = -dy / length, dx / length
        section = LineString([(x - nx * half_span, y - ny * half_span),
                              (x + nx * half_span, y + ny * half_span)])
        center = Point(x, y)
        for segment in segments(free.intersection(section)):
            if segment.distance(center) <= 1e-6:
                width = segment.length
                if best is None or width < best[0]:
                    best = (width, x, y)
                break
    if best is None:
        return None
    display_digits = 2 if best[0] < required + 0.2 else 1
    return {"min_width_m": round(best[0], display_digits),
            "narrowest_at": [round(best[1], 2), round(best[2], 2)],
            "required_width_m": required,
            "width_status": "review" if best[0] + 1e-9 < required else "clear"}


def _rect_gap(ax, ay, aw, ah, bx, by, bw, bh):
    """Width of the walkable aisle between two axis-aligned rectangles.

    Returns None when the two rects do not form an aisle at all:
      * they overlap on both axes (no gap), or
      * they are separated on BOTH axes — i.e. diagonal neighbours. Two rects
        offset diagonally have open floor between them on the diagonal, not a
        constrained passage, so measuring a "gap" there is meaningless.

    The previous version omitted the diagonal case and reported the smaller of
    the two axis separations for every pair, which flagged large numbers of
    diagonally-offset tables as aisle-width violations that a planner could
    never resolve.
    """
    gap_x = max(bx - (ax + aw), ax - (bx + bw))
    gap_y = max(by - (ay + ah), ay - (by + bh))

    # An aisle exists only when the rects overlap on one axis and are
    # separated on the other: that separation is the passage width.
    if gap_x > 0 and gap_y <= 0:
        return gap_x
    if gap_y > 0 and gap_x <= 0:
        return gap_y
    return None


def _rules_for_class(rows, occ_class):
    """Index active rules by metric, resolving occupancy-classification scope.

    A metric can carry one row per classification — Occupant_Load_Factor does
    (concentrated 0.65 sqm/person vs less concentrated 1.40). Prefer the
    row scoped to this project's classification, fall back to the unscoped
    catch-all, so which rule applies is never decided by row ordering.
    If occ_class is None, classification-dependent rules like Occupant_Load_Factor
    must NOT match any row.
    """
    rules = {}
    for r in rows:
        scope = r.Frcode_OccupancyClass
        if r.Frcode_Metric == "Occupant_Load_Factor" and occ_class is None:
            continue
        if scope is not None and scope != occ_class:
            continue
        current = rules.get(r.Frcode_Metric)
        if current is None or (current.Frcode_OccupancyClass is None and scope is not None):
            rules[r.Frcode_Metric] = r
    return rules


async def _load_engine_inputs(proj_id, db, project=None):
    if project is None:
        project_result = await db.execute(select(Project).where(Project.Proj_ID == proj_id))
        project = project_result.scalar_one_or_none()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

    width, height = 20.0, 15.0
    venue_type = None
    if project.Vntyp_ID:
        vt_result = await db.execute(select(VenueType).where(VenueType.Vntyp_ID == project.Vntyp_ID))
        venue_type = vt_result.scalar_one_or_none()

    # One resolver for project custom geometry > venue template > default room,
    # shared with the simulation loader so both engines measure the same room.
    try:
        geometry = resolve_geometry(project, venue_type)
    except (ValueError, TypeError, IndexError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=f"Review the venue structure: {exc}") from exc
    width, height = geometry["width"], geometry["height"]
    doors = geometry["doors"]
    windows = geometry["windows"]

    rules_result = await db.execute(select(FireCodeRule))
    all_rules = rules_result.scalars().all()
    all_active_rules = [r for r in all_rules if r.Frcode_IsActive]
    occ_class = normalize_occupancy_class(project.Proj_OccupancyClass)
    rules = _rules_for_class(all_active_rules, occ_class)
    custom_rules = [
        r for r in all_active_rules
        if r.Frcode_Metric in CUSTOM_METRIC_KEYS
        and (r.Frcode_OccupancyClass is None or r.Frcode_OccupancyClass == occ_class)
    ]
    disabled_builtin_rules = [
        r for r in all_rules
        if not r.Frcode_IsActive
        and r.Frcode_Metric in BUILTIN_METRICS
        and (r.Frcode_OccupancyClass is None or r.Frcode_OccupancyClass == occ_class)
    ]

    placements_result = await db.execute(
        select(
            AssetPlacement.AsstP_ID,
            AssetPlacement.Asset_ID,
            AssetPlacement.AsstP_X,
            AssetPlacement.AsstP_Y,
            AssetPlacement.AsstP_Width,
            AssetPlacement.AsstP_Height,
            AssetPlacement.AsstP_Rotation,
            AssetPlacement.AsstP_Label,
            AssetPlacement.AsstP_Config,
            Asset.Asset_Width,
            Asset.Asset_Length,
            Asset.Asset_Category,
            Asset.Asset_Name,
            Asset.Asset_ArtworkKey,
            Asset.Asset_BehaviorRules,
        )
        .join(Asset, AssetPlacement.Asset_ID == Asset.Asset_ID)
        .where(AssetPlacement.Proj_ID == proj_id)
    )
    placements = []
    for p in placements_result.all():
        placements.append({
            "id": p.AsstP_ID,
            # Version snapshots keep the asset reference so a future restore
            # can recreate the placement; the engine ignores the extra key.
            "asset_id": p.Asset_ID,
            "x": float(p.AsstP_X),
            "y": float(p.AsstP_Y),
            "w": float(p.AsstP_Width or p.Asset_Width),
            "h": float(p.AsstP_Height or p.Asset_Length),
            # Rotation about the footprint centre — the same shape the canvas
            # draws. Without this the engine scored every asset as if it had
            # never been turned.
            "rotation": float(p.AsstP_Rotation or 0),
            "label": p.AsstP_Label or p.Asset_Name,
            "config": p.AsstP_Config,
            "category": p.Asset_Category,
            "name": p.Asset_Name,
            "artwork_key": p.Asset_ArtworkKey,
            # Admin-declared simulation role. fr2/d3 use it to tell a seat row
            # from a table that merely provides seats around it.
            "behavior_rules": p.Asset_BehaviorRules,
        })

    return {
        "project": project,
        "width": width,
        "height": height,
        "doors": doors,
        "windows": windows,
        # Structural columns from the resolved geometry are fixed obstacles:
        # they block walking distances exactly like furniture footprints.
        "columns": geometry["columns"],
        "partitions": geometry["partitions"],
        "boundary": geometry["boundary"],
        "floorplan": geometry.get("floorplan"),
        "geometry_source": geometry["geometry_source"],
        "geometry_limitations": geometry["geometry_limitations"],
        "rules": rules,
        "custom_rules": custom_rules,
        "disabled_builtin_rules": disabled_builtin_rules,
        "placements": placements,
        # Kept as its own key so a hypothetical layout can be scored with a
        # different headcount without inventing a fake Project row.
        "occupancy": project.Proj_Occupancy or 0,
        "occupancy_class": occ_class,
        "occupancy_class_confirmed": bool(getattr(project, "Proj_OccupancyClassConfirmed", False)),
    }


async def _run_engine(proj_id, db):
    inputs = await _load_engine_inputs(proj_id, db)
    return await anyio.to_thread.run_sync(_evaluate, proj_id, inputs)


async def load_engine_inputs(proj_id, db):
    """Public read-only entry point for the checker's exact inputs.

    Version snapshots freeze what this returns, so history can never drift
    from what the rule engine actually measured. Layout writes keep using
    `_run_engine` / `_persist_check`.
    """
    return await _load_engine_inputs(proj_id, db)


def evaluate_layout(proj_id, inputs):
    """Public wrapper over the pure rule engine. Returns (violations, summary)."""
    return _evaluate(proj_id, inputs)


def _area_diagonal(floor, w: float, h: float) -> float:
    """Overall diagonal of the served floor polygon (fallback to W x H)."""
    if floor is not None and not floor.is_empty:
        hull = floor.convex_hull
        if hull.geom_type == "Polygon":
            coords = list(hull.exterior.coords)
            if len(coords) >= 2:
                return max(
                    math.hypot(x1 - x2, y1 - y2)
                    for i, (x1, y1) in enumerate(coords)
                    for x2, y2 in coords[i + 1:]
                )
    return math.hypot(w, h)


def _evaluate(proj_id, inputs):
    """Score a layout. Pure — takes loaded inputs, touches no database.

    Split out from _run_engine so a *hypothetical* layout can be scored the
    same way a stored one is. Auto-resolve relies on that: its projected score
    is this engine's verdict on the proposed placements, not an estimate of
    what the engine might say.
    """
    W = inputs["width"]
    H = inputs["height"]
    doors = inputs["doors"]
    rules = inputs["rules"]
    placements = inputs["placements"]
    occupancy = inputs["occupancy"] if "occupancy" in inputs else (getattr(inputs.get("project"), "Proj_Occupancy", None) or 0)
    architecture=(inputs.get('boundary') or {}).get('architecture') or {}
    active_spaces=[s for s in architecture.get('spaces',[]) if s.get('active') and s.get('use')!='outdoor']
    multi_space=len(active_spaces)>1
    internal_openings=[o for o in architecture.get('openings',[]) if not o.get('external') and o.get('kind')!='window' and o.get('usable')]
    # Internal apertures are checked for configured width/approach clearance,
    # but remain absent from the final exterior exit count and separation.
    clearance_doors=doors+internal_openings
    def space_for(p):
        center=Point(p['x']+p['w']/2,p['y']+p['h']/2)
        return next((s['id'] for s in active_spaces if shape(s['polygon']).covers(center)),None)

    violations = []  # dicts to insert
    checks = []      # summary entries
    exit_doors = [d for d in doors if d.get("type") in ("entrance", "exit")]
    # Solid obstructions a person has to walk around (fr5, fr6 path finding).
    # Axis-aligned placements keep the rect fast path; turned ones are measured
    # as rotated footprints so the crowd walks around what the planner drew.
    def _axis_aligned(p):
        return int(round(p.get("rotation") or 0)) % 180 == 0

    blocking_rects = [(p["x"], p["y"], p["w"], p["h"]) for p in placements
                      if p["category"] in BLOCKING_CATEGORIES and _axis_aligned(p)]
    blocking_obbs = [(p["x"], p["y"], p["w"], p["h"], p.get("rotation") or 0)
                     for p in placements
                     if p["category"] in BLOCKING_CATEGORIES and not _axis_aligned(p)]
    # Structural columns from the venue template are fixed obstacles: a walker
    # goes around them exactly like a table, so travel and coverage paths bend.
    floor = structural_floor(W, H, inputs.get("boundary"), inputs.get("columns"), inputs.get("partitions"))
    physical_area = floor.area
    diagonal = _area_diagonal(floor, W, H)
    disabled_metrics = {getattr(r, "Frcode_Metric", None) for r in (inputs.get("disabled_builtin_rules") or [])}

    def emit(rule, severity, x, y, description, frcode_id=None, fingerprint=None):
        violations.append({
            "Proj_ID": proj_id,
            "Frcode_ID": frcode_id if frcode_id is not None else getattr(rule, "Frcode_ID", None),
            "Vltn_X": round(x, 2),
            "Vltn_Y": round(y, 2),
            "Vltn_Severity": severity,
            "Vltn_Description": description,
            "Vltn_ResolvedFlag": False,
            "Vltn_Fingerprint": fingerprint,
            "Vltn_AcknowledgedFlag": False,
        })

    def level_of(rule):
        return "critical" if rule.Frcode_ComplianceLevel == "mandatory" else "warning"

    outside = [p for p in placements if not floor.buffer(1e-7).covers(placement_polygon(p))]
    for p in outside:
        emit(None, "critical", p["x"] + p["w"] / 2, p["y"] + p["h"] / 2,
             f"'{p['label']}' extends outside the venue outline or overlaps fixed structure. Review its placement.")
    checks.append({"rule_id": "geometry", "metric": "Venue_Geometry", "title": "Venue footprint and fixed structure",
                   "status": "fail" if outside else "pass", "detail": f"{len(outside)} placement(s) outside usable floor."})

    # ---- 1. fr1 Exit Width ----
    # Statutory clear opening minimum is 0.71 m (710 mm), max single leaf 1.22 m (1220 mm)
    # under RA 9514 RIRR 2019 §10.2.5.3 para E.1-E.2. General min egress width is 915 mm
    # (§10.2.5.2 para F), enforced as VenFlo's recommended egress door threshold.
    rule = rules.get("Exit_Width_Min")
    if rule:
        statutory_min = 0.71
        recommended_min = float(rule.Frcode_Value)
        critical_fails = 0
        advisory_warnings = 0
        for door in clearance_doors:
            dw = float(door["width"])
            cx, cy = _door_center(door, W, H)
            door_loc = door.get('wall') or 'edge ' + str(int(door.get('edge', 0)) + 1)
            door_fp = f"fr1:{door.get('id') or door_loc}"
            if dw < statutory_min:
                critical_fails += 1
                emit(rule, "critical", cx, cy,
                     f"Door at {door_loc} clear opening is {dw:.2f}m — below the 0.71m statutory clear width minimum (RA 9514 RIRR 2019 §10.2.5.3 para E.1).",
                     fingerprint=door_fp)
            elif dw < recommended_min:
                advisory_warnings += 1
                emit(rule, "warning", cx, cy,
                     f"Door at {door_loc} is {dw:.2f}m wide — meets 0.71m door clear opening minimum (§10.2.5.3 para E.1), but below the {recommended_min}m general means of egress minimum (§10.2.5.2 para F).",
                     fingerprint=door_fp)
            elif dw > 1.22:
                advisory_warnings += 1
                emit(rule, "warning", cx, cy,
                     f"Door at {door_loc} is {dw:.2f}m wide — single door leaf exceeds 1.22m statutory maximum; requires verification of multi-leaf configuration (RA 9514 RIRR 2019 §10.2.5.3 para E.2).",
                     fingerprint=door_fp)
        if critical_fails > 0:
            status = "fail"
            detail = f"{critical_fails} door(s) below statutory 0.71m clear width minimum."
        elif advisory_warnings > 0:
            status = "warn"
            detail = f"{advisory_warnings} door(s) require verification against design/leaf limits; all meet statutory 0.71m minimum."
        else:
            status = "pass"
            detail = "All doors meet statutory and recommended exit widths."
        checks.append({"rule_id": "fr1", "metric": "Exit_Width_Min", "title": getattr(rule, "Frcode_Title", "Minimum Exit Width"),
                       "status": status, "detail": detail})
    else:
        checks.append({"rule_id": "fr1", "metric": "Exit_Width_Min", "title": "Minimum Exit Width", "status": "pass", "detail": "Rule not configured."})

    # ---- 2. fr2 Aisle Width ----
    # RA 9514 RIRR 2019 §10.2.8.2 para D: exit access corridor serving >= 50 persons >= 1.12 m.
    # §10.2.5.2 para F: general minimum width of any means of egress >= 0.915 m (915 mm).
    rule = rules.get("Aisle_Width_Min")
    # Wall-mounted signage & safety items don't form aisles — only furniture/structures/dynamic assets count
    aisle_objects = [p for p in placements if p["category"] in BLOCKING_CATEGORIES]
    # Seat-to-seat spacing is the 305 mm accessway of §10.2.8.2 para H.1.a, not a
    # 1.12 m egress aisle; d3 owns it. The classification is computed once so a
    # chair-heavy layout costs less than the old every-pair measurement.
    row_seat = [is_row_seating(p) for p in aisle_objects]
    if rule:
        fails = 0
        required = min(float(rule.Frcode_Value), 0.915) if 0 < occupancy < 50 else float(rule.Frcode_Value)
        for i in range(len(aisle_objects)):
            for j in range(i + 1, len(aisle_objects)):
                a, b = aisle_objects[i], aisle_objects[j]
                if row_seat[i] and row_seat[j]:
                    continue
                if multi_space and space_for(a)!=space_for(b):continue
                gap = _aisle_gap(a["x"], a["y"], a["w"], a["h"], a.get("rotation") or 0,
                                 b["x"], b["y"], b["w"], b["h"], b.get("rotation") or 0)
                if gap is None:
                    arot = a.get("rotation") or 0
                    brot = b.get("rotation") or 0
                    if int(round(arot)) % 180 == 0 and int(round(brot)) % 180 == 0:
                        gx = max(b["x"] - (a["x"] + a["w"]), a["x"] - (b["x"] + b["w"]))
                        gy = max(b["y"] - (a["y"] + a["h"]), a["y"] - (b["y"] + b["h"]))
                        if gx < 0 and gy < 0:
                            gap = 0.0
                    else:
                        if _polys_intersect(_obb_corners(a["x"], a["y"], a["w"], a["h"], arot),
                                            _obb_corners(b["x"], b["y"], b["w"], b["h"], brot)):
                            gap = 0.0
                if gap is not None and gap < required:
                    fails += 1
                    mx = (a["x"] + a["w"] / 2 + b["x"] + b["w"] / 2) / 2
                    my = (a["y"] + a["h"] / 2 + b["y"] + b["h"] / 2) / 2
                    emit(rule, level_of(rule), mx, my,
                         f"Aisle between '{a['label']}' and '{b['label']}' is {gap:.2f}m — below the {required}m minimum ({rule.Frcode_Section}).")
        if not aisle_objects:
            status = "warn"
            detail = "No interior furniture placed; physical aisle configuration requires on-site verification."
        elif fails:
            status = "fail"
            detail = f"{fails} aisle gap(s) below {required}m minimum."
        else:
            status = "pass"
            detail = "All evaluated aisles meet the minimum width."
        checks.append({"rule_id": "fr2", "metric": "Aisle_Width_Min", "title": getattr(rule, "Frcode_Title", "Minimum Aisle Width"),
                       "status": status,
                       "detail": detail})
    else:
        checks.append({"rule_id": "fr2", "metric": "Aisle_Width_Min", "title": "Minimum Aisle Width", "status": "warn", "detail": "Rule not configured; aisle widths require verification."})

    # ---- 3. fr3 Exit Clearance ----
    # Statutory requirement under RA 9514 RIRR 2019 Rule 10, Ch. 2, Div. 2, para 4 and
    # §10.2.5.2 para H.1 mandates free and unobstructed egress at all times; §10.2.5.3
    # para E.1 requires at least 0.71 m clear door width; and §10.2.5.3 para E.3 requires
    # level landing clearance on both sides at least equal to the width of the widest door leaf.
    rule = rules.get("Exit_Clearance_Min")
    clearance_objects = [p for p in placements if p["category"] in BLOCKING_CATEGORIES]
    if rule:
        critical_blockages = 0
        landing_warnings = 0
        statutory_clear_min = 0.71
        rule_floor = float(rule.Frcode_Value)
        for door in clearance_doors:
            ax, ay, bx, by = _door_segment(door, W, H)
            door_loc = door.get('wall') or 'edge ' + str(int(door.get('edge', 0)) + 1)
            required = max(rule_floor, float(door.get("width") or statutory_clear_min))
            for p in clearance_objects:
                d = _dist_segment_obb(ax, ay, bx, by,
                                      p["x"], p["y"], p["w"], p["h"],
                                      p.get("rotation") or 0)
                clr_fp = f"fr3:{door.get('id') or door_loc}:{p.get('id')}"
                if d < statutory_clear_min:
                    critical_blockages += 1
                    emit(rule, "critical", p["x"] + p["w"] / 2, p["y"] + p["h"] / 2,
                         f"'{p['label']}' is {d:.2f}m from door at {door_loc} — directly blocks exit door below the {statutory_clear_min:.2f}m statutory exit clearance (RA 9514 RIRR 2019 Div. 2 para 4 / §10.2.5.3 para E.1).",
                         fingerprint=clr_fp)
                elif d < required:
                    landing_warnings += 1
                    emit(rule, "warning", p["x"] + p["w"] / 2, p["y"] + p["h"] / 2,
                         f"'{p['label']}' is {d:.2f}m from door at {door_loc} — intrudes into the {required:.2f}m doorway landing/approach clearance (RA 9514 RIRR 2019 §10.2.5.3 para E.3).",
                         fingerprint=clr_fp)
        if critical_blockages > 0:
            status = "fail"
            detail = f"{critical_blockages} door(s) physically obstructed."
        elif landing_warnings > 0:
            status = "warn"
            detail = f"{landing_warnings} placement(s) inside doorway landing clearance (§10.2.5.3 para E.3)."
        else:
            status = "pass"
            detail = "Exit doorways and landing approaches are clear."
        checks.append({"rule_id": "fr3", "metric": "Exit_Clearance_Min", "title": getattr(rule, "Frcode_Title", "Exit Doorway & Landing Clearance"),
                       "status": status,
                       "detail": detail})
    else:
        checks.append({"rule_id": "fr3", "metric": "Exit_Clearance_Min", "title": "Exit Clearance Zone", "status": "warn", "detail": "Rule not configured; clearance zones require verification."})

    # ---- 4. fr4 Occupant Load ----
    occ_class_raw = inputs.get("occupancy_class")
    if occ_class_raw is None and inputs.get("project") is not None:
        occ_class_raw = getattr(inputs["project"], "Proj_OccupancyClass", None)
    occ_class = normalize_occupancy_class(occ_class_raw)

    confirmed_raw = inputs.get("occupancy_class_confirmed")
    if confirmed_raw is None and inputs.get("project") is not None:
        confirmed_raw = getattr(inputs["project"], "Proj_OccupancyClassConfirmed", None)
    confirmed = bool(confirmed_raw) if confirmed_raw is not None else False

    rule = rules.get("Occupant_Load_Factor")
    fr4_title = "RA 9514 occupant-load check"

    if multi_space:
        checks.append({
            "rule_id": "fr4",
            "metric": "Occupant_Load_Factor",
            "title": fr4_title,
            "status": "not_evaluated",
            "detail": "Assign and verify occupant load and occupancy classification per room; a single facility-wide factor cannot establish room capacity (RA 9514 RIRR 2019 §10.2.8.1).",
        })
    elif occ_class is None:
        checks.append({
            "rule_id": "fr4",
            "metric": "Occupant_Load_Factor",
            "title": fr4_title,
            "status": "not_evaluated",
            "detail": "Not assessed—select an occupancy classification",
        })
    elif not confirmed:
        checks.append({
            "rule_id": "fr4",
            "metric": "Occupant_Load_Factor",
            "title": fr4_title,
            "status": "warn",
            "detail": "Requires verification — occupancy classification inherited default requires confirmation.",
        })
    elif rule:
        factor = float(rule.Frcode_Value)
        max_occupancy = int(physical_area / factor)
        if occupancy <= 0:
            checks.append({
                "rule_id": "fr4",
                "metric": "Occupant_Load_Factor",
                "title": fr4_title,
                "status": "warn",
                "detail": f"Headcount not set (0); requires verification against max capacity {max_occupancy} at {factor} sqm/person ({rule.Frcode_Section}).",
            })
        elif occupancy > max_occupancy:
            emit(rule, level_of(rule), W / 2, H / 2,
                 f"Occupant load of {occupancy} exceeds the maximum of {max_occupancy} for this floor area at {factor} sqm/person ({rule.Frcode_Section}).")
            checks.append({
                "rule_id": "fr4",
                "metric": "Occupant_Load_Factor",
                "title": fr4_title,
                "status": "fail",
                "detail": f"{occupancy} occupants vs max {max_occupancy}.",
            })
        else:
            checks.append({
                "rule_id": "fr4",
                "metric": "Occupant_Load_Factor",
                "title": fr4_title,
                "status": "pass",
                "detail": f"{occupancy} occupants within max {max_occupancy}.",
            })
    else:
        checks.append({
            "rule_id": "fr4",
            "metric": "Occupant_Load_Factor",
            "title": fr4_title,
            "status": "warn",
            "detail": "Rule not configured; occupant load requires verification.",
        })

    # ---- 5. fr5 Travel Distance ----
    # Measured along the walkable path around placed assets (§10.2.5.2 para J).
    # RA 9514 RIRR 2019 §10.2.8.2 para E limits travel distance in assembly occupancies to 46 m
    # without approved, supervised sprinkler system, and 61 m in areas so protected.
    # VenFlo flags distances above 30 m as a conservative advisory warning.
    rule = rules.get("Travel_Dist_Max")
    travel_trace = None
    travel_unreachable_area_sqm = None
    travel_unreachable_at = None
    shared_blocked = None
    exit_field = None
    if rule or rules.get("Extinguisher_Spacing_Max"):
        shared_blocked, _, _ = _build_blocked_grid(W, H, blocking_rects, obbs=blocking_obbs, cell=TRAVEL_CELL, floor=floor)
    if rule:
        statutory_unsprinklered_max = 46.0
        conservative_limit = float(rule.Frcode_Value)
        # Only openings explicitly designated as entrance/exit are egress
        # destinations. A standard door cannot silently make a route pass.
        egress_segs = [_door_segment(d, W, H) for d in exit_doors]
        if egress_segs:
            dist, blk, gx, gy, cs = _distance_field(W, H, egress_segs, blocking_rects,
                                                    obbs=blocking_obbs, floor=floor,
                                                    precomputed_blocked=shared_blocked)
            exit_field = (dist, blk, gx, gy, cs)
            worst, worst_idx, unreachable, unreachable_idx = _worst_reachable(dist, blk)
            travel_unreachable_area_sqm = round(unreachable * cs * cs, 2)
            if unreachable_idx is not None:
                ux, uy = _cell_center(unreachable_idx, gx, cs)
                travel_unreachable_at = [round(ux, 2), round(uy, 2)]
            is_critical = False
            is_warn = False
            if unreachable and unreachable_idx is not None:
                is_critical = True
                ux, uy = _cell_center(unreachable_idx, gx, cs)
                emit(rule, "critical", ux, uy,
                     f"{unreachable * cs * cs:.1f} sqm of floor area has no walkable route to any exit "
                     f"— placed assets have sealed it off ({rule.Frcode_Section}).")
            if worst_idx is not None:
                raw_path = _downhill_path(dist, blk, gx, gy, cs, worst_idx)
                end_x, end_y = raw_path[-1]
                exit_index = min(range(len(egress_segs)), key=lambda index:
                                 _dist_point_segment(end_x, end_y, *egress_segs[index]))
                exit_door = exit_doors[exit_index]
                door_point = _closest_point_on_segment(end_x, end_y, egress_segs[exit_index])
                path = _smooth_path([*raw_path, door_point], blk, gx, gy, cs)
                worst = _polyline_length(path)
                aisle_rule = rules.get("Aisle_Width_Min")
                route_width = (_route_min_width(raw_path, floor, blocking_rects,
                                               blocking_obbs, float(aisle_rule.Frcode_Value), cs)
                               if aisle_rule else None)
                travel_trace = {
                    "from": [round(path[0][0], 2), round(path[0][1], 2)],
                    "to": [round(path[-1][0], 2), round(path[-1][1], 2)],
                    "path": [[round(px, 2), round(py, 2)] for px, py in path],
                    "distance": round(worst, 1),
                    "max_allowed": statutory_unsprinklered_max,
                    "design_benchmark": conservative_limit,
                    "destination_exit": {
                        "id": exit_door.get("id"),
                        "wall": exit_door.get("wall"),
                        "type": exit_door.get("type"),
                    },
                    "egress_door_count": len(exit_doors),
                    "standard_doors_excluded": len(doors) - len(exit_doors),
                    "unreachable_area_sqm": travel_unreachable_area_sqm,
                    "unreachable_at": travel_unreachable_at,
                    "route_width": route_width,
                }
            if worst > statutory_unsprinklered_max and worst_idx is not None:
                is_critical = True
                wx, wy = _cell_center(worst_idx, gx, cs)
                emit(rule, "critical", wx, wy,
                     f"Farthest point is {worst:.1f}m of walking distance from the nearest exit "
                     f"— exceeds the statutory 46m unsprinklered limit ({rule.Frcode_Section}).")
            elif worst > conservative_limit and worst_idx is not None:
                is_warn = True
                wx, wy = _cell_center(worst_idx, gx, cs)
                emit(rule, "warning", wx, wy,
                     f"Farthest walking distance is {worst:.1f}m — exceeds the {conservative_limit:g}m conservative design benchmark, "
                     f"but within the 46m unsprinklered statutory limit ({rule.Frcode_Section}). Sprinkler coverage verification required for extended distances.",
                     fingerprint="fr5:benchmark")
            detail = f"Max walking distance {worst:.1f}m"
            if unreachable:
                detail += f"; {unreachable * cs * cs:.1f} sqm unreachable"
            status = "fail" if is_critical else ("warn" if is_warn else "pass")
        else:
            worst, unreachable = 0.0, 0
            detail, status = "No designated entrance or exit door placed; egress travel cannot be traced.", "warn"
        checks.append({"rule_id": "fr5", "metric": "Travel_Dist_Max", "title": getattr(rule, "Frcode_Title", "Maximum Travel Distance"),
                       "status": status, "detail": detail})
    else:
        checks.append({"rule_id": "fr5", "metric": "Travel_Dist_Max", "title": "Maximum Travel Distance", "status": "warn", "detail": "Rule not configured; travel distance requires verification."})

    # ---- 6. fr6 Extinguisher Placement ----
    # RA 9514 RIRR 2019 §10.2.6.9.G.2 Tables 7-8 scale the required travel
    # distance by hazard class and extinguisher rating, neither of which VenFlo
    # records. The engine therefore fails only what every row forbids — a unit
    # in a doorway or its approach, a unit nobody can walk to, or floor beyond
    # the 15 m outer ceiling — and otherwise warns with the limitation spelled
    # out. It never reports a flat "pass" for a requirement it cannot check.
    rule = rules.get("Extinguisher_Spacing_Max")
    if rule:
        limit_rule = rule
        permissive = float(rule.Frcode_Value)
        strict = 10.0
        ext_doors = exit_doors or doors
        extinguishers = [p for p in placements
                         if p["category"] == "Signage & Safety" and "extinguisher" in p["name"].lower()]
        if extinguishers:
            from app.compliance.autoresolve import (
                extinguisher_blocks_approach,
                extinguisher_blocks_doorway,
            )
            fails = 0
            for e in extinguishers:
                ex, ey = e["x"] + e["w"] / 2, e["y"] + e["h"] / 2
                if extinguisher_blocks_doorway(e["x"], e["y"], e, ext_doors, W, H):
                    fails += 1
                    emit(limit_rule, "critical", ex, ey,
                         f"'{e['label']}' sits in a door opening — extinguishers must be readily "
                         f"accessible and must not obstruct egress ({limit_rule.Frcode_Section}).")
                elif extinguisher_blocks_approach(e["x"], e["y"], e, ext_doors, W, H):
                    fails += 1
                    emit(limit_rule, "critical", ex, ey,
                         f"'{e['label']}' stands in the walking approach to a door — a unit there "
                         f"obstructs a route of travel ({limit_rule.Frcode_Section}).")
            # A unit nobody can walk to does not satisfy the section.
            missing_swing = []
            if ext_doors:
                if exit_field is not None and exit_doors:
                    access_dist, access_blk, agx, agy, acs = exit_field
                else:
                    access_dist, access_blk, agx, agy, acs = _distance_field(
                        W, H, [_door_segment(d, W, H) for d in ext_doors],
                        blocking_rects, obbs=blocking_obbs, floor=floor,
                        precomputed_blocked=shared_blocked)
                for e in extinguishers:
                    ex, ey = e["x"] + e["w"] / 2, e["y"] + e["h"] / 2
                    i0 = max(0, int((e["x"] - acs) // acs))
                    i1 = min(agx - 1, int((e["x"] + e["w"] + acs) // acs))
                    j0 = max(0, int((e["y"] - acs) // acs))
                    j1 = min(agy - 1, int((e["y"] + e["h"] + acs) // acs))
                    reachable = any(
                        not access_blk[nj * agx + ni]
                        and access_dist[nj * agx + ni] != math.inf
                        for nj in range(j0, j1 + 1)
                        for ni in range(i0, i1 + 1)
                    )
                    if reachable:
                        continue
                    fails += 1
                    emit(limit_rule, "critical", ex, ey,
                         f"'{e['label']}' has no walkable route to it — placed assets have "
                         f"sealed it off ({limit_rule.Frcode_Section}).")
                missing_swing = [
                    d.get("id") for d in ext_doors
                    if not str(d.get("swing") or "").lower()
                    or (str(d.get("swing") or "").lower() == "inward" and not d.get("hinge"))
                ]
            # Coverage, measured along the same walkable field as the unit.
            ext_points = [(e["x"] + e["w"] / 2, e["y"] + e["h"] / 2) for e in extinguishers]
            dist, blk, gx, gy, cs = _distance_field(
                W, H, [(px, py, px, py) for px, py in ext_points], blocking_rects,
                obbs=blocking_obbs, floor=floor, precomputed_blocked=shared_blocked)
            worst, worst_idx, unreachable, unreachable_idx = _worst_reachable(dist, blk)
            if worst > permissive and worst_idx is not None:
                fails += 1
                wx, wy = _cell_center(worst_idx, gx, cs)
                emit(limit_rule, level_of(limit_rule), wx, wy,
                     f"Fire extinguisher coverage gap: farthest floor point is {worst:.1f}m of "
                     f"walking distance from the nearest extinguisher — beyond the RIRR 2019 outer "
                     f"ceiling of {permissive:g}m ({limit_rule.Frcode_Section}).")
            if unreachable and unreachable_idx is not None:
                fails += 1
                ux, uy = _cell_center(unreachable_idx, gx, cs)
                emit(limit_rule, level_of(limit_rule), ux, uy,
                     f"{unreachable * cs * cs:.1f} sqm of floor area cannot reach any fire "
                     f"extinguisher ({limit_rule.Frcode_Section}).")
            if worst > permissive:
                detail = (f"Farthest point is {worst:.1f}m of walking distance — beyond the "
                          f"RIRR 2019 outer ceiling of {permissive:g}m "
                          f"({limit_rule.Frcode_Section}).")
            else:
                detail = (f"Worst walk to a unit {worst:.1f}m — within the RIRR outer ceiling of "
                          f"{permissive:g}m, but the strict {strict:g}m high-hazard/Class B limit, "
                          f"the minimum ratings (2-A/3-A/4-A, 5-B/10-B/40-B) and the area-per-unit "
                          f"limits (200/100/75 sqm) were not evaluated: VenFlo does not record the "
                          f"hazard class or extinguisher rating.")
            if missing_swing:
                detail += (" Door-swing clearance was not checked for door(s) without swing "
                           "data: " + ", ".join(str(i) for i in missing_swing) + ".")
            if unreachable:
                detail += f" {unreachable * cs * cs:.1f} sqm unreachable."
            checks.append({"rule_id": "fr6", "metric": "Extinguisher_Spacing_Max",
                           "title": getattr(limit_rule, "Frcode_Title", "Fire Extinguisher Placement"),
                           "status": "fail" if fails else "warn", "detail": detail})
        else:
            emit(limit_rule, level_of(limit_rule), W / 2, H / 2,
                 f"No fire extinguishers placed — the RIRR 2019 portable-extinguisher "
                 f"requirements cannot be met ({limit_rule.Frcode_Section}).")
            checks.append({"rule_id": "fr6", "metric": "Extinguisher_Spacing_Max",
                           "title": getattr(limit_rule, "Frcode_Title", "Fire Extinguisher Placement"),
                           "status": "fail", "detail": "No extinguishers placed."})
    else:
        checks.append({"rule_id": "fr6", "metric": "Extinguisher_Spacing_Max",
                       "title": "Fire Extinguisher Placement", "status": "warn",
                       "detail": "Extinguisher rules not configured — coverage cannot be evaluated."})

    # ---- 7. fr7 Dead-End Corridor Limit ----
    # RA 9514 RIRR 2019 §10.2.5.2 para I: no dead-end pocket, hallway,
    # corridor, passageway, or court may exceed 6.0 m in depth (assembly
    # dead-end aisles 6.1 m under §10.2.8.2 para H.2.d). Depth is measured on
    # the same walkable grid the travel check uses: the skeleton of the free
    # floor gives each pocket's tip, and its distance to the nearest opening
    # (wider than 5 m, or within 1.5 m of an exit) is the pocket depth.
    rule = rules.get("DeadEnd_Corridor_Max")
    fr7_title = getattr(rule, "Frcode_Title", None) or "Dead-End Corridor Limit"
    if "DeadEnd_Corridor_Max" in disabled_metrics and rule is None:
        checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": fr7_title,
                       "status": "pass", "detail": "Disabled by administrator."})
    elif multi_space:
        checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": fr7_title,
                       "status": "not_evaluated",
                       "detail": "Room-level dead ends require per-space assessment; internal doors and partitions are excluded from this single-room analysis (RA 9514 RIRR 2019 §10.2.5.2 para I)."})
    elif rule is None:
        checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": fr7_title,
                       "status": "warn",
                       "detail": "Rule not configured; dead-end corridors require verification."})
    elif not exit_doors:
        checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": fr7_title,
                       "status": "warn",
                       "detail": "No designated exit door placed; dead-end depth cannot be referenced to an egress route (RA 9514 RIRR 2019 §10.2.5.2 para I)."})
    elif not dead_end_analysis_available():
        checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": fr7_title,
                       "status": "warn",
                       "detail": "Dead-end analysis is unavailable in this deployment; verify corridor depth on site (RA 9514 RIRR 2019 §10.2.5.2 para I)."})
    else:
        max_depth = float(rule.Frcode_Value)
        # Large venues use a coarser grid so the skeleton stays bounded; the
        # 0.5 m step still resolves the 6.0 m limit to within half a metre.
        fr7_cell = TRAVEL_CELL if W * H <= 1600 else 0.5
        if fr7_cell == TRAVEL_CELL and shared_blocked is not None:
            fr7_blocked = shared_blocked
        else:
            fr7_blocked, _, _ = _build_blocked_grid(
                W, H, blocking_rects, obbs=blocking_obbs, cell=fr7_cell, floor=floor)
        findings = analyze_dead_ends(
            fr7_blocked, fr7_cell,
            [_door_segment(door, W, H) for door in exit_doors],
            max_depth,
        ) or []
        if findings:
            worst = max(finding["depth"] for finding in findings)
            for finding in findings:
                emit(rule, level_of(rule), finding["x"], finding["y"],
                     f"Dead-end pocket extends {finding['depth']:.1f}m from the nearest through-route — "
                     f"exceeds the {max_depth:g}m maximum (RA 9514 RIRR 2019 §10.2.5.2 para I; "
                     f"assembly aisles 6.1m under §10.2.8.2 para H.2.d).",
                     fingerprint=f"fr7:{finding['x']:.1f}:{finding['y']:.1f}")
            checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": fr7_title,
                           "status": "fail" if level_of(rule) == "critical" else "warn",
                           "detail": f"Deepest dead-end pocket is {worst:.1f}m — exceeds the {max_depth:g}m maximum; {len(findings)} pocket(s) flagged."})
        else:
            checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": fr7_title,
                           "status": "pass",
                           "detail": f"No dead-end pocket exceeds {max_depth:g}m (RA 9514 RIRR 2019 §10.2.5.2 para I; assembly aisles 6.1m under §10.2.8.2 para H.2.d)."})

    # ---- 8. d1 Number of Exits (derived) ----
    # RA 9514 RIRR 2019 §10.2.8.2 para B & §10.2.5.2 para G.1-G.2:
    # >= 2 exits (<= 500), >= 3 exits (> 500 and <= 1,000), >= 4 exits (> 1,000).
    exit_count = len(exit_doors)
    if occupancy <= 0:
        checks.append({'rule_id': 'd1', 'metric': 'Number_Of_Exits', 'title': 'Number of Exits', 'status': 'warn',
                       'detail': f'{exit_count} exit opening(s) placed; occupant load not specified (requires verification under RA 9514 RIRR 2019 §10.2.8.2 para B & §10.2.5.2 para G).'})
    elif multi_space:
        checks.append({'rule_id': 'd1', 'metric': 'Number_Of_Exits', 'title': 'Number of Exits', 'status': 'not_evaluated',
                       'detail': f'{exit_count} exterior openings identified. Room-level exit requirements and shared-route independence need assessment; internal doors are excluded from this count.'})
    else:
        required_exits = 2 if occupancy <= 500 else 3 if occupancy <= 1000 else 4
        if exit_count < required_exits:
            emit(None, "critical", W / 2, H / 2,
                 f"Only {exit_count} exit door(s) placed — occupant load of {occupancy} requires at least {required_exits} exits (RA 9514 RIRR 2019 §10.2.8.2 para B & §10.2.5.2 para G).", None)
            checks.append({"rule_id": "d1", "metric": "Number_Of_Exits", "title": "Number of Exits",
                           "status": "fail", "detail": f"{exit_count} of {required_exits} required exits."})
        else:
            checks.append({"rule_id": "d1", "metric": "Number_Of_Exits", "title": "Number of Exits",
                           "status": "pass", "detail": f"{exit_count} exits — requirement met."})

    # ---- 9. d2 Exit Separation (derived) ----
    # RA 9514 RIRR 2019 §10.2.5.2 para H.4.b-e: measured in a straight line between the
    # nearest edges of the exit doors; >= 1/2 diagonal (unsprinklered) or >= 1/3 diagonal
    # (approved, supervised automatic sprinkler system). For 3+ exits, at least two must comply.
    if multi_space:
        checks.append({'rule_id': 'd2', 'metric': 'Exit_Separation', 'title': 'Exit Separation', 'status': 'not_evaluated',
                       'detail': 'A facility bounding diagonal does not establish exit separation for each enclosed room under RA 9514 RIRR 2019 §10.2.5.2 para H.4.'})
    elif len(exit_doors) >= 2:
        door_lines = []
        centers = []
        for d in exit_doors:
            ax, ay, bx, by = _door_segment(d, W, H)
            door_lines.append(LineString([(ax, ay), (bx, by)]))
            centers.append(_door_center(d, W, H))
        best_pair, best_dist = (centers[0], centers[1]), 0.0
        for i in range(len(door_lines)):
            for j in range(i + 1, len(door_lines)):
                d_edge = float(door_lines[i].distance(door_lines[j]))
                if d_edge > best_dist:
                    best_dist, best_pair = d_edge, (centers[i], centers[j])
        required_sep_unsprinklered = diagonal / 2
        required_sep_sprinklered = diagonal / 3
        if best_dist < required_sep_sprinklered:
            mx = (best_pair[0][0] + best_pair[1][0]) / 2
            my = (best_pair[0][1] + best_pair[1][1]) / 2
            emit(None, "critical", mx, my,
                 f"Best-separated exits are {best_dist:.1f}m apart (nearest edges) — below minimum 1/3 diagonal ({required_sep_sprinklered:.1f}m) (RA 9514 RIRR 2019 §10.2.5.2 para H.4).", None)
            checks.append({"rule_id": "d2", "metric": "Exit_Separation", "title": "Exit Separation",
                           "status": "fail", "detail": f"Nearest-edge separation {best_dist:.1f}m vs required {required_sep_unsprinklered:.1f}m (1/2 diag) or {required_sep_sprinklered:.1f}m (1/3 diag sprinklered)."})
        elif best_dist < required_sep_unsprinklered:
            mx = (best_pair[0][0] + best_pair[1][0]) / 2
            my = (best_pair[0][1] + best_pair[1][1]) / 2
            emit(None, "warning", mx, my,
                 f"Best-separated exits are {best_dist:.1f}m apart (nearest edges) — meets 1/3 diagonal ({required_sep_sprinklered:.1f}m) for sprinklered buildings, but below 1/2 diagonal ({required_sep_unsprinklered:.1f}m) for unsprinklered buildings. Verify approved, supervised automatic sprinkler system under RA 9514 RIRR 2019 §10.2.5.2 para H.4.", None,
                 fingerprint="d2:separation")
            checks.append({"rule_id": "d2", "metric": "Exit_Separation", "title": "Exit Separation",
                           "status": "warn", "detail": f"Nearest-edge separation {best_dist:.1f}m meets sprinklered 1/3 diag ({required_sep_sprinklered:.1f}m); requires verification of sprinkler protection to satisfy 1/2 diag ({required_sep_unsprinklered:.1f}m)."})
        else:
            checks.append({"rule_id": "d2", "metric": "Exit_Separation", "title": "Exit Separation",
                           "status": "pass", "detail": f"Nearest-edge separation {best_dist:.1f}m meets 1/2 diagonal requirement ({required_sep_unsprinklered:.1f}m)."})
    else:
        checks.append({"rule_id": "d2", "metric": "Exit_Separation", "title": "Exit Separation",
                       "status": "warn", "detail": "Fewer than two exits placed — exit separation requires at least two remote exits (RA 9514 RIRR 2019 §10.2.5.2 para H.4)."})

    # ---- 10. d3 Seating Row Spacing (derived / DB-backed) ----
    # RA 9514 RIRR 2019 §10.2.8.2 para H.1.a: clear aisle accessway between rows of
    # seating shall be not less than 305 mm (0.305 m), increasing by 7.6 mm per seat
    # over 14 up to 560 mm max. Row membership comes from the Admin's Simulation
    # behavior (Asset_BehaviorRules): a "seating" table keeps its seats around it and
    # stays with the aisle rule; chairs, benches, pews and sofas form rows.
    d3_rule = rules.get("Seating_Row_Clearance_Min")
    if "Seating_Row_Clearance_Min" in disabled_metrics and d3_rule is None:
        checks.append({"rule_id": "d3", "metric": "Seating_Row_Spacing", "title": "Seating Row Spacing",
                       "status": "pass", "detail": "Disabled by administrator."})
    else:
        row_min_clear = float(d3_rule.Frcode_Value) if d3_rule else 0.305
        seating = [p for p in placements if is_row_seating(p) and seating_bounds(p) is not None]
        row_fails = 0
        if len(seating) >= 2:
            # Check row spacing along Y for all seating (including 90°-turned benches
            # stacked vertically) and along X for 90°/270° columns facing a side stage.
            vert_seats = [p for p in seating if int(round(p.get("rotation") or 0)) % 180 == 90]

            def _check_seating_axis(group_seats, along_x=False):
                nonlocal row_fails
                if len(group_seats) < 2:
                    return
                groups = {}
                for p in group_seats:
                    x0, y0, x1, y1 = seating_bounds(p)
                    primary = (x0 + x1) / 2.0 if along_x else (y0 + y1) / 2.0
                    room_id = (space_for(p) or '') if multi_space else ''
                    key = next((rk for rk in groups if rk[0] == room_id and abs(rk[1] - primary) <= 0.18), None)
                    if key is None:
                        key = (room_id, round(primary, 2))
                        groups[key] = []
                    groups[key].append((p, x0, y0, x1, y1))
                sorted_groups = sorted(groups.items())
                for idx_a in range(len(sorted_groups)):
                    rk1, g1 = sorted_groups[idx_a]
                    for idx_b in range(idx_a + 1, len(sorted_groups)):
                        rk2, g2 = sorted_groups[idx_b]
                        if rk1[0] != rk2[0]:
                            continue
                        if along_x:
                            g1_end = max(b[2] for _, *b in g1)
                            g2_start = min(b[0] for _, *b in g2)
                            ov_min = max(min(b[1] for _, *b in g1), min(b[1] for _, *b in g2))
                            ov_max = min(max(b[3] for _, *b in g1), max(b[3] for _, *b in g2))
                        else:
                            g1_end = max(b[3] for _, *b in g1)
                            g2_start = min(b[1] for _, *b in g2)
                            ov_min = max(min(b[0] for _, *b in g1), min(b[0] for _, *b in g2))
                            ov_max = min(max(b[2] for _, *b in g1), max(b[2] for _, *b in g2))
                        if ov_max <= ov_min:
                            continue
                        gap = g2_start - g1_end
                        if gap >= row_min_clear:
                            break
                        if gap >= -0.05:
                            row_fails += 1
                            shown_gap = max(0.0, gap)
                            pin_primary = (g1_end + g2_start) / 2
                            pin_cross = (ov_min + ov_max) / 2
                            pin_x, pin_y = (pin_primary, pin_cross) if along_x else (pin_cross, pin_primary)
                            d3_fp = f"d3:{rk1[0]}:{','.join(str(p.get('id')) for p, *_ in g1)}:{','.join(str(p.get('id')) for p, *_ in g2)}"[:160]
                            emit(d3_rule, "warning", pin_x, pin_y,
                                 f"Clear aisle accessway between seating rows is {shown_gap:.2f}m — below the {row_min_clear:.3f}m ({int(round(row_min_clear * 1000))} mm) minimum (RA 9514 RIRR 2019 §10.2.8.2 para H.1.a).",
                                 fingerprint=d3_fp)
                            break

            _check_seating_axis(seating, along_x=False)
            _check_seating_axis(vert_seats, along_x=True)
        checks.append({"rule_id": "d3", "metric": "Seating_Row_Spacing", "title": getattr(d3_rule, "Frcode_Title", "Seating Row Spacing"),
                       "status": "warn" if row_fails else "pass",
                       "detail": f"{row_fails} tight row gap(s) below {int(round(row_min_clear * 1000))} mm" if row_fails else f"Seating row clear accessway meets {int(round(row_min_clear * 1000))} mm minimum."})

    # ---- 11. d4 Egress Capacity & Main/Other Exit Distribution (derived / DB-backed) ----
    # RA 9514 RIRR 2019 §10.2.5.2 para C Table 1 (5.0 mm/person level components/doors)
    # and §10.2.8.2 para C.1-C.2 (main exit >= 1/2 total occupant load; other exits >= 2/3).
    d4_rule = rules.get("Egress_Capacity_Per_Person")
    if "Egress_Capacity_Per_Person" in disabled_metrics and d4_rule is None:
        checks.append({
            "rule_id": "d4",
            "metric": "Egress_Capacity_Min",
            "title": "Egress Capacity & Exit Distribution",
            "status": "pass",
            "detail": "Disabled by administrator.",
        })
    else:
        cap_mm_per_person = float(d4_rule.Frcode_Value) if d4_rule else 5.0
        cap_m_per_person = cap_mm_per_person / 1000.0
        if occupancy <= 0:
            checks.append({
                "rule_id": "d4",
                "metric": "Egress_Capacity_Min",
                "title": "Egress Capacity & Exit Distribution",
                "status": "warn",
                "detail": f"Occupant load not set (0); combined exit width ({cap_mm_per_person:.1f} mm/person) and main/secondary exit distribution (§10.2.8.2 para C) require verification.",
            })
        elif multi_space:
            checks.append({
                "rule_id": "d4",
                "metric": "Egress_Capacity_Min",
                "title": "Egress Capacity & Exit Distribution",
                "status": "not_evaluated",
                "detail": "Per-level and per-room exit capacity distribution requires individual room evaluation (RA 9514 RIRR 2019 §10.2.8.2 para C).",
            })
        elif not exit_doors:
            checks.append({
                "rule_id": "d4",
                "metric": "Egress_Capacity_Min",
                "title": "Egress Capacity & Exit Distribution",
                "status": "fail",
                "detail": "No designated exit doors placed to provide required egress capacity.",
            })
        else:
            required_total_w = occupancy * cap_m_per_person
            widths = [(d, float(d.get("width") or 0.0)) for d in exit_doors]
            total_exit_w = sum(w_val for _, w_val in widths)
            main_door, main_w = max(widths, key=lambda item: item[1])
            other_w = total_exit_w - main_w
            required_main_w = occupancy * 0.5 * cap_m_per_person
            required_other_w = occupancy * (2.0 / 3.0) * cap_m_per_person
            d4_fails = 0
            if total_exit_w + 1e-6 < required_total_w:
                d4_fails += 1
                emit(
                    d4_rule,
                    "critical",
                    W / 2,
                    H / 2,
                    f"Combined exit width is {total_exit_w:.2f}m — below {required_total_w:.2f}m required for {occupancy} occupants at {cap_mm_per_person:.1f} mm/person (RA 9514 RIRR 2019 §10.2.5.2 para C Table 1).",
                )
            if main_w + 1e-6 < required_main_w:
                d4_fails += 1
                mx, my = _door_center(main_door, W, H)
                emit(
                    d4_rule,
                    "critical",
                    mx,
                    my,
                    f"Main exit width is {main_w:.2f}m — below {required_main_w:.2f}m required to accommodate 1/2 of {occupancy} occupants (RA 9514 RIRR 2019 §10.2.8.2 para C.1).",
                )
            if len(exit_doors) >= 2 and other_w + 1e-6 < required_other_w:
                d4_fails += 1
                emit(
                    d4_rule,
                    "critical",
                    W / 2,
                    H / 2,
                    f"Secondary exits combined width is {other_w:.2f}m — below {required_other_w:.2f}m required to accommodate 2/3 of {occupancy} occupants (RA 9514 RIRR 2019 §10.2.8.2 para C.2).",
                )
            checks.append({
                "rule_id": "d4",
                "metric": "Egress_Capacity_Min",
                "title": "Egress Capacity & Exit Distribution",
                "status": "fail" if d4_fails else "pass",
                "detail": (
                    f"Combined {total_exit_w:.2f}m (req {required_total_w:.2f}m); main {main_w:.2f}m (req {required_main_w:.2f}m); other {other_w:.2f}m (req {required_other_w:.2f}m)."
                ),
            })

    # ---- 12. d5 Exit Door Swing Direction (derived / DB-backed) ----
    # RA 9514 RIRR 2019 §10.2.5.3 para B.1: doors serving >= 50 persons (all Assembly
    # occupancies) must swing in the direction of egress travel.
    d5_rule = rules.get("Exit_Door_Swing_Min_Occ")
    if "Exit_Door_Swing_Min_Occ" in disabled_metrics and d5_rule is None:
        checks.append({
            "rule_id": "d5",
            "metric": "Exit_Door_Swing",
            "title": "Exit Door Swing Direction",
            "status": "pass",
            "detail": "Disabled by administrator.",
        })
    else:
        swing_occ_threshold = int(float(d5_rule.Frcode_Value)) if d5_rule else 50
        inward_doors = []
        missing_swing_doors = []
        for d in exit_doors:
            swing_val = str(d.get("swing") or "").strip().lower()
            if swing_val == "inward":
                inward_doors.append(d)
            elif swing_val != "outward":
                missing_swing_doors.append(d)
        if inward_doors and (occupancy <= 0 or occupancy >= swing_occ_threshold):
            for d in inward_doors:
                cx, cy = _door_center(d, W, H)
                door_loc = d.get("wall") or f"edge {int(d.get('edge', 0)) + 1}"
                emit(
                    d5_rule,
                    "critical",
                    cx,
                    cy,
                    f"Exit/entrance door at {door_loc} swings inward — doors serving {swing_occ_threshold} or more persons must swing in the direction of egress travel (RA 9514 RIRR 2019 §10.2.5.3 para B.1).",
                )
            checks.append({
                "rule_id": "d5",
                "metric": "Exit_Door_Swing",
                "title": "Exit Door Swing Direction",
                "status": "fail",
                "detail": f"{len(inward_doors)} door(s) swing inward; outward egress swing required for >= {swing_occ_threshold} persons (§10.2.5.3 para B.1).",
            })
        elif missing_swing_doors:
            checks.append({
                "rule_id": "d5",
                "metric": "Exit_Door_Swing",
                "title": "Exit Door Swing Direction",
                "status": "warn",
                "detail": f"{len(missing_swing_doors)} exit door(s) missing swing direction; verify outward egress swing on site (§10.2.5.3 para B.1).",
            })
        else:
            checks.append({
                "rule_id": "d5",
                "metric": "Exit_Door_Swing",
                "title": "Exit Door Swing Direction",
                "status": "pass",
                "detail": "All exit doors configured to swing outward in the direction of egress travel.",
            })

    # Fixed building MEP triggers (FDAS, sprinklers, wet standpipes) were
    # removed for Event Planners, who arrange layouts in existing venues.
    triggered_systems = []

    # ---- Custom Admin-Defined Rules ----
    evaluate_custom_rules(
        inputs.get("custom_rules") or [],
        floor=floor,
        placements=placements,
        exit_doors=exit_doors,
        width=W,
        height=H,
        emit=emit,
        checks=checks,
    )

    # ---- Score ----
    critical = sum(1 for v in violations if v["Vltn_Severity"] == "critical")
    warning = sum(1 for v in violations if v["Vltn_Severity"] == "warning")
    score = max(0, 100 - (critical * 15 + warning * 5))
    unevaluated=[c for c in checks if c['status']=='not_evaluated']
    if unevaluated:score=None

    # The occupant-load numbers are meaningless without the classification they
    # were computed under, so they always travel together.
    load_rule = rules.get("Occupant_Load_Factor")
    fr4_check = next((c for c in checks if c.get("rule_id") == "fr4"), None)
    space_syntax = analyze_space_syntax(
        W, H, doors, placements, floor=floor, occluding_categories=BLOCKING_CATEGORIES,
    )

    disabled_rules = [
        {
            "rule_id": getattr(r, "Frcode_ID", None),
            "metric": getattr(r, "Frcode_Metric", None),
            "title": getattr(r, "Frcode_Title", None),
            "section": getattr(r, "Frcode_Section", None),
        }
        for r in (inputs.get("disabled_builtin_rules") or [])
    ]
    disabled_notes = [
        f"Built-in rule disabled by administrator: {d['title']}"
        + (f" ({d['section']})" if d.get("section") else "")
        + " — not evaluated."
        for d in disabled_rules
    ]

    summary = {
        "total_exits": exit_count,
        "occupant_load": occupancy,
        "occupancy_class": occ_class,
        "occupancy_class_label": occupancy_label(occ_class) if occ_class else None,
        "occupancy_class_confirmed": confirmed,
        "load_factor": float(load_rule.Frcode_Value) if (load_rule and not multi_space and occ_class is not None) else None,
        "max_occupant_load": int(physical_area / float(load_rule.Frcode_Value)) if (load_rule and not multi_space and occ_class is not None) else None,
        "occupant_load_check": fr4_check,
        "floor_area": round(physical_area, 2),
        "triggered_systems": triggered_systems,
        "obstructions": len(violations),
        "score": score,
        "assessment_complete": not bool(unevaluated),
        "checks": checks,
        "disabled_rules": disabled_rules,
        "travel_trace": travel_trace,
        "travel_unreachable_area_sqm": travel_unreachable_area_sqm,
        "travel_unreachable_at": travel_unreachable_at,
        # How the room was resolved and what about it is unverified. The UI uses
        # this to say whether the layout rests on template or default geometry.
        "geometry_source": inputs.get("geometry_source", "default"),
        "geometry_limitations": list(inputs.get("geometry_limitations") or []) + [c['detail'] for c in unevaluated] + disabled_notes,
        "space_syntax": space_syntax,
    }
    return violations, summary


async def _lock_project(proj_id, db):
    """Serialise the check per project for the rest of the transaction.

    The verdict is written delete-then-insert. Two checks running at once on
    the same project (the editor fires one on mount and another when the
    layout key settles) interleaved: the later DELETE removed rows the earlier
    request had just inserted, so its `db.refresh` raised InvalidRequestError —
    the 500 the planner saw on Run check. Even when both survived, whichever
    committed last silently replaced the other's violation set.

    Locking the project row makes the second waiter re-read the layout only
    after the first has committed. Callers that already hold this lock (version
    saves) take it again harmlessly — it is the same transaction.
    """
    await db.execute(
        select(Project.Proj_ID).where(Project.Proj_ID == proj_id).with_for_update()
    )


async def apply_check_state(proj_id, violations, summary, db):
    """Stage a verdict: replace the violation set and set the project's score.

    The caller owns the commit — version saves keep their project-row lock
    until their own commit, so the score and the snapshot land atomically.
    """
    await _lock_project(proj_id, db)
    project = await db.get(Project, proj_id)
    acked_fps = {
        item.get("fingerprint")
        for item in (getattr(project, "Proj_AcknowledgedWarnings", None) or [])
        if isinstance(item, dict) and item.get("fingerprint")
    } if project is not None else set()
    for v in violations:
        if v.get("Vltn_Severity") == "warning" and v.get("Vltn_Fingerprint") and v.get("Vltn_Fingerprint") in acked_fps:
            v["Vltn_AcknowledgedFlag"] = True
        else:
            v["Vltn_AcknowledgedFlag"] = False
    await db.execute(delete(ComplianceViolation).where(ComplianceViolation.Proj_ID == proj_id))
    rows = [ComplianceViolation(**v) for v in violations]
    db.add_all(rows)

    # Persist the score so the dashboard and project list can show it. Without
    # this the API returned no score at all and every project rendered as 0%.
    if project is not None:
        project.Proj_SafetyScore = summary.get("score")
        project.Proj_LastCheckedAt = datetime.now(timezone.utc)
    # Derive the layout status the KB defines for Proj_Status' sibling display
    # (Safe / Warning / Violation) from the same run.
    if any(v.get("Vltn_Severity") == "critical" for v in violations):
        summary["status"] = "violation"
    elif violations or summary.get('assessment_complete') is False:
        summary["status"] = "warning"
    else:
        summary["status"] = "safe"
    return rows


async def _persist_check(proj_id, violations, summary, db, inputs=None):
    """Replace the project's violation set and store the resulting score.

    Shared by the check endpoint and auto-resolve, so a layout changed by
    auto-resolve leaves exactly the same stored state as one checked by hand.
    """
    rows = await apply_check_state(proj_id, violations, summary, db)
    project = await db.get(Project, proj_id)
    if project is not None:
        from app.versions import record_compliance_version
        await record_compliance_version(project, violations, summary, db, inputs=inputs)
    await db.commit()
    if not rows:
        return []
    res = await db.execute(
        select(ComplianceViolation)
        .where(ComplianceViolation.Proj_ID == proj_id)
        .order_by(ComplianceViolation.Vltn_DetectedAt.desc())
    )
    return list(res.scalars().all()) if hasattr(res, "scalars") else rows


@router.post("/projects/{proj_id}/check")
async def run_compliance_check(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Run the deterministic rule engine: replaces the project's violation set
    and returns violations + summary (score, findings, per-rule results)."""
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await _load_engine_inputs(proj_id, db, project=project)
    violations, summary = await anyio.to_thread.run_sync(_evaluate, proj_id, inputs)
    rows = await _persist_check(proj_id, violations, summary, db, inputs=inputs)

    return {
        "violations": [_violation_to_response(v) for v in rows],
        "summary": summary,
    }


@router.patch("/violations/{violation_id}/resolve", response_model=ViolationOut)
async def resolve_violation(
    violation_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Join through Project so a planner can only resolve violations on their
    # own layouts — the violation ID alone is a guessable integer.
    result = await db.execute(
        select(ComplianceViolation)
        .join(Project, Project.Proj_ID == ComplianceViolation.Proj_ID)
        .where(
            ComplianceViolation.Vltn_ID == violation_id,
            Project.Owner_ID == current_user.User_ID,
            Project.Proj_DeletedAt.is_(None),
        )
    )
    violation = result.scalar_one_or_none()
    if not violation:
        raise HTTPException(status_code=404, detail="Violation not found")
    violation.Vltn_ResolvedFlag = True
    await db.flush()
    project = await db.get(Project, violation.Proj_ID)
    updated_score = None
    if project is not None and project.Proj_SafetyScore is not None:
        rem_result = await db.execute(
            select(ComplianceViolation.Vltn_Severity).where(
                ComplianceViolation.Proj_ID == violation.Proj_ID,
                ComplianceViolation.Vltn_ResolvedFlag.is_(False),
            )
        )
        severities = rem_result.scalars().all()
        crit = sum(1 for s in severities if s == "critical")
        warn = sum(1 for s in severities if s == "warning")
        updated_score = max(0, 100 - (crit * 15 + warn * 5))
        project.Proj_SafetyScore = updated_score
    await db.commit()
    await db.refresh(violation)
    resp = _violation_to_response(violation)
    resp["Proj_SafetyScore"] = updated_score
    return resp


@router.patch("/violations/{violation_id}/acknowledge", response_model=ViolationOut)
async def acknowledge_violation(
    violation_id: int,
    body: AcknowledgeViolationRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Silence or un-silence an advisory warning across re-checks.

    Critical statutory breaches can never be silenced. Acknowledgements are
    keyed by `Vltn_Fingerprint` on the project so dragging unrelated furniture
    never brings the same warning back, while escalating to critical auto-unmutes.
    """
    result = await db.execute(
        select(ComplianceViolation)
        .join(Project, Project.Proj_ID == ComplianceViolation.Proj_ID)
        .where(
            ComplianceViolation.Vltn_ID == violation_id,
            Project.Owner_ID == current_user.User_ID,
            Project.Proj_DeletedAt.is_(None),
        )
    )
    violation = result.scalar_one_or_none()
    if not violation:
        raise HTTPException(status_code=404, detail="Violation not found")
    if violation.Vltn_Severity == "critical":
        raise HTTPException(status_code=400, detail="Critical statutory violations cannot be silenced.")

    fp = violation.Vltn_Fingerprint or f"desc:{violation.Frcode_ID}:{violation.Vltn_Description[:80]}"
    violation.Vltn_Fingerprint = fp
    violation.Vltn_AcknowledgedFlag = bool(body.acknowledged)

    project = await db.get(Project, violation.Proj_ID)
    if project is not None:
        existing = [
            item for item in (getattr(project, "Proj_AcknowledgedWarnings", None) or [])
            if isinstance(item, dict) and item.get("fingerprint") != fp
        ]
        if body.acknowledged:
            existing.append({
                "fingerprint": fp,
                "acknowledged_at": datetime.now(timezone.utc).isoformat(),
                "description": violation.Vltn_Description,
            })
        project.Proj_AcknowledgedWarnings = existing

    await db.commit()
    await db.refresh(violation)
    return _violation_to_response(violation)


# ========================================================================
# NLP QUERY
# ========================================================================
# Plain-language compliance questions, mapped to the rule they ask about.
# Kept as a table so the chatbot's vocabulary is one readable list and the
# mapping is testable without a database.
_RULE_QUERY_TOPICS = (
    (("aisle", "lapad", "corridor"), "Aisle_Width_Min",
     "RA 9514 RIRR 2019 §10.2.8.2 para D mandates minimum 1.12 m clear exit access corridor width for >= 50 persons (§10.2.5.2 para F sets 0.915 m general minimum; §10.2.8.2 para H.2 governs assembly seating aisles)."),
    (("clearance", "obstruct"), "Exit_Clearance_Min",
     "Keep every exit free and unobstructed at all times under RA 9514 RIRR 2019 Rule 10, Div. 2, para 4 & §10.2.5.2 para H.1, with clear doorway landing equal to the door leaf width (§10.2.5.3 para E.3)."),
    (("food", "pagkain"), "Exit_Clearance_Min",
     "Food stations near exits obstruct egress access under RA 9514 RIRR 2019 Rule 10, Div. 2, para 4 & §10.2.5.2 para H.1 — relocate them to a non-egress wall."),
    (("capacity", "occupant", "tao", "ilang"), "Occupant_Load_Factor",
     "Calculated per RA 9514 RIRR 2019 §10.2.8.1 (0.65 m²/person net for concentrated assembly without fixed seats; 1.40 m²/person net for less concentrated assembly)."),
    (("exit", "labasan"), "Exit_Width_Min",
     "RA 9514 RIRR 2019 §10.2.5.3 para E.1 mandates statutory minimum clear door opening of 0.71 m (710 mm) and max single leaf 1.22 m (para E.2); general minimum egress width is 0.915 m (§10.2.5.2 para F)."),
    (("extinguisher", "fire ext"), "Extinguisher_Spacing_Max",
     "RA 9514 RIRR 2019 §10.2.6.9 para G.2 Tables 7-8 scale the requirement "
     "by hazard class and extinguisher rating (Class A 15/12/10 m, Class B "
     "10 m, higher-rated units up to 15 m). The value above is the outer "
     "ceiling VenFlo can enforce; it does not record the hazard class or "
     "rating, so the layout is never reported as fully verified."),
    (("travel", "distansya"), "Travel_Dist_Max",
     "RA 9514 RIRR 2019 §10.2.8.2 para E limits travel distance in assembly occupancies to 46 m (unsprinklered) or 61 m (approved, supervised sprinklered), measured per §10.2.5.2 para J."),
    (("dead",), "DeadEnd_Corridor_Max",
     "RA 9514 RIRR 2019 §10.2.5.2 para I limits dead-end corridors/pockets to 6.0 m (§10.2.8.2 para H.2.d limits assembly dead-end aisles to 6.1 m)."),
)


def rule_query_topic(query: str) -> tuple[str | None, str]:
    """(metric, extra) for a plain-language question, or (None, "") when no
    topic matches. Case-insensitive; the first topic whose keyword appears
    wins, in table order."""
    q = (query or "").lower()
    for needles, metric, extra in _RULE_QUERY_TOPICS:
        if any(needle in q for needle in needles):
            return metric, extra
    return None, ""


def active_violation_note(violations) -> str:
    """The deterministic 'why is it failing' half of an answer.

    Lists the project's unresolved violations for the rule just described, so
    the question 'why is my aisle failing?' gets the rule and the actual gaps
    in one answer. Resolved rows are excluded; empty input yields ''.
    """
    active = [v for v in (violations or [])
              if not getattr(v, "Vltn_ResolvedFlag", False)]
    if not active:
        return ""
    count = len(active)
    shown = active[:3]
    noun = "violation" if count == 1 else "violations"
    note = f" Current layout: {count} active {noun} for this rule"
    details = "; ".join(
        str(getattr(v, "Vltn_Description", "")).strip() for v in shown
        if getattr(v, "Vltn_Description", None))
    if details:
        note += f" — {details}"
        if count > len(shown):
            note += f"; +{count - len(shown)} more"
    return note + "."


def compliance_answer_facts(rule, articles, violations, question) -> dict:
    """The only facts a Gemini-phrased compliance answer may state.

    Built from the matched FireCodeRule row, the knowledge-base articles
    linked to it and this project's unresolved violations — never from the
    open web or the model's own guesses. Article bodies are truncated so a
    question cannot balloon the prompt.
    """
    return {
        "question": question,
        "rule": {
            "metric": rule.Frcode_Metric,
            "title": rule.Frcode_Title,
            "value": float(rule.Frcode_Value),
            "unit": rule.Frcode_Unit,
            "operator": rule.Frcode_Operator,
            "section": rule.Frcode_Section,
            "description": rule.Frcode_Description,
            "version": rule.Frcode_Version,
        },
        "knowledge_base": [
            {
                "title": article.FrcA_Title,
                "section": article.FrcA_Section,
                "plain_text": (article.FrcA_PlainText or "")[:600],
                "why": (article.FrcA_Why or "")[:400],
                "how_checked": (article.FrcA_HowChecked or "")[:400],
                "verification": article.FrcA_Verification,
            }
            for article in (articles or [])[:3]
        ],
        "current_violations": [
            {
                "severity": violation.Vltn_Severity,
                "description": str(violation.Vltn_Description or "")[:300],
                "x_m": float(violation.Vltn_X) if violation.Vltn_X is not None else None,
                "y_m": float(violation.Vltn_Y) if violation.Vltn_Y is not None else None,
            }
            for violation in (violations or [])[:5]
        ],
    }


def _rule_citation(rule) -> dict:
    """Citation for a rule, tagged with the id its article links back to."""
    return {
        "title": rule.Frcode_Title,
        "section": rule.Frcode_Section,
        "metric": rule.Frcode_Metric,
        "value": float(rule.Frcode_Value),
        "unit": rule.Frcode_Unit,
        "rule_id": rule.Frcode_ID,
    }


def _article_citation(article, rule=None) -> dict:
    """Citation for a knowledge-base article, tagged with its own id."""
    return {
        "title": article.FrcA_Title,
        "section": article.FrcA_Section,
        "metric": article.FrcA_Metric or (rule.Frcode_Metric if rule else None),
        "value": None,
        "unit": None,
        "rule_id": getattr(article, "Frcode_ID", None),
        "article_id": getattr(article, "FrcA_ID", None),
    }


def compliance_citations(rule, articles) -> list[dict]:
    """The rule and article citations shown beneath an answer, deduped."""
    candidates = [_rule_citation(rule)]
    for article in (articles or [])[:2]:
        candidates.append(_article_citation(article, rule))
    seen, out = set(), []
    for citation in candidates:
        key = str(citation["title"] or "").strip().lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(citation)
    return out


def compliance_project_answer_facts(inputs, violations, summary, articles, query="") -> dict:
    """Bounded, live project context for broad layout and fire-code questions."""
    project = inputs["project"]
    rules = sorted(inputs["rules"].values(), key=lambda rule: rule.Frcode_Title.lower())
    placements = inputs["placements"]
    query_terms = [word for word in re.findall(r"[a-z0-9]+", query.lower()) if len(word) >= 4]
    placements = sorted(
        placements,
        key=lambda placement: sum(
            1 for term in query_terms
            if term in f"{placement['label']} {placement['name']} {placement['category']}".lower()
        ),
        reverse=True,
    )
    return {
        "project": {
            "name": project.Proj_Name,
            "venue_name": project.Proj_VenueName,
            "occupancy_class": normalize_occupancy_class(project.Proj_OccupancyClass),
            "expected_occupancy": int(inputs.get("occupancy") or 0),
        },
        "layout": {
            "width_m": inputs["width"],
            "height_m": inputs["height"],
            "floor_area_sqm": summary.get("floor_area", round(inputs["width"] * inputs["height"], 2)),
            "geometry_source": inputs.get("geometry_source"),
            "geometry_limitations": inputs.get("geometry_limitations") or [],
            "boundary": inputs.get("boundary"),
            "doors": inputs["doors"][:30],
            "windows": inputs["windows"][:30],
            "columns": (inputs.get("columns") or [])[:30],
            "placements": [
                {
                    "label": placement["label"],
                    "asset": placement["name"],
                    "category": placement["category"],
                    "x_m": placement["x"],
                    "y_m": placement["y"],
                    "width_m": placement["w"],
                    "height_m": placement["h"],
                    "rotation_degrees": placement.get("rotation", 0),
                    **(
                        {
                            "is_dynamic": True,
                            "configured_chairs": int(
                                (placement.get("config") if isinstance(placement.get("config"), dict) else {}).get("chairs") or 0
                            ),
                            **(
                                {"head_chairs": True}
                                if isinstance(placement.get("config"), dict) and placement["config"].get("headChairs")
                                else {}
                            ),
                        }
                        if isinstance(placement.get("config"), dict)
                        or placement.get("category") == "Dynamic Assets"
                        or str(placement.get("artwork_key") or "").startswith("dynamic-")
                        else {}
                    ),
                }
                for placement in placements[:50]
            ],
            "total_configured_chairs": sum(
                int(p["config"].get("chairs") or 0)
                for p in placements
                if isinstance(p.get("config"), dict) and p["config"].get("chairs") is not None
            ),
            "placements_omitted": max(0, len(placements) - 50),
        },
        "current_compliance": {
            "score": summary["score"],
            "checks": summary["checks"][:30],
            "travel_trace": summary.get("travel_trace"),
            "active_violations": [
                {
                    "severity": getattr(violation, "Vltn_Severity", None) if not isinstance(violation, dict) else violation.get("Vltn_Severity"),
                    "description": getattr(violation, "Vltn_Description", None) if not isinstance(violation, dict) else violation.get("Vltn_Description"),
                    "x_m": getattr(violation, "Vltn_X", None) if not isinstance(violation, dict) else violation.get("Vltn_X"),
                    "y_m": getattr(violation, "Vltn_Y", None) if not isinstance(violation, dict) else violation.get("Vltn_Y"),
                    "rule_id": getattr(violation, "Frcode_ID", None) if not isinstance(violation, dict) else violation.get("Frcode_ID"),
                }
                for violation in violations[:40]
            ],
            "violations_omitted": max(0, len(violations) - 40),
        },
        "applicable_fire_code_rules": [
            {
                "title": rule.Frcode_Title,
                "metric": rule.Frcode_Metric,
                "threshold": float(rule.Frcode_Value),
                "unit": rule.Frcode_Unit,
                "operator": rule.Frcode_Operator,
                "section": rule.Frcode_Section,
                "description": rule.Frcode_Description,
                "compliance_level": getattr(rule, "Frcode_ComplianceLevel", "mandatory"),
                "occupancy_class": getattr(rule, "Frcode_OccupancyClass", None),
            }
            for rule in rules[:40]
        ],
        "fire_code_knowledge_base": [
            {
                "title": article.FrcA_Title,
                "section": article.FrcA_Section,
                "plain_text": (article.FrcA_PlainText or "")[:1200],
                "why": (article.FrcA_Why or "")[:300],
                "how_checked": (article.FrcA_HowChecked or "")[:300],
                "verification": article.FrcA_Verification,
                "source_url": getattr(article, "FrcA_SourceUrl", None),
            }
            for article in articles[:8]
        ],
        "knowledge_base": [
            {
                "title": article.FrcA_Title,
                "section": article.FrcA_Section,
                "plain_text": (article.FrcA_PlainText or "")[:1200],
                "why": (article.FrcA_Why or "")[:300],
                "how_checked": (article.FrcA_HowChecked or "")[:300],
                "verification": article.FrcA_Verification,
                "source_url": getattr(article, "FrcA_SourceUrl", None),
            }
            for article in articles[:8]
        ],
        "current_violations": [
            {
                "severity": getattr(v, "Vltn_Severity", None) if not isinstance(v, dict) else v.get("Vltn_Severity"),
                "description": getattr(v, "Vltn_Description", None) if not isinstance(v, dict) else v.get("Vltn_Description"),
                "x_m": getattr(v, "Vltn_X", None) if not isinstance(v, dict) else v.get("Vltn_X"),
                "y_m": getattr(v, "Vltn_Y", None) if not isinstance(v, dict) else v.get("Vltn_Y"),
                "rule_id": getattr(v, "Frcode_ID", None) if not isinstance(v, dict) else v.get("Frcode_ID"),
            }
            for v in violations[:40]
        ],
    }


_KB_SYNONYMS = {
    "lapad": ("aisle", "width"),
    "daanan": ("aisle", "corridor", "exit"),
    "pasilyo": ("aisle", "corridor"),
    "walkway": ("aisle", "corridor"),
    "bottleneck": ("aisle", "exit", "clearance"),
    "labasan": ("exit", "egress"),
    "pinto": ("exit", "door"),
    "egress": ("exit", "clearance"),
    "doorway": ("exit", "door"),
    "harang": ("clearance", "obstruct", "exit"),
    "obstruct": ("clearance", "exit"),
    "pagkain": ("clearance", "exit"),
    "buffet": ("clearance", "exit"),
    "tao": ("occupant", "capacity"),
    "kapasidad": ("occupant", "capacity"),
    "bisita": ("occupant", "capacity"),
    "guests": ("occupant", "capacity"),
    "crowd": ("occupant", "capacity"),
    "headcount": ("occupant", "capacity"),
    "apoy": ("extinguisher", "fire"),
    "pamatay": ("extinguisher",),
    "distansya": ("travel", "distance"),
    "layo": ("travel", "distance"),
    "deadend": ("dead", "corridor"),
}


async def _relevant_compliance_articles(query: str, history, db):
    """Retrieve and rank related code articles by bilingual question/history terms and metric."""
    metric, _ = rule_query_topic(query)
    stop_words = {
        "about", "after", "also", "does", "from", "have", "into", "layout", "many",
        "maximum", "minimum", "more", "much", "that", "them", "then", "there", "these",
        "this", "what", "when", "where", "which", "with", "would", "your", "firecode",
        "bakit", "paano", "pwede", "naman", "yung", "iyon",
    }
    conversation = " ".join(
        [query, *(turn.content for turn in (history or [])[-4:])]
    ).lower()
    raw_words = re.findall(r"[a-z0-9]+", conversation)
    expanded: list[str] = []
    for word in raw_words:
        if word in _KB_SYNONYMS:
            expanded.extend(_KB_SYNONYMS[word])
        if len(word) >= 4 and word not in stop_words:
            expanded.append(word)
    terms = list(dict.fromkeys(expanded))[:10]

    matches = []
    if metric:
        matches.append(FireCodeArticle.FrcA_Metric == metric)
    for term in terms:
        pattern = f"%{term}%"
        matches.extend((
            FireCodeArticle.FrcA_Title.ilike(pattern),
            FireCodeArticle.FrcA_PlainText.ilike(pattern),
            FireCodeArticle.FrcA_Why.ilike(pattern),
        ))

    if matches:
        statement = (
            select(FireCodeArticle)
            .where(or_(*matches))
            .order_by(FireCodeArticle.FrcA_IsPinned.desc(), FireCodeArticle.FrcA_Order)
            .limit(16)
        )
    else:
        statement = (
            select(FireCodeArticle)
            .order_by(FireCodeArticle.FrcA_IsPinned.desc(), FireCodeArticle.FrcA_Order)
            .limit(5)
        )
    result = await db.execute(statement)
    candidates = result.scalars().all()
    if not terms and not metric:
        return candidates

    def _score(article):
        title = (article.FrcA_Title or "").lower()
        body = f"{article.FrcA_PlainText or ''} {article.FrcA_Why or ''}".lower()
        score = 6 if (metric and article.FrcA_Metric == metric) else 0
        for term in terms:
            if term in title:
                score += 3
            elif term in body:
                score += 1
        return (score, 1 if article.FrcA_IsPinned else 0, -(article.FrcA_Order or 0))

    candidates.sort(key=_score, reverse=True)
    return candidates[:8]


def _normalize_num_token(raw: str) -> str:
    try:
        return f"{float(raw):g}"
    except (TypeError, ValueError):
        return raw


def _compliance_numbers_grounded(
    phrased: str,
    evidence_facts: dict,
    inputs: dict,
    live_violations: list,
    live_summary: dict,
) -> bool:
    """Verify every quantitative number in a Gemini compliance reply comes from facts or derived counts."""
    raw_allowed = set(re.findall(r"\d+(?:\.\d+)?", json.dumps(evidence_facts))) | {"9514", "2019"}
    doors = inputs.get("doors") or []
    placements = inputs.get("placements") or []
    checks = (live_summary or {}).get("checks") or []
    derived_counts = {
        len(doors),
        sum(1 for d in doors if str(d.get("type", "")).lower() == "exit"),
        sum(1 for d in doors if str(d.get("type", "")).lower() == "entrance"),
        sum(1 for d in doors if str(d.get("type", "")).lower() in ("entrance", "exit")),
        len(inputs.get("windows") or []),
        len(inputs.get("columns") or []),
        len(placements),
        len(live_violations or []),
        sum(1 for v in (live_violations or []) if str(v.get("Vltn_Severity", "")).lower() == "critical"),
        sum(1 for v in (live_violations or []) if str(v.get("Vltn_Severity", "")).lower() == "warning"),
        len(checks),
        sum(1 for c in checks if c.get("status") == "pass"),
        sum(1 for c in checks if c.get("status") == "fail"),
        sum(1 for c in checks if c.get("status") == "warn"),
    }
    if placements:
        from collections import Counter
        derived_counts.update(Counter(p.get("name") or "" for p in placements).values())
        chair_counts = [
            int(p["config"].get("chairs") or 0)
            for p in placements
            if isinstance(p.get("config"), dict) and p["config"].get("chairs") is not None
        ]
        derived_counts.update(chair_counts)
        if chair_counts:
            derived_counts.add(sum(chair_counts))

    allowed_norm = {_normalize_num_token(tok) for tok in raw_allowed} | {str(c) for c in derived_counts}
    # Ignore ordinary numbered-list prefixes ("1. ", "2. ") at the start of lines.
    scrubbed = re.sub(r"(?m)^\s*\d{1,2}\.\s+", "", phrased)
    claimed = re.findall(r"(?<!\w)\d+(?:\.\d+)?", scrubbed)
    return all(_normalize_num_token(tok) in allowed_norm for tok in claimed)


def _compliance_follow_ups(
    query: str,
    metric: str | None,
    live_summary: dict | None,
    live_violations: list,
    inputs: dict | None,
) -> list[str]:
    """Generate 2-3 dynamic follow-up questions grounded in the project's live compliance state."""
    q = (query or "").lower()
    filipino = bool(re.search(r"\b(kumusta|kamusta|pwede|paano|bakit|ano|gaano|naman|yung|ang|lapad|labasan)\b", q))
    checks = (live_summary or {}).get("checks") or []
    failing = [c for c in checks if c.get("status") == "fail"]
    warning = [c for c in checks if c.get("status") == "warn"]
    out: list[str] = []

    if failing:
        other_failing = [c for c in failing if c.get("metric") != metric]
        if metric and any(c.get("metric") == metric for c in failing) and not re.search(r"\b(fix|resolve|paano|ayusin)\b", q):
            out.append("Paano ko maaayos ang finding na ito?" if filipino else "How can I fix this finding in the layout?")
        for chk in (other_failing or failing)[:2]:
            title = chk.get("title") or "this check"
            prompt = (
                f"Bakit bagsak ang {title}?"
                if filipino
                else f"Why is {title} failing?"
            )
            if prompt.lower() not in q:
                out.append(prompt)
        if len(out) < 3 and not re.search(r"\b(list|all|critical|violations)\b", q):
            out.append("Anu-ano ang lahat ng active violations?" if filipino else "List all active violations")
    else:
        if warning:
            title = warning[0].get("title") or "this check"
            out.append(f"What needs verification for {title}?")
        out.append(
            "Ano ang kailangan ng on-site BFP verification?"
            if filipino
            else "What still needs on-site BFP verification?"
        )
        out.append(
            "Ilang tao ang legal na kasya sa kwartong ito?"
            if filipino
            else "How many people can this room legally hold?"
        )

    doors = (inputs or {}).get("doors") or []
    if len(out) < 3 and len(doors) >= 2 and re.search(r"\b(left|right|top|bottom|north|south|east|west)\b", q):
        out.append("What about the other exit?")

    return list(dict.fromkeys(out))[:3]


def compliance_context_citations(query: str, inputs, articles, preferred_metric=None) -> list[dict]:
    """Cite only evidence the answer actually names, never nearby search hits."""
    terms = [word for word in re.findall(r"[a-z0-9]+", query.lower()) if len(word) >= 4]
    ranked = []
    for rule in inputs["rules"].values():
        text = " ".join((rule.Frcode_Title or "", rule.Frcode_Metric or "", rule.Frcode_Description or "")).lower()
        score = sum(1 for term in terms if term in text)
        if rule.Frcode_Metric == preferred_metric and any(term in text for term in terms):
            score += 10
        ranked.append((score, rule))
    ranked.sort(key=lambda item: item[0], reverse=True)
    if not ranked:
        return []
    selected = [rule for _score, rule in ranked if (
        (rule.Frcode_Section and rule.Frcode_Section.lower() in query.lower())
        or (rule.Frcode_Title and rule.Frcode_Title.lower() in query.lower())
        or (rule.Frcode_Metric == preferred_metric and
            re.search(rf"(?<!\d){re.escape(str(float(rule.Frcode_Value)))}(?!\d)", query))
    )][:3]
    if not selected:
        return []

    candidates = [{
        "title": rule.Frcode_Title,
        "section": rule.Frcode_Section,
        "metric": rule.Frcode_Metric,
        "value": float(rule.Frcode_Value),
        "unit": rule.Frcode_Unit,
        "rule_id": rule.Frcode_ID,
    } for rule in selected]
    candidates.extend({
        "title": article.FrcA_Title,
        "section": article.FrcA_Section,
        "metric": article.FrcA_Metric,
        "value": None,
        "unit": None,
        "rule_id": getattr(article, "Frcode_ID", None),
        "article_id": getattr(article, "FrcA_ID", None),
    } for article in (articles or [])[:3]
        if article.FrcA_Section and article.FrcA_Section.lower() in query.lower())

    seen, citations = set(), []
    for candidate in candidates:
        key = str(candidate["title"] or "").strip().lower()
        if key and key not in seen:
            seen.add(key)
            citations.append(candidate)
    return citations[:6]


def _fallback_compliance_reply(query, metric, rules, violations, summary=None,
                               inputs=None, history=None):
    """Short answer from the current rule and check, without model guesses."""
    q = query.lower().strip()
    from app.compliance.layout_answers import layout_fact_reply
    layout_reply = layout_fact_reply(query, inputs)
    if layout_reply:
        return layout_reply[0], []
    filipino = bool(re.search(r"\b(kumusta|kamusta|pwede|paano|bakit|ano|gaano|naman|yung|ang)\b", q))
    if re.fullmatch(r"(hi|hello|hey|kumusta|kamusta|magandang (?:araw|umaga|hapon))\W*", q):
        return ("Kumusta! Maaari kitang tulungang unawain ang fire code checks ng layout na ito. Ano ang gusto mong tingnan?"
                if filipino else "Hi! I can help you understand this layout's fire code checks. What would you like to look at?"), []
    if "other exit" in q or "ibang labasan" in q:
        doors = (inputs or {}).get("doors") or []
        prior = " ".join(turn.content.lower() for turn in (history or [])[-4:]
                         if turn.role == "user")
        mentioned = [door for door in doors if any(
            str(value).lower() in prior for value in (door.get("id"), door.get("wall"))
            if value and len(str(value)) > 2)]
        if len(doors) == 2 and len(mentioned) == 1:
            other = next(door for door in doors if door is not mentioned[0])
            wall = other.get("wall") or "another wall"
            width = other.get("width")
            if width is not None:
                return (f"The other exit is on the {wall} wall and its recorded width is {float(width):g} m. "
                        "Review its clearance and run the layout check for a preliminary assessment."), []
        return "Which exit do you mean? Tell me its location or label so I can check the right one.", []
    if metric is None:
        if summary and re.search(r"(layout|violation|flag|check|status|problema|issue|kamusta)", q):
            failing = [c for c in summary.get("checks", []) if c.get("status") == "fail"]
            if failing:
                names = ", ".join(c.get("title", "a layout check") for c in failing[:3])
                return (f"This preliminary layout check flags {len(failing)} issue(s), including {names}. "
                        "Ask about one finding and I can explain the measured result and rule."), []
            return ("The current preliminary layout check has no flagged failures in the available checks. "
                    "Some fire code details still need on-site verification; ask about a specific exit, aisle, or check."), []
        return ("I can help with this project's dimensions, placed assets, asset locations, exits, aisles, occupancy, travel distance, or other checks. "
                "Which part of the layout or fire code would you like to discuss?"), []
    rule = rules.get(metric)
    if rule is None:
        return "I don't have an applicable rule for that topic in this project. Which part would you like to check?", []
    check = next((c for c in (summary or {}).get("checks", []) if c.get("metric") == metric), None)
    active = [v for v in violations if not (v.get("Vltn_ResolvedFlag", False)
              if isinstance(v, dict) else getattr(v, "Vltn_ResolvedFlag", False))]
    if check and check.get("status") != "fail":
        active = []
    design_benchmarks = {"Exit_Width_Min", "Exit_Clearance_Min", "Travel_Dist_Max", "Extinguisher_Spacing_Max"}
    is_design = (getattr(rule, "Frcode_ComplianceLevel", "mandatory") != "mandatory"
                 or metric in design_benchmarks)
    label = "VenFlo design benchmark" if is_design else "Configured RA 9514 rule"
    threshold = f"{float(rule.Frcode_Value):g} {rule.Frcode_Unit or ''}".strip()
    section = f" ({rule.Frcode_Section})" if rule.Frcode_Section else ""
    citation = {"title": rule.Frcode_Title, "section": rule.Frcode_Section,
                "metric": metric, "value": float(rule.Frcode_Value), "unit": rule.Frcode_Unit,
                "rule_id": rule.Frcode_ID}
    description = (rule.Frcode_Description or "").split(" Source:")[0].strip()
    requirement = ""
    if metric in {"Exit_Width_Min", "Travel_Dist_Max"} and description:
        first_sentence = description.split(". ")[0].strip()
        if "statutory" in first_sentence.lower() or "shall" in first_sentence.lower():
            requirement = f" RA 9514 requirement: {first_sentence}"
    if metric == "Extinguisher_Spacing_Max":
        requirement = " Extinguisher hazard class and rating need physical verification."
    if active:
        details = "; ".join(str(description).strip() for v in active[:2]
                            if (description := v.get("Vltn_Description") if isinstance(v, dict)
                                else getattr(v, "Vltn_Description", None)))
        opening = f"This layout has {len(active)} active {rule.Frcode_Title.lower()} finding(s)"
        if details:
            opening += f": {details}"
        answer = f"{opening}.{requirement} {label}: {threshold}{section}."
        if filipino:
            answer = (f"May {len(active)} finding sa {rule.Frcode_Title.lower()} ng layout na ito"
                      f"{': ' + details if details else ''}.{requirement} {label}: {threshold}{section}.")
        if re.search(r"\b(why|how|bakit|paano|fix|resolve)\b", q):
            answer += (" Tingnan ang mga apektadong asset, ayusin ang pagitan kung naaangkop, at patakbuhin muli ang check."
                       if filipino else " Review the affected assets in the layout, adjust their spacing if appropriate, then run the check again.")
        return answer + (" Paunang pagsusuri lamang ito." if filipino else " This is a preliminary layout assessment."), [citation]
    if check and check.get("status") == "warn":
        detail = check.get("detail") or "The needed detail is not available."
        return f"This check needs verification: {detail}{requirement} {label}: {threshold}{section}. This assessment is preliminary.", [citation]
    detail = check.get("detail") if check else None
    answer = f"{requirement.strip()} {label}: {rule.Frcode_Title} uses {threshold}{section}." if requirement else f"{label}: {rule.Frcode_Title} uses {threshold}{section}."
    if filipino:
        answer = f"{requirement.strip()} {label}: ang {rule.Frcode_Title} ay gumagamit ng {threshold}{section}." if requirement else f"{label}: ang {rule.Frcode_Title} ay gumagamit ng {threshold}{section}."
    if detail:
        answer += f" Current check: {detail}"
    else:
        answer += (" Wala akong sukat para sa tinutukoy mo; tukuyin ito o patakbuhin ang layout check."
                   if filipino else " I don't have a measured result for the item you mean; identify it or run the layout check.")
    return answer + (" Paunang pagsusuri lamang ito." if filipino else " This assessment is preliminary."), [citation]


def _requested_violation_severity(query: str) -> str | None:
    """Recognize requests to list current findings by severity."""
    q = query.lower()
    if re.search(r"\b(why|bakit|paano)\b", q):
        return None
    if not re.search(r"\b(what|which|list|show|tell|current|have|any|how many|ilan|ano|alin|may)\b", q):
        return None
    if not re.search(r"\b(violation|violations|finding|findings|warning|warnings|critical|flagged|issues|problema)\b", q):
        return None
    if re.search(r"\b(critical|kritikal|severe)\b", q):
        return "critical"
    if re.search(r"\b(warning|warnings|babala)\b", q):
        return "warning"
    if re.search(r"\b(violation|violations|finding|findings|flagged|issues|problema)\b", q):
        return "all"
    return None


def _current_violation_list(query, severity, live_violations, rules, metric=None):
    """Answer from the fresh engine result, preserving each finding's severity."""
    scoped_rule = rules.get(metric) if metric else None
    if metric and scoped_rule is None:
        return "I don't have an applicable rule for that topic in this project.", [], []
    selected = [v for v in live_violations if not v.get("Vltn_ResolvedFlag") and
                (severity == "all" or str(v.get("Vltn_Severity", "")).lower() == severity) and
                (scoped_rule is None or v.get("Frcode_ID") == scoped_rule.Frcode_ID)]
    label = {"critical": "critical violations", "warning": "warnings",
             "all": "active violations"}[severity]
    scope = f" for {scoped_rule.Frcode_Title}" if scoped_rule else ""
    if not selected:
        return (f"The current preliminary layout check found no {label}{scope}. "
                "Other checks may still need on-site verification."), [], []
    count = len(selected)
    count_label = {"critical": "critical violation", "warning": "warning",
                   "all": "active violation"}[severity] if count == 1 else label
    if re.search(r"\b(how many|count|ilan)\b", query.lower()):
        intro = f"The current preliminary layout check found {count} {count_label}{scope}."
    else:
        intro = f"The current preliminary layout check found {count} {count_label}{scope}:"
    shown = selected[:12]
    lines = []
    for index, item in enumerate(shown, 1):
        detail = str(item.get("Vltn_Description") or "Finding details are unavailable.").strip()
        if severity == "all":
            level = str(item.get("Vltn_Severity") or "unclassified").capitalize()
            detail = f"{level}: {detail}"
        lines.append(f"{index}. {detail}")
    if re.search(r"\b(how many|count|ilan)\b", query.lower()):
        answer = intro
    else:
        answer = intro + "\n" + "\n".join(lines)
        if count > len(shown):
            answer += f"\nThere are {count - len(shown)} more {label} in this check."
    by_id = {rule.Frcode_ID: rule for rule in rules.values()}
    cited_rules = []
    for item in shown:
        rule = by_id.get(item.get("Frcode_ID"))
        if rule and rule not in cited_rules:
            cited_rules.append(rule)
    citations = [{"title": rule.Frcode_Title, "section": rule.Frcode_Section,
                  "metric": rule.Frcode_Metric, "value": float(rule.Frcode_Value),
                  "unit": rule.Frcode_Unit, "rule_id": rule.Frcode_ID} for rule in cited_rules[:6]]
    checked = [str(item.get("Vltn_Description")) for item in shown[:4]
               if item.get("Vltn_Description")]
    return answer, citations, checked


@router.post("/projects/{proj_id}/nlp-query", response_model=NlpQueryResponse)
async def nlp_query(
    proj_id: int,
    body: NlpQueryRequest,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Answer fire-code and project-layout questions without changing the layout.

    Gemini gets a fresh engine evaluation, current geometry and placements,
    active applicable rules, and question-relevant knowledge-base articles.
    Without Gemini (or if it fails), the current check still produces a
    conversational, project-scoped answer.
    """
    from app.billing.quotas import enforce_monthly_quota
    from app.moderation.quotas import check_gemini_fair_use

    project = await get_owned_project(proj_id, current_user.User_ID, db)
    await enforce_monthly_quota(db, current_user, "ai_tokens")
    await check_gemini_fair_use(db, current_user)
    rules_result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_IsActive == True))
    # Answer with the rules that actually govern THIS project, so asking about
    # occupant load returns the factor its classification is checked against.
    rules = _rules_for_class(rules_result.scalars().all(),
                             normalize_occupancy_class(project.Proj_OccupancyClass))

    metric, _ = rule_query_topic(body.query)
    if metric is None and re.search(r"\b(it|that|this|other|same|naman|iyon|yun|yung)\b", body.query.lower()):
        for turn in reversed(body.history[-4:]):
            if turn.role == "user":
                metric, _ = rule_query_topic(turn.content)
                if metric:
                    break
    citations = []
    answer_source = "rules"
    violations, articles = [], []
    if metric is not None:
        rule = rules.get(metric)
        if rule is not None:
            violations_result = await db.execute(
                select(ComplianceViolation).where(
                    ComplianceViolation.Proj_ID == proj_id,
                    ComplianceViolation.Frcode_ID == rule.Frcode_ID,
                    ComplianceViolation.Vltn_ResolvedFlag.is_(False),
                ).order_by(ComplianceViolation.Vltn_DetectedAt.desc())
            )
            violations = violations_result.scalars().all()
            articles_result = await db.execute(
                select(FireCodeArticle)
                .where(or_(FireCodeArticle.FrcA_Metric == metric,
                           FireCodeArticle.Frcode_ID == rule.Frcode_ID))
                .order_by(FireCodeArticle.FrcA_Order)
                .limit(3)
            )
            articles = articles_result.scalars().all()

    # A fresh check supports broad questions and supplies measured check details.
    inputs = await _load_engine_inputs(proj_id, db)
    live_violations, live_summary = await anyio.to_thread.run_sync(_evaluate, proj_id, inputs)
    severity_request = _requested_violation_severity(body.query)
    if severity_request:
        response, citations, checked = _current_violation_list(
            body.query, severity_request, live_violations, rules, metric)
        follow_ups = _compliance_follow_ups(body.query, metric, live_summary, live_violations, inputs)
        return NlpQueryResponse(query=body.query, response=response,
                                answer_source="rules", citations=citations,
                                checked_measurements=checked, follow_ups=follow_ups)
    matched_live = [v for v in live_violations if isinstance(v, dict) and
                    metric in rules and v.get("Frcode_ID") == rules[metric].Frcode_ID]
    current_violations = matched_live if matched_live else violations
    resp, citations = _fallback_compliance_reply(body.query, metric, rules,
                                                  current_violations, live_summary,
                                                  inputs, body.history)

    # The deterministic reply remains a no-key fallback. When AI is available, every
    # question receives the current project geometry, a fresh engine verdict,
    # all applicable rule thresholds, and relevant code articles so the model
    # can handle natural language beyond those legacy keywords.
    from app.assistant import llm
    if llm.available():
        articles = await _relevant_compliance_articles(body.query, body.history, db)
        facts = compliance_project_answer_facts(
            inputs, live_violations, live_summary, articles, body.query
        )
        history = [{"role": turn.role, "content": turn.content} for turn in body.history]
        phrased = await llm.compose_compliance_answer(body.query, facts, history)
        if phrased:
            # A generated figure or section outside the supplied facts cannot be
            # attributed to any source. Keep the deterministic answer instead.
            evidence_facts = {key: value for key, value in facts.items() if key != "question"}
            unsafe_claim = re.search(
                r"\b(?:BFP[- ]approved|certified(?: by the BFP)?|I (?:moved|changed|fixed|updated) (?:the |your )?layout)\b",
                phrased, re.I)
            if _compliance_numbers_grounded(phrased, evidence_facts, inputs, live_violations, live_summary) and not unsafe_claim:
                resp = phrased
                answer_source = "gemini"
                citations = compliance_context_citations(phrased, inputs, articles, metric)

    checked = []
    if answer_source == "rules":
        from app.compliance.layout_answers import layout_fact_reply
        layout_reply = layout_fact_reply(body.query, inputs)
        if layout_reply:
            checked.extend(layout_reply[1])
    for item in current_violations[:3]:
        description = item.get("Vltn_Description") if isinstance(item, dict) else getattr(item, "Vltn_Description", None)
        if description:
            checked.append(str(description))
    if metric:
        check = next((c for c in live_summary.get("checks", []) if c.get("metric") == metric), None)
        if check and check.get("detail") and check["detail"] not in checked:
            checked.append(check["detail"])
    elif re.search(r"(layout|violation|flag|check|status|problema|issue|kamusta)", body.query.lower()):
        checked.extend(c["detail"] for c in live_summary.get("checks", [])
                       if c.get("status") == "fail" and c.get("detail"))
    if answer_source == "rules" and resp.startswith("The other exit is on the "):
        checked.insert(0, resp.split(". ")[0] + ".")
    follow_ups = _compliance_follow_ups(body.query, metric, live_summary, live_violations, inputs)
    return NlpQueryResponse(query=body.query, response=resp,
                            answer_source=answer_source, citations=citations,
                            checked_measurements=checked[:4], follow_ups=follow_ups)


# ========================================================================
# AUTO-RESOLVE
# ========================================================================
async def _build_resolution(proj_id, db, include=None):
    """Compute the remediation plan and score it with the real rule engine.

    `include` is a set of action ids to score; None means "everything the
    layout pass produced", which is what the modal opens with. Nothing is
    written, so this backs both the preview and the apply path.

    Returns (plan_dict, inputs, selected_actions).
    """
    from app.compliance.autoresolve import (
        EXTINGUISHER_NAME, apply_to_inputs, plan_resolution, plan_venue_and_event)

    inputs = await _load_engine_inputs(proj_id, db)
    ext_row = await db.execute(select(Asset).where(Asset.Asset_Name == EXTINGUISHER_NAME))
    ext_asset = ext_row.scalars().first()
    inputs["extinguisher_asset_id"] = ext_asset.Asset_ID if ext_asset else None

    def _solve_resolution():
        _, before = _evaluate(proj_id, inputs)

        # Layout first, then plan venue/event changes against the corrected room —
        # a door is only proposed for widening if moving furniture did not already
        # settle the rule that flagged it.
        layout, stuck = plan_resolution(inputs, before["checks"], before)
        after_layout = apply_to_inputs(inputs, layout)
        _, mid = _evaluate(proj_id, after_layout)
        consequential = plan_venue_and_event(after_layout, mid["checks"], mid)

        actions = layout + consequential
        by_id = {a["id"]: a for a in actions}
        default_ids = [a["id"] for a in layout]
        selected_ids = default_ids if include is None else [
            a["id"] for a in actions if a["id"] in set(include)]
        selected = [by_id[i] for i in selected_ids]

        # The projected score is this engine's verdict on the selected changes, not
        # an estimate. If the selection does not actually help, the number says so.
        _, after = _evaluate(proj_id, apply_to_inputs(inputs, selected))
        _, full = _evaluate(proj_id, apply_to_inputs(inputs, actions))
        return before, layout, stuck, actions, selected_ids, default_ids, selected, after, full

    before, layout, stuck, actions, selected_ids, default_ids, selected, after, full = (
        await anyio.to_thread.run_sync(_solve_resolution)
    )

    fails_before = {c["rule_id"] for c in before["checks"] if c["status"] == "fail"}
    plan = {
        "current_score": before["score"],
        "projected_score": after["score"],
        "reaches_full_compliance": after["score"] == 100,
        # What ticking everything would achieve — lets the UI offer a
        # "Reach 100%" control, and say so honestly when it cannot.
        "max_achievable_score": full["score"],
        "full_compliance_possible": full["score"] == 100,
        "actions": actions,
        "selected": selected_ids,
        "default_selected": default_ids,
        "unplaceable": stuck,
        "resolved_rules": sorted(
            fails_before - {c["rule_id"] for c in after["checks"] if c["status"] == "fail"}),
        "remaining_rules": sorted(
            {c["rule_id"] for c in full["checks"] if c["status"] in ("fail", "warn")}),
    }
    return plan, inputs, selected


@router.post("/projects/{proj_id}/auto-resolve/preview")
async def preview_auto_resolve(
    proj_id: int,
    body: dict | None = None,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Dry run: every change auto-resolve can make, and what each one claims.

    Writes nothing. Pass {"include": [action_id, ...]} to score a particular
    selection; omit it for the default (layout changes only). The planner
    reviews this before anything moves — the validation board's "Balanced
    Integration" finding was that planners want suggestions they can refine,
    not automation they cannot see.
    """
    await get_owned_project(proj_id, current_user.User_ID, db)
    include = (body or {}).get("include")
    plan, _, _ = await _build_resolution(proj_id, db, include=include)
    return plan


@router.post("/projects/{proj_id}/auto-resolve/apply")
async def apply_auto_resolve(
    proj_id: int,
    body: dict | None = None,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Apply the selected actions and re-run the check.

    The plan is recomputed here and the request's `include` list only *selects*
    from it, so what gets applied is always a plan this engine just produced
    against the layout as it stands right now — a client cannot inject a change
    of its own. Returns `undo`, the inverse of everything applied.
    """
    from app.billing.quotas import enforce_monthly_quota, record_quota_event

    project = await get_owned_project(proj_id, current_user.User_ID, db)
    await enforce_monthly_quota(db, current_user, "auto_fix_runs")
    include = (body or {}).get("include")
    plan, inputs, actions = await _build_resolution(proj_id, db, include=include)

    by_id = {p["id"]: p for p in inputs["placements"]}
    doors = [dict(d) for d in inputs["doors"]]
    doors_by_id = {d.get("id"): d for d in doors}
    undo = []
    created = []
    doors_touched = False

    for act in actions:
        kind = act["kind"]
        if kind == "move_placement":
            row = await db.get(AssetPlacement, act["placement_id"])
            if row is None or row.Proj_ID != proj_id:
                continue          # deleted mid-flight; skip rather than fail
            prev = by_id.get(act["placement_id"])
            undo.append({"kind": "move_placement", "placement_id": row.AsstP_ID,
                         "to": [float(prev["x"]), float(prev["y"])]})
            row.AsstP_X, row.AsstP_Y = act["to"][0], act["to"][1]
        elif kind == "add_placement":
            row = AssetPlacement(
                Proj_ID=proj_id, Asset_ID=act["asset_id"],
                AsstP_X=act["to"][0], AsstP_Y=act["to"][1], AsstP_Rotation=0,
                AsstP_Width=act["width"], AsstP_Height=act["height"],
                AsstP_Label=act["label"],
            )
            db.add(row)
            created.append(row)
        elif kind == "set_door_width":
            d = doors_by_id.get(act["door_id"])
            if d:
                d["width"] = act["to"]
                doors_touched = True
        elif kind == "move_door":
            d = doors_by_id.get(act["door_id"])
            if d:
                d["position"] = act["to"]
                doors_touched = True
        elif kind == "add_door":
            doors.append({"id": f"auto-{act['wall']}", "wall": act["wall"],
                          "position": act["position"], "width": act["width"],
                          "type": "exit", "hinge": "left", "swing": "outward"})
            doors_touched = True
        elif kind == "set_occupancy":
            undo.append({"kind": "set_occupancy", "to": project.Proj_Occupancy})
            project.Proj_Occupancy = act["to"]

    if doors_touched:
        # One undo entry for the whole blueprint: door edits are interdependent
        # (an added door shifts what "the other exit" means), so restoring them
        # piecemeal could leave a state neither before nor after.
        custom = dict(_parse_json(project.Proj_CustomDimensions, {}) or {})
        undo.append({"kind": "restore_doors", "doors": custom.get("doors") or inputs["doors"]})
        custom.setdefault("width", inputs["width"])
        custom.setdefault("height", inputs["height"])
        custom["doors"] = doors
        project.Proj_CustomDimensions = custom

    await db.commit()
    for row in created:
        await db.refresh(row)
        undo.append({"kind": "remove_placement", "placement_id": row.AsstP_ID})

    # Re-run so stored violations and the project score match the new layout.
    violations, summary = await _run_engine(proj_id, db)
    await _persist_check(proj_id, violations, summary, db)
    await record_quota_event(db, current_user.User_ID, "auto_fix_runs", commit=True)

    return {"applied": len(actions), "undo": undo, "summary": summary, "plan": plan}


@router.post("/projects/{proj_id}/auto-resolve/undo")
async def undo_auto_resolve(
    proj_id: int,
    body: dict,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Reverse an applied plan using the inverse actions `apply` handed back."""
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    for act in (body.get("undo") or []):
        kind = act.get("kind")
        if kind == "set_occupancy":
            project.Proj_Occupancy = act.get("to")
            continue
        if kind == "restore_doors":
            custom = dict(_parse_json(project.Proj_CustomDimensions, {}) or {})
            custom["doors"] = act.get("doors") or []
            project.Proj_CustomDimensions = custom
            continue
        row = await db.get(AssetPlacement, act.get("placement_id"))
        if row is None or row.Proj_ID != proj_id:
            continue
        if kind == "move_placement":
            row.AsstP_X, row.AsstP_Y = act["to"][0], act["to"][1]
        elif kind == "remove_placement":
            await db.delete(row)
    await db.commit()

    violations, summary = await _run_engine(proj_id, db)
    await _persist_check(proj_id, violations, summary, db)
    return {"summary": summary}


# ========================================================================
# PRELIMINARY RA 9514 REPORT EXPORT
# ========================================================================
@router.get("/projects/{proj_id}/audit")
async def export_bfp_audit(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Printable preliminary RA 9514 layout report, referencing BFP Form BFP-QSF-FSED-061 checklist items.

    Runs the engine fresh rather than reading stored violations, so the
    document can never describe a layout the planner has since changed.
    """
    from app.billing.quotas import enforce_monthly_quota, record_quota_event

    project = await get_owned_project(proj_id, current_user.User_ID, db)
    await enforce_monthly_quota(db, current_user, "pdf_exports")

    pdf_data, _meta = await collect_audit_data(project, proj_id, db)

    pdf_bytes = await anyio.to_thread.run_sync(build_audit_pdf, pdf_data)
    await record_quota_event(db, current_user.User_ID, "pdf_exports", commit=True)

    filename = f"Preliminary-RA9514-Report-{_slug(project.Proj_Name)}.pdf"
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _slug(name: str) -> str:
    keep = [c if (c.isalnum() or c in "-_") else "-" for c in (name or "layout")]
    return "".join(keep).strip("-")[:60] or "layout"


# ========================================================================
# HELPERS
# ========================================================================
def _rule_to_response(r: FireCodeRule) -> dict:
    from app.kb.router import RA9514_SOURCE_PATH, resolve_source_url

    source_url = RA9514_SOURCE_PATH
    articles = r.__dict__.get("articles")
    if articles:
        first_url = next((a.FrcA_SourceUrl for a in articles if getattr(a, "FrcA_SourceUrl", None)), None)
        source_url = resolve_source_url(first_url)

    return {
        "Frcode_ID": r.Frcode_ID,
        "Frcode_Category": r.Frcode_Category,
        "Frcode_Section": r.Frcode_Section,
        "Frcode_Title": r.Frcode_Title,
        "Frcode_Metric": r.Frcode_Metric,
        # Two rules can share a metric and differ only by classification, so the
        # admin rule list has to show which one it is looking at.
        "Frcode_OccupancyClass": r.Frcode_OccupancyClass,
        "Frcode_Value": float(r.Frcode_Value),
        "Frcode_Unit": r.Frcode_Unit,
        "Frcode_Operator": r.Frcode_Operator,
        "Frcode_Description": r.Frcode_Description,
        "Frcode_ComplianceLevel": r.Frcode_ComplianceLevel,
        "Frcode_Version": r.Frcode_Version,
        "Frcode_IsActive": r.Frcode_IsActive,
        "Frcode_UpdatedAt": r.Frcode_UpdatedAt.isoformat() if r.Frcode_UpdatedAt else None,
        "Frcode_SourceUrl": source_url,
    }


def _violation_to_response(v: ComplianceViolation) -> dict:
    return {
        "Vltn_ID": v.Vltn_ID,
        "Proj_ID": v.Proj_ID,
        "Frcode_ID": v.Frcode_ID,
        # `is not None`, not a truthiness test: the engine emits violations at
        # room corners including (0.0, 0.0), and `if v.Vltn_X` turned a real
        # coordinate of 0 into null, dropping those pins off the blueprint.
        "Vltn_X": float(v.Vltn_X) if v.Vltn_X is not None else None,
        "Vltn_Y": float(v.Vltn_Y) if v.Vltn_Y is not None else None,
        "Vltn_Severity": v.Vltn_Severity,
        "Vltn_Description": v.Vltn_Description,
        "Vltn_ResolvedFlag": v.Vltn_ResolvedFlag,
        "Vltn_Fingerprint": getattr(v, "Vltn_Fingerprint", None),
        "Vltn_AcknowledgedFlag": bool(getattr(v, "Vltn_AcknowledgedFlag", False)),
        "Vltn_DetectedAt": v.Vltn_DetectedAt.isoformat() if v.Vltn_DetectedAt else None,
    }
