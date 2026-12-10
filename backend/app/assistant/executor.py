"""Layout Assistant — turning a command into legal positions.

Every position this module emits has already been tested against the same
predicates the RA 9514 rule engine measures with (`_clears_doors`,
`_clears_neighbours`, the room bounds), using the *live* thresholds loaded from
FireCodeRule. Nothing is placed on a hunch and nothing is placed by the
language model — `app/assistant/intent.py` decides *what* the planner asked
for, this decides *where* that can legally go, and the caller re-scores the
result with the real engine so the chat reports a verdict rather than a claim.

If a request cannot be satisfied legally, it is reported short: "placed 4 of
the 6 you asked for — the rest have no position that keeps a 1.12 m aisle".
Placing the other two anyway would put a fire-code violation into the plan on
the planner's behalf, which is the one thing this feature must never do.

The functions here are pure: they take loaded engine inputs and return a list
of operations for the router to apply, in the same `add_placement` /
`move_placement` / `remove_placement` vocabulary auto-resolve already uses.

THE ROOM ITSELF IS THE ONE THING THE PLANNER MAY DIMENSION
----------------------------------------------------------
`_plan_set_room` emits a `set_room` op carrying the room's width, height and
openings. That is a deliberate, narrow exception to "the model never emits
dimensions": a planner describing a venue they have measured is stating a fact,
and until it exists there is no room for any of the above to place anything in.
The exception stops at the walls — no asset position on any path here is
model-authored, and `set_room` refuses to reshape a room that already has
furniture in it, so a checked layout cannot be moved out from under its verdict.
"""

import math
import re

from app.assistant.intent import (DEFAULT_DOOR_WIDTH, DOOR_WIDTH_MAX, DOOR_WIDTH_MIN,
                                  MAX_PER_TURN, ROOM_MAX_M, ROOM_MIN_M, SEATING, SEATS,
                                  WINDOW_WIDTH_MAX, WINDOW_WIDTH_MIN,
                                  dynamic_spec_for_asset, normalize_dynamic_config,
                                  seats_for_asset, seats_for_placement, wall_length)
from app.canvas.solver import (AISLE_SLACK, STEP, WALL_MARGIN, _against_wall,
                               _place_near, _wall_without_doors, best_grid,
                               grid_cells)
from app.compliance.router import _door_center
from app.venue_geometry import structural_placements, placement_polygon


def _geometry_options(inputs):
    return {"boundary": inputs.get("boundary"),
            "fixed": [placement_polygon(p) for p in structural_placements(inputs)]}

# Fallbacks matching app/canvas/solver.py, used only when a rule row is absent.
DEFAULT_AISLE = 1.12
DEFAULT_CLEARANCE = 1.5

# How far from the place the planner named an asset may still land. The solver
# picks the nearest legal cell to a preferred point, and in a crowded room
# "nearest" can be the far side of the room — which is how "move the stage to
# the right wall" once put the stage against the left one and reported success.
# Past these bounds the request is reported as impossible instead.
WALL_BAND = 3.5      # metres from the named wall, to the asset's centre
ANCHOR_RADIUS = 6.0  # metres from the asset or doorway named
POINT_RADIUS = 5.0   # metres from the point the planner clicked

# Human label stems per library asset, numbered on collision.
LABEL_STEM = {
    "Round Table (6-seater)": "Table",
    "Rectangular Table (8-seater)": "Table",
    "Cocktail High Table": "Cocktail Table",
    "Folding Chair": "Chair",
    "VIP Lounge Sofa": "Lounge Sofa",
    "Stage Platform (Small)": "Stage",
    "Stage Platform (Large)": "Stage",
    "Exhibition Booth (3x3m)": "Booth",
    "Registration Desk": "Registration",
    "Buffet Station": "Buffet",
    "Emergency Exit Sign": "Exit Sign",
    "Fire Extinguisher Station": "Fire Ext.",
    "Directional Signage": "Sign",
}


class Plan(dict):
    """A planned response: what to do, what to say, and what is still needed.

    `needs` is set when the command was understood but cannot be carried out
    without something from the planner ("click the plan to show me where"), so
    the router can answer without writing anything.
    """


def _plan(ops=None, message="", detail=None, needs=None):
    return Plan(ops=ops or [], message=message, detail=detail or [], needs=needs)


def _thresholds(rules):
    aisle = rules.get("Aisle_Width_Min")
    clear = rules.get("Exit_Clearance_Min")
    return (float(aisle.Frcode_Value) if aisle else DEFAULT_AISLE,
            float(clear.Frcode_Value) if clear else DEFAULT_CLEARANCE)


def _item(name, assets_by_name):
    entry = assets_by_name.get(name)
    if not entry:
        return None
    asset_id, width, length, category = entry
    return {"asset_id": asset_id, "w": float(width), "h": float(length),
            "category": category, "name": name}


def _work_copy(placements):
    """Placements in the shape the solver's legality tests expect."""
    return [{"id": p["id"], "x": float(p["x"]), "y": float(p["y"]),
             "w": float(p["w"]), "h": float(p["h"]),
             "category": p["category"], "name": p.get("name", ""),
             "label": p.get("label") or p.get("name", ""),
             "config": p.get("config"),
             "artwork_key": p.get("artwork_key")}
            for p in placements]


def _next_labels(name, existing, count):
    """Successive labels for new instances, continuing any existing run."""
    stem = LABEL_STEM.get(name, name)
    used = set(existing)
    taken = set()
    for label in existing:
        m = re.match(rf"^{re.escape(stem)}\s+(\d+)$", label or "")
        if m:
            taken.add(int(m.group(1)))

    # A lone new item reads better unnumbered ("Buffet"), but a batch must be
    # numbered throughout — "Booth, Booth 1, Booth 2" looks like an off-by-one.
    if count == 1 and stem not in used and not taken:
        return [stem]

    out = []
    n = 0
    for _ in range(count):
        n += 1
        while n in taken:
            n += 1
        taken.add(n)
        out.append(f"{stem} {n}")
    return out


def _region_wall(region, width, height, doors, placements):
    """The wall a named region sits against.

    "Front" and "back" are relative to the stage when there is one — a planner
    saying "put the booths at the back" means away from the stage, not toward
    a compass direction the room does not have.
    """
    if region in ("left", "right", "top", "bottom"):
        return region
    stage = next((p for p in placements if "Stage" in p.get("name", "")), None)
    front = (_nearest_wall(stage, width, height) if stage
             else _wall_without_doors(doors, width, height))
    if region == "front":
        return front
    return {"top": "bottom", "bottom": "top", "left": "right", "right": "left"}[front]


def _region_point(region, width, height, doors, placements):
    """Centre of a named region of the room."""
    if region == "centre":
        return (width / 2, height / 2)
    return _wall_point(_region_wall(region, width, height, doors, placements), width, height)


def _wall_point(wall, width, height, inset=0.22):
    """A point a short way in from the middle of a wall."""
    if wall == "top":
        return (width / 2, height * inset)
    if wall == "bottom":
        return (width / 2, height * (1 - inset))
    if wall == "left":
        return (width * inset, height / 2)
    return (width * (1 - inset), height / 2)


def _nearest_wall(p, width, height):
    cx, cy = p["x"] + p["w"] / 2, p["y"] + p["h"] / 2
    return min((("left", cx), ("right", width - cx),
                ("top", cy), ("bottom", height - cy)), key=lambda t: t[1])[0]


def _within(point, radius, item):
    """Accept only candidates whose centre is inside `radius` of `point`."""
    px, py = point

    def accept(x, y):
        return math.hypot(x + item["w"] / 2 - px, y + item["h"] / 2 - py) <= radius
    return accept


def _within_wall(wall, width, height, item):
    """Accept only candidates actually against the named wall."""
    depth = item["h"] if wall in ("top", "bottom") else item["w"]
    band = max(WALL_BAND, depth + 1.0)

    def accept(x, y):
        cx, cy = x + item["w"] / 2, y + item["h"] / 2
        if wall == "top":
            return cy <= band
        if wall == "bottom":
            return cy >= height - band
        if wall == "left":
            return cx <= band
        return cx >= width - band
    return accept


def _within_region(region, width, height, doors, placements, item):
    """Accept only candidates in the named part of the room."""
    if region == "centre":
        def accept(x, y):
            cx, cy = x + item["w"] / 2, y + item["h"] / 2
            return width / 3 <= cx <= 2 * width / 3 and height / 3 <= cy <= 2 * height / 3
        return accept
    wall = _region_wall(region, width, height, doors, placements)

    def accept(x, y):
        cx, cy = x + item["w"] / 2, y + item["h"] / 2
        if wall == "top":
            return cy <= height / 2
        if wall == "bottom":
            return cy >= height / 2
        if wall == "left":
            return cx <= width / 2
        return cx >= width / 2
    return accept


def _within_corner(corner, width, height, item):
    """Accept only candidates in the named corner quadrant."""
    want_left = corner.endswith("left")
    want_top = corner.startswith("top")

    def accept(x, y):
        cx, cy = x + item["w"] / 2, y + item["h"] / 2
        ok_x = cx <= width / 2 if want_left else cx >= width / 2
        ok_y = cy <= height / 2 if want_top else cy >= height / 2
        return ok_x and ok_y
    return accept


def _target(location, item, inputs, placements):
    """Where a location resolves to.

    Returns (preferred top-left, phrase, accept) — or (None, reason, None) when
    the place named does not exist in this layout. `accept` bounds the search
    so a named place is either honoured or reported as impossible; it is None
    for "anywhere", where any legal cell is a correct answer.
    """
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    kind = location.get("kind", "anywhere")

    if kind == "point":
        point = location.get("point")
        if not point:
            return None, "point-without-click", None
        px, py = float(point[0]), float(point[1])
        return ((px - item["w"] / 2, py - item["h"] / 2),
                f"where you clicked ({px:.1f} m, {py:.1f} m)",
                _within((px, py), POINT_RADIUS, item))

    if kind == "near":
        target = location.get("target")
        target_label = str(location.get("target_label") or "").strip().lower()
        matches = []
        if target_label:
            matches = [
                p for p in placements
                if str(p.get("label") or "").strip().lower() == target_label
            ]
        if not matches and target:
            matches = [p for p in placements if p.get("name") == target]
        if not matches:
            return None, f"nothing-called:{location.get('target_label') or target}", None
        anchor = matches[0]
        centre = (anchor["x"] + anchor["w"] / 2, anchor["y"] + anchor["h"] / 2)
        side = location.get("side")
        label = anchor.get("label") or target
        if side in ("above", "below", "left", "right"):
            gap = 1.0
            if side == "above":
                pref = (centre[0] - item["w"] / 2, anchor["y"] - gap - item["h"])
                side_ok = lambda cx, cy: cy < centre[1]
            elif side == "below":
                pref = (centre[0] - item["w"] / 2, anchor["y"] + anchor["h"] + gap)
                side_ok = lambda cx, cy: cy > centre[1]
            elif side == "left":
                pref = (anchor["x"] - gap - item["w"], centre[1] - item["h"] / 2)
                side_ok = lambda cx, cy: cx < centre[0]
            else:
                pref = (anchor["x"] + anchor["w"] + gap, centre[1] - item["h"] / 2)
                side_ok = lambda cx, cy: cx > centre[0]
            radius = ANCHOR_RADIUS + max(anchor["w"], anchor["h"]) / 2 + gap
            base_accept = _within(centre, radius, item)
            return (
                pref,
                f"{side} the {label}" if side in ("above", "below") else f"to the {side} of the {label}",
                lambda x, y: base_accept(x, y) and side_ok(x + item["w"] / 2, y + item["h"] / 2),
            )
        return ((centre[0] - item["w"] / 2, centre[1] - item["h"] / 2),
                f"beside the {label}",
                _within(centre, ANCHOR_RADIUS, item))

    if kind == "corner":
        corner = location.get("corner", "top-left")
        px = WALL_MARGIN if corner.endswith("left") else max(WALL_MARGIN, width - WALL_MARGIN - item["w"])
        py = WALL_MARGIN if corner.startswith("top") else max(WALL_MARGIN, height - WALL_MARGIN - item["h"])
        return ((px, py), f"in the {corner} corner", _within_corner(corner, width, height, item))

    if kind == "door":
        wanted = location.get("door")
        match = next((d for d in doors if str(d.get("type", "")).lower() == wanted), None)
        if match is None:
            return None, f"nothing-called:{wanted} door", None
        centre = _door_center(match, width, height)
        return ((centre[0] - item["w"] / 2, centre[1] - item["h"] / 2),
                f"by the {wanted} on the {match.get('wall')} wall",
                _within(centre, ANCHOR_RADIUS, item))

    if kind == "wall":
        wall = location["wall"]
        return (_against_wall(wall, item, width, height, 0.5),
                f"against the {wall} wall",
                _within_wall(wall, width, height, item))

    if kind == "region":
        region = location["region"]
        cx, cy = _region_point(region, width, height, doors, placements)
        phrase = "in the centre of the room" if region == "centre" else f"toward the {region}"
        return ((cx - item["w"] / 2, cy - item["h"] / 2), phrase,
                _within_region(region, width, height, doors, placements, item))

    return ((width - item["w"]) / 2, (height - item["h"]) / 2), "wherever it fits", None


