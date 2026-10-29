"""Heuristic Constraint Solver — generative asset placement (Module 3).

KB `08-chapter1-definition-of-terms.md` defines this as "the backend
computational solver that evaluates spatial rules and constraints to automate
asset placement while maximizing space utilization." What shipped before was a
parametric template: fixed coordinates scaled to the room, no constraint
satisfaction, no collision checking, and no idea whether its output passed a
compliance check. This replaces it.

HOW IT WORKS
------------
Compliant-by-construction, then verified. Nothing is emitted that has not
already been tested against the same predicates the RA 9514 rule engine uses,
and the caller re-scores the finished layout with the real engine — the solver
never asserts its own success.

    1. Fixtures first (stage, buffet, registration). These are large and
       position-sensitive, so they claim space before the seating does.
    2. Seating on a lattice whose pitch is the asset footprint plus the legal
       aisle width, so every gap is a passable aisle by construction. Cells
       that fail door clearance or collide are skipped, not fudged.
    3. Extinguishers mounted only on safe wall space — never a doorway or its
       approach — ranked by walkable-distance coverage across the room, using
       every egress door as a baseline.
    4. Exit signage at each egress door.

Deterministic: no RNG anywhere, so the same room and headcount always produce
the same layout and a defence panel can re-run it.

TWO ENTRY POINTS
----------------
`solve_layout` generates a layout from a headcount — the Dashboard's "Generate
the layout" flow and the assistant's "rearrange" op. `arrange_placements`
re-lays whatever the planner has already put on the canvas, using the same
heuristics, and is what the Layout Editor's Auto-Arrange button runs: it never
invents assets, so an empty canvas has nothing for it to do.

WHAT IT CANNOT FIX
------------------
Only layout rules. An occupant load above what the floor area allows (fr4), a
doorway below the minimum width (fr1), or too few exits (d1) are properties of
the venue or the event — the solver reports them rather than pretending a
seating plan can resolve them.
"""

import math

from app.compliance.autoresolve import (
    RELOCATABLE,
    _clears_doors,
    _clears_neighbours,
    _coverage,
    _shapes_overlap,
    safe_wall_spot,
)
from app.compliance.router import (
    BLOCKING_CATEGORIES,
    _aisle_gap,
    _door_center,
)
from app.venue_types import point_in_polygon
from app.venue_geometry import room_polygon, structural_placements, placement_polygon
import json
from collections import OrderedDict
from functools import lru_cache

# Lattice step for candidate positions. Matches the auto-resolve planner so the
# two agree on what "a legal position" means.
STEP = 0.25
WALL_MARGIN = 0.1

# Placements are stored rounded to the centimetre, so positions are snapped
# before they are tested — validating an unrounded coordinate and storing a
# rounded one let a lattice pitch of exactly the aisle minimum round *down*
# into a violation the solver had just proved legal.
PRECISION = 2

# Seating pitch carries a little slack above the legal aisle so a compliant
# layout does not sit exactly on the threshold, where a later nudge by the
# planner immediately trips the rule.
AISLE_SLACK = 0.05

# Grid-origin offsets tried per axis when packing seating. 4x4 = 16 candidate
# grids, which is enough to recover the seats a badly-aligned single grid loses
# to the fixtures without turning placement into a search problem.
GRID_OFFSETS = 4

# Seats per table, used to turn a headcount into a table count. A 6-seater is
# the library's default banquet round; the KB's MICE scope is conferences and
# trade exhibitions, which seat in rounds rather than rows.
SEATS_PER_TABLE = 6
MAX_TABLES = 60
MAX_EXTINGUISHERS = 8

# Asset library lookup by name. Resolved at call time and anything missing is
# skipped rather than faked — an admin can delete a library asset.
WANTED = {
    "stage": "Stage Platform (Small)",
    "stage_large": "Stage Platform (Large)",
    "registration": "Registration Desk",
    "buffet": "Buffet Station",
    "table": "Round Table (6-seater)",
    "extinguisher": "Fire Extinguisher Station",
    "exit_sign": "Emergency Exit Sign",
}


