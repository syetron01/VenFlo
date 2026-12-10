"""Auto-resolve: propose layout changes that clear RA 9514 violations.

WHAT THIS DOES
--------------
Every RA 9514 violation the engine raises has a mechanical fix, so auto-resolve
can plan a route to 100%. What differs is what each fix *claims*, and that
decides whether it is applied by default or offered as a choice.

Tier "layout" — rearranging what the planner brings into the venue. Selected by
default: this is what the tool exists to do, and it asserts nothing about the
world that was not already the planner's to decide.

    fr2  aisle width          move furniture apart
    fr3  exit clearance       move furniture out of the zone
    fr5  sealed-off area      move whatever is blocking the route
    fr6  extinguisher gap     add or move extinguishers
    d3   seating row spacing  move seating rows apart

Tier "venue" — edits to the building model. Every one carries an `asserts`
string, because applying it is a claim about the real room:

    fr1  exit width           widen a door
    d1   number of exits      add an egress door
    d2   exit separation      move a door along its wall
    fr5  travel distance      add an egress door nearer the far end

Tier "event" — changes to the event rather than the plan:

    fr4  occupant load        reduce the expected headcount

Venue and event actions are offered unchecked. Not because they are wrong —
often they are exactly right, and the planner knows the venue has a second
door the blueprint is missing — but because ticking one is how the planner
says so. Silently widening a doorway to make a score read 100% would produce a
compliance report describing a building that does not exist; the planner ticking
"Widen the top-wall door to 0.91 m" is a different act entirely.

The projected score is never estimated here: the caller re-runs the real rule
engine over the proposed layout (see _evaluate in router.py).
"""

import math
from functools import lru_cache

from app.compliance.router import (
    BLOCKING_CATEGORIES,
    TRAVEL_CELL,
    _aisle_gap,
    _cell_center,
    _dist_point_obb,
    _dist_segment_obb,
    _distance_field,
    _door_center,
    _door_segment,
    _obb_corners,
    _polys_intersect,
    _worst_reachable,
)
from app.venue_types import point_in_polygon
from app.venue_geometry import structural_floor, structural_placements, placement_polygon, room_polygon
from app.compliance.space_syntax import sightline_corridor_penalty
from app.compliance.seating import is_seating_pair
from shapely.ops import unary_union

__all__ = ["plan_resolution", "plan_venue_and_event", "apply_to_inputs",
           "EXTINGUISHER_NAME"]

# Categories the planner may rearrange. Matches the fr2/fr3 aisle and clearance
# checks: wall-mounted signage forms no aisle and blocks no doorway.
RELOCATABLE = BLOCKING_CATEGORIES

# Candidate positions are tried on this lattice, nearest-first, so an asset
# lands as close to where the planner put it as the rules allow. Finer than the
# 0.25 m compliance grid would be false precision — nobody positions a banquet
# table to the centimetre.
STEP = 0.25
WALL_MARGIN = 0.1

# Relocating one asset can push another out of tolerance, so the pass repeats.
# Three rounds settles every layout we have tested; beyond that the layout is
# over-constrained and the honest answer is to say so rather than churn.
MAX_PASSES = 3

# Extinguishers are cheap to add and the coverage rule is a travel-distance
# rule, so gaps are closed by placing units at the worst-covered point.
MAX_NEW_EXTINGUISHERS = 6
EXTINGUISHER_NAME = "Fire Extinguisher Station"
EXTINGUISHER_SIZE = (0.4, 0.3)


def _rect(p):
    return (p["x"], p["y"], p["w"], p["h"])


def _overlaps(ax, ay, aw, ah, bx, by, bw, bh):
    return ax < bx + bw and ax + aw > bx and ay < by + bh and ay + ah > by


def _shapes_overlap(ax, ay, aw, ah, arot, bx, by, bw, bh, brot):
    """True when two footprints share floor, rotations included."""
    if int(round(arot or 0)) % 180 == 0 and int(round(brot or 0)) % 180 == 0:
        return _overlaps(ax, ay, aw, ah, bx, by, bw, bh)
    return _polys_intersect(_obb_corners(ax, ay, aw, ah, arot),
                            _obb_corners(bx, by, bw, bh, brot))


def _clears_doors(x, y, p, doors, w, h, clearance_min):
    """fr3: no part of the asset inside any egress door's clearance zone."""
    rot = p.get("rotation") or 0
    for d in doors:
        if str(d.get("type", "")).lower() not in ("entrance", "exit"):
            continue
        ax, ay, bx, by = _door_segment(d, w, h)
        if _dist_segment_obb(ax, ay, bx, by, x, y, p["w"], p["h"],
                             rot) < clearance_min:
            return False
    return True


def _clears_neighbours(x, y, p, others, aisle_min):
    """fr2: every passage this asset forms with another is a legal aisle.

    `_aisle_gap` returns None when two footprints form no passage at all
    (diagonal neighbours, or overlapping). Overlap is not an aisle problem but
    it is still nonsense, so it is rejected separately. Either side of the pair
    may be rotated; a candidate is always placed at the asset's own angle.
    """
    prot = p.get("rotation") or 0
    footprint = (x, y, p["w"], p["h"], prot)
    for o in others:
        # A row of seats is d3's 305 mm accessway, not fr2's 1.12 m aisle. If
        # auto-resolve treated it as an aisle it would drag chairs out of the
        # row the engine just passed.
        if is_seating_pair(p, o):
            continue
        other = (*_rect(o), o.get("rotation") or 0)
        overlaps, gap = _pair_clearance(footprint, other, aisle_min)
        if overlaps or (gap is not None and gap < aisle_min):
            return False
    return True