# ---------------------------------------------------------------- batch layout

# Compass words for the walls, so a reply names a wall the way a planner would.
WALL_WORDS = {"top": "north", "bottom": "south", "left": "west", "right": "east"}

# How far the pitch may stretch beyond the legal minimum when a batch is being
# spread across a roomy zone. Without a ceiling, four tables in a 60 m hall end
# up a fifteen-metre walk apart, which reads as a fault rather than a plan.
MAX_SPREAD_PITCH = 2.5


def _zone_rect(width, height):
    """The whole floor, inset by the wall margin the solver works to."""
    return (WALL_MARGIN, WALL_MARGIN,
            width - 2 * WALL_MARGIN, height - 2 * WALL_MARGIN)


def _open_floor_rect(width, height, aisle):
    """The floor, held back from the walls by one aisle width.

    Seating spread wall-to-wall leaves no way round the outside of the room and
    swallows the perimeter that booths, buffets and registration need. A
    circulation aisle around the edge is what a planner draws anyway, and it is
    what keeps a later "add some booths" from having nowhere to go.
    """
    inset = WALL_MARGIN + aisle
    if width - 2 * inset < 2.0 or height - 2 * inset < 2.0:
        return _zone_rect(width, height)      # too small to give any away
    return (inset, inset, width - 2 * inset, height - 2 * inset)


def _wall_band_rect(wall, item, width, height):
    """The strip along a wall a batch may occupy.

    Depth is the same expression `_within_wall` uses, so the zone the cells are
    generated in and the bound they are tested against cannot disagree.
    """
    depth = max(item["w"], item["h"])
    band = max(WALL_BAND, depth + 1.0)
    inner_w = width - 2 * WALL_MARGIN
    inner_h = height - 2 * WALL_MARGIN
    if wall == "top":
        return (WALL_MARGIN, WALL_MARGIN, inner_w, min(band, inner_h))
    if wall == "bottom":
        return (WALL_MARGIN, max(WALL_MARGIN, height - WALL_MARGIN - band),
                inner_w, min(band, inner_h))
    if wall == "left":
        return (WALL_MARGIN, WALL_MARGIN, min(band, inner_w), inner_h)
    return (max(WALL_MARGIN, width - WALL_MARGIN - band), WALL_MARGIN,
            min(band, inner_w), inner_h)


def _wall_from_egress(doors, width, height):
    """The wall furthest from any egress door — where a buffet queue belongs.

    A buffet forms a standing queue, and a queue across an exit route is the
    single most common critical violation in the compliance screen's own
    wording. Same instinct as the solver's fixture pass, measured rather than
    assumed.
    """
    egress = [d for d in doors if str(d.get("type", "")).lower() in ("entrance", "exit")]
    if not egress:
        return "top"
    mids = {"top": (width / 2, 0.0), "bottom": (width / 2, height),
            "left": (0.0, height / 2), "right": (width, height / 2)}
    centres = [_door_center(d, width, height) for d in egress]
    return max(mids, key=lambda k: min(math.hypot(mids[k][0] - cx, mids[k][1] - cy)
                                       for cx, cy in centres))


def _convention_zones(name, item, inputs, placements, aisle):
    """Where an asset belongs when the planner did not say, best first.

    These are the same conventions Auto-Arrange places fixtures by, so the two
    ways of building a floor plan agree with each other. Every one of them is
    stated in the reply, because a convention applied silently is indis-
    tinguishable from the assistant putting things wherever it likes.

    A list rather than one answer: the preferred wall may already be full — of
    seating, of a stage, of an exit clearance zone — and falling back to the
    next-best wall is better than refusing to place anything. The last entry is
    always the open floor, so a convention can never make a request impossible
    that would otherwise have succeeded.
    """
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]

    def band(wall, phrase):
        return (_wall_band_rect(wall, item, width, height), phrase,
                _within_wall(wall, width, height, item))

    def walls_from(first, label):
        """The named wall, then the rest by increasing door width."""
        rest = sorted((w for w in WALL_WORDS if w != first),
                      key=lambda w: sum(float(d.get("width") or 0.0) for d in doors
                                        if d.get("wall") == w))
        return [band(w, label(w)) for w in [first] + rest]

    floor = (_open_floor_rect(width, height, aisle), "across the open floor", None)

    if "Stage" in name:
        wall = _wall_without_doors(doors, width, height)
        return walls_from(wall, lambda w: f"against the {WALL_WORDS.get(w, w)} wall") + [floor]

    if "Registration" in name:
        entrance = next((d for d in doors if str(d.get("type", "")).lower() == "entrance"),
                        doors[0] if doors else None)
        wall = entrance.get("wall", "bottom") if entrance else "bottom"
        return [band(wall, f"beside the {WALL_WORDS.get(wall, wall)} entrance")] + \
            walls_from(wall, lambda w: f"along the {WALL_WORDS.get(w, w)} wall")[1:] + [floor]

    if "Buffet" in name:
        wall = _wall_from_egress(doors, width, height)
        return [band(wall, f"along the {WALL_WORDS.get(wall, wall)} wall, clear of the exits")] + \
            walls_from(wall, lambda w: f"along the {WALL_WORDS.get(w, w)} wall")[1:] + [floor]

    if "Booth" in name:
        # A trade-exhibition booth backs onto a wall and opens onto an aisle; a
        # free-standing island stand is a paid upgrade, not a default. Keeping
        # them on the perimeter also leaves one clean central floor instead of
        # slicing the room into unusable slivers. The product already promises
        # this — `suggestions` offers "Add 4 exhibition booths along the left
        # wall" as a starter prompt.
        stage_wall = next((_nearest_wall(p, width, height) for p in placements
                           if "Stage" in (p.get("name") or "")), None)
        wall = _wall_without_doors(doors, width, height,
                                   exclude=(stage_wall,) if stage_wall else ())
        return walls_from(wall, lambda w: f"along the {WALL_WORDS.get(w, w)} wall") + [floor]

    return [floor]


def _zone_from_target(location, preferred, item, inputs):
    """The rectangle a named place allows a batch to occupy.

    Deliberately derived from the same bounds `_target` hands to `_place_near`
    — `POINT_RADIUS`, `ANCHOR_RADIUS`, `WALL_BAND` — so the grid can only ever
    be laid where a single item would have been allowed to land.
    """
    width, height = inputs["width"], inputs["height"]
    kind = location.get("kind", "anywhere")
    full = _zone_rect(width, height)

    def around(cx, cy, radius):
        x0 = max(WALL_MARGIN, cx - radius)
        y0 = max(WALL_MARGIN, cy - radius)
        x1 = min(width - WALL_MARGIN, cx + radius)
        y1 = min(height - WALL_MARGIN, cy + radius)
        return (x0, y0, max(x1 - x0, item["w"]), max(y1 - y0, item["h"]))

    if kind == "wall":
        return _wall_band_rect(location["wall"], item, width, height)
    if kind == "point":
        px, py = location["point"]
        return around(float(px), float(py), POINT_RADIUS)
    if kind in ("near", "door"):
        return around(preferred[0] + item["w"] / 2, preferred[1] + item["h"] / 2,
                      ANCHOR_RADIUS)
    if kind == "region":
        # The region acceptor is a half-room (or middle third); the whole floor
        # as a zone plus that acceptor gives exactly the same admissible set.
        return full
    return full


def _grid_shape(n, zone, item, aisle):
    """Rows, columns, pitch and origin for `n` items spread across `zone`.

    The pitch is the zone's extent divided by the number of items on that axis,
    floored at the solver's own seating pitch — footprint plus a legal aisle
    plus a little slack, so a batch never sits exactly on the threshold where
    the planner's next nudge trips the rule.

    Where the zone is roomy the division wins and the batch spreads out; where
    it is tight the floor wins and the batch packs to exactly the spacing
    Auto-Arrange would have used. One expression covers both.
    """
    zx, zy, zw, zh = zone
    min_px = item["w"] + aisle + AISLE_SLACK
    min_py = item["h"] + aisle + AISLE_SLACK

    cap_x = max(1, int((zw - item["w"]) / min_px) + 1)
    cap_y = max(1, int((zh - item["h"]) / min_py) + 1)

    # Prefer a shape that comes out even. Nine tables want 3 x 3, not a 4 x 3
    # with a single table stranded on the last row — a ragged final row is the
    # thing that stops a grid reading as a plan. Waste first, then whichever
    # shape best matches the zone's proportions.
    aspect = max(zw, 0.1) / max(zh, 0.1)
    best = None
    for c in range(1, min(n, cap_x) + 1):
        r = math.ceil(n / c)
        if r > cap_y:
            continue
        score = (c * r - n, abs(c / r - aspect))
        if best is None or score < best[0]:
            best = (score, c, r)
    if best is None:
        cols = max(1, min(math.ceil(n / cap_y), cap_x))
        rows = max(1, math.ceil(n / cols))
    else:
        _, cols, rows = best

    pitch_x = max(min(zw / cols, MAX_SPREAD_PITCH * min_px), min_px)
    pitch_y = max(min(zh / rows, MAX_SPREAD_PITCH * min_py), min_py)

    # Centre the block in its zone. Pushing it into a corner would technically
    # spread it further but reads as the room being avoided.
    used_w = (cols - 1) * pitch_x + item["w"]
    used_h = (rows - 1) * pitch_y + item["h"]
    ox = zx + max(0.0, (zw - used_w) / 2)
    oy = zy + max(0.0, (zh - used_h) / 2)
    return cols, rows, pitch_x, pitch_y, ox, oy


def _near_cell(cell, pitch_x, pitch_y, outer=None):
    """Accept only positions inside this cell's own half-pitch territory.

    A box rather than a circle, because the grid is rectangular and adjacent
    boxes then tile the plane exactly: an item can drift at most to the
    midpoint between its cell and its neighbour's, never past it. Without this
    the seventh item can answer the third item's request and the grid collapses
    back into a cluster.

    Legality is `_fits`'s job, not this one — the bound governs fairness and
    appearance only.
    """
    cx, cy = cell
    rx, ry = max(pitch_x / 2, STEP), max(pitch_y / 2, STEP)

    def accept(x, y):
        if outer is not None and not outer(x, y):
            return False
        return abs(x - cx) <= rx and abs(y - cy) <= ry
    return accept


def _batch_cells(n, zone, item, accept, inputs, placements, aisle, clearance):
    """Target cells for a batch of `n`, best arrangement first.

    Three attempts, each a fallback for the one before:
      1. the spread grid, which is what an empty zone gets;
      2. the same grid with its origin swept half a pitch, recovering cells a
         fixture happened to straddle;
      3. the solver's tight grid across the whole zone — as many as legally
         fit, which is all a full room has to give.
    """
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    zx, zy, zw, zh = zone
    geometry = _geometry_options(inputs)
    cols, rows, pitch_x, pitch_y, ox, oy = _grid_shape(n, zone, item, aisle)

    # Bounded to the block the shape asked for, so `cols x rows` is what comes
    # back rather than however many the lattice fits before the far wall.
    cells = grid_cells(ox, oy, item, pitch_x, pitch_y, placements, doors,
                       width, height, aisle, clearance, accept,
                       x1=ox + (cols - 1) * pitch_x + item["w"] + 0.01,
                       y1=oy + (rows - 1) * pitch_y + item["h"] + 0.01, **geometry)
    if len(cells) < n:
        swept = best_grid(item, pitch_x, pitch_y, placements, doors, width, height,
                          aisle, clearance, n, x0=max(WALL_MARGIN, ox - pitch_x / 2),
                          y0=max(WALL_MARGIN, oy - pitch_y / 2), accept=accept, **geometry)
        if len(swept) > len(cells):
            cells = swept
    if len(cells) < n:
        tight_x = item["w"] + aisle + AISLE_SLACK
        tight_y = item["h"] + aisle + AISLE_SLACK
        tight = best_grid(item, tight_x, tight_y, placements, doors, width, height,
                          aisle, clearance, n, x0=zx, y0=zy, accept=accept, **geometry)
        if len(tight) > len(cells):
            cells, pitch_x, pitch_y = tight, tight_x, tight_y

    # Reading order, so `_next_labels`' positional pairing numbers the batch
    # left to right and top to bottom without any extra work.
    return sorted(cells, key=lambda c: (c[1], c[0]))[:n], pitch_x, pitch_y