def _snap(v):
    return round(v, PRECISION)


def _column_placements(columns, partitions=None):
    """Structural columns shaped like placements, for overlap/access checks."""
    return structural_placements({"columns": columns, "partitions": partitions})


@lru_cache(maxsize=64)
def _room_floor(w, h, boundary_json):
    boundary=json.loads(boundary_json)
    if boundary.get('placement') is not None:
        from shapely.geometry import shape
        return shape(boundary['placement']).buffer(-WALL_MARGIN)
    return room_polygon(w, h, boundary).buffer(-WALL_MARGIN)


_COMPILED_FLOORS=OrderedDict()
def _placement_floor(w,h,boundary):
    # The compiler signs the immutable derived geometry with its revision.
    # Avoid serializing a large architectural drawing for every lattice cell.
    key=(w,h,boundary.get('revision')) if boundary.get('revision') else None
    if key in _COMPILED_FLOORS:return _COMPILED_FLOORS[key]
    relevant={k:boundary[k] for k in ('kind','points','placement','walkable') if k in boundary}
    floor=_room_floor(w,h,json.dumps(relevant,sort_keys=True))
    if key:
        _COMPILED_FLOORS[key]=floor
        if len(_COMPILED_FLOORS)>64:_COMPILED_FLOORS.popitem(last=False)
    return floor


def _fits(x, y, item, placed, doors, w, h, aisle_min, clearance_min,
          fixed=(), boundary=None):
    """Legal position test: inside the walls, clear of doors, legal aisles,
    clear of fixed structure (columns) and inside an irregular boundary.

    Tests the stored (snapped) coordinates, never the raw ones.
    """
    x, y = _snap(x), _snap(y)
    if x < WALL_MARGIN or y < WALL_MARGIN:
        return False
    if x + item["w"] > w - WALL_MARGIN or y + item["h"] > h - WALL_MARGIN:
        return False
    if not _clears_doors(x, y, item, doors, w, h, clearance_min):
        return False
    blockers = [p for p in placed if p["category"] in RELOCATABLE]
    if not _clears_neighbours(x, y, item, blockers, aisle_min):
        return False
    rot = item.get("rotation") or 0
    footprint = (placement_polygon({**item, "x": x, "y": y})
                 if fixed or rot or (boundary or {}).get("kind") == "polygon" else None)
    for shape in fixed:
        if hasattr(shape, "geom_type"):
            if footprint.intersection(shape).area > 1e-9 or footprint.distance(shape) < aisle_min - 1e-7:
                return False
            continue
        fx, fy, fw, fh = shape
        if _shapes_overlap(x, y, item["w"], item["h"], rot, fx, fy, fw, fh, 0.0):
            return False
        gap = _aisle_gap(x, y, item["w"], item["h"], rot, fx, fy, fw, fh, 0.0)
        if gap is not None and gap < aisle_min:
            return False
    if rot or (boundary or {}).get("kind") == "polygon":
        if not _placement_floor(w,h,boundary or {}).covers(footprint):
            return False
    return True