def _pair_clearance(first, second, aisle_min):
    if first[4] or second[4]:
        if _separated_by_aisle(*first[:4], *second[:4], aisle_min):
            return False, None
        return _rotated_pair_clearance(first, second)
    overlaps = _overlaps(*first[:4], *second[:4])
    return overlaps, None if overlaps else _aisle_gap(*first, *second)


@lru_cache(maxsize=8192)
def _rotated_pair_clearance(first, second):
    # The search revisits the same footprint pairs while trying nearby cells.
    overlaps = _shapes_overlap(*first, *second)
    return overlaps, None if overlaps else _aisle_gap(*first, *second)


def _separated_by_aisle(ax, ay, aw, ah, bx, by, bw, bh, aisle_min):
    """Skip exact geometry if the shapes cannot be within aisle range at any angle."""
    # Half the sum of the sides bounds the radius of each footprint. Test
    # separation along either axis with slack for floating-point comparisons.
    reach = (abs(aw) + abs(ah) + abs(bw) + abs(bh)) / 2 + max(aisle_min, 0) + 1e-9
    return (abs((ax + aw / 2) - (bx + bw / 2)) > reach
            or abs((ay + ah / 2) - (by + bh / 2)) > reach)


def _rotated_bounds(p):
    """Half-extents of the placement's rotated footprint (bounding box)."""
    rad = math.radians(p.get("rotation") or 0.0)
    c, s = abs(math.cos(rad)), abs(math.sin(rad))
    return (c * p["w"] / 2.0 + s * p["h"] / 2.0,
            s * p["w"] / 2.0 + c * p["h"] / 2.0)


def _candidates(p, w, h):
    """Lattice positions inside the walls, nearest to the current spot first.

    Bounds use the ROTATED bounding box, so a turned asset is not offered a
    position its corners would poke through a wall from.
    """
    ew, eh = _rotated_bounds(p)
    x_min = WALL_MARGIN + (ew - p["w"] / 2.0)
    x_max = w - WALL_MARGIN - ew - p["w"] / 2.0
    y_min = WALL_MARGIN + (eh - p["h"] / 2.0)
    y_max = h - WALL_MARGIN - eh - p["h"] / 2.0
    if x_max < x_min or y_max < y_min:
        return []
    nx = int((x_max - x_min) / STEP) + 1
    ny = int((y_max - y_min) / STEP) + 1
    out = []
    for j in range(ny):
        cy = y_min + j * STEP
        for i in range(nx):
            cx = x_min + i * STEP
            out.append(((cx - p["x"]) ** 2 + (cy - p["y"]) ** 2, cx, cy))
    out.sort()
    return out


def _find_spot(p, others, doors, w, h, aisle_min, clearance_min, floor=None):
    """Nearest legal position for p, using Space Syntax sightline/corridor
    penalty as a soft tie-breaker among nearby legal candidates."""
    best = None
    best_score = None
    first_dist_sq = None
    legal_checked = 0
    for dist_sq, cx, cy in _candidates(p, w, h):
        if first_dist_sq is not None and (dist_sq - first_dist_sq > 0.5 or legal_checked >= 8):
            break
        if floor is not None and not floor.covers(placement_polygon({**p, "x": cx, "y": cy})):
            continue
        if not _clears_doors(cx, cy, p, doors, w, h, clearance_min):
            continue
        if not _clears_neighbours(cx, cy, p, others, aisle_min):
            continue
        if first_dist_sq is None:
            first_dist_sq = dist_sq
        legal_checked += 1
        penalty = sightline_corridor_penalty(cx, cy, p, doors, w, h, floor=floor)
        score = dist_sq + 2.0 * penalty
        if best_score is None or score < best_score:
            best_score = score
            best = (cx, cy)
    return best


def _offenders(placements, doors, w, h, aisle_min, clearance_min, floor=None):
    """Relocatable assets currently breaking an aisle or clearance rule.

    Returned worst-first — an asset in several violations at once is the one
    most worth moving, and moving it often clears the others for free.
    """
    movable = [p for p in placements if p["category"] in RELOCATABLE]
    counts = {}
    reasons = {}
    for p in movable:
        if floor is not None and not floor.covers(placement_polygon(p)):
            counts[p["id"]] = counts.get(p["id"], 0) + 1
            reasons.setdefault(p["id"], []).append("geometry")
        others = [o for o in movable if o["id"] != p["id"]]
        if not _clears_doors(p["x"], p["y"], p, doors, w, h, clearance_min):
            counts[p["id"]] = counts.get(p["id"], 0) + 1
            reasons.setdefault(p["id"], []).append("fr3")
        if not _clears_neighbours(p["x"], p["y"], p, others, aisle_min):
            counts[p["id"]] = counts.get(p["id"], 0) + 1
            reasons.setdefault(p["id"], []).append("fr2")
    ordered = sorted(counts, key=lambda pid: (-counts[pid], pid))
    by_id = {p["id"]: p for p in movable}
    return [(by_id[pid], reasons[pid]) for pid in ordered]