def _arrangement(ops, placed):
    """The shape the batch actually landed in, read back off the positions.

    Measured from the ops rather than from the intended grid, so the sentence
    cannot describe a layout the planner did not get.
    """
    if placed < 2:
        return ""
    xs = sorted({round(op["to"][0], 1) for op in ops})
    ys = sorted({round(op["to"][1], 1) for op in ops})
    px = min((b - a for a, b in zip(xs, xs[1:])), default=0.0)
    py = min((b - a for a, b in zip(ys, ys[1:])), default=0.0)
    if len(xs) == 1 or len(ys) == 1:
        return f" — a row of {placed} on a {max(px, py):.2f} m pitch"
    return f" — a {len(xs)} × {len(ys)} grid on a {px:.2f} × {py:.2f} m pitch"


def _wanted_count(intent, name, inputs, placements):
    """How many the planner is asking for, before the per-turn cap.

    Uncapped on purpose: the cap is a property of one chat turn, not of the
    request, and the reply has to be able to say which number it worked to.

    An explicit quantity wins. A stated headcount ("seat 90 guests") converts
    at the asset's own cover count. Otherwise seating means "enough for the
    guests not yet seated" — what "add tables" means to someone planning for a
    headcount — and anything else means one.
    """
    if intent.get("count_requested"):
        return intent["count_requested"]
    per = seats_for_asset(name)
    if not per and intent.get("chairs"):
        per = int(intent["chairs"])
    if not per:
        return 1
    if intent.get("guests"):
        return max(1, math.ceil(intent["guests"] / per))
    seated = sum(seats_for_placement(p) for p in placements)
    short = max(0, int(inputs.get("occupancy") or 0) - seated)
    return max(1, math.ceil(short / per)) if short else 1


def _distance_sort(candidates, point):
    if point is None:
        return candidates
    px, py = point
    return sorted(candidates,
                  key=lambda p: (p["x"] + p["w"] / 2 - px) ** 2 + (p["y"] + p["h"] / 2 - py) ** 2)


def _resolve_point(location, inputs, placements):
    """A bare point for a location, used to pick *which* assets a command means."""
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    kind = location.get("kind")
    if kind == "point" and location.get("point"):
        return (float(location["point"][0]), float(location["point"][1]))
    if kind == "near":
        match = next((p for p in placements if p.get("name") == location.get("target")), None)
        if match:
            return (match["x"] + match["w"] / 2, match["y"] + match["h"] / 2)
    if kind == "door":
        door = next((d for d in doors
                     if str(d.get("type", "")).lower() == location.get("door")), None)
        if door:
            return _door_center(door, width, height)
    if kind == "wall":
        return _wall_point(location["wall"], width, height)
    if kind == "region":
        return _region_point(location["region"], width, height, doors, placements)
    return None


# ------------------------------------------------------------------ actions


def _clean_asset_name(name):
    if not name:
        return None
    text = str(name).strip()
    if text.lower() in ("none", "null", "n/a", "unknown", "undefined", ""):
        return None
    return text


def _plan_add(intent, inputs, assets_by_name):
    name = _clean_asset_name(intent.get("asset"))
    # name already cleaned above
    if not name:
        return _plan(
            needs="asset",
            message=("I can help set up the event. What should I start with: seating, "
                     "a stage, registration, or exhibition booths? Tell me the event type "
                     "and any must-have items, and I can suggest a layout for you to review. "
                     "I haven't changed the plan yet."))
    item = _item(name, assets_by_name)
    if item is None:
        available_names = [k for k in (assets_by_name or {}) if _clean_asset_name(k)]
        alt_text = (f" Available options in the library include {', '.join(available_names[:5])}."
                    if available_names else " An administrator manages the library under Manage Assets.")
        return _plan(needs="asset", message=f"“{name}” is not in the asset library, so I cannot place it.{alt_text}") #
        # handled above

    placements = _work_copy(inputs["placements"])
    named = intent["location"].get("kind", "anywhere") != "anywhere"
    preferred, phrase, accept = _target(intent["location"], item, inputs, placements)
    if preferred is None:
        if phrase == "point-without-click":
            return _plan(needs="focus",
                         message="Click the spot on the floor plan and I will place it there — "
                                 "“here” needs a point I can measure from.")
        missing = phrase.split(":", 1)[1]
        return _plan(message=f"There is no {missing} in this layout yet, so I have nothing to "
                             f"place it beside. Add one first, or tell me a wall or side of the room.")

    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    wanted = _wanted_count(intent, name, inputs, placements)
    count = min(wanted, MAX_PER_TURN)
    labels = _next_labels(name, [p["label"] for p in placements], count)

    # A named place always wins: the grid is laid *inside* the zone that place
    # defines and `accept` keeps its final veto. Only an unlocated request gets
    # the per-type convention — and it gets it whether it is one desk or twelve
    # booths, because "put the registration desk by the entrance" is the same
    # judgement at any count.
    if named:
        options = [(_zone_from_target(intent["location"], preferred, item, inputs),
                    phrase, accept)]
    else:
        options = _convention_zones(name, item, inputs, placements, aisle)

    # Take the first zone that holds the whole batch; failing that, whichever
    # holds the most. A convention that cannot be honoured — the wall is full
    # of the seating placed a moment ago — steps aside for one that can, rather
    # than squeezing one booth onto a crowded wall and calling it done.
    cells, pitch_x, pitch_y = [], 0.0, 0.0
    for zone, zone_phrase, zone_accept in options:
        zx, zy, zw, zh = zone
        anchor = (zx + (zw - item["w"]) / 2, zy + (zh - item["h"]) / 2)
        # A grid is a batch mechanism, and a batch of one is not a batch: a
        # single asset goes to one anchor by exactly the path it always took.
        # That is what keeps a clicked point, a named doorway and a named wall
        # behaving for one item exactly as they did before.
        if count == 1:
            here = ([anchor if not named else preferred], 0.0, 0.0) \
                if _place_near(anchor if not named else preferred, item, placements, doors,
                               width, height, aisle, clearance,
                               accept=zone_accept if not named else accept, **_geometry_options(inputs)) else ([], 0.0, 0.0)
        else:
            here = _batch_cells(count, zone, item, zone_accept if not named else accept,
                                inputs, placements, aisle, clearance)

        if len(here[0]) > len(cells):
            cells, pitch_x, pitch_y = here
            if not named:
                phrase, accept, preferred = zone_phrase, zone_accept, anchor
        if len(cells) >= count:
            break

    dyn_spec = dynamic_spec_for_asset(name=name, category=item["category"])
    dyn_config = None
    if dyn_spec and (intent.get("chairs") is not None or intent.get("head_chairs") is not None):
        dyn_config = normalize_dynamic_config(
            {"chairs": intent.get("chairs") if intent.get("chairs") is not None else dyn_spec["default_chairs"],
             "headChairs": bool(intent.get("head_chairs"))},
            name=name,
            category=item["category"],
        )

    ops, placed = [], 0
    for cell in cells:
        if placed >= count:
            break
        bound = accept if pitch_x == 0.0 else _near_cell(cell, pitch_x, pitch_y, accept)
        spot = _place_near(cell, item, placements, doors, width, height, aisle, clearance,
                           accept=bound, **_geometry_options(inputs))
        # One blocked cell in the middle of a grid must not truncate the batch.
        # `continue`, not `break`: the difference between "8 of 9 fit" and
        # "3 of 9 fit" is entirely this line.
        if spot is None:
            continue
        x, y = spot
        label = labels[placed]
        op = {"kind": "add_placement", "asset_id": item["asset_id"],
              "to": [x, y], "width": item["w"], "height": item["h"], "label": label}
        if dyn_config is not None:
            op["config"] = dict(dyn_config)
        ops.append(op)
        placements.append({"id": f"new{placed}", "x": x, "y": y, "w": item["w"],
                           "h": item["h"], "category": item["category"],
                           "name": name, "label": label, "config": dyn_config})
        placed += 1

    if placed == 0:
        return _plan(message=f"I could not fit a {name} {phrase} — every position there either "
                             f"overlaps something, sits inside an exit clearance zone, or would "
                             f"leave an aisle under {aisle:.2f} m. I did not put it somewhere "
                             f"else instead. Try another part of the room, or clear some space "
                             f"first.")

    detail = [f"{labels[i]} at ({ops[i]['to'][0]:.2f} m, {ops[i]['to'][1]:.2f} m)"
              for i in range(placed)]
    message = f"I placed {placed} × {name} {phrase}{_arrangement(ops, placed)}."

    # "Where you clicked" has to mean it. When the lattice's nearest legal cell
    # is some way off, the reply says how far rather than implying the asset
    # landed under the pin.
    if intent["location"].get("kind") == "point" and ops:
        px, py = intent["location"]["point"]
        if placed == 1:
            first = ops[0]["to"]
            off = math.hypot(first[0] + item["w"] / 2 - px, first[1] + item["h"] / 2 - py)
            if off > 1.0:
                message += (f" The nearest legal spot was {off:.1f} m from your point — anything "
                            f"closer would break the {aisle:.2f} m aisle or the exit clearance.")
        else:
            # A batch has no single spot to measure. The top-left cell is
            # legitimately far from the pin, so reporting it would invent a
            # complaint — the centre of what actually landed is the honest
            # figure.
            cx = sum(o["to"][0] + item["w"] / 2 for o in ops) / placed
            cy = sum(o["to"][1] + item["h"] / 2 for o in ops) / placed
            off = math.hypot(cx - px, cy - py)
            if off > 1.0:
                message += f" They are centred {off:.1f} m from your point."

    if wanted > MAX_PER_TURN:
        message += (f" You need {wanted} in all, but I place at most {MAX_PER_TURN} per message "
                    f"— say “add more” to carry on.")
    if placed < count:
        message += (f" Only {placed} of {count} fit with a legal {aisle:.2f} m aisle "
                    f"and {clearance:.2f} m exit clearance.")
    per_unit_seats = dyn_config["chairs"] if dyn_config is not None else seats_for_asset(name)
    if per_unit_seats:
        message += f" That is {placed * per_unit_seats} more seats."
    return _plan(ops=ops, message=message, detail=detail)


def _door_distance(placement, door, width, height):
    """Distance in metres from a placement's bounding box to a door's centre."""
    px = placement.get("x", 0.0)
    py = placement.get("y", 0.0)
    pw = placement.get("w", 0.0)
    ph = placement.get("h", 0.0)
    dx_pt, dy_pt = _door_center(door, width, height)
    cx = min(max(dx_pt, px), px + pw)
    cy = min(max(dy_pt, py), py + ph)
    return math.hypot(dx_pt - cx, dy_pt - cy)


def _placements_from_violations(placements, violations, keywords=()):
    """Match placements referenced by label or nearest to a matching violation."""
    if not violations:
        return []
    matched = []
    seen = set()
    for v in violations:
        desc = str(v.get("Vltn_Description") or "")
        desc_l = desc.lower()
        if keywords and not any(kw in desc_l for kw in keywords):
            continue
        found_by_label = False
        for p in placements:
            label = str(p.get("label") or "")
            if label and (f"'{label}'" in desc or re.search(rf"\b{re.escape(label)}\b", desc)):
                if p["id"] not in seen:
                    seen.add(p["id"])
                    matched.append(p)
                found_by_label = True
        if not found_by_label and v.get("Vltn_X") is not None and v.get("Vltn_Y") is not None and placements:
            vx, vy = float(v["Vltn_X"]), float(v["Vltn_Y"])
            nearest = min(
                placements,
                key=lambda p: math.hypot((p["x"] + p["w"] / 2) - vx, (p["y"] + p["h"] / 2) - vy),
            )
            dist = math.hypot((nearest["x"] + nearest["w"] / 2) - vx, (nearest["y"] + nearest["h"] / 2) - vy)
            if dist <= 3.0 and nearest["id"] not in seen:
                seen.add(nearest["id"])
                matched.append(nearest)
    return matched


