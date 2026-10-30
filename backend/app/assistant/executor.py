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

from app.assistant.intent import (DEFAULT_DOOR_WIDTH, MAX_PER_TURN, ROOM_MAX_M,
                                  ROOM_MIN_M, SEATING, SEATS)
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
             "label": p.get("label") or p.get("name", "")}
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
        matches = [p for p in placements if p.get("name") == target]
        if not matches:
            return None, f"nothing-called:{target}", None
        anchor = matches[0]
        centre = (anchor["x"] + anchor["w"] / 2, anchor["y"] + anchor["h"] / 2)
        return ((centre[0] - item["w"] / 2, centre[1] - item["h"] / 2),
                f"beside the {anchor.get('label') or target}",
                _within(centre, ANCHOR_RADIUS, item))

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
    if name not in SEATING:
        return 1
    per = SEATS[name]
    if intent.get("guests"):
        return max(1, math.ceil(intent["guests"] / per))
    seated = sum(SEATS.get(p.get("name", ""), 0) for p in placements)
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
        ops.append({"kind": "add_placement", "asset_id": item["asset_id"],
                    "to": [x, y], "width": item["w"], "height": item["h"], "label": label})
        placements.append({"id": f"new{placed}", "x": x, "y": y, "w": item["w"],
                           "h": item["h"], "category": item["category"],
                           "name": name, "label": label})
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
    if name in SEATING:
        message += f" That is {placed * SEATS[name]} more seats."
    return _plan(ops=ops, message=message, detail=detail)


def _plan_remove(intent, inputs):
    name = _clean_asset_name(intent.get("asset"))
    if not name:
        return _plan(needs="asset",
                     message="Which asset would you like to remove? Name an item on the floor plan, "
                             "or say “clear the room” to remove everything.")
    # name already cleaned above
    placements = _work_copy(inputs["placements"])
    matches = [p for p in placements if p.get("name") == name]
    if not matches:
        return _plan(message=f"There is no {name} in this layout to remove.")

    point = _resolve_point(intent["location"], inputs, placements)
    ordered = _distance_sort(matches, point)
    count = min(intent["count"] or len(ordered), len(ordered))
    chosen = ordered[:count]

    ops = [{"kind": "remove_placement", "placement_id": p["id"]} for p in chosen]
    where = " nearest that spot" if (point is not None and count < len(matches)) else ""
    seats = len(chosen) * SEATS.get(name, 0)
    message = f"I removed {count} × {name}{where}."
    if seats:
        message += f" That is {seats} fewer seats."
    return _plan(ops=ops, message=message, detail=[p["label"] for p in chosen])


def _plan_move(intent, inputs, assets_by_name):
    name = _clean_asset_name(intent.get("asset"))
    if not name:
        return _plan(needs="asset",
                     message="Which asset would you like to move, and where should it go?")
    # name already cleaned above
    item = _item(name, assets_by_name)
    placements = _work_copy(inputs["placements"])
    matches = [p for p in placements if p.get("name") == name]
    if not matches:
        return _plan(message=f"There is no {name} in this layout to move.")
    if item is None:
        item = {"w": matches[0]["w"], "h": matches[0]["h"],
                "category": matches[0]["category"], "name": name}

    preferred, phrase, accept = _target(intent["location"], item, inputs, placements)
    if preferred is None:
        if phrase == "point-without-click":
            return _plan(needs="focus",
                         message="Click the destination on the floor plan and I will move it there.")
        return _plan(message="I could not work out where you want it moved to. Name a wall "
                             "(“the left wall”), a side of the room, or click the plan.")

    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    subjects = matches[:intent["count"] or MAX_PER_TURN]

    ops, detail, stuck = [], [], []
    working = [dict(p) for p in placements]
    for subject in subjects:
        others = [p for p in working if p["id"] != subject["id"]]
        subject_item = {**item, "w": subject["w"], "h": subject["h"]}
        # The bound is rebuilt per subject: an acceptor closes over the item's
        # own size, and the assets being moved need not be the same size.
        _, _, subject_accept = _target(intent["location"], subject_item, inputs, placements)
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


def _plan_clear(inputs):
    placements = inputs["placements"]
    if not placements:
        return _plan(message="The floor plan is already empty.")
    ops = [{"kind": "remove_placement", "placement_id": p["id"]} for p in placements]
    return _plan(ops=ops,
                 message=f"I cleared all {len(ops)} placed assets. Ask me to rearrange "
                         f"the room if you want a new layout proposal.")


def _plan_rearrange(intent, inputs):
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


# ------------------------------------------------------------------ entry point


def plan_command(intent, inputs, assets_by_name):
    """Command -> operations. Pure: reads inputs, writes nothing."""
    action = intent.get("action")
    if action == "add":
        return _plan_add(intent, inputs, assets_by_name)
    if action == "remove":
        return _plan_remove(intent, inputs)
    if action == "move":
        return _plan_move(intent, inputs, assets_by_name)
    if action == "clear":
        return _plan_clear(inputs)
    if action == "set_room":
        return _plan_set_room(intent, inputs)
    if action == "rearrange":
        return _plan_rearrange(intent, inputs)
    return _plan(message="")


# ------------------------------------------------------------------ questions


def facts(inputs, summary, simulation=None):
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
    seated = sum(SEATS.get(p.get("name", ""), 0) for p in placements)
    exits = [d for d in inputs["doors"] if str(d.get("type", "")).lower() in ("entrance", "exit")]

    return {
        "room": {"width_m": round(width, 2), "height_m": round(height, 2),
                 "area_sqm": round(width * height, 1)},
        "planned_guests": inputs.get("occupancy") or 0,
        "seats_placed": seated,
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
        "seats_placed": sum(SEATS.get(p.get("name", ""), 0) for p in placed),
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
    seated = sum(SEATS.get(p.get("name", ""), 0) for p in placements)
    guests = int(inputs.get("occupancy") or 0)
    out = []
    if guests and seated < guests:
        out.append(f"Seat the remaining {guests - seated} guests")
    if not any("Booth" in p.get("name", "") for p in placements):
        out.append("Add 4 exhibition booths along the left wall")
    if any(c["status"] == "fail" for c in summary.get("checks", [])):
        out.append("Why is this layout failing?")
    else:
        out.append("How many people can this room legally hold?")
    out.append("Move the buffet to the back")
    return out[:4]