def _plan_moves(placements, doors, w, h, aisle_min, clearance_min, floor=None):
    """Greedy relocation. Returns (actions, unfixable_labels).

    Works on a copy, so the caller's placements are untouched until it applies.
    """
    work = [dict(p) for p in placements]
    by_id = {p["id"]: p for p in work}
    actions = {}
    stuck = []

    for _ in range(MAX_PASSES):
        problems = _offenders(work, doors, w, h, aisle_min, clearance_min, floor)
        if not problems:
            break
        moved_any = False
        for p, rules in problems:
            live = by_id[p["id"]]
            others = [o for o in work
                      if o["id"] != live["id"] and o["category"] in RELOCATABLE]
            spot = _find_spot(live, others, doors, w, h, aisle_min, clearance_min, floor)
            if spot is None:
                if live["label"] not in stuck:
                    stuck.append(live["label"])
                continue
            if abs(spot[0] - live["x"]) < 1e-9 and abs(spot[1] - live["y"]) < 1e-9:
                continue
            actions[live["id"]] = {
                "kind": "move_placement",
                "placement_id": live["id"],
                "label": live["label"],
                "from": [round(p["x"], 2), round(p["y"], 2)],
                "to": [round(spot[0], 2), round(spot[1], 2)],
                "distance": round(math.hypot(spot[0] - p["x"], spot[1] - p["y"]), 2),
                "rules": sorted(set(rules)),
            }
            live["x"], live["y"] = spot
            moved_any = True
        if not moved_any:
            break

    # Anything still offending after the last pass could not be placed.
    for p, _ in _offenders(work, doors, w, h, aisle_min, clearance_min, floor):
        if p["label"] not in stuck:
            stuck.append(p["label"])
    return list(actions.values()), stuck, work


# ---------------------------------------------------------------------------
# Extinguisher placement safety (shared by the solver, Auto Resolve and the
# compliance engine).
#
# RIRR 2019 §10.2.6.9.G.2 Tables 7-8 make the required travel distance depend
# on the hazard class and the extinguisher rating, neither of which VenFlo
# records. The engine therefore fails only what every row forbids and reports
# the rest as a limitation; placement, meanwhile, must never manufacture a
# violation: no unit in a doorway, in a door's approach, in a door swing, on
# top of another asset, or out of walking reach.
# ---------------------------------------------------------------------------
DOOR_OPENING_DEPTH = 0.35   # a doorway is not wall space: never mount inside it
DOOR_APPROACH_DEPTH = 1.0   # keep the walking approach through a door clear
FRONT_PROBE = 0.35          # how far in front of a wall unit "accessible" is measured

_EGRESS_TYPES = ("entrance", "exit")


def _is_egress(door):
    return str(door.get("type", "")).lower() in _EGRESS_TYPES


def _wall_rect_corners(wall, position, width, depth, w, h):
    """Corners of the rectangle a door opening covers when extruded inward."""
    half = float(width) / 2.0
    p = float(position)
    if wall == "bottom":
        return [(p - half, h - depth), (p + half, h - depth), (p + half, h), (p - half, h)]
    if wall == "top":
        return [(p - half, 0.0), (p + half, 0.0), (p + half, depth), (p - half, depth)]
    if wall == "left":
        return [(0.0, p - half), (depth, p - half), (depth, p + half), (0.0, p + half)]
    return [(w - depth, p - half), (w, p - half), (w, p + half), (w - depth, p + half)]


def _placement_poly(x, y, p):
    return _obb_corners(x, y, p["w"], p["h"], p.get("rotation") or 0)


def _touches_wall_rect(x, y, p, wall, position, width, depth, w, h):
    return _polys_intersect(_placement_poly(x, y, p),
                            _wall_rect_corners(wall, position, width, depth, w, h))


def extinguisher_blocks_doorway(x, y, p, doors, w, h):
    """True when the unit footprint sits inside an egress door opening."""
    for d in doors:
        if not _is_egress(d):
            continue
        if d.get("segment") and d.get("normal"):
            if _touches_opening(x,y,p,d,DOOR_OPENING_DEPTH):
                return True
            continue
        if _touches_wall_rect(x, y, p, d.get("wall", "bottom"),
                              d.get("position") or 0.0, d.get("width") or 0.0,
                              DOOR_OPENING_DEPTH, w, h):
            return True
    return False


def extinguisher_blocks_approach(x, y, p, doors, w, h):
    """True when the unit stands in the walking approach to an egress door."""
    for d in doors:
        if not _is_egress(d):
            continue
        if d.get("segment") and d.get("normal"):
            if _touches_opening(x,y,p,d,DOOR_APPROACH_DEPTH):
                return True
            continue
        if _touches_wall_rect(x, y, p, d.get("wall", "bottom"),
                              d.get("position") or 0.0, d.get("width") or 0.0,
                              DOOR_APPROACH_DEPTH, w, h):
            return True
    return False


def _touches_opening(x,y,p,door,depth):
    ax,ay,bx,by=door["segment"]
    nx,ny=door["normal"]
    return _polys_intersect(_placement_poly(x,y,p),[(ax,ay),(bx,by),(bx+nx*depth,by+ny*depth),(ax+nx*depth,ay+ny*depth)])