def _resolve_target_placements(intent, inputs, placements, violations=None, selected_placement_id=None):
    """Resolve which placed item(s) a remove/move/rotate/resize/rename/duplicate/replace command refers to.

    Returns `(ordered_matches, reason_phrase, error_plan_or_None)`.
    """
    name = _clean_asset_name(intent.get("asset"))
    location = intent.get("location") or {"kind": "anywhere"}
    issue = intent.get("issue")
    target_label = (intent.get("target_label") or "").strip()
    verb = intent.get("action") or "modify"

    # 0. Explicit asset label match ("Table 1", "Stage 1", "Buffet 1")
    if target_label and placements:
        tl_low = target_label.lower()
        exact = [p for p in placements if (p.get("label") or "").lower() == tl_low]
        if exact:
            return exact, "", None
        partial = [p for p in placements if tl_low in (p.get("label") or "").lower()]
        if partial:
            return partial, "", None

    if name:
        matches = [p for p in placements if p.get("name") == name]
        if not matches:
            return [], "", _plan(message=f"There is no {name} in this layout to {verb}.")
        point = _resolve_point(location, inputs, placements)
        ordered = _distance_sort(matches, point)
        where = " nearest that spot" if (point is not None and (intent.get("count") or len(ordered)) < len(ordered)) else ""
        return ordered, where, None

    if not placements:
        return [], "", _plan(message="There are no assets placed on this floor plan yet.")

    # 1. Explicit canvas selection ("remove this" / "move this" / "rotate this")
    if selected_placement_id is not None and not issue and location.get("kind") == "anywhere":
        selected = [p for p in placements if p.get("id") == selected_placement_id]
        if selected:
            return selected, "", None

    # 2. Blocking / door-proximity targets ("blocking the exit", "near the entrance")
    if issue in ("blocking_exit", "blocking_entrance", "blocking_door") or location.get("kind") == "door":
        doors = inputs.get("doors") or []
        door_kind = location.get("door")
        if issue == "blocking_exit" or door_kind == "exit":
            target_doors = [d for d in doors if str(d.get("type", "")).lower() == "exit"]
            if not target_doors:
                target_doors = [d for d in doors if str(d.get("type", "")).lower() in ("entrance", "exit")]
            door_label = "exit"
            v_keywords = ("exit", "egress", "clearance", "obstruct", "block")
        elif issue == "blocking_entrance" or door_kind == "entrance":
            target_doors = [d for d in doors if str(d.get("type", "")).lower() == "entrance"]
            door_label = "entrance"
            v_keywords = ("entrance", "door", "clearance", "obstruct", "block")
        else:
            target_doors = [d for d in doors if str(d.get("type", "")).lower() in ("entrance", "exit")]
            door_label = "door"
            v_keywords = ("exit", "entrance", "door", "egress", "clearance", "obstruct", "block")

        width, height = inputs.get("width", 20.0), inputs.get("height", 15.0)
        violating = _placements_from_violations(placements, violations, keywords=v_keywords)
        if target_doors:
            by_door = sorted(
                placements,
                key=lambda p: min(_door_distance(p, d, width, height) for d in target_doors),
            )
            if violating:
                violating_ids = {p["id"] for p in violating}
                ordered = [p for p in by_door if p["id"] in violating_ids]
                return ordered, f" blocking the {door_label}", None
            if issue in ("blocking_exit", "blocking_entrance", "blocking_door"):
                clearance_m = float(inputs["rules"]["Exit_Clearance_Min"].Frcode_Value) if "Exit_Clearance_Min" in inputs.get("rules", {}) else 1.5
                near_door = [
                    p for p in by_door
                    if min(_door_distance(p, d, width, height) for d in target_doors) <= max(clearance_m, 2.0)
                ]
                if not near_door:
                    return [], "", _plan(message=f"No asset appears to be blocking the {door_label} right now.")
                return near_door, f" blocking the {door_label}", None
            return by_door, f" nearest the {door_label}", None
        if violating:
            return violating, f" blocking the {door_label}", None

    # 3. Outside-bounds or general violation targets
    if issue == "outside":
        outside_matches = _placements_from_violations(placements, violations, keywords=("outside", "fixed structure"))
        if outside_matches:
            return outside_matches, " outside the venue", None
        return [], "", _plan(message="No placed assets are flagged as outside the venue outline.")

    if issue == "violation":
        violating = _placements_from_violations(placements, violations)
        if violating:
            return violating, " causing a compliance violation", None
        return [], "", _plan(message="No placed assets are currently flagged by a compliance violation.")

    # 4. Spatial location without an asset name ("remove the item near the stage", "remove the one here")
    if location.get("kind") in ("point", "near", "wall", "region"):
        if location.get("kind") == "point" and not location.get("point"):
            if selected_placement_id is not None:
                selected = [p for p in placements if p.get("id") == selected_placement_id]
                if selected:
                    return selected, "", None
            return [], "", _plan(needs="focus", message="Click the asset on the floor plan, or name which item you want to target.")
        point = _resolve_point(location, inputs, placements)
        if point is not None:
            return _distance_sort(placements, point), " nearest that spot", None

    # 5. Ambiguous — tell the user what is actually on the floor plan
    counts = {}
    for p in placements:
        n = p.get("name", "Unknown")
        counts[n] = counts.get(n, 0) + 1
    summary_list = ", ".join(f"{c} × {n}" for n, c in sorted(counts.items()))
    verb = intent.get("action") or "modify"
    return [], "", _plan(
        needs="asset",
        message=f"Which asset would you like to {verb}? Currently placed: {summary_list}."
        + (" Or say “clear the room” to remove everything." if verb == "remove" else ""),
    )


def _plan_remove(intent, inputs, violations=None, selected_placement_id=None):
    placements = _work_copy(inputs["placements"])
    ordered, where, err = _resolve_target_placements(
        intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
    )
    if err is not None:
        return err

    name = _clean_asset_name(intent.get("asset"))
    if intent.get("count") is not None:
        count = min(intent["count"], len(ordered))
    elif name:
        count = len(ordered)
    else:
        # Generic/spatial singular target ("remove the asset blocking the exit") -> 1
        count = 1
    chosen = ordered[:count]

    ops = [{"kind": "remove_placement", "placement_id": p["id"]} for p in chosen]
    if name:
        seats = len(chosen) * SEATS.get(name, 0)
        message = f"I removed {count} × {name}{where}."
    else:
        seats = sum(SEATS.get(p.get("name", ""), 0) for p in chosen)
        labels = ", ".join(f"{p['name']} ({p['label']})" for p in chosen)
        message = f"I removed {labels}{where}."
    if seats:
        message += f" That is {seats} fewer seats."
    return _plan(ops=ops, message=message, detail=[p["label"] for p in chosen])


def _plan_move(intent, inputs, assets_by_name, violations=None, selected_placement_id=None):
    placements = _work_copy(inputs["placements"])
    name = _clean_asset_name(intent.get("asset"))
    issue = intent.get("issue")
    dest_location = intent.get("location") or {"kind": "anywhere"}
    offset = intent.get("offset")
    target_label = intent.get("target_label")

    if target_label:
        matches, _, err = _resolve_target_placements(
            intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
        )
        if err is not None:
            return err
        name = matches[0].get("name") or "Asset"
        item = _item(name, assets_by_name)
    elif name:
        item = _item(name, assets_by_name)
        matches = [p for p in placements if p.get("name") == name]
        if not matches:
            return _plan(message=f"There is no {name} in this layout to move.")
    else:
        matches, _, err = _resolve_target_placements(
            intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
        )
        if err is not None:
            return err
        # If the location described *which* item to move (e.g. "move the asset blocking the exit"),
        # the destination should be a safe compliant spot ("anywhere"), not back onto the exit!
        if issue in ("blocking_exit", "blocking_entrance", "blocking_door") and dest_location.get("kind") == "door":
            dest_location = {"kind": "anywhere"}
        first = matches[0]
        name = first.get("name") or "Asset"
        item = _item(name, assets_by_name)

    if item is None:
        item = {"w": matches[0]["w"], "h": matches[0]["h"],
                "category": matches[0]["category"], "name": name}

    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    limit = intent["count"] or (1 if (not _clean_asset_name(intent.get("asset")) or target_label) else MAX_PER_TURN)
    subjects = matches[:limit]

    if offset and isinstance(offset, (list, tuple)) and len(offset) == 2:
        dx, dy = float(offset[0]), float(offset[1])
        ops, detail, stuck = [], [], []
        working = [dict(p) for p in placements]
        for subject in subjects:
            others = [p for p in working if p["id"] != subject["id"]]
            subject_item = {**item, "w": subject["w"], "h": subject["h"]}
            desired = (
                max(0.0, min(width - subject["w"], subject["x"] + dx)),
                max(0.0, min(height - subject["h"], subject["y"] + dy)),
            )
            spot = _place_near(desired, subject_item, others, doors, width, height, aisle,
                               clearance, **_geometry_options(inputs))
            if spot is None:
                stuck.append(subject["label"])
                continue
            x, y = spot
            ops.append({"kind": "move_placement", "placement_id": subject["id"], "to": [x, y]})
            detail.append(f"{subject['label']} → ({x:.2f} m, {y:.2f} m)")
            for p in working:
                if p["id"] == subject["id"]:
                    p["x"], p["y"] = x, y
        if not ops:
            return _plan(message=f"Nothing could shift by ({dx:+.1f} m, {dy:+.1f} m) without breaking "
                                 f"a {aisle:.2f} m aisle or exit clearance.")
        labels = ", ".join(s["label"] for s in subjects if s["label"] not in stuck)
        msg = f"I shifted {labels}."
        if stuck:
            msg += f" {', '.join(stuck)} had no legal spot there and stayed put."
        return _plan(ops=ops, message=msg, detail=detail)

    preferred, phrase, accept = _target(dest_location, item, inputs, placements)
    if preferred is None:
        if phrase == "point-without-click":
            return _plan(needs="focus",
                         message="Click the destination on the floor plan and I will move it there.")
        return _plan(message="I could not work out where you want it moved to. Name a wall "
                             "(“the left wall”), a side of the room, or click the plan.")

    ops, detail, stuck = [], [], []
    working = [dict(p) for p in placements]
    for subject in subjects:
        others = [p for p in working if p["id"] != subject["id"]]
        subject_item = {**item, "w": subject["w"], "h": subject["h"]}
        # The bound is rebuilt per subject: an acceptor closes over the item's
        # own size, and the assets being moved need not be the same size.
        _, _, subject_accept = _target(dest_location, subject_item, inputs, placements)
        spot = _place_near(preferred, subject_item, others, doors, width, height, aisle,
                           clearance, accept=subject_accept, **_geometry_options(inputs))
        if spot is None:
            stuck.append(subject["label"])
            continue
        x, y = spot
        ops.append({"kind": "move_placement", "placement_id": subject["id"], "to": [x, y]})
        detail.append(f"{subject['label']} → ({x:.2f} m, {y:.2f} m)")
        for p in working:
            if p["id"] == subject["id"]:
                p["x"], p["y"] = x, y

    if not ops:
        return _plan(message=f"Nothing could move {phrase} — there is no position there that keeps "
                             f"a {aisle:.2f} m aisle and stays clear of the exits, so I left "
                             f"everything where it is.")
    message = f"I moved {len(ops)} × {name} {phrase}."
    if stuck:
        message += f" {', '.join(stuck)} had no legal position there and stayed put."
    return _plan(ops=ops, message=message, detail=detail)


def _plan_rotate(intent, inputs, violations=None, selected_placement_id=None):
    placements = _work_copy(inputs["placements"])
    matches, _, err = _resolve_target_placements(
        intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
    )
    if err is not None:
        return err
    delta = intent.get("angle")
    if delta is None:
        delta = 90
    limit = intent.get("count") or (1 if (not _clean_asset_name(intent.get("asset")) or intent.get("target_label")) else MAX_PER_TURN)
    subjects = matches[:limit]
    ops, detail = [], []
    for p in subjects:
        old_rot = int(p.get("rotation") or 0)
        new_rot = (old_rot + int(delta)) % 360
        ops.append({"kind": "rotate_placement", "placement_id": p["id"], "rotation": new_rot})
        detail.append(f"{p['label']}: {old_rot}° → {new_rot}°")
    labels = ", ".join(p["label"] for p in subjects)
    return _plan(ops=ops, message=f"I rotated {labels} by {delta}°.", detail=detail)