def _place_near(preferred, item, placed, doors, w, h, aisle_min, clearance_min,
                accept=None, fixed=(), boundary=None):
    """Nearest legal position to a preferred spot, or None.

    Candidates are generated on the lattice and sorted by distance from the
    preference, so a fixture lands where the layout wants it when that is legal
    and as close as possible when it is not.

    `accept(x, y)` optionally rules a candidate out on grounds other than
    legality. The Layout Assistant uses it to keep "move the stage to the right
    wall" on the right wall: without a bound, "as close as possible" can mean
    the far side of the room, and an answer that far from what was asked for is
    better reported than delivered.
    """
    px, py = preferred
    cands = []
    nx = int((w - item["w"] - 2 * WALL_MARGIN) / STEP) + 1
    ny = int((h - item["h"] - 2 * WALL_MARGIN) / STEP) + 1
    for j in range(max(ny, 0)):
        cy = WALL_MARGIN + j * STEP
        for i in range(max(nx, 0)):
            cx = WALL_MARGIN + i * STEP
            cands.append(((cx - px) ** 2 + (cy - py) ** 2, cx, cy))
    cands.sort()
    for _, cx, cy in cands:
        if accept is not None and not accept(cx, cy):
            continue
        if _fits(cx, cy, item, placed, doors, w, h, aisle_min, clearance_min,
                 fixed=fixed, boundary=boundary):
            return (cx, cy)
    return None


def grid_cells(ox, oy, item, pitch_x, pitch_y, placed, doors, w, h,
               aisle_min, clearance_min, accept=None, x1=None, y1=None,
               fixed=(), boundary=None):
    """Legal cells of a fixed-pitch grid whose first cell is (ox, oy).

    Lifted out of `solve_layout` so the Layout Assistant can lay a batch on the
    same grid the solver seats tables on, instead of asking for the nearest
    legal cell over and over and getting a solid block. Every cell is validated
    with the same `_fits`, so a grid can never emit a position the rule engine
    would reject.

    `accept(x, y)` optionally narrows the grid to a zone. It is checked before
    `_fits` because it is the cheaper of the two — the same ordering
    `_place_near` uses.

    `x1`/`y1` stop the walk short of the far wall. Without them the lattice runs
    to the room edge regardless of how wide the intended block was, so a batch
    sized for a tidy 2 x 2 gets handed a 3 x 2 lattice and lands ragged. Default
    to the room, which is what the solver wants.

    The walk accumulates `x += pitch_x` rather than computing `ox + i * pitch_x`
    on purpose: repeated addition and multiplication do not agree in the last
    bit, and with `_snap` rounding to 2 dp that disagreement can move a cell by
    a centimetre and flip what `_fits` says about it at the threshold. See the
    note on PRECISION above.
    """
    limit_x = (w - WALL_MARGIN) if x1 is None else min(x1, w - WALL_MARGIN)
    limit_y = (h - WALL_MARGIN) if y1 is None else min(y1, h - WALL_MARGIN)
    out = []
    y = oy
    while y + item["h"] <= limit_y:
        x = ox
        while x + item["w"] <= limit_x:
            if accept is None or accept(x, y):
                if _fits(x, y, item, placed, doors, w, h, aisle_min, clearance_min,
                         fixed=fixed, boundary=boundary):
                    out.append((_snap(x), _snap(y)))
            x += pitch_x
        y += pitch_y
    return out


def best_grid(item, pitch_x, pitch_y, placed, doors, w, h, aisle_min,
              clearance_min, needed, x0=WALL_MARGIN, y0=WALL_MARGIN,
              accept=None, offsets=GRID_OFFSETS, fixed=(), boundary=None):
    """Cells of whichever grid origin yields the most of them.

    Sweeps the origin across one pitch on each axis. A single fixed origin
    loses cells to whatever fixture happens to straddle it; trying a few
    recovers them without turning placement into a search problem. Stops early
    once `needed` cells are in hand, so the common case is cheap.
    """
    best = []
    for i in range(offsets):
        for j in range(offsets):
            cand = grid_cells(x0 + i * pitch_x / offsets, y0 + j * pitch_y / offsets,
                              item, pitch_x, pitch_y, placed, doors, w, h,
                              aisle_min, clearance_min, accept, fixed=fixed,
                              boundary=boundary)
            if len(cand) > len(best):
                best = cand
            if len(best) >= needed:
                break
        if len(best) >= needed:
            break
    return best