def _swing_frame(wall, hinge_left):
    """(along-wall direction toward the far jamb, inward normal)."""
    if wall == "bottom":
        frame = ((1.0, 0.0), (0.0, -1.0))
    elif wall == "top":
        frame = ((1.0, 0.0), (0.0, 1.0))
    elif wall == "left":
        frame = ((0.0, 1.0), (1.0, 0.0))
    else:
        frame = ((0.0, 1.0), (-1.0, 0.0))
    if hinge_left:
        return frame
    # Hinge on the far jamb: the leaf sweeps back toward the near one.
    (ux, uy), (nx, ny) = frame
    return ((-ux, -uy), (nx, ny))


def extinguisher_in_door_swing(x, y, p, doors, w, h):
    """(conflict, unverified_door_ids).

    Uses the blueprint's hinge/swing when present. An inward door with no hinge
    is reported as unverified rather than assumed clear — the swing geometry is
    not available, so it was not checked.
    """
    unverified = []
    for d in doors:
        if not _is_egress(d):
            continue
        swing = str(d.get("swing") or "").lower()
        if not swing:
            # No swing geometry on the blueprint: do not assume it was checked.
            unverified.append(d.get("id"))
            continue
        if swing != "inward":
            continue
        hinge = d.get("hinge")
        if not hinge:
            unverified.append(d.get("id"))
            continue
        ax, ay, bx, by = _door_segment(d, w, h)
        near_hinge=hinge in ("left","top")
        hx, hy = (ax, ay) if near_hinge else (bx, by)
        radius = float(d.get("width") or 0.0)
        if d.get("normal"):
            length=math.hypot(bx-ax,by-ay) or 1
            ux,uy=(bx-ax)/length,(by-ay)/length
            if not near_hinge:ux,uy=-ux,-uy
            nx,ny=d["normal"]
        else:
            (ux, uy), (nx, ny) = _swing_frame(d.get("wall", "bottom"), near_hinge)
        for px, py in _placement_poly(x, y, p):
            dx, dy = px - hx, py - hy
            along = dx * ux + dy * uy
            inward = dx * nx + dy * ny
            if along >= 0 and inward >= 0 and along * along + inward * inward <= radius * radius:
                return True, unverified
    return False, unverified


def _blocking_shapes(placements):
    """Axis-aligned rects and rotated OBBs that obstruct walking."""
    rects, obbs = [], []
    for p in placements:
        if p.get("structural"):
            continue
        if p.get("category") not in BLOCKING_CATEGORIES:
            continue
        rot = int(round(p.get("rotation") or 0)) % 180
        if rot == 0:
            rects.append((p["x"], p["y"], p["w"], p["h"]))
        else:
            obbs.append((p["x"], p["y"], p["w"], p["h"], p.get("rotation") or 0))
    return rects, obbs


def _scene_floor(w,h,placements,boundary=None):
    fixed=[placement_polygon(p) for p in placements if p.get("structural")]
    if not fixed and (boundary or {}).get("kind") != "polygon":
        return None
    room=room_polygon(w,h,boundary)
    return room.difference(unary_union(fixed)) if fixed else room


def _access_field(doors, w, h, placements, cell=0.5, boundary=None):
    """Walkable distance from every point to the nearest egress door.

    Half-metre cells are enough for candidate filtering and for choosing
    coverage targets; the compliance check itself always measures on the finer
    grid. Coarsening here keeps the placement search cheap.
    """
    egress = [d for d in doors if _is_egress(d)]
    if not egress:
        return None
    rects, obbs = _blocking_shapes(placements)
    return _distance_field(w, h, [_door_segment(d, w, h) for d in egress], rects,
                           obbs=obbs, cell=cell, floor=_scene_floor(w,h,placements,boundary))