def _plan_resize(intent, inputs, violations=None, selected_placement_id=None):
    placements = _work_copy(inputs["placements"])
    matches, _, err = _resolve_target_placements(
        intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
    )
    if err is not None:
        return err
    new_w, new_h, scale = intent.get("item_width"), intent.get("item_height"), intent.get("item_scale")
    if new_w is None and scale is None:
        return _plan(message="Tell me the target size in metres (for example, “make the stage 6 by 3 meters”) or say bigger/smaller.")
    room_w, room_h = inputs["width"], inputs["height"]
    limit = intent.get("count") or (1 if (not _clean_asset_name(intent.get("asset")) or intent.get("target_label")) else MAX_PER_TURN)
    subjects = matches[:limit]
    ops, detail = [], []
    for p in subjects:
        tw = round(new_w if new_w is not None else p["w"] * scale, 2)
        th = round(new_h if new_h is not None else p["h"] * scale, 2)
        tw = max(0.3, min(tw, max(0.5, room_w - 0.5)))
        th = max(0.3, min(th, max(0.5, room_h - 0.5)))
        ops.append({"kind": "resize_placement", "placement_id": p["id"], "width": tw, "height": th})
        detail.append(f"{p['label']}: {p['w']:.2f}×{p['h']:.2f} m → {tw:.2f}×{th:.2f} m")
    labels = ", ".join(p["label"] for p in subjects)
    return _plan(ops=ops, message=f"I resized {labels}.", detail=detail)


def _plan_rename(intent, inputs, violations=None, selected_placement_id=None):
    placements = _work_copy(inputs["placements"])
    new_label = (intent.get("new_label") or "").strip()
    if not new_label:
        return _plan(message="Tell me the new label (for example, “rename Table 1 to VIP Table”).")
    matches, _, err = _resolve_target_placements(
        intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
    )
    if err is not None:
        return err
    subject = matches[0]
    ops = [{"kind": "rename_placement", "placement_id": subject["id"], "label": new_label}]
    return _plan(
        ops=ops,
        message=f"I renamed {subject['label']} to “{new_label}”.",
        detail=[f"{subject['label']} → {new_label}"],
    )


def _plan_configure(intent, inputs, violations=None, selected_placement_id=None):
    """Update dynamic chair configuration (`chairs`, `headChairs`) on matching dynamic placements."""
    placements = _work_copy(inputs["placements"])
    matches, _, err = _resolve_target_placements(
        intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
    )
    if err is not None:
        return err
    dynamic_matches = [
        p for p in matches
        if dynamic_spec_for_asset(name=p.get("name"), category=p.get("category"), artwork_key=p.get("artwork_key"))
    ]
    if not dynamic_matches:
        return _plan(message="Only Dynamic Assets support configurable chairs. Select a dynamic table or specify one by label.")

    want_all = not intent.get("target_label") and not selected_placement_id and (
        intent.get("count") is None or intent.get("count") > 1
    )
    targets = dynamic_matches[:intent["count"]] if intent.get("count") else (
        dynamic_matches if want_all else dynamic_matches[:1]
    )
    ops, detail = [], []
    for p in targets:
        cur = normalize_dynamic_config(
            p.get("config"), name=p.get("name"), category=p.get("category"), artwork_key=p.get("artwork_key")
        ) or {"chairs": 0, "headChairs": False}
        next_cfg = dict(cur)
        if intent.get("chairs") is not None:
            next_cfg["chairs"] = intent["chairs"]
        if intent.get("head_chairs") is not None:
            next_cfg["headChairs"] = intent["head_chairs"]
        normalized = normalize_dynamic_config(
            next_cfg, name=p.get("name"), category=p.get("category"), artwork_key=p.get("artwork_key")
        )
        ops.append({"kind": "configure_placement", "placement_id": p["id"], "config": normalized})
        detail.append(
            f"{p['label']}: {cur['chairs']} → {normalized['chairs']} chairs"
            + (" (with head chairs)" if normalized["headChairs"] else "")
        )
    labels = ", ".join(p["label"] for p in targets)
    return _plan(ops=ops, message=f"I updated chair configuration on {labels}.", detail=detail)


def _plan_duplicate(intent, inputs, assets_by_name, violations=None, selected_placement_id=None):
    placements = _work_copy(inputs["placements"])
    matches, _, err = _resolve_target_placements(
        intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
    )
    if err is not None:
        return err
    source = matches[0]
    name = source.get("name") or "Asset"
    item = _item(name, assets_by_name or {})
    if item is None:
        return _plan(message=f"I could not duplicate {source['label']} because “{name}” is not in the asset library.")
    copy_item = {**item, "w": source["w"], "h": source["h"]}
    count = min(intent.get("count") or 1, MAX_PER_TURN)
    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    labels = _next_labels(name, [p["label"] for p in placements], count)
    anchor = (source["x"], source["y"])
    ops, detail = [], []
    working = [dict(p) for p in placements]
    for i in range(count):
        spot = _place_near(anchor, copy_item, working, doors, width, height, aisle,
                           clearance, **_geometry_options(inputs))
        if spot is None:
            break
        x, y = spot
        lbl = labels[i]
        ops.append({
            "kind": "add_placement",
            "asset_id": item["asset_id"],
            "to": [x, y],
            "width": source["w"],
            "height": source["h"],
            "rotation": int(source.get("rotation") or 0),
            "label": lbl,
        })
        detail.append(f"{lbl} at ({x:.2f} m, {y:.2f} m)")
        working.append({**source, "id": -(i + 1), "x": x, "y": y, "label": lbl})
    if not ops:
        return _plan(message=f"I could not fit a copy of {source['label']} while keeping a {aisle:.2f} m aisle and exit clearance.")
    msg = f"I duplicated {source['label']} ({len(ops)} {'copy' if len(ops) == 1 else 'copies'})."
    if len(ops) < count:
        msg += f" Only {len(ops)} of {count} fit legally."
    return _plan(ops=ops, message=msg, detail=detail)


def _plan_replace(intent, inputs, assets_by_name, violations=None, selected_placement_id=None):
    placements = _work_copy(inputs["placements"])
    target_name = _clean_asset_name(intent.get("target_asset"))
    if not target_name:
        return _plan(needs="asset", message="Tell me which library asset you want to replace it with (for example, “replace all round tables with rectangular tables”).")
    new_item = _item(target_name, assets_by_name or {})
    if new_item is None:
        return _plan(needs="asset", message=f"“{target_name}” is not in the asset library.")
    matches, _, err = _resolve_target_placements(
        intent, inputs, placements, violations=violations, selected_placement_id=selected_placement_id
    )
    if err is not None:
        return err
    limit = intent.get("count") or (1 if (not _clean_asset_name(intent.get("asset")) or intent.get("target_label")) else MAX_PER_TURN)
    subjects = matches[:limit]
    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    remove_ids = {s["id"] for s in subjects}
    working = [dict(p) for p in placements if p["id"] not in remove_ids]
    labels = _next_labels(target_name, [p["label"] for p in working], len(subjects))
    ops = [{"kind": "remove_placement", "placement_id": s["id"]} for s in subjects]
    detail = []
    placed = 0
    for idx, subj in enumerate(subjects):
        anchor = (subj["x"], subj["y"])
        spot = _place_near(anchor, new_item, working, doors, width, height, aisle,
                           clearance, **_geometry_options(inputs))
        if spot is None:
            continue
        x, y = spot
        lbl = labels[placed]
        placed += 1
        ops.append({
            "kind": "add_placement",
            "asset_id": new_item["asset_id"],
            "to": [x, y],
            "width": new_item["w"],
            "height": new_item["h"],
            "rotation": int(subj.get("rotation") or 0),
            "label": lbl,
        })
        detail.append(f"{subj['label']} → {lbl} at ({x:.2f} m, {y:.2f} m)")
        working.append({
            "id": -(idx + 1), "name": target_name, "label": lbl,
            "x": x, "y": y, "w": new_item["w"], "h": new_item["h"],
            "category": new_item.get("category", "furniture"),
        })
    if placed == 0:
        return _plan(message=f"I could not fit any {target_name} in place of the existing items with legal aisles, so I left the layout unchanged.")
    msg = f"I replaced {len(subjects)} item{'s' if len(subjects) != 1 else ''} with {placed} × {target_name}."
    if placed < len(subjects):
        msg += f" ({len(subjects) - placed} could not fit with a {aisle:.2f} m aisle.)"
    return _plan(ops=ops, message=msg, detail=detail)


def _plan_clear(inputs):
    placements = inputs["placements"]
    if not placements:
        return _plan(message="The floor plan is already empty.")
    ops = [{"kind": "remove_placement", "placement_id": p["id"]} for p in placements]
    return _plan(ops=ops,
                 message=f"I cleared all {len(ops)} placed assets. Ask me to rearrange "
                         f"the room if you want a new layout proposal.")


def _rearrange_existing_placements(inputs, assets_by_name):
    """Reposition the currently placed assets cleanly without replacing them."""
    placements = inputs["placements"]
    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    geom_opts = _geometry_options(inputs)

    # Group by asset name, placing focal/large items (stages) first, then wall/service items, then seating.
    def _priority(p):
        n = (p.get("name") or "").lower()
        if "stage" in n or "platform" in n or "podium" in n:
            return (0, -(p["w"] * p["h"]), n)
        if any(k in n for k in ("registration", "booth", "buffet", "food", "extinguisher")):
            return (1, -(p["w"] * p["h"]), n)
        return (2, -(p["w"] * p["h"]), n)

    groups = []
    by_name = {}
    for p in sorted(placements, key=_priority):
        name = p.get("name") or "Asset"
        if name not in by_name:
            by_name[name] = []
            groups.append((name, by_name[name]))
        by_name[name].append(p)

    placed_so_far = []
    ops = []
    detail = []
    stuck = []

    for name, group in groups:
        base_item = _item(name, assets_by_name or {})
        sample = group[0]
        item = {
            "asset_id": base_item["asset_id"] if base_item else sample.get("asset_id"),
            "name": name,
            "w": sample["w"],
            "h": sample["h"],
            "type": (base_item or {}).get("type") or sample.get("type") or "furniture",
        }
        options = _convention_zones(name, item, inputs, placed_so_far, aisle)
        count = len(group)

        cells, pitch_x, pitch_y = [], 0.0, 0.0
        best_accept = None
        for zone, _phrase, zone_accept in options:
            zx, zy, zw, zh = zone
            anchor = (zx + (zw - item["w"]) / 2, zy + (zh - item["h"]) / 2)
            if count == 1:
                spot = _place_near(
                    anchor, item, placed_so_far, doors, width, height,
                    aisle, clearance, accept=zone_accept, **geom_opts,
                )
                if spot is not None:
                    cells, pitch_x, pitch_y, best_accept = [spot], 0.0, 0.0, zone_accept
                    break
            else:
                here = _batch_cells(
                    count, zone, item, zone_accept, inputs, placed_so_far, aisle, clearance
                )
                if len(here[0]) > len(cells):
                    cells, pitch_x, pitch_y = here
                    best_accept = zone_accept
                if len(cells) >= count:
                    break

        placed_indices = set()
        for idx, cell in enumerate(cells):
            if idx >= count:
                break
            bound = best_accept if pitch_x == 0.0 else _near_cell(cell, pitch_x, pitch_y, best_accept)
            spot = _place_near(
                cell, item, placed_so_far, doors, width, height,
                aisle, clearance, accept=bound, **geom_opts,
            )
            if spot is None:
                continue
            x, y = spot
            subj = group[idx]
            placed_indices.add(idx)
            placed_so_far.append({**subj, "x": x, "y": y})
            if abs(x - subj["x"]) > 0.02 or abs(y - subj["y"]) > 0.02:
                ops.append({"kind": "move_placement", "placement_id": subj["id"], "to": [x, y]})
                detail.append(f"{subj['label']} -> ({x:.2f} m, {y:.2f} m)")

        # Fallback anywhere in the room for any remaining items in this group
        room_center = (max(0.0, (width - item["w"]) / 2), max(0.0, (height - item["h"]) / 2))
        for idx, subj in enumerate(group):
            if idx in placed_indices:
                continue
            subj_item = {**item, "w": subj["w"], "h": subj["h"]}
            spot = _place_near(
                room_center, subj_item, placed_so_far, doors, width, height,
                aisle, clearance, **geom_opts,
            )
            if spot is None:
                stuck.append(subj["label"])
                placed_so_far.append(dict(subj))
                continue
            x, y = spot
            placed_so_far.append({**subj, "x": x, "y": y})
            if abs(x - subj["x"]) > 0.02 or abs(y - subj["y"]) > 0.02:
                ops.append({"kind": "move_placement", "placement_id": subj["id"], "to": [x, y]})
                detail.append(f"{subj['label']} -> ({x:.2f} m, {y:.2f} m)")

    if not ops and not stuck:
        return _plan(message="Your current assets are already in valid, non-overlapping positions.")
    if not ops:
        return _plan(
            message=f"I could not find better compliant positions for {', '.join(stuck)} "
                    f"while keeping {aisle:.2f} m aisles and exit clearances."
        )
    msg = f"I arranged {len(ops)} of your placed assets into compliant positions."
    if stuck:
        msg += f" {', '.join(stuck)} could not be moved without crowding an aisle or exit."
    return _plan(ops=ops, message=msg, detail=detail)