def _wall_without_doors(doors, w, h, exclude=()):
    """The wall carrying the least door width — where a stage belongs.

    Putting the stage on a wall with an exit forces every later placement to
    work around both, and the exit clearance zone usually makes it impossible.

    `exclude` keeps a wall that is already spoken for out of the running — the
    assistant uses it so exhibition booths do not get sent to the wall the
    stage is on. Empty by default, so every existing caller is unaffected.
    """
    load = {"top": 0.0, "bottom": 0.0, "left": 0.0, "right": 0.0}
    for d in doors:
        load[d.get("wall", "bottom")] = load.get(d.get("wall", "bottom"), 0.0) + float(
            d.get("width") or 0.0)
    keys = [k for k in load if k not in exclude] or list(load)
    return min(keys, key=lambda k: load[k])


def _against_wall(wall, item, w, h, along=0.5):
    """Preferred coordinates for an item set against a given wall."""
    if wall in ("top", "bottom"):
        x = (w - item["w"]) * along
        y = WALL_MARGIN if wall == "top" else h - item["h"] - WALL_MARGIN
    else:
        y = (h - item["h"]) * along
        x = WALL_MARGIN if wall == "left" else w - item["w"] - WALL_MARGIN
    return (x, y)


def _thresholds(rules):
    """(aisle_min, clearance_min, ext_strict, ext_permissive) from the live rule
    set, with the RIRR defaults where a rule is missing.

    Extinguisher figures come from RA 9514 RIRR 2019 §10.2.6.9.G.2 Tables 7-8:
    the strict limit covers the high-hazard Class A and every Class B row; the
    permissive ceiling is the 15 m outer bound for higher-rated units. VenFlo
    does not record the hazard class or extinguisher rating, so only the
    ceiling is a hard fail — the compliance check reports the rest as a
    limitation.
    """
    aisle_rule = rules.get("Aisle_Width_Min")
    clear_rule = rules.get("Exit_Clearance_Min")
    strict_rule = rules.get("Extinguisher_Travel_Strict_Max")
    perm_rule = rules.get("Extinguisher_Spacing_Max")
    aisle_min = float(aisle_rule.Frcode_Value) if aisle_rule else 1.12
    clearance_min = float(clear_rule.Frcode_Value) if clear_rule else 1.5
    ext_strict = float(strict_rule.Frcode_Value) if strict_rule else 10.0
    ext_permissive = float(perm_rule.Frcode_Value) if perm_rule else 15.0
    return aisle_min, clearance_min, ext_strict, ext_permissive


def _place_extinguishers(placed, ext, doors, w, h, strict, permissive, add,
                         labels=None, obstacles=(), boundary=None):
    """Wall-mount extinguishers at the safest, best-covering positions.

    Candidates are ranked by walkable-distance coverage across the whole room,
    seeded from every egress door — never just the main entrance. No unit is
    ever mounted inside a door opening, in a door's approach, on another asset,
    or out of walking reach; a location that cannot satisfy those is rejected,
    not fudged. With `labels=None` (generation) the sweep stops once the strict
    RIRR limit is met; with labels (Auto Arrange) exactly those units are
    placed and any that cannot go safely is returned for reporting.

    Returns (unplaced_labels, limitations).
    """
    pending = list(labels) if labels is not None else None
    limit = MAX_EXTINGUISHERS if pending is None else len(pending)
    units = []
    unverified = set()
    scene = lambda: placed + list(obstacles)  # noqa: E731 - fixed columns join the scene
    for n in range(limit):
        pick, missing = safe_wall_spot(ext, units, doors, w, h, scene(),
                                       boundary=boundary)
        unverified.update(missing)
        if pick is None:
            break
        px, py = pick[0], pick[1]
        label = f"Fire Ext. {n + 1}" if pending is None else pending[n]
        add(ext, px, py, label)
        units.append((px + ext["w"] / 2, py + ext["h"] / 2))
        if pending is None:
            worst, _wi, unreachable, _ui, _field = _coverage(units, scene(), w, h, boundary=boundary)
            if worst <= strict and not unreachable:
                break

    unplaced = list(pending[len(units):]) if pending is not None else []
    limitations = []
    if unverified:
        limitations.append(
            "Door-swing clearance was not verified for door(s) without hinge/swing data: "
            + ", ".join(str(i) for i in sorted(unverified, key=str)) + ".")
    return unplaced, limitations