def _front_reachable(x, y, wall, item, access, w, h):
    """A wall unit is usable only if its open face can be walked up to."""
    if access is None:
        return True   # no egress geometry: accessibility is reported unverified elsewhere
    dist, blocked, gx, gy, cs = access
    cx, cy = x + item["w"] / 2.0, y + item["h"] / 2.0
    if wall == "top":
        px, py = cx, y + item["h"] + FRONT_PROBE
    elif wall == "bottom":
        px, py = cx, y - FRONT_PROBE
    elif wall == "left":
        px, py = x + item["w"] + FRONT_PROBE, cy
    else:
        px, py = x - FRONT_PROBE, cy
    if not (0.0 <= px < w and 0.0 <= py < h):
        return False
    i, j = int(px // cs), int(py // cs)
    if not (0 <= i < gx and 0 <= j < gy):
        return False
    idx = j * gx + i
    return not blocked[idx] and dist[idx] != math.inf


def _coverage(units, placements, w, h, cell=TRAVEL_CELL, boundary=None):
    """(worst walk, worst idx, unreachable area, idx) from the extinguisher set."""
    rects, obbs = _blocking_shapes(placements)
    sources = [(ux, uy, ux, uy) for ux, uy in units]
    dist, blk, gx, gy, cs = _distance_field(w, h, sources, rects, obbs=obbs, cell=cell, floor=_scene_floor(w,h,placements,boundary))
    worst, worst_idx, unreachable, unreachable_idx = _worst_reachable(dist, blk)
    return worst, worst_idx, unreachable, unreachable_idx, (dist, blk, gx, gy, cs)


def wall_candidates(item, doors, w, h, placements, access=None, step=STEP,
                    boundary=None):
    """Every safe wall position for an extinguisher, with any swing limitations.

    A candidate is rejected when it leaves the walls, overlaps a door opening,
    stands in a door's approach, conflicts with an inward door's swing, overlaps
    any placed asset, has no walkable route to its open face, or falls outside
    an irregular boundary. Extinguishers are exempt from the furniture
    clearance radius (fr3) and the aisle rule (fr2) by design; this is the
    extinguisher's own accessibility test.
    """
    if access is None:
        access = _access_field(doors, w, h, placements, boundary=boundary)

    ew, eh = item["w"], item["h"]
    candidates = []
    unverified = set()
    seen = set()
    floor=_scene_floor(w,h,placements,boundary)

    def consider(x, y, wall):
        x, y = round(x, 2), round(y, 2)
        if (x, y) in seen:
            return
        if x < WALL_MARGIN - 1e-9 or y < WALL_MARGIN - 1e-9:
            return
        if x + ew > w - WALL_MARGIN + 1e-9 or y + eh > h - WALL_MARGIN + 1e-9:
            return
        if floor is not None and not floor.covers(placement_polygon({"x":x,"y":y,"w":ew,"h":eh})):
            return
        probe = {"w": ew, "h": eh, "rotation": 0.0}
        for o in placements:
            if _shapes_overlap(x, y, ew, eh, 0.0, o["x"], o["y"], o["w"], o["h"],
                               o.get("rotation") or 0):
                return
        if extinguisher_blocks_doorway(x, y, probe, doors, w, h):
            return
        if extinguisher_blocks_approach(x, y, probe, doors, w, h):
            return
        conflict, missing = extinguisher_in_door_swing(x, y, probe, doors, w, h)
        if conflict:
            return
        unverified.update(m for m in missing if m)
        if not _front_reachable(x, y, wall, item, access, w, h):
            return
        seen.add((x, y))
        candidates.append((x, y, wall))

    span_x = w - ew - 2 * WALL_MARGIN
    span_y = h - eh - 2 * WALL_MARGIN
    if span_x < 0 or span_y < 0:
        return [], sorted(str(i) for i in unverified if i)

    for i in range(int(span_x / step) + 1):
        x = WALL_MARGIN + i * step
        consider(x, WALL_MARGIN, "top")
        consider(x, h - eh - WALL_MARGIN, "bottom")
    for j in range(int(span_y / step) + 1):
        y = WALL_MARGIN + j * step
        consider(WALL_MARGIN, y, "left")
        consider(w - ew - WALL_MARGIN, y, "right")

    if (boundary or {}).get("kind") == "polygon":
        points=boundary["points"]
        signed=sum(points[i][0]*points[(i+1)%len(points)][1]-points[(i+1)%len(points)][0]*points[i][1] for i in range(len(points)))
        for i,a in enumerate(points):
            b=points[(i+1)%len(points)];length=math.dist(a,b)
            if length<=0:continue
            ux,uy=(b[0]-a[0])/length,(b[1]-a[1])/length
            nx,ny=(-uy,ux) if signed>0 else (uy,-ux)
            if abs(nx)>1e-6 and abs(ny)>1e-6:continue
            wall="left" if nx>.5 else "right" if nx<-.5 else "top" if ny>.5 else "bottom"
            inset=(abs(nx)*ew+abs(ny)*eh)/2+WALL_MARGIN
            for k in range(1,int(length/step)):
                consider(a[0]+ux*k*step+nx*inset-ew/2,a[1]+uy*k*step+ny*inset-eh/2,wall)

    return candidates, sorted(str(i) for i in unverified if i)


def _spread_targets(dist, blocked, gx, gy, cs, n=3, min_sep=2.0):
    """The worst-served reachable cells, spread apart, as coverage targets."""
    cells = sorted(
        ((d, idx) for idx, d in enumerate(dist)
         if not blocked[idx] and d != math.inf),
        key=lambda t: -t[0],
    )
    out = []
    for _d, idx in cells:
        p = _cell_center(idx, gx, cs)
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) >= min_sep for q in out):
            out.append(p)
            if len(out) >= n:
                break
    return out