def _plan_rearrange(intent, inputs, assets_by_name=None):
    # When existing assets are on the canvas and no new headcount was requested,
    # reposition the planner's existing assets instead of wiping and replacing them.
    if inputs.get("placements") and intent.get("guests") is None:
        return _rearrange_existing_placements(inputs, assets_by_name)
    # "rearrange for 150 guests" re-solves against a new headcount; the router
    # writes it to the project so the occupant-load check measures the same
    # number the seating was generated for.
    return _plan(ops=[{"kind": "rearrange", "occupancy": intent.get("guests")}],
                 message="Re-running the heuristic constraint solver.")


def _describe_openings(doors):
    """The doors, as a planner would read them back."""
    words = {"top": "north (top)", "bottom": "south (bottom)",
             "left": "west (left)", "right": "east (right)"}
    parts = []
    for d in doors:
        label = "entrance" if d["type"] == "entrance" else (
            "emergency exit" if d["type"] == "exit" else "door")
        parts.append(f"a {d['width']:.2f} m {label} on the {words[d['wall']]} wall")
    return ", ".join(parts)


def _plan_set_room(intent, inputs):
    """The planner describing the room itself: size, and the openings in it.

    Pure, like every other planner here — it returns the op, and
    `assistant.router._apply` is what writes `Proj_CustomDimensions`.

    Two things this deliberately will not do. It will not reshape a room that
    already holds furniture: every placement in it was checked against the walls
    and doors as they stand, and moving those out from under a scored layout
    would leave the plan and its verdict describing different rooms. And it will
    not silently correct a size outside the editor's own [5, 60] m range — an
    absurd number is far more likely to be a typo or a misread than a request,
    so it is reported back rather than quietly turned into something else.
    """
    if (inputs.get('boundary') or {}).get('architecture'):
        return _plan(message='This project has an architectural floor plan. Use Structure in the Layout Editor to change shared walls, room dimensions or openings without replacing the plan.')
    if inputs["placements"]:
        n = len(inputs["placements"])
        return _plan(message=f"This room already has {n} asset{'s' if n != 1 else ''} placed, "
                             f"and resizing it would move them out of the layout the rule engine "
                             f"just scored. Say “clear the room” first if you want to start the "
                             f"floor plan over, or change the dimensions in the Layout Editor to "
                             f"keep what is already placed.")

    width, height = intent.get("width"), intent.get("height")
    if not width or not height:
        return _plan(needs="room_size",
                     message="How big is the room? Give me both sides in metres — for example "
                             "“20 by 15 metres, entrance on the south wall”.")

    if not (ROOM_MIN_M <= width <= ROOM_MAX_M and ROOM_MIN_M <= height <= ROOM_MAX_M):
        return _plan(message=f"{width:g} × {height:g} m is outside the range VenFlo plans for — "
                             f"rooms run from {ROOM_MIN_M:g} m to {ROOM_MAX_M:g} m on each side. "
                             f"VenFlo is scoped to single function rooms (KB "
                             f"“05-chapter1-scope-and-limitations”), so I have not changed "
                             f"anything. Tell me the room's real measurements and I will set them.")

    doors = [dict(d) for d in (intent.get("doors") or [])]
    windows = [dict(w) for w in (intent.get("windows") or [])]

    # A room with no openings has no egress, and the rule engine would score it
    # a wall of failures the planner did not cause. The editor's own default
    # blueprint is the honest starting point — announced, not slipped in.
    defaulted = not doors
    if defaulted:
        doors = [
            {"wall": "bottom", "position": round(width / 2, 2),
             "width": DEFAULT_DOOR_WIDTH["entrance"], "type": "entrance"},
            {"wall": "top", "position": round(width * 0.75, 2),
             "width": DEFAULT_DOOR_WIDTH["exit"], "type": "exit"},
        ]

    # Ids, hinge and swing are the shape the Layout Editor and the compliance
    # engine already read (`LayoutEditor.jsx` defaultBlueprint), so a room
    # described in chat opens in the editor as any other room does.
    for i, d in enumerate(doors):
        d.setdefault("id", f"d{i + 1}")
        d.setdefault("hinge", "left")
        d.setdefault("swing", "outward" if d["type"] == "exit" else "inward")
    for i, w in enumerate(windows):
        w.setdefault("id", f"w{i + 1}")

    op = {"kind": "set_room", "width": float(width), "height": float(height),
          "doors": doors, "windows": windows}

    message = (f"Set the room to {width:g} × {height:g} m "
               f"({round(width * height, 1):g} sqm) with {_describe_openings(doors)}.")
    if defaulted:
        message += (" You did not say where the doors are, so I used VenFlo's standard pair — "
                    "tell me where they really are and I will move them.")
    if windows:
        message += f" Plus {len(windows)} window{'s' if len(windows) != 1 else ''}."
    return _plan(ops=[op], message=message,
                 detail=[f"{width:g} m × {height:g} m",
                         *(f"{d['type']} on {d['wall']} wall at {d['position']:g} m" for d in doors)])


def _opening_wall_position(wall, opening_w, width, height, existing_on_wall):
    """Pick a valid position along `wall` clear of existing openings."""
    length = wall_length(wall, width, height)
    lo = 0.5 + opening_w / 2
    hi = length - 0.5 - opening_w / 2
    if lo > hi:
        return round(length / 2, 2)
    candidates = [length / 2, length * 0.25, length * 0.75, length * 0.35, length * 0.65]
    # Also scan along the wall in 0.5m steps if all 5 preset spots are occupied.
    step = lo
    while step <= hi + 1e-6:
        candidates.append(step)
        step += 0.5
    for pos in candidates:
        pos = max(lo, min(hi, round(pos, 2)))
        if all(abs(pos - float(e.get("position", 0))) >= (opening_w + float(e.get("width", 1.0))) / 2 + 0.5 for e in existing_on_wall):
            return pos
    for pos in candidates:
        pos = max(lo, min(hi, round(pos, 2)))
        if all(abs(pos - float(e.get("position", 0))) >= (opening_w + float(e.get("width", 1.0))) / 2 + 0.05 for e in existing_on_wall):
            return pos
    return max(lo, min(hi, round(length / 2, 2)))


def _plan_edit_room(intent, inputs, assets_by_name=None):
    """Incremental blueprint edits: add/remove/widen doors or windows, or safely resize room."""
    er = intent.get("edit_room") or {}
    room_op = er.get("room_op")
    if not room_op:
        return _plan(message="Tell me what room change you want — for example, “add an emergency exit on the east wall”, “widen the entrance to 1.8m”, or “expand the hall to 25 by 18 meters”.")

    width = float(inputs.get("width") or 20.0)
    height = float(inputs.get("height") or 15.0)
    doors = [dict(d) for d in (inputs.get("doors") or [])]
    windows = [dict(w) for w in (inputs.get("windows") or [])]

    if room_op == "resize_room":
        nw, nh = er.get("width"), er.get("height")
        if nw is None or nh is None:
            return _plan(message="Tell me the new width and height in metres (for example, “expand the hall to 25 by 18 meters”).")
        nw, nh = round(float(nw), 2), round(float(nh), 2)
        if not (ROOM_MIN_M <= nw <= ROOM_MAX_M and ROOM_MIN_M <= nh <= ROOM_MAX_M):
            return _plan(message=f"{nw:g} × {nh:g} m is outside the allowed range ({int(ROOM_MIN_M)}–{int(ROOM_MAX_M)} m).")
        # Scale and clamp existing openings to stay within the new walls
        for lst in (doors, windows):
            for op_el in lst:
                wname = op_el.get("wall", "bottom")
                old_len = wall_length(wname, width, height) or 1.0
                new_len = wall_length(wname, nw, nh)
                el_w = float(op_el.get("width", 1.0))
                scaled = float(op_el.get("position", old_len / 2)) * (new_len / old_len)
                lo = 0.5 + el_w / 2
                hi = max(lo, new_len - 0.5 - el_w / 2)
                op_el["position"] = round(max(lo, min(hi, scaled)), 2)

        ops = [{"kind": "set_room", "width": nw, "height": nh, "doors": doors, "windows": windows}]
        detail = [f"Room resized: {width:g}×{height:g} m → {nw:g}×{nh:g} m"]

        # Auto-nudge any placed assets that would fall outside the resized room
        placements = _work_copy(inputs.get("placements") or [])
        aisle, clearance = _thresholds(inputs["rules"])
        out_of_bounds = [
            p for p in placements
            if p["x"] < 0.05 or p["y"] < 0.05 or p["x"] + p["w"] > nw - 0.05 or p["y"] + p["h"] > nh - 0.05
        ]
        if out_of_bounds:
            working = [dict(p) for p in placements]
            for subj in out_of_bounds:
                others = [p for p in working if p["id"] != subj["id"]]
                desired = (
                    max(0.1, min(nw - subj["w"] - 0.1, subj["x"])),
                    max(0.1, min(nh - subj["h"] - 0.1, subj["y"])),
                )
                spot = _place_near(desired, subj, others, doors, nw, nh, aisle, clearance)
                nx, ny = spot if spot is not None else desired
                ops.append({"kind": "move_placement", "placement_id": subj["id"], "to": [round(nx, 2), round(ny, 2)]})
                detail.append(f"Nudged {subj['label']} inside bounds → ({nx:.2f} m, {ny:.2f} m)")
                for p in working:
                    if p["id"] == subj["id"]:
                        p["x"], p["y"] = nx, ny

        msg = f"I resized the room to {nw:g} × {nh:g} m."
        if out_of_bounds:
            msg += f" Nudged {len(out_of_bounds)} asset{'s' if len(out_of_bounds) != 1 else ''} to stay inside the walls."
        return _plan(ops=ops, message=msg, detail=detail)

    if room_op == "add_door":
        dtype = er.get("door_type") or "exit"
        wall = er.get("wall") or ("right" if dtype == "exit" else "bottom")
        count = min(int(er.get("count") or 1), 4)
        dw = er.get("door_width")
        if dw is None:
            dw = 1.2 if dtype == "entrance" else (0.91 if dtype == "exit" else 0.9)
        dw = round(max(DOOR_WIDTH_MIN, min(DOOR_WIDTH_MAX, float(dw))), 2)
        added = []
        for i in range(count):
            same_wall = [d for d in doors if d.get("wall") == wall]
            pos = _opening_wall_position(wall, dw, width, height, same_wall)
            new_door = {
                "id": f"door-{len(doors) + 1}-{int(pos * 10)}",
                "wall": wall,
                "position": pos,
                "width": dw,
                "type": dtype,
                "hinge": "start",
                "swing": "outward" if dtype == "exit" else "inward",
            }
            doors.append(new_door)
            added.append(new_door)
        op = {"kind": "set_room", "width": width, "height": height, "doors": doors, "windows": windows}
        label = "emergency exit" if dtype == "exit" else ("entrance" if dtype == "entrance" else "door")
        return _plan(
            ops=[op],
            message=f"I added {len(added)} × {dw:g} m {label}{'s' if len(added) != 1 else ''} on the {wall} wall.",
            detail=[f"{d['type']} ({d['width']:g} m) on {d['wall']} wall at {d['position']:g} m" for d in added],
        )

    if room_op == "add_window":
        wall = er.get("wall") or "top"
        count = min(int(er.get("count") or 1), 4)
        ww = round(max(WINDOW_WIDTH_MIN, min(WINDOW_WIDTH_MAX, float(er.get("door_width") or 1.5))), 2)
        added = []
        for _ in range(count):
            same_wall = [w for w in windows if w.get("wall") == wall] + [d for d in doors if d.get("wall") == wall]
            pos = _opening_wall_position(wall, ww, width, height, same_wall)
            new_win = {"id": f"win-{len(windows) + 1}-{int(pos * 10)}", "wall": wall, "position": pos, "width": ww}
            windows.append(new_win)
            added.append(new_win)
        op = {"kind": "set_room", "width": width, "height": height, "doors": doors, "windows": windows}
        return _plan(
            ops=[op],
            message=f"I added {len(added)} window{'s' if len(added) != 1 else ''} on the {wall} wall.",
            detail=[f"window ({w['width']:g} m) on {w['wall']} wall at {w['position']:g} m" for w in added],
        )

    if room_op == "widen_door":
        if not doors:
            return _plan(message="There are no doors in this room to widen.")
        dtype = er.get("door_type")
        wall = er.get("wall")
        candidates = [
            d for d in doors
            if (not dtype or str(d.get("type", "")).lower() == dtype)
            and (not wall or d.get("wall") == wall)
        ]
        if not candidates:
            candidates = doors
        target = min(candidates, key=lambda d: float(d.get("width", 1.0)))
        old_w = float(target.get("width", 0.91))
        new_w = float(er["door_width"]) if er.get("door_width") is not None else round(old_w + 0.3, 2)
        new_w = round(max(DOOR_WIDTH_MIN, min(DOOR_WIDTH_MAX, new_w)), 2)
        target["width"] = new_w
        length = wall_length(target.get("wall", "bottom"), width, height)
        lo = 0.5 + new_w / 2
        hi = max(lo, length - 0.5 - new_w / 2)
        target["position"] = round(max(lo, min(hi, float(target.get("position", length / 2)))), 2)
        op = {"kind": "set_room", "width": width, "height": height, "doors": doors, "windows": windows}
        return _plan(
            ops=[op],
            message=f"I updated the {target.get('type', 'door')} on the {target.get('wall')} wall from {old_w:g} m to {new_w:g} m.",
            detail=[f"{target.get('type', 'door')} on {target.get('wall')} wall: {old_w:g} m → {new_w:g} m"],
        )

    if room_op in ("remove_door", "remove_window"):
        is_win = room_op == "remove_window"
        lst = windows if is_win else doors
        if not lst:
            return _plan(message=f"There are no {'windows' if is_win else 'doors'} to remove.")
        dtype = er.get("door_type")
        wall = er.get("wall")
        idx = next(
            (i for i, el in enumerate(lst)
             if (is_win or not dtype or str(el.get("type", "")).lower() == dtype)
             and (not wall or el.get("wall") == wall)),
            None,
        )
        if idx is None:
            return _plan(message=f"I could not find a matching {'window' if is_win else 'door'} to remove.")
        removed = lst.pop(idx)
        op = {"kind": "set_room", "width": width, "height": height, "doors": doors, "windows": windows}
        return _plan(
            ops=[op],
            message=f"I removed the {removed.get('type', 'window') if not is_win else 'window'} on the {removed.get('wall')} wall.",
            detail=[f"Removed {removed.get('type', 'window') if not is_win else 'window'} on {removed.get('wall')} wall"],
        )

    return _plan(message="I could not determine the requested room edit.")


