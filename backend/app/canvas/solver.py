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
    3. Extinguishers placed against walls at the worst-covered point, repeated
       until the walkable distance field says the floor is covered.
    4. Exit signage at each egress door.

Deterministic: no RNG anywhere, so the same room and headcount always produce
the same layout and a defence panel can re-run it.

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
    _mount_on_wall,
    _overlaps,
)
from app.compliance.router import (
    BLOCKING_CATEGORIES,
    _cell_center,
    _distance_field,
    _door_center,
    _worst_reachable,
)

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


def _fits(x, y, item, placed, doors, w, h, aisle_min, clearance_min):
    """Legal position test: inside the walls, clear of doors, legal aisles.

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
    return _clears_neighbours(x, y, item, blockers, aisle_min)


def _place_near(preferred, item, placed, doors, w, h, aisle_min, clearance_min,
                accept=None):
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
        if _fits(cx, cy, item, placed, doors, w, h, aisle_min, clearance_min):
            return (cx, cy)
    return None


def grid_cells(ox, oy, item, pitch_x, pitch_y, placed, doors, w, h,
               aisle_min, clearance_min, accept=None, x1=None, y1=None):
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
                if _fits(x, y, item, placed, doors, w, h, aisle_min, clearance_min):
                    out.append((_snap(x), _snap(y)))
            x += pitch_x
        y += pitch_y
    return out


def best_grid(item, pitch_x, pitch_y, placed, doors, w, h, aisle_min,
              clearance_min, needed, x0=WALL_MARGIN, y0=WALL_MARGIN,
              accept=None, offsets=GRID_OFFSETS):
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
                              aisle_min, clearance_min, accept)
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


def solve_layout(w, h, doors, occupancy, assets_by_name, rules):
    """Generate a compliant starting layout.

    `assets_by_name` maps library asset name -> (asset_id, width, length,
    category). Returns (placements, notes) where each placement is a dict ready
    to become an AssetPlacement row, and notes records what the solver could
    not seat and why.
    """
    aisle_rule = rules.get("Aisle_Width_Min")
    clear_rule = rules.get("Exit_Clearance_Min")
    ext_rule = rules.get("Extinguisher_Spacing_Max")
    aisle_min = float(aisle_rule.Frcode_Value) if aisle_rule else 1.12
    clearance_min = float(clear_rule.Frcode_Value) if clear_rule else 1.5
    ext_max = float(ext_rule.Frcode_Value) if ext_rule else 23.0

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

    egress = [d for d in doors if str(d.get("type", "")).lower() in ("entrance", "exit")]
    entrance = next((d for d in doors if d.get("type") == "entrance"),
                    doors[0] if doors else None)
    stage_wall = _wall_without_doors(doors, w, h)

    # ---------------------------------------------------------------- fixtures
    # A large stage only if the room can spare the floor; the seating matters
    # more than the platform in a room that is already tight.
    stage_key = "stage_large" if (w * h >= 350 and occupancy >= 200) else "stage"
    for key, wall, along, label in (
        (stage_key, stage_wall, 0.5, "Main Stage"),
        ("buffet", "right" if stage_wall in ("top", "bottom") else "top", 0.25, "Buffet"),
        ("registration", entrance.get("wall") if entrance else "bottom", 0.15, "Registration"),
    ):
        item = lib(key)
        if item is None:
            notes["skipped"].append(WANTED[key])
            continue
        spot = _place_near(_against_wall(wall, item, w, h, along), item, placed,
                           doors, w, h, aisle_min, clearance_min)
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
                         aisle_min, clearance_min, needed)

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
        blocking = [(p["x"], p["y"], p["w"], p["h"]) for p in placed
                    if p["category"] in BLOCKING_CATEGORIES]
        units = []
        for n in range(MAX_EXTINGUISHERS):
            if not units:
                # Seed the first unit by the main entrance — where an
                # extinguisher belongs, and a fixed starting point for the
                # coverage sweep. With no sources at all the distance field is
                # entirely unreachable, so there is no "worst covered" cell to
                # aim at and the loop would place nothing whatsoever.
                seed = _door_center(entrance, w, h) if entrance else (w / 2, h / 2)
                px, py = _mount_on_wall(seed[0], seed[1], ext["w"], ext["h"], w, h, blocking)
                add(ext, px, py, "Fire Ext. 1")
                units.append((px + ext["w"] / 2, py + ext["h"] / 2))
                continue
            sources = [(ux, uy, ux, uy) for ux, uy in units]
            dist, blk, gx, gy, cs = _distance_field(w, h, sources, blocking)
            worst, worst_idx, unreachable, unreachable_idx = _worst_reachable(dist, blk)
            if worst <= ext_max and not unreachable:
                break
            target = unreachable_idx if unreachable else worst_idx
            if target is None:
                break
            tx, ty = _cell_center(target, gx, cs)
            px, py = _mount_on_wall(tx, ty, ext["w"], ext["h"], w, h, blocking)
            add(ext, px, py, f"Fire Ext. {n + 1}")
            units.append((px + ext["w"] / 2, py + ext["h"] / 2))

    # ------------------------------------------------------------- exit signage
    sign = lib("exit_sign")
    if sign is None:
        notes["skipped"].append(WANTED["exit_sign"])
    else:
        for i, d in enumerate(egress, 1):
            cx, cy = _door_center(d, w, h)
            wall = d.get("wall", "bottom")
            if wall == "bottom":
                sx, sy = cx - sign["w"] / 2, h - sign["h"]
            elif wall == "top":
                sx, sy = cx - sign["w"] / 2, 0.0
            elif wall == "left":
                sx, sy = 0.0, cy - sign["h"] / 2
            else:
                sx, sy = w - sign["w"], cy - sign["h"] / 2
            add(sign, min(max(sx, 0.0), w - sign["w"]),
                min(max(sy, 0.0), h - sign["h"]), f"Exit Sign {chr(64 + i)}")

    return placed, notes