def rank_wall_candidates(candidates, units, doors, w, h, placements, item, boundary=None):
    """Best safe wall position by walkable-distance coverage, or None.

    Ranks against the same walkable field the fr6 check measures. All egress
    doors feed the baseline when no unit is placed yet, so the choice is never
    biased to the main entrance; with units down, the worst-served cell decides.
    The shortlist keeps the exact-field evaluation bounded and deterministic.
    """
    if not candidates:
        return None

    if not units:
        access = _access_field(doors, w, h, placements, boundary=boundary)
        if access is None:
            targets = [(w / 2.0, h / 2.0)]
        else:
            dist, blocked, gx, gy, cs = access
            targets = _spread_targets(dist, blocked, gx, gy, cs) or [(w / 2.0, h / 2.0)]
    else:
        _worst, worst_idx, _unreachable, unreachable_idx, field = _coverage(
            units, placements, w, h, cell=0.5, boundary=boundary)
        _dist, _blk, gx, gy, cs = field
        target_idx = unreachable_idx if unreachable_idx is not None else worst_idx
        targets = ([_cell_center(target_idx, gx, cs)] if target_idx is not None
                   else [(w / 2.0, h / 2.0)])

    shortlist = []
    for target in targets:
        ranked = sorted(
            candidates,
            key=lambda c: (math.hypot(c[0] + item["w"] / 2.0 - target[0],
                                      c[1] + item["h"] / 2.0 - target[1]),
                           c[1], c[0]),
        )
        for c in ranked[:2]:
            if c not in shortlist:
                shortlist.append(c)

    rects, obbs = _blocking_shapes(placements)
    best = None
    for c in shortlist:
        sources = [(ux, uy, ux, uy) for ux, uy in units] + [
            (c[0] + item["w"] / 2.0, c[1] + item["h"] / 2.0,
             c[0] + item["w"] / 2.0, c[1] + item["h"] / 2.0)]
        dist, blk, _gx, _gy, _cs = _distance_field(w, h, sources, rects,
                                                   obbs=obbs, cell=0.5, floor=_scene_floor(w,h,placements,boundary))
        worst, _wi, unreachable, _ui = _worst_reachable(dist, blk)
        score = (unreachable, round(worst, 3))
        if best is None or score < best[0]:
            best = (score, c)
    return best[1]


def safe_wall_spot(item, units, doors, w, h, placements, boundary=None):
    """(position, unverified_swing_door_ids) — never a mid-floor fallback.

    Returns (None, ...) when no safe wall position exists so the caller reports
    the unit instead of dropping it in a doorway or on the open floor.
    """
    access = _access_field(doors, w, h, placements, boundary=boundary)
    candidates, unverified = wall_candidates(item, doors, w, h, placements,
                                             access=access, boundary=boundary)
    return rank_wall_candidates(candidates, units, doors, w, h, placements, item, boundary), unverified


def _plan_extinguishers(work, doors, w, h, strict, asset_id, fixed=(), boundary=None):
    """Close fr6 coverage gaps by adding units only where one can be mounted safely.

    Uses the same safe wall candidates and walkable coverage field as the solver
    and the compliance check, so a unit is only ever credited with covering
    floor a person could actually walk to. Structural columns are fixed
    obstacles. If no safe wall position remains, the gap is reported rather
    than plugged with a unit in a doorway or on the open floor.
    Returns (actions, unplaceable_message_or_None).
    """
    if asset_id is None or strict is None:
        return [], None

    scene = list(work) + list(fixed)
    units = [(p["x"] + p["w"] / 2, p["y"] + p["h"] / 2) for p in work
             if p["category"] == "Signage & Safety" and "extinguisher" in p["name"].lower()]
    ew, eh = EXTINGUISHER_SIZE
    added = []
    unplaceable = None
    for _ in range(MAX_NEW_EXTINGUISHERS):
        if units:
            worst, _wi, unreachable, _ui, _field = _coverage(units, scene, w, h, boundary=boundary)
            if worst <= strict and not unreachable:
                break
        pick, _unverified = safe_wall_spot({"w": ew, "h": eh}, units, doors, w, h,
                                           scene, boundary=boundary)
        if pick is None:
            unplaceable = "an additional extinguisher (no safe wall position)"
            break
        px, py = pick[0], pick[1]
        label = f"Fire Ext. (auto {len(added) + 1})"
        added.append({
            "kind": "add_placement",
            "asset_id": asset_id,
            "label": label,
            "to": [round(px, 2), round(py, 2)],
            "width": ew,
            "height": eh,
            "rules": ["fr6"],
        })
        work.append({"id": f"new-{len(added)}", "x": px, "y": py, "w": ew, "h": eh,
                     "label": label, "category": "Signage & Safety",
                     "name": EXTINGUISHER_NAME})
        scene.append(work[-1])
        units.append((px + ew / 2, py + eh / 2))
    return added, unplaceable


def _plan_extinguisher_moves(work, doors, w, h, stuck, fixed=(), boundary=None):
    """Relocate extinguishers that block a doorway or its walking approach.

    Adding units cannot fix a badly placed existing one, so the obstructing
    unit is moved to the best safe wall position using the same coverage ranker
    the solver uses. Appends to `stuck` when no safe position exists.
    """
    actions = []
    extinguishers = [p for p in work
                     if p["category"] == "Signage & Safety" and "extinguisher" in p["name"].lower()]
    for e in extinguishers:
        probe = {"w": e["w"], "h": e["h"], "rotation": e.get("rotation") or 0}
        if not (extinguisher_blocks_doorway(e["x"], e["y"], probe, doors, w, h)
                or extinguisher_blocks_approach(e["x"], e["y"], probe, doors, w, h)):
            continue
        units = [(p["x"] + p["w"] / 2, p["y"] + p["h"] / 2) for p in work
                 if p is not e and p["category"] == "Signage & Safety"
                 and "extinguisher" in p["name"].lower()]
        others = [p for p in work if p is not e] + list(fixed)
        pick, _unverified = safe_wall_spot(probe, units, doors, w, h, others,
                                           boundary=boundary)
        if pick is None:
            if e["label"] not in stuck:
                stuck.append(e["label"])
            continue
        actions.append({
            "kind": "move_placement",
            "placement_id": e["id"],
            "label": e["label"],
            "from": [round(e["x"], 2), round(e["y"], 2)],
            "to": [round(pick[0], 2), round(pick[1], 2)],
            "distance": round(math.hypot(pick[0] - e["x"], pick[1] - e["y"]), 2),
            "rules": ["fr6"],
        })
        e["x"], e["y"] = pick[0], pick[1]
    return actions