def _plan_fix_violations(inputs, assets_by_name, violations=None):
    """One-command RA 9514 compliance auto-fix: doors/exits, placements, and safety gear."""
    violations = violations or []
    if not violations:
        return _plan(message="No compliance violations were found — your layout already passes all checked RA 9514 rules.")

    width = float(inputs.get("width") or 20.0)
    height = float(inputs.get("height") or 15.0)
    doors = [dict(d) for d in (inputs.get("doors") or [])]
    windows = [dict(w) for w in (inputs.get("windows") or [])]
    all_desc = " ".join(
        str(v.get("Vltn_Description") or v.get("description") or v.get("message") or "").lower()
        for v in violations
    )

    ops = []
    detail = []
    actions_taken = []
    doors_changed = False

    # 1. Fix undersized exits/entrances
    for d in doors:
        dtype = str(d.get("type", "")).lower()
        w = float(d.get("width", 0.91))
        if dtype == "exit" and w < 0.91:
            d["width"] = 0.91
            doors_changed = True
            detail.append(f"Widened exit on {d.get('wall')} wall: {w:g} m → 0.91 m")
            actions_taken.append("widened undersized exit")
        elif dtype == "entrance" and w < 0.91:
            d["width"] = 1.2
            doors_changed = True
            detail.append(f"Widened entrance on {d.get('wall')} wall: {w:g} m → 1.2 m")
            actions_taken.append("widened undersized entrance")

    # 2. Add a second egress/exit if fewer than 2 exits/entrances exist or exit-count violation present
    egress_doors = [d for d in doors if str(d.get("type", "")).lower() in ("entrance", "exit")]
    if len(egress_doors) < 2 or ("exit" in all_desc and ("minimum" in all_desc or "at least 2" in all_desc or "two" in all_desc or "second" in all_desc)):
        used_walls = {d.get("wall") for d in egress_doors}
        target_wall = next((w for w in ("top", "right", "left", "bottom") if w not in used_walls), "right")
        pos = _opening_wall_position(target_wall, 0.91, width, height, [d for d in doors if d.get("wall") == target_wall])
        doors.append({
            "id": f"exit-auto-{len(doors) + 1}",
            "wall": target_wall,
            "position": pos,
            "width": 0.91,
            "type": "exit",
            "hinge": "start",
            "swing": "outward",
        })
        doors_changed = True
        detail.append(f"Added 0.91 m emergency exit on {target_wall} wall at {pos:g} m")
        actions_taken.append("added an emergency exit")

    if doors_changed:
        ops.append({"kind": "set_room", "width": width, "height": height, "doors": doors, "windows": windows})

    # 3. Reposition placed assets cleanly against the (possibly updated) doors
    updated_inputs = {**inputs, "doors": doors, "windows": windows}
    if updated_inputs.get("placements"):
        rearr = _rearrange_existing_placements(updated_inputs, assets_by_name)
        if rearr["ops"]:
            ops.extend(rearr["ops"])
            detail.extend(rearr["detail"])
            actions_taken.append(f"repositioned {len(rearr['ops'])} placed asset{'s' if len(rearr['ops']) != 1 else ''}")

    # 4. Add missing safety equipment if flagged
    existing_names = {(p.get("name") or "").lower() for p in (updated_inputs.get("placements") or [])}
    aisle, clearance = _thresholds(updated_inputs["rules"])
    working = _work_copy(updated_inputs.get("placements") or [])
    for op in ops:
        if op["kind"] == "move_placement":
            for p in working:
                if p["id"] == op["placement_id"]:
                    p["x"], p["y"] = op["to"][0], op["to"][1]

    if "extinguisher" in all_desc and not any("extinguisher" in n for n in existing_names):
        ext_item = _item("Fire Extinguisher", assets_by_name or {})
        if ext_item:
            spot = _place_near((1.0, 1.0), ext_item, working, doors, width, height, aisle, clearance, **_geometry_options(updated_inputs))
            if spot:
                ops.append({"kind": "add_placement", "asset_id": ext_item["asset_id"], "to": list(spot),
                            "width": ext_item["w"], "height": ext_item["h"], "label": "Fire Extinguisher 1"})
                detail.append(f"Added Fire Extinguisher 1 at ({spot[0]:.2f} m, {spot[1]:.2f} m)")
                actions_taken.append("added a fire extinguisher")
                working.append({**ext_item, "id": -99, "x": spot[0], "y": spot[1], "label": "Fire Extinguisher 1"})

    if not ops:
        return _plan(message="I checked the active violations, but the remaining items require manual adjustment or on-site verification.")

    summary_str = ", ".join(dict.fromkeys(actions_taken))
    return _plan(
        ops=ops,
        message=f"I prepared compliance fixes: {summary_str}.",
        detail=detail,
    )


# ------------------------------------------------------------------ entry point


def _plan_generate(intent, inputs):
    """The planner asked for the room to be set up in general terms.

    The one place a vague request may change the layout, and only when there is
    a room to change: the solver runs the same standard MICE set `rearrange`
    runs, for the headcount the planner stated or the one the project already
    plans for. A populated room is never replaced on a sentence like "set the
    room up" — that is what the explicit "start over" is for.
    """
    placements = inputs["placements"]
    if placements:
        n = len(placements)
        return _plan(
            needs="confirm_replace",
            message=(f"This room already has {n} asset{'s' if n != 1 else ''} placed, and "
                     f"setting it up from scratch would replace them. Say “start over” if "
                     f"you want the solver to lay out a fresh compliant plan, or tell me "
                     f"what to add instead — for example “add 4 exhibition booths”."))

    guests = intent.get("guests")
    occupancy = int(inputs.get("occupancy") or 0)
    if not guests and not occupancy:
        return _plan(needs="plan_headcount",
                     message="How many guests are you setting the room up for? Tell me a number "
                             "— for example “120 guests” — and I will run the solver for a full "
                             "compliant layout.")

    if guests:
        opener = f"Setting the room up for the {guests} guests you mentioned."
    else:
        opener = f"Setting the room up for the {occupancy} guests planned for this project."

    plan = _plan(ops=[{"kind": "rearrange", "occupancy": guests or None}], message=opener)
    plan["opener"] = opener
    return plan


def plan_command(intent, inputs, assets_by_name, violations=None, selected_placement_id=None):
    """Command -> operations. Pure: reads inputs, writes nothing."""
    action = intent.get("action")
    if action == "add":
        return _plan_add(intent, inputs, assets_by_name)
    if action == "remove":
        return _plan_remove(intent, inputs, violations=violations, selected_placement_id=selected_placement_id)
    if action == "move":
        return _plan_move(intent, inputs, assets_by_name, violations=violations, selected_placement_id=selected_placement_id)
    if action == "rotate":
        return _plan_rotate(intent, inputs, violations=violations, selected_placement_id=selected_placement_id)
    if action == "resize":
        return _plan_resize(intent, inputs, violations=violations, selected_placement_id=selected_placement_id)
    if action == "rename":
        return _plan_rename(intent, inputs, violations=violations, selected_placement_id=selected_placement_id)
    if action == "configure":
        return _plan_configure(intent, inputs, violations=violations, selected_placement_id=selected_placement_id)
    if action == "duplicate":
        return _plan_duplicate(intent, inputs, assets_by_name, violations=violations, selected_placement_id=selected_placement_id)
    if action == "replace":
        return _plan_replace(intent, inputs, assets_by_name, violations=violations, selected_placement_id=selected_placement_id)
    if action == "clear":
        return _plan_clear(inputs)
    if action == "set_room":
        return _plan_set_room(intent, inputs)
    if action == "edit_room":
        return _plan_edit_room(intent, inputs, assets_by_name=assets_by_name)
    if action == "fix_violations":
        return _plan_fix_violations(inputs, assets_by_name, violations=violations)
    if action == "rearrange":
        return _plan_rearrange(intent, inputs, assets_by_name=assets_by_name)
    if action == "generate":
        return _plan_generate(intent, inputs)
    return _plan(message="")


# ------------------------------------------------------------------ questions


