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
BFP audit describing a building that does not exist; the planner ticking
"Widen the top-wall door to 0.91 m" is a different act entirely.

The projected score is never estimated here: the caller re-runs the real rule
engine over the proposed layout (see _evaluate in router.py).
"""

import math

from app.compliance.router import (
    BLOCKING_CATEGORIES,
    _aisle_gap,
    _cell_center,
    _dist_point_obb,
    _distance_field,
    _door_center,
    _door_segment,
    _obb_corners,
    _polys_intersect,
    _worst_reachable,
)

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


def _shape(r):
    """Normalize an obstacle tuple to (x, y, w, h, rotation)."""
    return tuple(r) if len(r) == 5 else (*r, 0.0)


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
        if _dist_point_obb((ax + bx) / 2, (ay + by) / 2, x, y, p["w"], p["h"],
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
    for o in others:
        ox, oy, ow, oh = _rect(o)
        orot = o.get("rotation") or 0
        if _shapes_overlap(x, y, p["w"], p["h"], prot, ox, oy, ow, oh, orot):
            return False
        gap = _aisle_gap(x, y, p["w"], p["h"], prot, ox, oy, ow, oh, orot)
        if gap is not None and gap < aisle_min:
            return False
    return True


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


def _find_spot(p, others, doors, w, h, aisle_min, clearance_min):
    """Nearest legal position for p, or None if the room has no room."""
    for _, cx, cy in _candidates(p, w, h):
        if not _clears_doors(cx, cy, p, doors, w, h, clearance_min):
            continue
        if not _clears_neighbours(cx, cy, p, others, aisle_min):
            continue
        return (cx, cy)
    return None


def _offenders(placements, doors, w, h, aisle_min, clearance_min):
    """Relocatable assets currently breaking an aisle or clearance rule.

    Returned worst-first — an asset in several violations at once is the one
    most worth moving, and moving it often clears the others for free.
    """
    movable = [p for p in placements if p["category"] in RELOCATABLE]
    counts = {}
    reasons = {}
    for p in movable:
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


def _plan_moves(placements, doors, w, h, aisle_min, clearance_min):
    """Greedy relocation. Returns (actions, unfixable_labels).

    Works on a copy, so the caller's placements are untouched until it applies.
    """
    work = [dict(p) for p in placements]
    by_id = {p["id"]: p for p in work}
    actions = {}
    stuck = []

    for _ in range(MAX_PASSES):
        problems = _offenders(work, doors, w, h, aisle_min, clearance_min)
        if not problems:
            break
        moved_any = False
        for p, rules in problems:
            live = by_id[p["id"]]
            others = [o for o in work
                      if o["id"] != live["id"] and o["category"] in RELOCATABLE]
            spot = _find_spot(live, others, doors, w, h, aisle_min, clearance_min)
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
    for p, _ in _offenders(work, doors, w, h, aisle_min, clearance_min):
        if p["label"] not in stuck:
            stuck.append(p["label"])
    return list(actions.values()), stuck, work


def _mount_on_wall(tx, ty, ew, eh, w, h, blocking):
    """Put a new extinguisher against the wall nearest the coverage gap.

    Fire extinguishers are wall- or column-mounted; dropping one in open floor
    is not something a planner could build, and a BFP inspector would say so.
    Walls are tried nearest-first and any wall position obstructed by a
    placement is skipped, so the unit lands somewhere it could physically go.
    Coverage is re-measured after each unit, so a wall mount that leaves the
    gap open simply prompts another unit rather than a wrong answer.
    """
    walls = sorted((
        (tx, "left"), (w - tx, "right"), (ty, "top"), (h - ty, "bottom"),
    ))
    for _, wall in walls:
        if wall == "left":
            px, py = WALL_MARGIN, ty - eh / 2
        elif wall == "right":
            px, py = w - ew - WALL_MARGIN, ty - eh / 2
        elif wall == "top":
            px, py = tx - ew / 2, WALL_MARGIN
        else:
            px, py = tx - ew / 2, h - eh - WALL_MARGIN
        px = min(max(px, WALL_MARGIN), w - ew - WALL_MARGIN)
        py = min(max(py, WALL_MARGIN), h - eh - WALL_MARGIN)
        blocked = False
        for r in blocking:
            bx, by, bw, bh, brot = _shape(r)
            if _shapes_overlap(px, py, ew, eh, 0.0, bx, by, bw, bh, brot):
                blocked = True
                break
        if not blocked:
            return (round(px, 2), round(py, 2))
    # Every wall run is blocked — fall back to the gap itself rather than
    # silently skipping a required unit.
    return (round(min(max(tx - ew / 2, WALL_MARGIN), w - ew - WALL_MARGIN), 2),
            round(min(max(ty - eh / 2, WALL_MARGIN), h - eh - WALL_MARGIN), 2))


def _plan_extinguishers(work, doors, w, h, required, asset_id):
    """Close fr6 coverage gaps by adding units at the worst-covered point.

    Uses the same walkable distance field as the compliance check, so a unit is
    only ever credited with covering floor a person could actually walk to.
    """
    if asset_id is None or required is None:
        return []
    blocking = [_rect(p) + (p.get("rotation") or 0,)
                for p in work if p["category"] in BLOCKING_CATEGORIES]
    blocking_rects = [r[:4] for r in blocking if int(round(r[4])) % 180 == 0]
    blocking_obbs = [r for r in blocking if int(round(r[4])) % 180 != 0]
    units = [(p["x"] + p["w"] / 2, p["y"] + p["h"] / 2) for p in work
             if p["category"] == "Signage & Safety" and "extinguisher" in p["name"].lower()]
    ew, eh = EXTINGUISHER_SIZE
    added = []
    for _ in range(MAX_NEW_EXTINGUISHERS):
        sources = [(px, py, px, py) for px, py in units]
        dist, blk, gx, gy, cs = _distance_field(w, h, sources, blocking_rects,
                                                obbs=blocking_obbs)
        worst, worst_idx, unreachable, unreachable_idx = _worst_reachable(dist, blk)
        target_idx = worst_idx if (units and worst > required) else (
            unreachable_idx if unreachable else (worst_idx if not units else None))
        if target_idx is None:
            break
        if units and worst <= required and not unreachable:
            break
        tx, ty = _cell_center(target_idx, gx, cs)
        px, py = _mount_on_wall(tx, ty, ew, eh, w, h, blocking)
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
        units.append((px + ew / 2, py + eh / 2))
    return added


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


def _plan_venue_changes(checks, inputs, summary, aisle_min):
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
    if "fr1" in failing:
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
    needs_exit = "d1" in failing or (
        "fr5" in failing and "unreachable" not in failing["fr5"]["detail"])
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
    if "d2" in failing and not needs_exit:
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
    ext_rule = rules.get("Extinguisher_Spacing_Max")
    aisle_min = float(aisle_rule.Frcode_Value) if aisle_rule else 1.12
    clearance_min = float(clear_rule.Frcode_Value) if clear_rule else 1.5
    ext_max = float(ext_rule.Frcode_Value) if ext_rule else None

    moves, stuck, work = _plan_moves(
        inputs["placements"], doors, w, h, aisle_min, clearance_min)
    for m in moves:
        m["id"] = f"move:{m['placement_id']}"
        m["tier"] = "layout"

    adds = _plan_extinguishers(work, doors, w, h, ext_max,
                               inputs.get("extinguisher_asset_id"))
    for i, a in enumerate(adds, 1):
        a["id"] = f"add-ext:{i}"
        a["tier"] = "layout"

    return moves + adds, stuck


def plan_venue_and_event(inputs, checks, summary):
    """Venue/event actions for whatever the layout pass could not settle."""
    rules = inputs["rules"]
    aisle_rule = rules.get("Aisle_Width_Min")
    aisle_min = float(aisle_rule.Frcode_Value) if aisle_rule else 1.12
    return _plan_venue_changes(checks, inputs, summary, aisle_min)