def _fixed_placements(inputs):
    """Structural columns shaped like placements, as fixed obstacles."""
    return structural_placements(inputs)


def _free_run_on_wall(wall, doors, w, h):
    """Longest stretch of a wall with no door on it, as (start, end).

    A new egress door has to go somewhere no door already is; this finds the
    widest clear run so the added door also lands far from the existing ones,
    which is what the exit-separation rule wants anyway.
    """
    span = w if wall in ("top", "bottom") else h
    taken = sorted((d["position"] - d.get("width", 1.0) / 2,
                    d["position"] + d.get("width", 1.0) / 2)
                   for d in doors if d.get("wall") == wall)
    best, cur = (0.0, 0.0, 0.0), 0.0
    for s, e in taken:
        if s - cur > best[0]:
            best = (s - cur, cur, s)
        cur = max(cur, e)
    if span - cur > best[0]:
        best = (span - cur, cur, span)
    return best


def _plan_venue_changes(checks, inputs, summary, aisle_min, allow_door_edits=True):
    """Building-model edits that clear the remaining violations.

    Each carries `asserts` — the claim about the real venue that applying it
    would make. These are offered unchecked; see the module docstring.
    """
    w, h = inputs["width"], inputs["height"]
    doors = [dict(d) for d in inputs["doors"]]
    rules = inputs["rules"]
    failing = {c["rule_id"]: c for c in checks if c["status"] == "fail"}
    actions = []

    # ---- fr1: widen any egress door below the minimum clear width
    if allow_door_edits and "fr1" in failing:
        rule = rules.get("Exit_Width_Min")
        req = float(rule.Frcode_Value) if rule else 0.91
        for d in doors:
            if float(d.get("width") or 0) >= req:
                continue
            # Several doors can share a wall, so the position disambiguates
            # them — "the top-wall door" twice over tells the planner nothing.
            where = f"{d.get('wall')} wall at {round(float(d.get('position') or 0), 1)} m"
            actions.append({
                "id": f"door-width:{d.get('id')}",
                "kind": "set_door_width",
                "tier": "venue",
                "rules": ["fr1"],
                "door_id": d.get("id"),
                "from": float(d.get("width") or 0),
                "to": req,
                "label": f"Widen the door on the {where} "
                         f"from {round(float(d.get('width') or 0), 2)} m to {req} m",
                "asserts": f"That doorway really does have at least {req} m clear width "
                           f"— measured, not assumed.",
            })

    # ---- d1 / fr5: add an egress door
    needs_exit = allow_door_edits and ("d1" in failing or (
        "fr5" in failing and "unreachable" not in failing["fr5"]["detail"]))
    if needs_exit:
        exit_rule = rules.get("Exit_Width_Min")
        dwidth = float(exit_rule.Frcode_Value) if exit_rule else 0.91
        # Put it on the wall furthest from the existing exits, which helps both
        # the separation rule and the travel distance at once.
        centers = [_door_center(d, w, h) for d in doors
                   if str(d.get("type", "")).lower() in ("entrance", "exit")]
        best = None
        for wall in ("bottom", "top", "left", "right"):
            run, start, end = _free_run_on_wall(wall, doors, w, h)
            if run < dwidth + 0.4:
                continue
            pos = (start + end) / 2
            probe = _door_center({"wall": wall, "position": pos}, w, h)
            far = min((math.hypot(probe[0] - cx, probe[1] - cy) for cx, cy in centers),
                      default=0.0)
            if best is None or far > best[0]:
                best = (far, wall, pos)
        if best:
            _, wall, pos = best
            actions.append({
                "id": f"door-add:{wall}",
                "kind": "add_door",
                "tier": "venue",
                "rules": sorted({r for r in ("d1", "fr5") if r in failing}),
                "wall": wall,
                "position": round(pos, 2),
                "width": dwidth,
                "label": f"Add a {dwidth} m egress door on the {wall} wall",
                "asserts": f"The venue has an egress door on the {wall} wall that the "
                           f"blueprint is missing.",
            })

    # ---- d2: slide an exit further from its nearest neighbour
    if allow_door_edits and "d2" in failing and not needs_exit:
        egress = [d for d in doors
                  if str(d.get("type", "")).lower() in ("entrance", "exit")]
        if len(egress) >= 2:
            mover = egress[-1]
            run, start, end = _free_run_on_wall(mover.get("wall"), doors, w, h)
            half = float(mover.get("width") or 0.91) / 2
            if run > float(mover.get("width") or 0.91):
                # Push it to whichever end of its clear run is further away.
                others = [_door_center(d, w, h) for d in egress if d is not mover]
                options = [start + half, end - half]
                pick = max(options, key=lambda p: min(
                    math.hypot(*(a - b for a, b in zip(
                        _door_center({"wall": mover.get("wall"), "position": p}, w, h), o)))
                    for o in others))
                actions.append({
                    "id": f"door-move:{mover.get('id')}",
                    "kind": "move_door",
                    "tier": "venue",
                    "rules": ["d2"],
                    "door_id": mover.get("id"),
                    "from": float(mover.get("position")),
                    "to": round(pick, 2),
                    "label": f"Move the {mover.get('wall')}-wall exit further from the other exit",
                    "asserts": f"The {mover.get('wall')}-wall exit is actually located there.",
                })

    # ---- fr4: reduce the headcount to the code maximum
    if "fr4" in failing and summary.get("max_occupant_load") is not None:
        actions.append({
            "id": "occupancy",
            "kind": "set_occupancy",
            "tier": "event",
            "rules": ["fr4"],
            "from": summary.get("occupant_load"),
            "to": summary["max_occupant_load"],
            "label": f"Reduce expected occupancy to {summary['max_occupant_load']}",
            "asserts": f"You will admit no more than {summary['max_occupant_load']} people "
                       f"— {(summary.get('occupant_load') or 0) - summary['max_occupant_load']} "
                       f"fewer than planned.",
        })

    return actions