def _exit_sign_spot(sign, door, w, h, shift=0.0):
    """Sign position on the wall of an egress door, `shift` metres along it."""
    cx, cy = _door_center(door, w, h)
    if door.get("segment") and not door.get("wall"):
        x0,y0,x1,y1=door["segment"]
        length=math.hypot(x1-x0,y1-y0)
        nx,ny=door["normal"]
        inset=(abs(nx)*sign["w"]+abs(ny)*sign["h"])/2
        return (cx+nx*inset+(x1-x0)/length*shift-sign["w"]/2,
                cy+ny*inset+(y1-y0)/length*shift-sign["h"]/2)
    wall = door.get("wall", "bottom")
    if wall == "bottom":
        sx, sy = cx - sign["w"] / 2 + shift, h - sign["h"]
    elif wall == "top":
        sx, sy = cx - sign["w"] / 2 + shift, 0.0
    elif wall == "left":
        sx, sy = 0.0, cy - sign["h"] / 2 + shift
    else:
        sx, sy = w - sign["w"], cy - sign["h"] / 2 + shift
    return (min(max(sx, 0.0), w - sign["w"]), min(max(sy, 0.0), h - sign["h"]))


def _place_exit_signs(sign, egress, w, h, add, labels):
    """One sign per egress door, in door order. Signs beyond the door count
    wrap round and sit beside the earlier one on the same wall."""
    if not egress:
        return
    for i, label in enumerate(labels):
        door = egress[i % len(egress)]
        shift = (i // len(egress)) * (sign["w"] + WALL_MARGIN)
        x, y = _exit_sign_spot(sign, door, w, h, shift)
        add(sign, x, y, label)


def _egress(doors):
    return [d for d in doors if str(d.get("type", "")).lower() in ("entrance", "exit")]


def _walls_for_fixtures(doors, w, h):
    """(stage_wall, buffet_wall, registration_wall) — the wall assignment the
    generator uses, shared so the arranger puts the same fixtures in the same
    places."""
    entrance = next((d for d in doors if d.get("type") == "entrance"),
                    doors[0] if doors else None)
    stage_wall = _wall_without_doors(doors, w, h)
    buffet_wall = "right" if stage_wall in ("top", "bottom") else "top"
    reg_wall = entrance.get("wall") if entrance else "bottom"
    return stage_wall, buffet_wall, reg_wall, entrance



def solve_layout(w, h, doors, occupancy, assets_by_name, rules,
                 columns=None, boundary=None, partitions=None):
    """Generate a compliant starting layout.

    `assets_by_name` maps library asset name -> (asset_id, width, length,
    category). Structural `columns` are fixed obstacles and an irregular
    `boundary` confines placements to the drawn outline. Returns (placements,
    notes) where each placement is a dict ready to become an AssetPlacement
    row, and notes records what the solver could not seat and why.
    """
    aisle_min, clearance_min, ext_strict, ext_permissive = _thresholds(rules)
    obstacles = _column_placements(columns, partitions)
    fixed = [placement_polygon(p) for p in obstacles]

    def lib(key):
        entry = assets_by_name.get(WANTED[key])
        if not entry:
            return None
        aid, aw, ah, cat = entry
        return {"asset_id": aid, "w": float(aw), "h": float(ah), "category": cat,
                "asset_name": WANTED[key]}

    placed = []
    notes = {"skipped": [], "seated": 0, "requested_seats": occupancy}

    def add(item, x, y, label):
        # `name` is the library asset name, not the instance label: the fr6
        # extinguisher check matches on it, and "Fire Ext. 1" does not contain
        # "extinguisher".
        placed.append({**item, "x": _snap(x), "y": _snap(y), "label": label,
                       "id": f"s{len(placed)}",
                       "name": item.get("asset_name", label)})

    egress = _egress(doors)
    stage_wall, buffet_wall, reg_wall, entrance = _walls_for_fixtures(doors, w, h)

    # ---------------------------------------------------------------- fixtures
    # A large stage only if the room can spare the floor; the seating matters
    # more than the platform in a room that is already tight.
    stage_key = "stage_large" if (w * h >= 350 and occupancy >= 200) else "stage"
    for key, wall, along, label in (
        (stage_key, stage_wall, 0.5, "Main Stage"),
        ("buffet", buffet_wall, 0.25, "Buffet"),
        ("registration", reg_wall, 0.15, "Registration"),
    ):
        item = lib(key)
        if item is None:
            notes["skipped"].append(WANTED[key])
            continue
        spot = _place_near(_against_wall(wall, item, w, h, along), item, placed,
                           doors, w, h, aisle_min, clearance_min,
                           fixed=fixed, boundary=boundary)
        if spot is None:
            notes["skipped"].append(f"{label} (no legal position)")
            continue
        add(item, spot[0], spot[1], label)

    # ----------------------------------------------------------------- seating
    # Lattice pitch = footprint + legal aisle, so any two neighbours are a
    # compliant aisle apart by construction rather than by later repair.
    table = lib("table")
    if table is None:
        notes["skipped"].append(WANTED["table"])
    else:
        needed = min(MAX_TABLES, max(1, math.ceil(occupancy / SEATS_PER_TABLE)))
        pitch_x = table["w"] + aisle_min + AISLE_SLACK
        pitch_y = table["h"] + aisle_min + AISLE_SLACK

        # Space utilisation: a single centred grid wastes seats, because the
        # fixtures and the door clearance zones knock out whichever cells they
        # happen to overlap. Sweeping the grid origin across one pitch and
        # keeping the offset that seats the most tables is the heuristic search
        # the KB's "maximizing space utilization" asks for — and it is cheap,
        # since tables are a fixed pitch apart and so never conflict with each
        # other, only with fixtures and doorways.
        best = best_grid(table, pitch_x, pitch_y, placed, doors, w, h,
                         aisle_min, clearance_min, needed,
                         fixed=fixed, boundary=boundary)

        # Fill from the top-left so the seating reads as an ordered plan rather
        # than a scatter, and stop once the headcount is met.
        seated = 0
        for x, y in sorted(best, key=lambda c: (c[1], c[0]))[:needed]:
            seated += 1
            add(table, x, y, f"Table {seated}")
        notes["seated"] = seated * SEATS_PER_TABLE
        notes["tables"] = seated
        notes["grid_capacity"] = len(best)
        if seated < needed:
            notes["seating_shortfall"] = {
                "tables_placed": seated, "tables_needed": needed,
                "seats_short": (needed - seated) * SEATS_PER_TABLE,
            }

    # ----------------------------------------------------------- extinguishers
    ext = lib("extinguisher")
    if ext is None:
        notes["skipped"].append(WANTED["extinguisher"])
    else:
        before = len(placed)
        _unplaced, limitations = _place_extinguishers(
            placed, ext, doors, w, h, ext_strict, ext_permissive, add,
            obstacles=obstacles, boundary=boundary)
        if limitations:
            notes["limitations"] = limitations
        if len(placed) == before:
            notes["skipped"].append("Fire Extinguisher Station (no safe wall position)")
        else:
            units = [(p["x"] + p["w"] / 2, p["y"] + p["h"] / 2) for p in placed
                     if p.get("name") == WANTED["extinguisher"]]
            worst, _wi, unreachable, _ui, _field = _coverage(
                units, placed + obstacles, w, h, boundary=boundary)
            if worst > ext_permissive or unreachable:
                notes.setdefault("limitations", []).append(
                    f"Extinguisher coverage could not reach the RIRR outer ceiling of "
                    f"{ext_permissive:g} m with the safe wall space available "
                    f"(worst walk {worst:.1f} m).")

    # ------------------------------------------------------------- exit signage
    sign = lib("exit_sign")
    if sign is None:
        notes["skipped"].append(WANTED["exit_sign"])
    else:
        _place_exit_signs(sign, egress, w, h, add,
                          [f"Exit Sign {chr(64 + i)}" for i in range(1, len(egress) + 1)])

    return placed, notes


# Fixtures the generator has a wall for. Matched on the library asset name so
# "Main Stage" and "Stage Platform (Large)" both count as a stage; anything
# else in Structures (exhibition booths, mostly) is laid on a grid like seating,
# which is what a trade-show floor is.
_WALL_FIXTURES = (
    ("stage", "stage", 0.5),
    ("registration", "registration", 0.15),
    ("buffet", "buffet", 0.25),
)


def _fixture_kind(name):
    lowered = (name or "").lower()
    for needle, kind, along in _WALL_FIXTURES:
        if needle in lowered:
            return kind, along
    return None, None


def arrange_placements(w, h, doors, placements, rules, columns=None, boundary=None, partitions=None):
    """Re-lay the assets already on the canvas — the Layout Editor's Auto-Arrange.

    Takes the placements exactly as `compliance.router._load_engine_inputs`
    hands them out (id, x, y, w, h, label, category, name) and returns
    (arranged, notes): the same placements with new coordinates, plus what the
    arranger could not fit. Nothing is added and nothing is dropped — this
    arranges what the planner chose, it does not decide for them. An empty
    canvas therefore returns an empty list; the caller refuses that up front.

    Same order and same predicates as `solve_layout`, so a canvas holding the
    generator's own asset mix lands in the generator's own layout:

        1. Wall fixtures (stage, registration, buffet) against the walls the
           generator would pick, nearest legal cell to the preferred spot.
        2. Everything else that forms an aisle — booths and seating — grouped by
           footprint, biggest first, each group on a lattice whose pitch is
           footprint + legal aisle. Whatever a group cannot seat legally stays
           where the planner left it and is reported in `notes["unplaced"]`,
           so the rule engine flags it rather than the arranger hiding it.
        3. Extinguishers wall-mounted by the coverage sweep, every unit kept.
        4. Exit signs at the egress doors; other signage stays put.
    """
    aisle_min, clearance_min, ext_strict, ext_permissive = _thresholds(rules)
    fixed = [placement_polygon(p) for p in _column_placements(columns, partitions)]
    egress = _egress(doors)
    stage_wall, buffet_wall, reg_wall, entrance = _walls_for_fixtures(doors, w, h)
    wall_for = {"stage": stage_wall, "registration": reg_wall, "buffet": buffet_wall}

    placed = []
    notes = {"count": len(placements), "moved": 0, "unplaced": [], "kept": []}
    by_id = {}

    def add(item, x, y, label=None):
        x, y = _snap(x), _snap(y)
        moved = (x, y) != (_snap(item["x"]), _snap(item["y"]))
        entry = {**item, "x": x, "y": y, "label": label or item["label"], "moved": moved}
        placed.append(entry)
        by_id[item["id"]] = entry
        if moved:
            notes["moved"] += 1

    def keep(item, why):
        # Left where it was, clamped inside the walls; the engine will say
        # whether that is legal.
        x = min(max(item["x"], 0.0), max(w - item["w"], 0.0))
        y = min(max(item["y"], 0.0), max(h - item["h"], 0.0))
        add(item, x, y)
        (notes["unplaced"] if why == "unplaced" else notes["kept"]).append(item["label"])

    # Stable order so the same canvas always arranges the same way: the ids
    # are the planner's placement order. Numeric ids sort numerically — as
    # strings, placement 10 would come before placement 2.
    def _id_key(p):
        pid = p.get("id")
        return (0, pid, "") if isinstance(pid, (int, float)) else (1, 0, str(pid))
    ordered = sorted(placements, key=_id_key)

    fixtures, floor, extinguishers, signs, others = [], [], [], [], []
    for p in ordered:
        cat = p.get("category")
        name = (p.get("name") or "").lower()
        if cat == "Signage & Safety":
            if "extinguisher" in name:
                extinguishers.append(p)
            elif "exit" in name:
                signs.append(p)
            else:
                others.append(p)
        elif cat in BLOCKING_CATEGORIES:
            kind, _ = _fixture_kind(p.get("name"))
            (fixtures if kind else floor).append(p)
        else:
            others.append(p)

    # ---------------------------------------------------------------- fixtures
    # Biggest first: a stage claims its wall before a registration desk does.
    fixtures.sort(key=lambda p: (-(p["w"] * p["h"]), _id_key(p)))
    for p in fixtures:
        kind, along = _fixture_kind(p["name"])
        preferred = _against_wall(wall_for[kind], p, w, h, along)
        spot = _place_near(preferred, p, placed, doors, w, h, aisle_min, clearance_min,
                           fixed=fixed, boundary=boundary)
        if spot is None:
            keep(p, "unplaced")
        else:
            add(p, *spot)

    # ------------------------------------------------------------------- floor
    # Group by footprint so each kind gets one lattice; larger footprints go
    # first because they are the harder ones to fit around.
    groups = {}
    for p in floor:
        groups.setdefault((p["name"], p["w"], p["h"]), []).append(p)
    for key in sorted(groups, key=lambda k: (-(k[1] * k[2]), k[0])):
        members = groups[key]
        item = {"w": key[1], "h": key[2], "category": members[0]["category"]}
        pitch_x = item["w"] + aisle_min + AISLE_SLACK
        pitch_y = item["h"] + aisle_min + AISLE_SLACK
        cells = best_grid(item, pitch_x, pitch_y, placed, doors, w, h,
                          aisle_min, clearance_min, len(members),
                          fixed=fixed, boundary=boundary)
        cells = sorted(cells, key=lambda c: (c[1], c[0]))[:len(members)]
        for p, cell in zip(members, cells):
            add(p, *cell)
        for p in members[len(cells):]:
            keep(p, "unplaced")

    # ----------------------------------------------------------- extinguishers
    if extinguishers:
        ext = {"w": extinguishers[0]["w"], "h": extinguishers[0]["h"],
               "category": extinguishers[0]["category"]}
        queue = list(extinguishers)

        def add_unit(_item, x, y, _label):
            add(queue.pop(0), x, y)

        _unplaced, limitations = _place_extinguishers(
            placed, ext, doors, w, h, ext_strict, ext_permissive, add_unit,
            labels=[p["label"] for p in extinguishers],
            obstacles=_column_placements(columns, partitions), boundary=boundary)
        # A unit with no safe wall position stays where the planner left it and
        # is reported; the arranger never puts an extinguisher in a doorway.
        for p in queue:
            keep(p, "unplaced")
        if limitations:
            notes["limitations"] = limitations

    # ------------------------------------------------------------- exit signage
    if signs:
        if egress:
            sign = {"w": signs[0]["w"], "h": signs[0]["h"]}
            queue = list(signs)

            def add_sign(_item, x, y, _label):
                add(queue.pop(0), x, y)

            _place_exit_signs(sign, egress, w, h, add_sign, [p["label"] for p in signs])
        else:
            for p in signs:
                keep(p, "kept")

    for p in others:
        keep(p, "kept")

    # Input order, so the caller can zip the result against what it sent.
    return [by_id[p["id"]] for p in placements], notes