def facts(inputs, summary, simulation=None, violations=None):
    """Everything the assistant is allowed to state about this project.

    Assembled from the loaded geometry, the rule engine's own verdict and — when
    the project has one — the stored results of its latest simulation run, so an
    answer composed from this block cannot contain a number that neither the
    engine nor the simulation actually produced.

    `simulation` is None when no run exists. That is reported as "no run yet"
    rather than filled in: an evacuation time is exactly the kind of figure a
    planner would act on, and inventing one would be the worst thing this
    module could do.
    """
    width, height = inputs["width"], inputs["height"]
    placements = inputs["placements"]
    inventory = {}
    for p in placements:
        inventory[p.get("name", "Unknown")] = inventory.get(p.get("name", "Unknown"), 0) + 1
    seated = sum(seats_for_placement(p) for p in placements)
    exits = [d for d in inputs["doors"] if str(d.get("type", "")).lower() in ("entrance", "exit")]
    dynamic_placements = []
    for p in placements:
        if dynamic_spec_for_asset(name=p.get("name"), category=p.get("category"), artwork_key=p.get("artwork_key")) or isinstance(p.get("config"), dict):
            cfg = normalize_dynamic_config(
                p.get("config"), name=p.get("name"), category=p.get("category"), artwork_key=p.get("artwork_key")
            ) or {}
            dynamic_placements.append({
                "label": p.get("label") or p.get("name"),
                "name": p.get("name"),
                "chairs": cfg.get("chairs", 0),
                "head_chairs": bool(cfg.get("headChairs", False)),
            })

    return {
        "room": {"width_m": round(width, 2), "height_m": round(height, 2),
                 "area_sqm": round(width * height, 1)},
        "planned_guests": inputs.get("occupancy") or 0,
        "seats_placed": seated,
        "seats_short": max(0, int(inputs.get("occupancy") or 0) - seated),
        "dynamic_placements": dynamic_placements,
        "inventory": inventory,
        "exits": [{"wall": d.get("wall"), "width_m": d.get("width"), "type": d.get("type")}
                  for d in exits],
        "occupancy_class": summary.get("occupancy_class_label"),
        "load_factor_sqm_per_person": summary.get("load_factor"),
        "max_occupant_load": summary.get("max_occupant_load"),
        "compliance_score": summary.get("score"),
        "checks": [{"rule": c["rule_id"], "metric": c.get("metric"), "title": c["title"],
                    "status": c["status"], "detail": c["detail"]}
                   for c in summary.get("checks", [])],
        "active_violations": [
            {"severity": v.get("Vltn_Severity"), "description": v.get("Vltn_Description")}
            for v in (violations or [])[:10]
        ],
        "rules": {metric: {"value": float(r.Frcode_Value), "unit": r.Frcode_Unit,
                           "section": r.Frcode_Section, "description": r.Frcode_Description}
                  for metric, r in inputs["rules"].items()},
        # The latest run as stored, or None for "never been run".
        "simulation": simulation,
    }


# Question keyword -> the rule metric that answers it, mirroring the wording
# planners used in the compliance NLP screen (English and Cebuano/Tagalog).
QUESTION_RULES = (
    (r"aisle|corridor|lapad|walkway|gap", "Aisle_Width_Min"),
    (r"clearance|obstruct|blocked|harang", "Exit_Clearance_Min"),
    (r"extinguisher|fire ext", "Extinguisher_Spacing_Max"),
    (r"travel|distansya|egress distance", "Travel_Dist_Max"),
    (r"dead[\s-]?end", "DeadEnd_Corridor_Max"),
    (r"exit width|door width|lapad sa pultahan", "Exit_Width_Min"),
)


# Question keyword -> what the planner wants to know about the last run.
# Checked after QUESTION_RULES, so "what is the minimum aisle width?" is still a
# rule lookup, and before the capacity branch, so "how many people were at the
# bottleneck" is not answered with the occupant load.
SIM_QUESTIONS = (
    (r"\brset\b|evacuat|egress time|how long.*(?:get out|leave|clear)|clear the (?:room|venue)",
     "rset"),
    (r"\baset\b|tenab|untenab|survivab|margin", "aset"),
    (r"bottleneck|congest|pinch|choke|siksik", "bottleneck"),
    (r"max(?:imum)? crowd|peak crowd|crowd count|densest|most crowded", "crowd"),
    (r"crowd reach|reach(?:ed)?\s+(?:the\s+)?(?:zone|exit)|percent.*reach", "reach"),
    (r"time to zone|average time|avg time", "avg_time"),
    (r"simulat|last run|flow analytic|result|outcome", "overview"),
)

NO_RUN = ("No simulation has been run for this project yet, so I have no evacuation "
          "timings or congestion figures to report. Run one on the Simulation screen "
          "and I can answer from it.")


def _sim_source(sim):
    """Which run the numbers came from — they change the moment another is run."""
    phase = sim.get("event_phase") or "last"
    when = (sim.get("run_at") or "")[:10]
    return f" (from the {phase} run{f' on {when}' if when else ''})"


def _answer_simulation(topic, sim):
    """Deterministic answer about the latest run. Never fills a missing field.

    Every `Far_*` column is nullable, so a run that did not record a metric says
    so. Printing a missing evacuation time as 0 would be a safety claim.
    """
    if not sim:
        return NO_RUN
    src = _sim_source(sim)

    if topic in ("rset", "aset"):
        rset, aset, margin = sim["rset_s"], sim["aset_s"], sim["evac_margin_s"]
        if rset is None and aset is None:
            return f"That run did not record an evacuation time or a tenability limit{src}."
        if rset is None:
            return f"That run did not record an RSET; its ASET was {aset} s{src}."
        if aset is None:
            return f"The evacuation took {rset} s (RSET). That run recorded no ASET{src}."
        verdict = ("inside the tenable window" if margin > 0
                   else "OVER the tenable window — the crowd does not clear in time")
        return (f"RSET is {rset} s against an ASET of {aset} s — a margin of {margin} s, "
                f"{verdict}{src}.")

    if topic == "bottleneck":
        b = sim.get("bottleneck")
        if not b:
            return f"That run did not flag a bottleneck{src}."
        where = b.get("zone") or (f"cell {b['cell']}" if b.get("cell") else "an unnamed spot")
        count = f" with {b['count']} people at its peak" if b.get("count") is not None else ""
        return f"The worst congestion was at {where}{count}{src}."

    if topic == "crowd":
        n = sim.get("max_crowd_count")
        return (f"Peak congestion was {n} people in a single zone{src}." if n is not None
                else f"That run did not record a peak crowd count{src}.")

    if topic == "reach":
        pct = sim.get("crowd_reach_percent")
        return (f"{pct}% of participants reached their zone{src}." if pct is not None
                else f"That run did not record a crowd-reach figure{src}.")

    if topic == "avg_time":
        t = sim.get("avg_time_to_zone_s")
        return (f"Average time to zone was {t} s{src}." if t is not None
                else f"That run did not record an average time to zone{src}.")

    # overview
    bits = []
    if sim["rset_s"] is not None:
        bits.append(f"evacuated in {sim['rset_s']} s"
                    + (f" against an ASET of {sim['aset_s']} s" if sim["aset_s"] is not None else ""))
    if sim.get("crowd_reach_percent") is not None:
        bits.append(f"{sim['crowd_reach_percent']}% of participants reached their zone")
    if sim.get("max_crowd_count") is not None:
        bits.append(f"peak congestion was {sim['max_crowd_count']} people in one zone")
    if not bits:
        return f"That run completed but recorded none of the headline metrics{src}."
    listed = bits[0] if len(bits) == 1 else f"{', '.join(bits[:-1])} and {bits[-1]}"
    return f"The {sim.get('event_phase') or 'last'} run {listed}{src}."


def answer_question(question, data):
    """Deterministic answer from the facts block. No model, no invention."""
    q = (question or "").lower()
    room, checks = data["room"], data["checks"]

    for pattern, metric in QUESTION_RULES:
        if re.search(pattern, q):
            rule = data["rules"].get(metric)
            if not rule:
                return f"The {metric.replace('_', ' ').lower()} rule is not configured on this system yet."
            check = next((c for c in checks if c.get("metric") == metric), None)
            answer = (f"{rule['description']} Enforced threshold: {rule['value']} "
                      f"{rule['unit'] or ''} ({rule['section']}).").replace("  ", " ")
            if check:
                answer += f" This layout: {check['status'].upper()} — {check['detail']}"
            return answer

    # Ahead of the capacity branch: "how many people were at the bottleneck" is
    # a question about a run, not about the legal occupant load.
    for pattern, topic in SIM_QUESTIONS:
        if re.search(pattern, q):
            return _answer_simulation(topic, data.get("simulation"))

    if re.search(r"how many (?:people|guests|persons|tao)|capacity|occupan|pila ka tao", q):
        parts = [f"The rule engine rates this {room['area_sqm']} sqm room at "
                 f"{data['max_occupant_load']} people"]
        if data["load_factor_sqm_per_person"]:
            parts.append(f" at {data['load_factor_sqm_per_person']} sqm per person "
                         f"({data['occupancy_class']})")
        parts.append(f". You have planned for {data['planned_guests']} guests, and the assets "
                     f"placed so far seat {data['seats_placed']}.")
        return "".join(parts)

    if re.search(r"how many|what.*(?:placed|assets|inventory)|ilan|pila", q):
        if not data["inventory"]:
            return "Nothing is placed on this floor plan yet."
        listing = ", ".join(f"{n} × {name}" for name, n in sorted(data["inventory"].items()))
        return (f"Placed right now: {listing}. Those seat {data['seats_placed']} of your "
                f"{data['planned_guests']} guests.")

    if re.search(r"complian|score|violation|pass|fail|safe|legal|ra ?9514", q):
        failing = [c for c in checks if c["status"] == "fail"]
        head = f"This layout scores {data['compliance_score']}% in preliminary checks against evaluated RA 9514 provisions."
        if not failing:
            return head + " No statutory breaches were detected among the evaluated rules (note that on-site BFP inspection is required for physical certification)."
        return head + " Failing: " + "; ".join(f"{c['title']} — {c['detail']}" for c in failing)

    if re.search(r"exit|labasan|door", q):
        if not data["exits"]:
            return "This venue has no egress doors defined yet — add them in the Layout Editor."
        listing = ", ".join(f"{e['type']} {e['width_m']} m on the {e['wall']} wall"
                            for e in data["exits"])
        return f"This venue has {len(data['exits'])} egress openings: {listing}."

    if re.search(r"size|dimension|how big|area|sqm|square", q):
        return (f"The room is {room['width_m']} m × {room['height_m']} m "
                f"({room['area_sqm']} sqm) as the compliance engine measures it.")

    return ("I can answer questions about this room's size, its occupant load, what is placed, "
            "the RA 9514 thresholds (aisle, exit clearance, exit width, travel distance, "
            "extinguisher coverage), and why this layout scores what it does. I can also add, "
            "move or remove assets — try “add 4 tables near the stage”.")


def seating(inputs):
    """Seats the placed assets provide, against the headcount planned for.

    A room's legal occupant load and its seated capacity are different numbers
    — the review screen shows both, so this travels alongside the engine's
    verdict rather than being inferred from it.
    """
    placed = inputs["placements"]
    return {
        "seats_placed": sum(seats_for_placement(p) for p in placed),
        "planned_guests": int(inputs.get("occupancy") or 0),
        "assets_placed": len(placed),
    }


# What to offer when there is no room yet — the only thing the assistant can
# usefully do at that point is take the planner's description of it.
ROOM_SUGGESTIONS = (
    "It's a 20 by 15 m hall, entrance on the south wall",
    "18 × 12 metres, main entrance south, fire exit north",
    "The room is 25 by 16 m with two exits on the east wall",
)


def suggestions(inputs, summary, screen=None, has_run=False):
    """Starter prompts grounded in this project's actual state, and the screen.

    The screen never changes what the assistant can be asked to do — every
    command works from everywhere. It only changes what is worth offering
    first: on the Simulation screen the planner is looking at a run, not at a
    seating plan.

    A sim-flavoured prompt is only offered when a run exists. Opening with a
    question whose only honest answer is "no run yet" is a poor invitation.
    """
    if screen == "compliance":
        failing = [c for c in summary.get("checks", []) if c["status"] == "fail"]
        return ([f"Why is {failing[0]['title']} failing?"] if failing
                else ["Is this layout compliant?"]) + [
            "What is the minimum aisle width?",
            "How many people can this room legally hold?",
        ]

    if screen in ("simulation", "flow") and has_run:
        return (["How long did the last evacuation take?",
                 "Where was the bottleneck?",
                 "What share of the crowd reached their zone?"]
                if screen == "flow" else
                ["How long did the last evacuation take?",
                 "Is RSET within ASET?",
                 "Where was the bottleneck?"])

    if screen in ("simulation", "flow"):
        # No run to talk about, so fall back to what is true right now.
        return ["How many people can this room legally hold?",
                "How many exits does this room have?",
                "Is this layout compliant?"]

    placements = inputs["placements"]
    seated = sum(seats_for_placement(p) for p in placements)
    guests = int(inputs.get("occupancy") or 0)
    out = []
    failing = [c for c in summary.get("checks", []) if c["status"] == "fail"]
    if failing:
        out.append("Fix all compliance violations")
        out.append(f"Why is {failing[0]['title']} failing?")
    if guests and seated < guests:
        out.append(f"Seat the remaining {guests - seated} guests")
    if not placements:
        out.append("Set up seating for my event")
    elif not any("Stage" in p.get("name", "") for p in placements):
        out.append("Add a stage against the front wall")
    if not failing:
        out.append("How many people can this room legally hold?")
    if any("Buffet" in p.get("name", "") for p in placements):
        out.append("Move the buffet clear of the exits")
    return list(dict.fromkeys(out))[:4]