def apply_to_inputs(inputs, actions):
    """Return a copy of `inputs` with `actions` applied. Writes nothing.

    Used to score a candidate selection through the real rule engine, and to
    keep preview and apply working from an identical model of the result.
    """
    placements = [dict(p) for p in inputs["placements"]]
    by_id = {p["id"]: p for p in placements}
    doors = [dict(d) for d in inputs["doors"]]
    doors_by_id = {d.get("id"): d for d in doors}
    occupancy = inputs.get("occupancy", 0)
    new_n = 0

    for a in actions:
        kind = a["kind"]
        if kind == "move_placement":
            p = by_id.get(a["placement_id"])
            if p:
                p["x"], p["y"] = a["to"]
        elif kind == "add_placement":
            new_n += 1
            placements.append({
                "id": f"new-{new_n}", "x": a["to"][0], "y": a["to"][1],
                "w": a["width"], "h": a["height"], "label": a["label"],
                "category": "Signage & Safety", "name": EXTINGUISHER_NAME,
            })
        elif kind == "set_door_width":
            d = doors_by_id.get(a["door_id"])
            if d:
                d["width"] = a["to"]
        elif kind == "move_door":
            d = doors_by_id.get(a["door_id"])
            if d:
                d["position"] = a["to"]
        elif kind == "add_door":
            doors.append({"id": f"auto-{a['wall']}", "wall": a["wall"],
                          "position": a["position"], "width": a["width"],
                          "type": "exit", "hinge": "left", "swing": "outward"})
        elif kind == "set_occupancy":
            occupancy = a["to"]

    out = dict(inputs)
    out["placements"] = placements
    out["doors"] = doors
    out["occupancy"] = occupancy
    return out


def plan_resolution(inputs, checks, summary):
    """Build the remediation plan for a layout.

    Returns (actions, unplaceable_labels). Every action carries a stable `id`
    and a `tier`; the caller scores any subset of them with the real engine.

    Venue and event actions are planned against the *layout-corrected* room, so
    a door only gets widened if moving the furniture did not already settle it.
    """
    w, h = inputs["width"], inputs["height"]
    doors = inputs["doors"]
    rules = inputs["rules"]

    aisle_rule = rules.get("Aisle_Width_Min")
    clear_rule = rules.get("Exit_Clearance_Min")
    aisle_min = float(aisle_rule.Frcode_Value) if aisle_rule else 1.12
    clearance_min = float(clear_rule.Frcode_Value) if clear_rule else 1.5
    ext_strict = 10.0

    moves, stuck, work = _plan_moves(
        inputs["placements"], doors, w, h, aisle_min, clearance_min,
        structural_floor(w, h, inputs.get("boundary"), inputs.get("columns"), inputs.get("partitions")))
    for m in moves:
        m["id"] = f"move:{m['placement_id']}"
        m["tier"] = "layout"

    fixed = _fixed_placements(inputs)
    boundary = inputs.get("boundary")
    ext_moves = _plan_extinguisher_moves(work, doors, w, h, stuck,
                                         fixed=fixed, boundary=boundary)
    for m in ext_moves:
        m["id"] = f"move-ext:{m['placement_id']}"
        m["tier"] = "layout"

    adds, unplaceable = _plan_extinguishers(work, doors, w, h, ext_strict,
                                            inputs.get("extinguisher_asset_id"),
                                            fixed=fixed, boundary=boundary)
    for i, a in enumerate(adds, 1):
        a["id"] = f"add-ext:{i}"
        a["tier"] = "layout"
    if unplaceable and unplaceable not in stuck:
        stuck.append(unplaceable)

    return moves + ext_moves + adds, stuck


def plan_venue_and_event(inputs, checks, summary):
    """Venue/event actions for whatever the layout pass could not settle."""
    # The legacy door-add/widen planner addresses four named walls, so skip
    # door edits on polygon floorplans, but still offer event-tier occupancy.
    allow_door_edits = (inputs.get("boundary") or {}).get("kind") != "polygon"
    rules = inputs["rules"]
    aisle_rule = rules.get("Aisle_Width_Min")
    aisle_min = float(aisle_rule.Frcode_Value) if aisle_rule else 1.12
    return _plan_venue_changes(checks, inputs, summary, aisle_min, allow_door_edits=allow_door_edits)
