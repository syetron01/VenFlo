"""
Deterministic Social-Force-Model crowd simulation engine (Module 5 — Flow Analytics).

VenFlo v1 is a rule-based engine with optional seeded walking-speed variation.
The same inputs, configuration and seed reproduce the same outputs; no ML is used.

The engine is pure — it takes plain dicts and returns plain dicts, with no DB
or async I/O — so it can be smoke-tested in a REPL and replayed at will.

Model (simplified Helbing & Molnár 1995 social force model, unit-mass agents):

    F_des = (V0 * ê − v) / TAU                      motive force toward the current waypoint
    F_obs = Σ A_W · exp(−d / B_W) · n̂               wall/placement repulsion (d < R_W)
    F_ped = Σ A_P · exp(−d_ij / B_P) · n̂_ij         pedestrian repulsion (d_ij < R_P)
    v ← v + (F_des + F_obs + F_ped) · DT;  |v| clamped to V_MAX;  x ← x + v · DT

Occupants are seated by default. Assets that declare seats in
Asset_BehaviorRules (KB Table 10) generate deterministic seat points around
their footprint, occupants start the phase sitting in them, and a seated
occupant is static: it is drawn in the playback and counted in the occupant
load, but it does not move, takes no part in the physics, and accumulates no
density. Only WALKING occupants feed the heatmap, the bottleneck and the
peak-crowd metrics — which is what makes those figures mean anything in a room
where most of the crowd is sitting at a table.

Scenarios (Sim_EventPhase; legacy phase names are read-time aliases — see
LEGACY_PHASE_ALIASES). Sim_ZoneDistribution is ALWAYS a destination/
participation split of the occupants — never an origin split:
    Arrival & Settling      — attendees stream in through the entrance door,
                              queue at a placed registration desk, and take a
                              seat once served; when a line is full the overflow
                              waits in a dispersed holding area around the desk
                              and retries as slots free (distribution unused)
    Circulation & Activity  — occupants start seated; {food, booth, stage,
                              comfort, exit, seated} is what each one does.
                              Food queues at the nearest buffet and returns to
                              its own seat; booth tours its nearest booth,
                              holds dwell_s at each before moving on, and
                              returns to its own seat after the last; stage
                              gathers at the nearest stage; comfort walks to
                              the comfort room; exit leaves through the nearest
                              door; seated sits the transition out
    Disperse                — the exit share walks out through the nearest door
                              as a casual end-of-event leaving; `stay` sits it
                              out. No RSET: nothing was evacuated under threat
    Evacuation              — the exit share evacuates past the nearest door;
                              `stay` sits it out and is reported as
                              seated_static_count (the "did not evacuate"
                              safety finding). Travel time = last exit time
    (unknown)               — treated as Evacuation (safe default)

Full RSET and ASET are not modelled. The public wrapper qualifies completion
and keeps evacuation travel time separate from fire-safety measurements.
"""

import json
import math
import re
import time

from app.simulation.quality import SimulationGeometryError, qualify_result
from app.simulation.geometry import build_walkable_geometry
from app.simulation.event_config import DEFAULT_SEED, WalkingSpeeds, release_tick, run_horizon_s
from app.simulation.progress import report
from app.simulation.arrival import (DOOR_KEEP_CLEAR, STANDING_RADIUS, arrival_counts, arrival_space,
                                    door_point, entry_positions, standing_destinations, validate_arrival_capacity)
from app.venue_geometry import opening_center, opening_inside, simulation_placements

# ---------------------------------------------------------------------------
# Constants (documented here for the capstone defense write-up)
# ---------------------------------------------------------------------------
DT = 0.1                  # s per simulation tick
MAX_STEPS = 3000          # Legacy five-minute baseline; configured timing extends the horizon.
                          # Agents still inside at the cap are reported as not evacuated.
RECORD_STRIDE = 2         # record a playback frame every 0.2 s of sim time
RECORD_BUDGET = 400_000   # max numbers across recorded frames before the stride doubles
CELL = 1.0                # heatmap cell size (m)
V0 = 1.3                  # desired walking speed (m/s); SFM literature ≈ 1.34
TAU = 0.5                 # relaxation time (s)
V_MAX_FACTOR = 1.6        # speed clamp multiplier
A_W, B_W, R_W = 8.0, 0.25, 0.45   # obstacle repulsion strength / falloff / range
A_P, B_P, R_P = 4.0, 0.35, 1.20   # pedestrian repulsion strength / falloff / range
ZONE_RADIUS = 3.0          # base waypoint-arrival radius (m)
ZONE_CROWD_RADIUS = 6.0    # the crowd footprint around a zone anchor: caps the arrival
                           # radius, gates crowd-join (so tight spawn clusters can't
                           # "arrive" far from the zone), and is the counting radius for
                           # Far_MaxCrowdCount and per-minute zone snapshots. Arrivals
                           # happen at 3-6 m, so a 3 m metric radius would read zero.
ARRIVAL_GROWTH = 0.015     # m per tick the arrival radius grows while an agent waits
                           # (3 m → 6 m after 20 s) — crowds jam at a repulsion
                           # equilibrium just outside the zone edge, so a fixed radius
                           # stalls the last arrivals forever.
FORCED_AFTER = 150.0       # sim seconds before a jammed agent is force-completed (done)
WALL_MARGIN = 0.15        # clamp margin inside the walls (m)

# Queue model — calibrated from the Event Attendees Survey (n = 46,
# KB appendix 32: "dwell times at entrances/food areas ... directly inform the
# parameters of VenFlo's Social Force Model"):
#   Q7/Q9 (dominant 5-15 min dwell buckets)  → per-person service times
#   Q15 (67.4% avoid long queues)            → balk after BALK_AFTER seconds
SERVICE_REGISTRATION = 10.0   # s per person at the registration desk (Q7)
SERVICE_FOOD = 12.0           # s per person at the buffet (Q9)
QUEUE_SLOTS = 15              # visible line length; overflow balks (Q15)
QUEUE_DOOR_CLEAR = 1.2        # m a queue line keeps from a doorway. A line
                              # across an entrance blocks the very people it is
                              # meant to serve; choose the next-clear axis.
QUEUE_SPACING = 0.8           # m between queue positions — must exceed the SFM
                              # repulsion equilibrium (~0.8 m) or the line jams
HOLD_MIN_RADIUS = 1.5         # dispersed holding band around the queue anchor:
HOLD_MAX_RADIUS = 4.0         # near enough to retry a free slot, far enough
                              # from the line that the overflow does not press in
HOLD_MIN_SPACING = 0.5        # m between holding spots (the seating-model floor)
HOLD_RING_STEP = 0.5          # m between ring scans while packing the band
HOLD_WALL_CLEARANCE = 0.30    # m a holding spot keeps from the actual room
                              # boundary. The project canvas can be larger than
                              # the simulated room (an offset room in a bigger
                              # venue), and the solver rejects a stage on a wall.
BALK_AFTER = 90.0             # s approaching without joining → skip the line (Q15)
BALK_QUEUED_AFTER = 240.0     # s waiting *in* the line before leaving it (Q15)
BALK_SPREAD = 0.4         # ± fraction by which an individual’s patience varies.
                          # Circulation spawns everyone at t=0, so a single
                          # global threshold expired on the same tick for every
                          # agent still waiting: the whole overflow abandoned the
                          # buffet in one synchronized stampede, which no real
                          # event produces. Derived per agent from the index, so
                          # patience stays reproducible independently of speed sampling.
MAX_AGENTS = 600          # hard cap derived from Proj_Occupancy
MIN_PEDESTRIAN_DIST = 0.50  # m centre-to-centre body minimum (2 × 0.25 m radius)
PEDESTRIAN_SPACING_CAP = 0.12  # m max visual/physical correction per tick
SQ2 = 1.4142135624        # deterministic jitter constants (√2, √3, √5 are
SQ3 = 1.7320508076        # linearly independent, so (x, y) pairs do not collapse
SQ5 = 2.2360679775        # onto a line and patience does not track position)

# Generic event scenarios (asset-driven rework). The four names are stored
# verbatim; the legacy conference phase names are read-time aliases, so old
# runs and old clients keep resolving to the scenario that replaced them.
SCENARIOS = ("Arrival & Settling", "Evacuation")
LEGACY_PHASE_ALIASES = {
    "Registration": "Arrival & Settling",
    "Event Close": "Evacuation",
}
DEFAULT_SCENARIO = "Evacuation"


def resolve_scenario(name, strict=False):
    """Canonical scenario for a stored/legacy phase name.

    strict=True returns None for anything unknown (the router turns that into a
    400); strict=False keeps the historical safe default, Event Close ->
    Evacuation, for direct engine calls.
    """
    if not isinstance(name, str) or not name.strip():
        return None if strict else DEFAULT_SCENARIO
    text = name.strip()
    if text in SCENARIOS:
        return text
    if text in LEGACY_PHASE_ALIASES:
        return LEGACY_PHASE_ALIASES[text]
    return None if strict else DEFAULT_SCENARIO


# Placement label keywords → activity zone, matched case-insensitively against
# the asset name. Used only for legacy rows with no recognized explicit role.
# An admin-authored barrier must remain a barrier regardless of its name.
ROLE_KEYWORDS = {
    "registration": ("registration", "reception", "check-in"),
    "food": ("buffet", "food", "catering", "canteen"),
    "stage": ("stage", "platform"),
    "booth": ("booth", "exhibit"),
}
ROLE_FOR_ZONE = {
    "registration": "queue",
    "food": "queue",
    "stage": "attract",
    "booth": "dwell",
}

# Zones an explicit role may claim. A declared role paired with anything else
# cannot anchor anything, so `placement_behavior` discards it and lets the
# asset name re-classify — Task 1 left the role/zone pairing unvalidated.
ROLE_ZONES = {
    "queue": ("registration", "food"),
    "dwell": ("booth",),
    "attract": ("stage",),
}

# Activity zones in payload order: the historical anchor insertion order
# (bottleneck tie-breaks depend on it) with booth appended by the rework.
ACTIVITY_ZONES = ("food", "comfort", "registration", "stage", "booth")

# Survey-calibrated per-person service clocks (see the Queue model note above)
# keyed by zone, with clamps that keep an authored rule physically plausible.
ROLE_SERVICE_DEFAULTS = {"registration": 10.0, "food": 12.0}
DWELL_DEFAULT = 120.0
SERVICE_CLAMP = (1.0, 120.0)
DWELL_CLAMP = (10.0, 1800.0)
BOOTH_ZONE_FALLBACK = (0.5, 0.5)   # booth anchor fallback as a fraction of w/h

# Bottleneck / max-crowd tracking zone per scenario. Circulation & Activity
# derives its primary from the largest participant bucket instead (see
# `_primary_zone`).
PRIMARY_ZONE = {"Arrival & Settling": "registration", "Evacuation": "exit"}

# Sim_ZoneDistribution keys per scenario. The distribution is always a
# destination/participation split of the occupants; it never decides where
# anybody starts (origins come from the seating plan).
SCENARIO_BUCKETS = {
    "Arrival & Settling": ("queue",),
    "Evacuation": ("exit", "stay"),
}

# ---------------------------------------------------------------------------
# Seating model (Asset_BehaviorRules — KB Table 10, TEXT column holding JSON)
# ---------------------------------------------------------------------------
SEAT_RADIUS = 0.55        # default seat offset outward from the asset footprint (m)
SEAT_MIN_SPACING = 0.5     # m between two seats. Rings that would overlap (an
                           # over-wide seat_radius, or tables placed shoulder to
                           # shoulder) drop the colliding seats instead of
                           # emitting a seating plan nobody can physically sit
                           # in: the capacity honestly falls and the occupants
                           # who lose a chair surface as `unseated_count`.
SEAT_ARRIVAL_RADIUS = 0.8  # m from an occupant's own seat before it sits down. A
                           # seat is one specific chair, not a zone, so it does
                           # not get the growing zone-arrival radius or the
                           # crowd-join shortcut; jams are handled by the same
                           # FORCED_AFTER rule as every other waypoint.
MAX_SEATS_PER_ASSET = 40  # sanity cap on a single Asset_BehaviorRules value
_SEATER_RE = re.compile(r"(\d+)\s*-?\s*seater", re.I)

# ---------------------------------------------------------------------------
# Geometry helpers (duplicated from app/compliance/router.py — keep in sync)
# ---------------------------------------------------------------------------


def _door_center(door, w, h):
    if door.get("segment"):
        return opening_center(door, w, h)
    return {
        "bottom": (door["position"], h),
        "top": (door["position"], 0.0),
        "left": (0.0, door["position"]),
        "right": (w, door["position"]),
    }.get(door.get("wall"), (w / 2, h / 2))


def _door_inside_point(door, w, h):
    """Point just inside the room from a door (used as a spawn anchor)."""
    if door.get("normal"):
        return opening_inside(door, w, h)
    cx, cy = _door_center(door, w, h)
    shift = {
        "bottom": (0.0, -0.6),
        "top": (0.0, 0.6),
        "left": (0.6, 0.0),
        "right": (-0.6, 0.0),
    }.get(door.get("wall"), (0.0, -0.6))
    return (cx + shift[0], cy + shift[1])


def _closest_point_on_segment(px, py, x1, y1, x2, y2):
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 and dy == 0:
        return x1, y1
    t = ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return x1 + t * dx, y1 + t * dy


def _shape5(r):
    """Normalize an obstacle to (x, y, w, h, rotation)."""
    return tuple(r) if len(r) == 5 else (*r, 0.0)


def _obb_frame(x, y, w, h, rot):
    """Centre, rotated half-extents and cos/sin for a placement footprint."""
    cx, cy = x + w / 2.0, y + h / 2.0
    rad = math.radians(rot or 0.0)
    c, s = math.cos(rad), math.sin(rad)
    ew = abs(c) * w / 2.0 + abs(s) * h / 2.0
    eh = abs(s) * w / 2.0 + abs(c) * h / 2.0
    return cx, cy, ew, eh, c, s


def _obb_corners(x, y, w, h, rot=0):
    """World corners of a rotated footprint (about the box centre)."""
    cx, cy, _, _, c, s = _obb_frame(x, y, w, h, rot)
    hw, hh = w / 2.0, h / 2.0
    return [(cx + dx * c - dy * s, cy + dx * s + dy * c)
            for dx, dy in ((-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh))]


def _closest_point_on_rect(px, py, rx, ry, rw, rh, rot=0):
    """Closest point on a (rotated) rectangle to a point."""
    cx, cy, _, _, c, s = _obb_frame(rx, ry, rw, rh, rot)
    dx, dy = px - cx, py - cy
    lx, ly = dx * c + dy * s, -dx * s + dy * c      # into the box's frame
    lx = min(max(lx, -rw / 2.0), rw / 2.0)
    ly = min(max(ly, -rh / 2.0), rh / 2.0)
    return (cx + lx * c - ly * s, cy + lx * s + ly * c)


def _wall_segments(width, height, doors):
    """Wall segments with door openings removed (agents pass through openings)."""
    openings = {"bottom": [], "top": [], "left": [], "right": []}
    for d in doors:
        half = d.get("width", 1.0) / 2
        openings[d.get("wall", "bottom")].append((d["position"] - half, d["position"] + half))
    segs = []
    for wall, a0, a1, fixed in (
        ("bottom", 0.0, width, height),
        ("top", 0.0, width, 0.0),
        ("left", 0.0, height, 0.0),
        ("right", 0.0, height, width),
    ):
        cur = a0
        for s, e in sorted(openings[wall]):
            if s > cur:
                segs.append((cur, fixed, s, fixed) if wall in ("bottom", "top") else (fixed, cur, fixed, s))
            cur = max(cur, e)
        if cur < a1:
            segs.append((cur, fixed, a1, fixed) if wall in ("bottom", "top") else (fixed, cur, fixed, a1))
    return segs


def _largest_remainder(dist, n, order=("food", "comfort", "exit")):
    """Deterministic percentage allocation (largest-remainder method, no RNG)."""
    total = sum(dist.get(k, 0.0) for k in order)
    if total <= 0:
        # No usable split: everyone takes the phase's headline bucket.
        return {k: (n if i == 0 else 0) for i, k in enumerate(order)}
    raw = {k: n * dist.get(k, 0.0) / total for k in order}
    counts = {k: int(math.floor(raw[k])) for k in order}
    leftover = n - sum(counts.values())
    ranked = sorted(order, key=lambda k: (-(raw[k] - counts[k]), order.index(k)))
    for k in ranked[:leftover]:
        counts[k] += 1
    return counts


def normalize_distribution(raw):
    """Sim_ZoneDistribution -> {key: non-negative percentage}, keys kept verbatim.

    Deliberately generic: the key set is scenario-specific (see
    SCENARIO_BUCKETS), so
    the engine must not flatten every payload onto food/comfort/exit the way it
    did while the same three sliders silently meant something different in each
    phase.
    """
    out = {}
    for key, value in (raw or {}).items():
        if not isinstance(key, str):
            continue
        try:
            out[key] = max(0.0, float(value or 0.0))
        except (TypeError, ValueError):
            continue
    return out


def phase_buckets(scenario, dist, n):
    """Deterministic per-scenario bucket counts from Sim_ZoneDistribution.

        Arrival & Settling      ignored - everyone queues at the desk
        Circulation & Activity  where each occupant goes; unused keys stay 0
        Disperse / Evacuation   {exit, stay} share that leaves vs stays put

    Legacy runs stored the pre-fix {food, comfort, exit} keys for every phase.
    In the exit scenarios those keys encoded *origins*, not a destination
    split, so they route through this order with 100% participation - the
    honest reproduction of what those runs actually simulated. The legacy
    `seated` key is the synonym of `stay`: an old Event Close payload stored
    the share that stayed put, not a destination.
    """
    order = SCENARIO_BUCKETS[scenario]
    if order == ("queue",):
        return {"queue": n}
    if "seated" in dist and "seated" not in order:
        seated = dist["seated"]
        dist = {k: v for k, v in dist.items() if k != "seated"}
        dist.setdefault("stay", seated)
    return _largest_remainder(dist, n, order)


def _primary_zone(scenario, counts):
    """Zone the bottleneck and peak-crowd metrics watch for a scenario.

    Circulation & Activity has no single destination, so the largest
    participant bucket leads, checked in the fixed order booth, stage, food,
    comfort — ties go to the earlier key. With no activity bucket active
    (everyone seated) the exits are the fallback watch zone."""
    if scenario != "Circulation & Activity":
        return PRIMARY_ZONE.get(scenario, "exit")
    best = None
    for zone in ("booth", "stage", "food", "comfort"):
        count = counts.get(zone, 0)
        if count > 0 and (best is None or count > counts.get(best, 0)):
            best = zone
    return best or "exit"


def parse_behavior_rules(raw, asset_name=""):
    """Normalize Asset_BehaviorRules (KB Table 10) into the engine's role model.

    Recognized shapes:
        {"seats": 10, "seat_radius": 0.55}                  seating
        {"type": "queue", "zone": "food", "service_s": 12}  service point
        {"type": "dwell", "zone": "booth", "dwell_s": 120}  browsing booth
        {"type": "attract", "zone": "stage"}                gathering point
        {"type": "barrier"}                                 obstacle only

    An explicit role type wins, including barrier. An unrecognized type or an
    asset with no rules falls back to asset-name keywords for legacy rows.
    Declared seats or an "N-seater" name with no type make the asset seating,
    exactly as this
    module behaved before it grew a role concept. A role rule with no zone is
    classified by its name too (the design requires a zone for queue/dwell/
    attract).

    The legacy {"type": "booth"} is the pre-022 spelling of a browsing booth
    and normalizes to dwell/booth. service_s (queue) and dwell_s (dwell) are
    clamped so an authored rule always yields a plausible crowd behavior.
    """
    data = {}
    if isinstance(raw, dict):
        data = raw
    elif isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
        except ValueError:
            parsed = None
        if isinstance(parsed, dict):
            data = parsed

    kind = str(data.get("type") or "").strip().lower()
    zone = data.get("zone")
    zone = zone.strip().lower() if isinstance(zone, str) and zone.strip() else None
    if kind == "booth":
        kind = "dwell"
        zone = zone or "booth"

    try:
        seats = int(data.get("seats") or 0)
    except (TypeError, ValueError):
        seats = 0
    if seats <= 0 and not kind:
        match = _SEATER_RE.search(asset_name or "")
        if match:
            seats = int(match.group(1))

    role = kind if kind in ("queue", "dwell", "attract") else None
    if kind == "barrier":
        type_, zone, seats = "barrier", None, 0
    elif role is not None:
        # An explicit role is the asset's identity, so declared seats are not
        # consumed: a queue desk is not seating, whatever else the row says.
        type_ = role
        seats = 0
    elif seats > 0 or kind == "seating":
        type_ = "seating"
        seats = max(0, min(seats, MAX_SEATS_PER_ASSET))
    else:
        # Legacy rows with no recognized role can still use their asset name.
        type_, zone = "barrier", None
        label = (asset_name or "").lower()
        for candidate, keywords in ROLE_KEYWORDS.items():
            if any(kw in label for kw in keywords):
                type_, zone = ROLE_FOR_ZONE[candidate], candidate
                break
    if type_ in ("seating", "barrier"):
        zone = None
    elif zone is None:
        # A role with no declared zone is still classified by its name.
        label = (asset_name or "").lower()
        for candidate, keywords in ROLE_KEYWORDS.items():
            if any(kw in label for kw in keywords):
                zone = candidate
                break

    try:
        radius = float(data.get("seat_radius") or SEAT_RADIUS)
    except (TypeError, ValueError):
        radius = SEAT_RADIUS
    radius = min(max(radius, 0.2), 2.0)

    if type_ == "queue":
        raw_service = data.get("service_s")
        try:
            service = (float(raw_service) if raw_service is not None
                       else ROLE_SERVICE_DEFAULTS.get(zone, SERVICE_REGISTRATION))
        except (TypeError, ValueError):
            service = ROLE_SERVICE_DEFAULTS.get(zone, SERVICE_REGISTRATION)
        service = min(max(service, SERVICE_CLAMP[0]), SERVICE_CLAMP[1])
    else:
        service = None

    if type_ == "dwell":
        raw_dwell = data.get("dwell_s")
        try:
            dwell = (float(raw_dwell) if raw_dwell is not None else DWELL_DEFAULT)
        except (TypeError, ValueError):
            dwell = DWELL_DEFAULT
        dwell = min(max(dwell, DWELL_CLAMP[0]), DWELL_CLAMP[1])
    else:
        dwell = None

    return {"seats": seats, "seat_radius": round(radius, 3),
            "type": type_, "zone": zone, "service_s": service, "dwell_s": dwell}


def placement_behavior(p):
    """Normalized behavior for a placement dict, from either caller shape.

    Router-fed placements carry the explicit role fields (`role`, `role_zone`,
    `service_s`, `dwell_s`); direct engine callers carry only the legacy
    `behavior`/`name`/`seats` triple and are re-derived through
    `parse_behavior_rules`. A role that names no usable zone - missing, or a
    zone the role cannot claim - is discarded and the asset re-classifies by
    name, so a placement can never carry a role no anchor could serve; a name
    that matches no keyword is a barrier.
    """
    name = str(p.get("name") or p.get("label") or "")
    type_ = p.get("behavior")
    zone = p.get("role_zone")
    zone = zone.strip().lower() if isinstance(zone, str) and zone.strip() else None
    if "role" in p:
        role = p.get("role")
        role = role.strip().lower() if isinstance(role, str) and role.strip() else None
        if role in ROLE_ZONES:
            # Router-fed: the explicit role wins over any stale behavior field.
            type_ = role
    behavior = parse_behavior_rules(
        {"type": type_, "zone": zone, "seats": p.get("seats"),
         "seat_radius": p.get("seat_radius"), "service_s": p.get("service_s"),
         "dwell_s": p.get("dwell_s")}, name)
    if behavior["type"] in ROLE_ZONES and behavior["zone"] not in ROLE_ZONES[behavior["type"]]:
        # The declared role could not anchor where it was pointed: treat it as
        # absent and let the name classify the asset.
        behavior = parse_behavior_rules(
            {"seats": p.get("seats"), "seat_radius": p.get("seat_radius")}, name)
    return behavior


def _seat_ring(rx, ry, rw, rh, count, radius, rotation=0):
    """`count` seat points evenly spaced on a ring `radius` outside a rect.

    Zero RNG: the ring's starting offset is a fraction of the perimeter derived
    from the rect origin through the same SQ2/SQ3 fractional sequence the spawn
    jitter uses, so identical tables at different coordinates do not seat their
    occupants in lockstep and any given layout always yields the same seats.
    A rotated table turns its ring with it, about the same centre the canvas
    draws the rotation around.
    """
    if count <= 0:
        return []
    x0, y0 = rx - radius, ry - radius
    ew, eh = rw + 2 * radius, rh + 2 * radius
    perim = 2 * (ew + eh)
    ring_offset = (rx * SQ2 + ry * SQ3) % 1.0
    points = []
    for k in range(count):
        t = ((k + ring_offset) / count) * perim
        if t < ew:
            points.append((x0 + t, y0))
        elif t < ew + eh:
            points.append((x0 + ew, y0 + (t - ew)))
        elif t < 2 * ew + eh:
            points.append((x0 + ew - (t - ew - eh), y0 + eh))
        else:
            points.append((x0, y0 + eh - (t - 2 * ew - eh)))
    if rotation:
        cx, cy, _, _, c, s = _obb_frame(rx, ry, rw, rh, rotation)
        points = [(cx + (px - cx) * c - (py - cy) * s,
                   cy + (px - cx) * s + (py - cy) * c) for px, py in points]
    return points


def build_seats(placements, w, h, rects):
    """Every seat point in the venue, in placement order (deterministic).

    A placement contributes seats only when its parent asset declares them in
    Asset_BehaviorRules - see `parse_behavior_rules`. Seats landing inside a
    neighbouring placement are projected out to the nearest walkable point, so
    nobody is ever seated inside the furniture.
    """
    seats = []
    for p in placements:
        try:
            count = int(p.get("seats") or 0)
        except (TypeError, ValueError):
            count = 0
        if count <= 0:
            continue
        try:
            radius = float(p.get("seat_radius") or SEAT_RADIUS)
        except (TypeError, ValueError):
            radius = SEAT_RADIUS
        ring = _seat_ring(float(p["x"]), float(p["y"]), float(p["w"]), float(p["h"]),
                          count, radius, float(p.get("rotation") or 0))
        for pt in ring:
            _append_seat(seats, _project_out_of_rect(pt, rects, w, h))
    return seats


def _append_seat(seats, pt):
    """Keep a seat only if nobody could already be sitting in it."""
    limit = SEAT_MIN_SPACING ** 2
    if any((pt[0] - sx) ** 2 + (pt[1] - sy) ** 2 < limit for sx, sy in seats):
        return
    seats.append(pt)


def seat_order(count):
    """Deterministic seat permutation so consecutive occupant indices - which is
    what the bucket split slices on - spread across the whole seating plan
    instead of filling the first table with the entire food bucket. A co-prime
    stride is a permutation, so every seat is still used exactly once."""
    if count <= 0:
        return []
    step = 7
    while math.gcd(step, count) != 1:
        step += 2
    return [(i * step) % count for i in range(count)]


def booth_sequence(start_index, count):
    """Deterministic booth visiting order, starting at the nearest booth.

    Consecutive occupants stride through the hall co-prime to the booth count,
    so a tour spreads across the exhibition instead of every visitor crowding
    the first booths in the same order. A co-prime stride is a permutation, so
    every booth is still visited exactly once."""
    if count <= 0:
        return []
    if count == 1:
        return [0]
    step = 7
    while math.gcd(step, count) != 1:
        step += 2
    return [(start_index + i * step) % count for i in range(count)]


def resolve_zone_anchors(width, height, doors, placements, spawn_points, boundary=None):
    """Zone anchor resolution: placed assets → planner override → geometric fallback.

    Assets anchor by role, not by label: each placement's normalized behavior
    (see `placement_behavior`) maps a queue at registration/food, a dwell at
    booth and an attract at stage to one anchor at the placement centre. Every
    matching placement contributes, in placement order, so several buffets
    yield several food anchors; `comfort` is a facility, never an asset. A
    planner override replaces the zone's whole anchor list with its single
    point; only when neither asset nor override exists does the geometric
    default apply (`registration` defaults to the entrance).
    """
    # Occupants evacuate through ANY egress door, not only ones labelled
    # "exit" — most people leave the way they came in. This previously routed
    # to type == "exit" alone, which disagreed with the compliance engine
    # (it counts entrance + exit for the number-of-exits rule). A venue rated
    # as having two exits was simulated with one, making RSET pessimistic and
    # putting the predicted bottleneck at the wrong door.
    exit_doors = [d for d in doors
                  if str(d.get("type", "")).lower() in ("exit", "entrance")] or list(doors)
    exit_centers = [_door_center(d, width, height) for d in exit_doors]
    entrance = next((d for d in doors if d.get("type") == "entrance"), (doors[0] if doors else None))
    entrance_center = _door_center(entrance, width, height) if entrance else (width / 2, height)

    assets = {zone: [] for zone in ACTIVITY_ZONES}
    for p in placements:
        behavior = placement_behavior(p)
        if behavior["type"] in ROLE_ZONES and behavior["zone"] in ROLE_ZONES[behavior["type"]]:
            assets[behavior["zone"]].append(
                (p["x"] + p["w"] / 2, p["y"] + p["h"] / 2))

    fallbacks = {
        "registration": entrance_center,
        "food": (0.8 * width, 0.2 * height),
        "stage": (0.5 * width, 0.25 * height),
        "comfort": (0.2 * width, 0.85 * height),
        "booth": (BOOTH_ZONE_FALLBACK[0] * width, BOOTH_ZONE_FALLBACK[1] * height),
    }
    if boundary and boundary.get('architecture'):
        from shapely.geometry import shape, Point
        from shapely.ops import nearest_points
        domain=shape(boundary.get('placement') or boundary['walkable']).buffer(-.35)
        if domain.is_empty:domain=shape(boundary['walkable']).buffer(-.15)
        if not domain.is_empty:
            for zone in ACTIVITY_ZONES:
                if zone=='registration':continue
                candidate=Point(fallbacks[zone])
                if not domain.covers(candidate):candidate=nearest_points(domain,candidate)[0]
                fallbacks[zone]=(candidate.x,candidate.y)
    zones, sources = {}, {}
    for zone in ACTIVITY_ZONES:
        override = next((sp for sp in spawn_points
                         if isinstance(sp, dict) and sp.get("zone") == zone
                         and sp.get("x") is not None), None)
        if override is not None:
            assets[zone] = [(float(override["x"]), float(override["y"]))]
            zones[zone] = assets[zone][0]
            sources[zone] = "override"
        elif assets[zone]:
            zones[zone] = assets[zone][0]
            sources[zone] = "asset"
        else:
            zones[zone] = fallbacks[zone]
            sources[zone] = "fallback"
    return {"zones": zones, "assets": assets, "sources": sources,
            "exit_doors": exit_doors, "exit_centers": exit_centers,
            "entrance_center": entrance_center}


def _jitter_around(anchor, i, w, h, spread=3.0):
    """Deterministic jitter around an anchor, clamped inside the room."""
    ax, ay = anchor
    dx = ((i + 1) * SQ2 % 1.0 - 0.5) * 2 * spread
    dy = ((i + 1) * SQ3 % 1.0 - 0.5) * 2 * spread
    lo, hi = WALL_MARGIN + 0.3, -WALL_MARGIN - 0.3
    return min(max(ax + dx, lo), w + hi), min(max(ay + dy, lo), h + hi)


def _patience_factor(i):
    """Deterministic per-agent multiplier on the queue-patience thresholds.

    Spread around 1.0 so a crowd that starts waiting together stops waiting
    gradually. Uses √5 rather than the √2/√3 pair driving spawn jitter, so an
    agent’s patience is not correlated with where it happens to stand.
    """
    return 1.0 + (((i + 1) * SQ5 % 1.0) - 0.5) * 2 * BALK_SPREAD


def _grid_spawn(i, w, h):
    """Deterministic grid spawn across the whole venue (unseated occupants)."""
    stride = 1.2
    cols = max(1, int(w // stride))
    col, row = i % cols, i // cols
    dx = ((i + 1) * SQ2 % 1.0 - 0.5) * 0.6
    dy = ((i + 1) * SQ3 % 1.0 - 0.5) * 0.6
    lo, hi = WALL_MARGIN + 0.3, -WALL_MARGIN - 0.3
    return min(max(0.6 + col * stride + dx, lo), w + hi), min(max(0.6 + row * stride + dy, lo), h + hi)


def _nearest_exit(x, y, exit_centers):
    best, bi = None, 0
    for idx, (ex, ey) in enumerate(exit_centers):
        d2 = (x - ex) ** 2 + (y - ey) ** 2
        if best is None or d2 < best:
            best, bi = d2, idx
    return (exit_centers[bi][0], exit_centers[bi][1], bi)


def _in_rect(x, y, rects):
    for r in rects:
        rx, ry, rw, rh, rot = _shape5(r)
        if int(round(rot)) % 180 == 0:
            if rx <= x <= rx + rw and ry <= y <= ry + rh:
                return True
            continue
        cx, cy, _, _, c, s = _obb_frame(rx, ry, rw, rh, rot)
        dx, dy = x - cx, y - cy
        lx, ly = dx * c + dy * s, -dx * s + dy * c
        if -rw / 2.0 <= lx <= rw / 2.0 and -rh / 2.0 <= ly <= rh / 2.0:
            return True
    return False


def _project_out_of_rect(pt, rects, w, h):
    """Nearest walkable point to pt: points inside a placement footprint project
    to the nearest face nudged 0.5 m outward, then clamp to wall margins."""
    x, y = pt
    for r in rects:
        rx, ry, rw, rh, rot = _shape5(r)
        if int(round(rot)) % 180 == 0:
            if rx <= x <= rx + rw and ry <= y <= ry + rh:
                l, rgt, t, b = x - rx, rx + rw - x, y - ry, ry + rh - y
                m = min(l, rgt, t, b)
                if m == l:
                    x = rx - 0.5
                elif m == rgt:
                    x = rx + rw + 0.5
                elif m == t:
                    y = ry - 0.5
                else:
                    y = ry + rh + 0.5
                break
            continue
        cx, cy, _, _, c, s = _obb_frame(rx, ry, rw, rh, rot)
        dx, dy = x - cx, y - cy
        lx, ly = dx * c + dy * s, -dx * s + dy * c
        if -rw / 2.0 <= lx <= rw / 2.0 and -rh / 2.0 <= ly <= rh / 2.0:
            l, rgt, t, b = lx + rw / 2.0, rw / 2.0 - lx, ly + rh / 2.0, rh / 2.0 - ly
            m = min(l, rgt, t, b)
            if m == l:
                lx = -rw / 2.0 - 0.5
            elif m == rgt:
                lx = rw / 2.0 + 0.5
            elif m == t:
                ly = -rh / 2.0 - 0.5
            else:
                ly = rh / 2.0 + 0.5
            x, y = cx + lx * c - ly * s, cy + lx * s + ly * c
            break
    return (min(max(x, WALL_MARGIN), w - WALL_MARGIN),
            min(max(y, WALL_MARGIN), h - WALL_MARGIN))


def _queue_slots(service_point, w, h, rects, doors=None):
    """Queue slot positions along the longest clear run from the asset front.

    Walls, placements and a doorway's approach end the run: a queue line
    across an entrance blocks the people it is meant to serve, so the next
    axis is chosen instead. Mirrors the jupedsim adapter. Returns
    (slots, post_point).
    """
    door_centers = [_door_center(d, w, h) for d in (doors or [])]
    best_axis, best_run = (1.0, 0.0), -1.0
    for ax, ay in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        run, x, y = 0.0, service_point[0], service_point[1]
        while run < max(w, h) + 2.0:
            x += 0.25 * ax
            y += 0.25 * ay
            run += 0.25
            if (x < WALL_MARGIN or x > w - WALL_MARGIN
                    or y < WALL_MARGIN or y > h - WALL_MARGIN
                    or _in_rect(x, y, rects)):
                break
            if any(math.hypot(x - dx, y - dy) < QUEUE_DOOR_CLEAR for dx, dy in door_centers):
                break
        if run > best_run:
            best_axis, best_run = (ax, ay), run
    ux, uy = best_axis
    slots = [_project_out_of_rect(
        (service_point[0] + k * QUEUE_SPACING * ux,
         service_point[1] + k * QUEUE_SPACING * uy), rects, w, h)
        for k in range(QUEUE_SLOTS)]

    # The post is where served/balked people step aside. Choose the
    # perpendicular side with the most room; the naive +90-degree point can
    # sit outside the room or right in front of the entrance and block the
    # people the queue is serving.
    candidates = [
        (service_point[0] - 2.5 * uy, service_point[1] + 2.5 * ux),
        (service_point[0] + 2.5 * uy, service_point[1] - 2.5 * ux),
    ]
    valid = [p for p in candidates
             if WALL_MARGIN <= p[0] <= w - WALL_MARGIN
             and WALL_MARGIN <= p[1] <= h - WALL_MARGIN and not _in_rect(p[0], p[1], rects)]

    def post_score(point):
        wall = min(point[0] - WALL_MARGIN, w - WALL_MARGIN - point[0],
                   point[1] - WALL_MARGIN, h - WALL_MARGIN - point[1])
        door = (min(math.hypot(point[0] - dx, point[1] - dy) for dx, dy in door_centers)
                if door_centers else 99.0)
        return (door, wall)

    post = max(valid, key=post_score) if valid else _project_out_of_rect(candidates[0], rects, w, h)
    return slots, post


def assign_nearest(origin, anchors):
    """Index of the anchor nearest to `origin`; ties keep the earliest index.

    Occupants pick the physically nearest asset rather than the shortest line
    (accepted v1 behavior: deterministic and explainable). Anchors are in
    placement order, so a tie anchors on the first-placed asset. An empty list
    returns 0, which keeps a fallback zone callable without a special case.
    """
    ox, oy = origin
    best_i, best_d2 = 0, None
    for i, (ax, ay) in enumerate(anchors):
        d2 = (ox - ax) ** 2 + (oy - ay) ** 2
        if best_d2 is None or d2 < best_d2:
            best_i, best_d2 = i, d2
    return best_i


def choose_queue(origin, queues, assigned):
    """Assign an occupant to the shortest check-in line, nearest on a tie.

    ``assigned`` is the number of occupants already planned for each queue.
    The first key balances the desks (so two adjacent desks do not send every
    guest to the first line); the second key uses the current tail position so
    a guest still walks to the closer of equally short lines. Deterministic:
    the final tie keeps the earliest placement.
    """
    ox, oy = origin
    best_i, best_key = 0, None
    for qi, queue in enumerate(queues):
        slots = queue["slots"]
        tail = slots[min(assigned[qi], len(slots) - 1)]
        d2 = (ox - tail[0]) ** 2 + (oy - tail[1]) ** 2
        key = (assigned[qi], d2, qi)
        if best_key is None or key < best_key:
            best_i, best_key = qi, key
    return best_i


def holding_positions(anchor, w, h, rects, count, doors=None, walkable=None):
    """Deterministic holding spots in a 1.5-4 m band around the queue anchor.

    The dispersed holding area that keeps a full line from crushing its
    approach: a waiting attendee walks to its own spot instead of pressing in
    (survey Q15 - 67.4% avoid long queues - so the overflow has to wait
    somewhere real). Candidate points ring outward from the anchor with a
    fixed angular step, so the area nearest the queue packs first; each
    candidate is projected clear of the furniture and kept inside the actual
    room boundary, and anything the projection pulls out of the band is
    dropped. Accepted spots keep at least HOLD_MIN_SPACING from each other and
    stay clear of exit doors. When the band cannot hold everyone - a small or
    heavily furnished room - the scan continues outward from the anchor over
    clear floor spots, so overflow guests stay as close to the desk as
    possible instead of walking to the opposite wall. No RNG: the list is a
    pure function of the geometry and count.

    ``walkable`` is the room the solver actually uses. It is optional for the
    builtin rectangular engine; the JuPedSim adapter passes its polygon so a
    holding spot cannot be clamped to the project box but land outside a
    smaller, offset room boundary.
    """
    if count <= 0:
        return []
    from shapely.geometry import Point
    from shapely.ops import nearest_points

    ax, ay = float(anchor[0]), float(anchor[1])
    spots = []
    limit2 = HOLD_MIN_SPACING ** 2
    room = None
    if walkable is not None:
        room = walkable.buffer(-HOLD_WALL_CLEARANCE)
        if room.is_empty:
            room = walkable.buffer(-HOLD_WALL_CLEARANCE * 0.5)
        if room.is_empty:
            room = walkable

    def inside_room(x, y):
        return room is None or room.contains(Point(x, y))
    exit_openings = [
        door_point(d, w, h) for d in (doors or []) if d.get("type") != "entrance"
    ]
    entrance_openings = [
        door_point(d, w, h) for d in (doors or []) if d.get("type") == "entrance"
    ]

    def door_clear(x, y):
        return (all((x - dx) ** 2 + (y - dy) ** 2 >= DOOR_KEEP_CLEAR ** 2 for dx, dy in exit_openings)
                and all((x - dx) ** 2 + (y - dy) ** 2 >= 1.5 ** 2 for dx, dy in entrance_openings))

    def spaced(x, y):
        return all((x - sx) ** 2 + (y - sy) ** 2 >= limit2 for sx, sy in spots)

    radius = HOLD_MIN_RADIUS
    while radius <= HOLD_MAX_RADIUS + 1e-9 and len(spots) < count:
        steps = max(1, int(round(2 * math.pi * radius / HOLD_RING_STEP)))
        for k in range(steps):
            angle = 2 * math.pi * k / steps
            x, y = _project_out_of_rect(
                (ax + radius * math.cos(angle), ay + radius * math.sin(angle)),
                rects, w, h)
            if not inside_room(x, y):
                continue
            d2 = (x - ax) ** 2 + (y - ay) ** 2
            if d2 < HOLD_MIN_RADIUS ** 2 or d2 > HOLD_MAX_RADIUS ** 2:
                continue
            if door_clear(x, y) and spaced(x, y):
                spots.append((x, y))
                if len(spots) >= count:
                    break
        radius += HOLD_RING_STEP

    # Nearest-first grid fallback: the band is full or blocked, so the overflow
    # packs outward from the queue anchor while keeping exits clear.
    if len(spots) < count:
        stride = HOLD_MIN_SPACING
        cols = int((w - 2 * WALL_MARGIN) // stride) + 1
        rows = int((h - 2 * WALL_MARGIN) // stride) + 1
        candidates = []
        for row in range(rows):
            for col in range(cols):
                x, y = _project_out_of_rect(
                    (WALL_MARGIN + col * stride, WALL_MARGIN + row * stride),
                    rects, w, h)
                if inside_room(x, y):
                    candidates.append(((x - ax) ** 2 + (y - ay) ** 2, y, x))
        candidates.sort()
        for _d2, y, x in candidates:
            if len(spots) >= count:
                break
            if door_clear(x, y) and spaced(x, y):
                spots.append((x, y))
        if len(spots) < count and (exit_openings or entrance_openings):
            for _d2, y, x in candidates:
                if len(spots) >= count:
                    break
                if spaced(x, y):
                    spots.append((x, y))

    if not spots:
        fallback = _project_out_of_rect((ax, ay), rects, w, h)
        if room is not None:
            q = nearest_points(room, Point(fallback))[0]
            fallback = (float(q.x), float(q.y))
        spots.append(fallback)
    return [spots[i % len(spots)] for i in range(count)]


class _Agent:
    __slots__ = ("uid", "x", "y", "vx", "vy", "waypoints", "wi", "sx", "sy",
                 "zone", "wp_since", "done", "exited", "arrived_at",
                 "q_skip_arrival", "seat", "seated", "passive", "post_wp",
                 "patience", "wp_hold", "wp_holds", "wp_arrived", "waiting_inside", "desired_speed", "strict_arrival")

    def __init__(self, x, y, waypoints, wp_since=0, patience=1.0, holds=None):
        self.uid = None
        self.x, self.y = x, y
        self.vx = self.vy = 0.0
        self.desired_speed = None
        self.strict_arrival = False
        self.waypoints = waypoints  # (x, y, exit_door_index|None, zone_name)
        self.wi = 0
        self.sx, self.sy = x, y
        self.zone = waypoints[0][3] if waypoints else None
        self.wp_since = wp_since  # tick the current waypoint was set
        self.done = False       # arrived at final waypoint
        self.exited = False     # evacuated through an exit door
        self.arrived_at = None  # sim seconds at completion (done or exited)
        self.q_skip_arrival = False  # queue-bound: waypoint arrival is queue-managed
        self.seat = None        # assigned seat point, or None when unseated
        self.seated = False     # static occupant (seated, or standing put where
                                # the seating plan ran out of chairs): no physics,
                                # no density — drawn, and counted in occupant load
        self.passive = False    # never takes part in this phase transition
        self.waiting_inside = False  # visible before the configured movement release
        self.post_wp = None     # where a served/balked queue agent goes next
        self.patience = patience     # multiplier on the balk thresholds
        # Per-waypoint dwell (booth tours): the hold time for the current
        # waypoint, the parallel list it advances through, and the tick the
        # agent started holding inside the arrival radius (None otherwise).
        self.wp_holds = list(holds) if holds else [None] * len(self.waypoints)
        self.wp_hold = self.wp_holds[0] if self.wp_holds else None
        self.wp_arrived = None


def _sit_down(ag):
    """Seat an agent that has reached its own seat: it snaps onto the seat, drops
    out of the physics and stops accumulating density, but stays in the room for
    the playback and the occupant load."""
    ag.seated = True
    ag.x, ag.y = ag.seat
    ag.vx = ag.vy = 0.0


def _reached_own_seat(ag):
    return (ag.done and ag.seat is not None and ag.waypoints
            and ag.waypoints[-1][3] == "seat")


def _step_agent(ag, w, h, speed, v_max, wall_segs, rects, buckets, exit_doors, tick, personal_space_scale=1):
    wp = ag.waypoints[ag.wi]

    # --- motive force toward the current waypoint
    tx, ty = wp[0], wp[1]
    dx, dy = tx - ag.x, ty - ag.y
    d = math.hypot(dx, dy)
    ex, ey = (dx / d, dy / d) if d > 1e-6 else (0.0, 0.0)
    fx = (speed * ex - ag.vx) / TAU
    fy = (speed * ey - ag.vy) / TAU

    # --- obstacle repulsion: wall segments (doors excluded)
    for (x1, y1, x2, y2) in wall_segs:
        if ag.x < min(x1, x2) - R_W or ag.x > max(x1, x2) + R_W or \
           ag.y < min(y1, y2) - R_W or ag.y > max(y1, y2) + R_W:
            continue
        cx, cy = _closest_point_on_segment(ag.x, ag.y, x1, y1, x2, y2)
        dx, dy = ag.x - cx, ag.y - cy
        d = math.hypot(dx, dy)
        if 1e-6 < d < R_W:
            f = A_W * math.exp(-d / B_W)
            fx += f * dx / d
            fy += f * dy / d

    # --- obstacle repulsion: placement footprints (rotation included)
    for r in rects:
        rx, ry, rw, rh, rot = _shape5(r)
        if int(round(rot)) % 180 == 0:
            if (ag.x < rx - R_W or ag.x > rx + rw + R_W
                    or ag.y < ry - R_W or ag.y > ry + rh + R_W):
                continue
        else:
            ccx, ccy, ew, eh, _, _ = _obb_frame(rx, ry, rw, rh, rot)
            if (ag.x < ccx - ew - R_W or ag.x > ccx + ew + R_W
                    or ag.y < ccy - eh - R_W or ag.y > ccy + eh + R_W):
                continue
        cx, cy = _closest_point_on_rect(ag.x, ag.y, rx, ry, rw, rh, rot)
        dx, dy = ag.x - cx, ag.y - cy
        d = math.hypot(dx, dy)
        if 1e-6 < d < R_W:
            f = A_W * math.exp(-d / B_W)
            fx += f * dx / d
            fy += f * dy / d

    # --- pedestrian repulsion (1 m spatial hash, 3×3 neighbour buckets)
    bx, by = int(ag.x), int(ag.y)
    near_done = False  # settled crowd of the same destination zone nearby
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            for other in buckets.get((bx + ox, by + oy), ()):
                if other is ag:
                    continue
                dx, dy = ag.x - other.x, ag.y - other.y
                d2 = dx * dx + dy * dy
                if 1e-12 < d2 < R_P * R_P:  # squared reject before sqrt
                    d = math.sqrt(d2)
                    f = A_P * personal_space_scale * math.exp(-d / B_P)
                    fx += f * dx / d
                    fy += f * dy / d
                if other.done and other.zone == ag.zone and d2 < 1.44:
                    near_done = True

    # --- integrate
    vx, vy = ag.vx + fx * DT, ag.vy + fy * DT
    sp = math.hypot(vx, vy)
    if sp > v_max:
        vx, vy = vx * v_max / sp, vy * v_max / sp
    ag.vx, ag.vy = vx, vy
    nx, ny = ag.x + vx * DT, ag.y + vy * DT

    # --- hard collision: project out of placement footprints (rotation included)
    for r in rects:
        rx, ry, rw, rh, rot = _shape5(r)
        if int(round(rot)) % 180 == 0:
            if rx < nx < rx + rw and ry < ny < ry + rh:
                l, rgt, t, b = nx - rx, rx + rw - nx, ny - ry, ry + rh - ny
                m = min(l, rgt, t, b)
                if m == l:
                    nx = rx - 0.05
                elif m == rgt:
                    nx = rx + rw + 0.05
                elif m == t:
                    ny = ry - 0.05
                else:
                    ny = ry + rh + 0.05
            continue
        cx, cy, _, _, c, s = _obb_frame(rx, ry, rw, rh, rot)
        dx, dy = nx - cx, ny - cy
        lx, ly = dx * c + dy * s, -dx * s + dy * c
        if -rw / 2.0 < lx < rw / 2.0 and -rh / 2.0 < ly < rh / 2.0:
            l, rgt, t, b = lx + rw / 2.0, rw / 2.0 - lx, ly + rh / 2.0, rh / 2.0 - ly
            m = min(l, rgt, t, b)
            if m == l:
                lx = -rw / 2.0 - 0.05
            elif m == rgt:
                lx = rw / 2.0 + 0.05
            elif m == t:
                ly = -rh / 2.0 - 0.05
            else:
                ly = rh / 2.0 + 0.05
            nx, ny = cx + lx * c - ly * s, cy + lx * s + ly * c

    # --- wall clamp (the wall a door waypoint sits on is exempt within its span,
    # and agents outside an entrance/exit may travel up to 2 m outside)
    exempt = None
    if wp[2] is not None:
        door = exit_doors[wp[2]]
        cx, cy = _door_center(door, w, h)
        wall = door.get("wall", "bottom")
        along = abs(ny - cy) if wall in ("left", "right") else abs(nx - cx)
        if along <= door["width"] / 2 + 0.25:
            exempt = wall
    elif nx < 0.0 or nx > w or ny < 0.0 or ny > h:
        for door in exit_doors:
            cx, cy = _door_center(door, w, h)
            wall = door.get("wall", "bottom")
            along = abs(ny - cy) if wall in ("left", "right") else abs(nx - cx)
            if along <= door["width"] / 2 + 0.5:
                exempt = wall
                break
    lo_x, hi_x = WALL_MARGIN, w - WALL_MARGIN
    lo_y, hi_y = WALL_MARGIN, h - WALL_MARGIN
    if exempt == "bottom":
        hi_y = h + 2.0
    elif exempt == "top":
        lo_y = -2.0
    elif exempt == "left":
        lo_x = -2.0
    elif exempt == "right":
        hi_x = w + 2.0
    ag.x, ag.y = min(max(nx, lo_x), hi_x), min(max(ny, lo_y), hi_y)

    # --- door crossing → evacuated (2 m outside the doorway)
    if wp[2] is not None:
        door = exit_doors[wp[2]]
        cx, cy = _door_center(door, w, h)
        wall = door.get("wall", "bottom")
        along = abs(ag.y - cy) if wall in ("left", "right") else abs(ag.x - cx)
        if along <= door["width"] / 2 + 0.35:
            beyond = {
                "bottom": ag.y >= h + 1.85,
                "top": ag.y <= -1.85,
                "left": ag.x <= -1.85,
                "right": ag.x >= w + 1.85,
            }[wall]
            if beyond:
                ag.exited = True
                return

    # --- waypoint arrival (zone waypoints only; doors exit via crossing).
    # The arrival radius grows the longer an agent waits in a crowd: packed zones
    # jam at a repulsion equilibrium just outside the base radius, so a fixed
    # radius would stall the last arrivals indefinitely. Crowd-join (settling next
    # to someone already arrived in the same zone) is the fast path for dense
    # inner crowds. Queue-bound agents (q_skip_arrival) are exempt — the queue
    # machinery owns their waypoint progression. A waypoint with a hold (booth
    # dwell) only completes once the agent has stayed inside the arrival radius
    # for the whole hold; drifting out restarts the clock.
    if wp[2] is None and not ag.q_skip_arrival:
        d_target = math.hypot(wp[0] - ag.x, wp[1] - ag.y)
        is_seat = wp[3] == "seat"
        radius = (SEAT_ARRIVAL_RADIUS if is_seat else STANDING_RADIUS if ag.strict_arrival else
                  min(ZONE_RADIUS + ARRIVAL_GROWTH * (tick - ag.wp_since), ZONE_CROWD_RADIUS))
        inside = (d_target < radius
                  or (near_done and not is_seat and not ag.strict_arrival and d_target < ZONE_CROWD_RADIUS))
        if not inside:
            ag.wp_arrived = None
        else:
            if ag.wp_hold is not None:
                if ag.wp_arrived is None:
                    ag.wp_arrived = tick
                if (tick - ag.wp_arrived) * DT < ag.wp_hold:
                    return
            if wp[3] == "booth" and ag.arrived_at is None:
                # Reached = the first booth dwell completed; the remaining
                # stops on the tour only enrich the heatmap.
                ag.arrived_at = tick * DT
            ag.wi += 1
            ag.wp_since = tick
            ag.wp_arrived = None
            if ag.wi < len(ag.waypoints):
                ag.zone = ag.waypoints[ag.wi][3]
                ag.wp_hold = (ag.wp_holds[ag.wi] if ag.wi < len(ag.wp_holds) else None)
            else:
                ag.wp_hold = None
                ag.done = True


def _enforce_pedestrian_spacing(agents, rects, w, h):
    """Keep walkers at least one body diameter apart (deterministic).

    SFM-lite has repulsion but no hard body constraint; dense queues can
    therefore draw two people on top of each other. This projection restores
    the physical minimum after each integration step. Walking and standing
    occupants participate; seated occupants are already out of physics.
    """
    active = [ag for ag in agents
              if not ag.exited and not ag.seated
              and 0.0 <= ag.x <= w and 0.0 <= ag.y <= h]
    if len(active) < 2:
        return
    cell = MIN_PEDESTRIAN_DIST
    min2 = cell * cell
    for _ in range(4):
        buckets = {}
        for index, ag in enumerate(active):
            buckets.setdefault((int(ag.x / cell), int(ag.y / cell)), []).append(index)
        moves = [[0.0, 0.0] for _ in active]
        moved = False
        for i, ag in enumerate(active):
            bx, by = int(ag.x / cell), int(ag.y / cell)
            for ox in (-1, 0, 1):
                for oy in (-1, 0, 1):
                    for j in buckets.get((bx + ox, by + oy), ()):
                        if j <= i:
                            continue
                        other = active[j]
                        dx, dy = other.x - ag.x, other.y - ag.y
                        d2 = dx * dx + dy * dy
                        if d2 >= min2:
                            continue
                        d = math.sqrt(d2)
                        if d < 1e-9:
                            angle = ((i * 2654435761 + j * 40503) % 360) * (math.pi / 180.0)
                            dx, dy, d = math.cos(angle), math.sin(angle), 1.0
                        push = (MIN_PEDESTRIAN_DIST - d) * 0.5
                        nx, ny = dx / d * push, dy / d * push
                        moves[i][0] -= nx
                        moves[i][1] -= ny
                        moves[j][0] += nx
                        moves[j][1] += ny
                        moved = True
        if not moved:
            break
        for index, ag in enumerate(active):
            dx, dy = moves[index]
            dist = math.hypot(dx, dy)
            if dist > PEDESTRIAN_SPACING_CAP:
                dx, dy = dx / dist * PEDESTRIAN_SPACING_CAP, dy / dist * PEDESTRIAN_SPACING_CAP
            if dx or dy:
                ag.x, ag.y = _project_out_of_rect((ag.x + dx, ag.y + dy), rects, w, h)


def _centers_dist2(x, y, centers):
    """Squared distance to the nearest point in a list of centers."""
    return min((x - ax) ** 2 + (y - ay) ** 2 for ax, ay in centers)


def _zone_snapshot(agents, zone_map, gx, gy, t, waiting=0):
    """Crowd per zone at sim time t (Charts tab time series).

    Zone counts and "active" are the moving crowd; seated occupants are reported
    separately so a full room of diners cannot read as a zone full of traffic.
    Membership comes from the run's zone cell map: each walker belongs to at
    most one participating zone, so the counts never double-count an occupant.
    """
    zone_counts = {z: 0 for z in (*ACTIVITY_ZONES, "exit")}
    active = seated = 0
    for ag in agents:
        if ag.exited:
            continue
        if ag.seated:
            seated += 1
            continue
        active += 1
        cx, cy = int(ag.x), int(ag.y)
        if 0 <= cx < gx and 0 <= cy < gy:
            zone = zone_map[cy * gx + cx]
            if zone in zone_counts:
                zone_counts[zone] += 1
    return {"t": round(t, 2), "active": active, "seated": seated + waiting, "zones": zone_counts}


def build_zone_cell_map(width, height, gx, gy, anchors, assets, sources, exit_centers,
                        scenario, cell=CELL):
    """Assign each 1 m cell to at most one participating zone.

    The heat map counts walkers per cell, so zone shares are measured on the
    same grid: a cell belongs to the nearest included anchor within
    `ZONE_CROWD_RADIUS`. That removes the old first-match-by-zone-order bias,
    keeps walkers mutually exclusive, and makes the zone bars exactly
    reconcilable with the heat overlay.

    Activities the scenario does not consume (`zone_sources == "none"`) do not
    participate. Exits participate only in an egress scenario.
    """
    included = []
    candidates = []
    for zone in ACTIVITY_ZONES:
        if (sources or {}).get(zone) == "none":
            continue
        centers = list((assets or {}).get(zone) or [])
        if not centers:
            anchor = (anchors or {}).get(zone)
            if anchor is None:
                continue
            centers = [anchor]
        included.append(zone)
        candidates.append((zone, centers))
    if scenario == "Evacuation" and exit_centers:
        included.append("exit")
        candidates.append(("exit", list(exit_centers)))

    radius2 = ZONE_CROWD_RADIUS ** 2
    zone_map = [None] * (gx * gy)
    for iy in range(gy):
        y = (iy + 0.5) * cell
        for ix in range(gx):
            x = (ix + 0.5) * cell
            best_d2 = None
            best_zone = None
            for zone, centers in candidates:
                d2 = _centers_dist2(x, y, centers)
                if d2 <= radius2 and (best_d2 is None or d2 < best_d2):
                    best_d2, best_zone = d2, zone
            if best_zone is not None:
                zone_map[iy * gx + ix] = best_zone
    return {
        "map": zone_map,
        "zones": included,
        "default_position": {z: (sources or {}).get(z) == "fallback" for z in included},
    }


def _largest_remainder_tenths(weights):
    """Percent tenths that sum to exactly 1000 (or less when total is zero)."""
    total = sum(max(0.0, float(v)) for v in weights.values())
    if total <= 0:
        return {key: 0 for key in weights}
    raw = {key: max(0.0, float(v)) * 1000.0 / total for key, v in weights.items()}
    tenths = {key: int(math.floor(value)) for key, value in raw.items()}
    order = list(weights)
    leftover = 1000 - sum(tenths.values())
    ranked = sorted(order, key=lambda key: (-(raw[key] - tenths[key]), order.index(key)))
    for key in ranked[:leftover]:
        tenths[key] += 1
    return tenths


def zone_share_payload(zone_map, zone_mass, total_mass, per_minute, sources, scenario,
                       sampled_ticks=0):
    """Build the `zone_shares` block from the same accumulation as the heat map.

    `zone_mass` is walker-time (walker count × sampled ticks) per zone and
    `total_mass` is the same quantity for the whole venue, so the shares are
    shares of walking crowd-time and the circulation residual completes 100.
    """
    zones = list((zone_map or {}).get("zones") or [])
    default_position = (zone_map or {}).get("default_position") or {}
    masses = {zone: max(0.0, float((zone_mass or {}).get(zone, 0.0))) for zone in zones}
    total = max(0.0, float(total_mass or 0.0))
    if total > 0:
        weights = dict(masses)
        weights["__circulation__"] = max(0.0, total - sum(masses.values()))
        tenths = _largest_remainder_tenths(weights)
        shares = {zone: round(tenths[zone] / 10.0, 1) for zone in zones}
        circulation = round(tenths["__circulation__"] / 10.0, 1)
    else:
        shares = {zone: 0.0 for zone in zones}
        circulation = 0.0

    peaks = {zone: {"count": 0, "t": None} for zone in zones}
    for row in per_minute or []:
        row_zones = row.get("zones") or {}
        t = row.get("t")
        for zone in zones:
            count = int(row_zones.get(zone) or 0)
            if count > peaks[zone]["count"]:
                peaks[zone] = {"count": count, "t": t}

    avg_denominator = sampled_ticks if sampled_ticks and sampled_ticks > 0 else 0
    return {
        "zones": {
            zone: {
                "share_pct": shares[zone],
                "avg_count": round(masses[zone] / avg_denominator, 2) if avg_denominator else 0.0,
                "peak_count": peaks[zone]["count"],
                "peak_t": peaks[zone]["t"],
                "source": "doors" if zone == "exit" else (sources or {}).get(zone, "fallback"),
                "default_position": bool(default_position.get(zone, False)),
            }
            for zone in zones
        },
        "circulation_share_pct": circulation,
        "share_basis": "walking-crowd-time",
    }


def _zone_payload(scenario, resolved):
    """`zone_sources`/`zone_assets` for the run payload.

    Activities the scenario never consumes report source "none" even when
    assets for them are placed; the rest carry the resolver's provenance.
    `zone_assets` always lists every asset-derived anchor - it is layout
    information, not a participation claim. An empty resolved dict reports the
    geometric default source rather than guessing an asset.
    """
    used = set(SCENARIO_BUCKETS.get(scenario, ()))
    if "queue" in used:
        used.add("registration")   # Arrival's queue activity
    assets = resolved.get("assets") or {}
    sources = resolved.get("sources") or {}
    return (
        {z: (sources.get(z, "fallback") if z in used else "none")
         for z in ACTIVITY_ZONES},
        {z: (assets.get(z) or []) for z in ACTIVITY_ZONES},
    )


def _empty_result(w, h, gx, gy, phase, anchors, exit_centers, resolved=None):
    zone_sources, zone_assets = _zone_payload(resolve_scenario(phase), resolved or {})
    return {
        "heatmap": {"grid": [0.0] * (gx * gy), "gx": gx, "gy": gy, "cell": CELL, "max": 0.0},
        "timesteps": {"frames": [], "dt": DT, "stride": RECORD_STRIDE},
        "per_minute": [],
        "zone_anchors": {**anchors, "exits": [list(c) for c in exit_centers]},
        "zone_sources": zone_sources,
        "zone_assets": zone_assets,
        "zone_shares": {},
        "circulation_share_pct": 0.0,
        "share_basis": "walking-crowd-time",
        "sampled_ticks": 0,
        "bottleneck": None,
        "metrics": {
            "agent_count": 0, "requested_occupancy": 0,
            "spawn_failed_count": 0, "ejected_count": 0,
            "seat_capacity": 0, "unseated_count": 0,
            "seated_static_count": 0, "participant_count": 0, "occupant_load": 0,
            "reached_count": 0, "exited_count": 0,
            "rset": None,
            "aset": None,
            "aset_model": "not-modelled",
            "avg_time_to_zone": None, "crowd_reach_percent": None,
            "max_crowd_count": None, "nearest_exit_dist": None,
            "sim_seconds": 0.0, "run_aborted": False, "abort_reason": None,
        },
        "phase": phase,
    }


def _simulate(inputs, config):
    """Run a deterministic SFM simulation. Returns plain dicts/JSON-safe values."""
    w = max(float(inputs.get("width") or 20.0), 5.0)
    h = max(float(inputs.get("height") or 15.0), 5.0)
    doors = list(inputs.get("doors") or [])
    placements = simulation_placements(inputs)
    if not doors:
        # Default blueprint (mirrors app/compliance/router.py default fallback)
        doors = [
            {"id": "d1", "wall": "bottom", "position": w / 2, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "top", "position": w * 0.75, "width": 0.91, "type": "exit"},
        ]

    # `phase` stays the stored/legacy tag; `scenario` is the canonical
    # vocabulary every branch below dispatches on (legacy names resolve here).
    phase = str(config.get("phase") or "Event Close")
    scenario = resolve_scenario(phase)
    dist = normalize_distribution(config.get("zone_distribution"))
    horizon_s = run_horizon_s(config)
    spawn_points = list(config.get("spawn_points") or [])
    requested_occupancy = max(int(inputs.get("occupancy") or 0), 0)
    n = min(requested_occupancy, MAX_AGENTS)

    walking_speeds = WalkingSpeeds(config, V0)
    gx, gy = max(1, int(math.ceil(w / CELL))), max(1, int(math.ceil(h / CELL)))

    resolved = resolve_zone_anchors(w, h, doors, placements, spawn_points)
    anchors, assets, sources = resolved["zones"], resolved["assets"], resolved["sources"]
    exit_doors, exit_centers, entrance = (resolved["exit_doors"], resolved["exit_centers"],
                                          resolved["entrance_center"])
    zone_sources, zone_assets = _zone_payload(scenario, resolved)

    if n == 0:
        return _empty_result(w, h, gx, gy, scenario, anchors, exit_centers, resolved)

    zone_map_data = build_zone_cell_map(
        w, h, gx, gy, anchors, assets, zone_sources, exit_centers, scenario)

    rects = [(float(p["x"]), float(p["y"]), float(p["w"]), float(p["h"]),
              float(p.get("rotation") or 0)) for p in placements]
    wall_segs = _wall_segments(w, h, doors)

    # ----------------------------------------------------------------- seating
    # Occupants sit at the seats their placed assets declare (Asset_BehaviorRules).
    # Occupants beyond the seating plan's capacity stand instead: they are placed
    # on the fallback grid, projected clear of the furniture so nobody starts the
    # run inside a table and gets shoved out on tick 1.
    seats = build_seats(placements, w, h, rects)
    seat_perm = seat_order(len(seats))
    arrival_standing = []
    arrival_entries = []
    if scenario == "Arrival & Settling":
        entrance_door = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        walkable, _ = build_walkable_geometry(w, h, placements, _obb_corners)
        space = arrival_space(walkable, entrance_door, w, h)
        arrival_standing = standing_destinations(
            space, doors, w, h, seats, max(0, n - len(seats)), config.get("seed", DEFAULT_SEED))
        arrival_entries = entry_positions(space, entrance_door, w, h)
        if not arrival_entries:
            raise SimulationGeometryError("The entrance has no body-clear route into the venue. Clear its approach.")
        validate_arrival_capacity(n, len(seats), len(arrival_standing))

    def seat_for(i):
        return seats[seat_perm[i]] if i < len(seats) else None

    def start_point(i, seat):
        """Where occupant i begins the phase: its seat, or a clear standing spot."""
        return seat if seat is not None else _project_out_of_rect(
            _grid_spawn(i, w, h), rects, w, h)

    # ------------------------------------------------------------------ agents
    agents, pending = [], []  # pending: [(release_tick, agent)] for scheduled movement
    queues = []              # service queues: one dict per check-in desk / buffet
    qstate = {}              # id(ag) -> queue index, holding spot, join/serve/balk flags
    counts = phase_buckets(scenario, dist, n)
    primary = _primary_zone(scenario, counts)

    if scenario == "Arrival & Settling":
        # Check-in queues: one per registration desk, each with its own line
        # geometry and survey-calibrated service clock (survey Q7/Q9/Q15).
        # Attendees stream in through the entrance over the configured
        # arrival period (legacy requests retain their original stagger).
        # They walk to the shortest line (nearest desk on a tie); when the line
        # is full they wait at a dispersed holding spot around that same desk
        # and retry when a slot frees instead of pressing in. Served and balked
        # attendees walk to their own seat or separate standing destination.
        # No check-in point in the layout (source fallback): nobody queues -
        # guests walk directly to their seat or standing spot.
        entrance_door = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        bx, by = opening_inside(entrance_door, w, h, -1.25)
        ent_nx, ent_ny = entrance_door.get("normal") or {"top": (0, 1), "bottom": (0, -1), "left": (1, 0), "right": (-1, 0)}[entrance_door.get("wall", "bottom")]
        ent_tx, ent_ty = -ent_ny, ent_nx
        def _outside_spawn(idx):
            off_along = ((idx + 1) * SQ2 % 1.0 - 0.5) * max(0.8, entrance_door.get("width", 1.2))
            off_depth = ((idx + 1) * SQ3 % 1.0 - 0.5) * 1.4  # spans -0.55 m..-1.95 m outside
            return (bx + ent_tx * off_along + ent_nx * off_depth,
                    by + ent_ty * off_along + ent_ny * off_depth)
        def arrival_destination(i):
            seat = seat_for(i)
            if seat is not None:
                return (*seat, None, "seat")
            index = i - len(seats)
            return ((*arrival_standing[index], None, "standing")
                    if index < len(arrival_standing) else None)

        if sources.get("registration") == "fallback":
            for i in range(n):
                tx, ty = _outside_spawn(i)
                seat = seat_for(i)
                target = arrival_destination(i)
                if target is None:
                    continue
                ag = _Agent(tx, ty, [target])
                ag.strict_arrival = True
                ag.seat = seat
                pending.append((release_tick(i, n, config.get("arrival_window_s"), DT,
                                             legacy_arrival=True), ag))
        else:
            q_anchors = assets["registration"]
            q_services = []
            if sources.get("registration") == "asset":
                for p in placements:
                    behavior = placement_behavior(p)
                    if behavior["type"] == "queue" and behavior["zone"] == "registration":
                        q_services.append(behavior["service_s"] or SERVICE_REGISTRATION)
            for idx, q_anchor in enumerate(q_anchors):
                # Override anchors carry no placement rule, so they take the
                # survey default clock.
                service = q_services[idx] if idx < len(q_services) else SERVICE_REGISTRATION
                slots, post = _queue_slots(
                    _project_out_of_rect(q_anchor, rects, w, h), w, h, rects, doors=doors)
                queues.append({"slots": slots,
                               "post": (*post, None, "registration"),
                               "service": service, "zone": "registration",
                               "list": [], "head": None})
            # Holding spots belong to each desk, not to the primary desk. A
            # guest waiting for queue 2 must wait beside desk 2 instead of
            # walking to desk 1 and then crossing the room when a slot frees.
            holding_by_queue = [
                holding_positions(q_anchor, w, h, rects, n, doors=doors)
                for q_anchor in q_anchors
            ]
            assigned = [0] * len(queues)
            for i in range(n):
                destination = arrival_destination(i)
                if destination is None:
                    continue
                tx, ty = _outside_spawn(i)
                qi = choose_queue((tx, ty), queues, assigned)
                assigned[qi] += 1
                ag = _Agent(tx, ty, [(*queues[qi]["slots"][0], None, "registration")],
                            patience=_patience_factor(i))
                ag.q_skip_arrival = True
                ag.strict_arrival = True
                ag.seat = seat_for(i)
                ag.post_wp = destination
                qstate[id(ag)] = {"queue": qi, "hold": holding_by_queue[qi][i], "target": "tail",
                                  "joined": False, "served": False, "balked": False}
                pending.append((release_tick(i, n, config.get("arrival_window_s"), DT,
                                             legacy_arrival=True), ag))
        # NOTE: pending agents' wp_since is set to their spawn tick at activation
        # (see the main loop) so late-streaming agents do not inherit a huge
        # arrival-radius bonus from the run start.
    else:
        # Activity tables for Circulation: one queue per food anchor and one
        # tour row (cx, cy, dwell_s) per booth. The distribution picks each
        # occupant's activity; the placement decides which asset serves it.
        booth_rows = []
        if scenario == "Circulation & Activity":
            food_services = []
            if sources.get("food") == "asset":
                for p in placements:
                    behavior = placement_behavior(p)
                    if behavior["type"] == "queue" and behavior["zone"] == "food":
                        food_services.append(behavior["service_s"] or SERVICE_FOOD)
            for idx, food_anchor in enumerate(assets["food"] or [anchors["food"]]):
                # Override and fallback anchors carry no placement rule, so they
                # take the survey-calibrated buffet clock.
                slots, post = _queue_slots(
                    _project_out_of_rect(food_anchor, rects, w, h), w, h, rects, doors=doors)
                service = food_services[idx] if idx < len(food_services) else SERVICE_FOOD
                queues.append({"slots": slots,
                               "post": (*anchors["comfort"], None, "comfort"),
                               "service": service, "zone": "food",
                               "list": [], "head": None})
            if sources.get("booth") == "asset":
                for p in placements:
                    behavior = placement_behavior(p)
                    if behavior["type"] == "dwell" and behavior["zone"] == "booth":
                        booth_rows.append((p["x"] + p["w"] / 2, p["y"] + p["h"] / 2,
                                           behavior["dwell_s"] or DWELL_DEFAULT))
            else:
                # No booth placed (fallback), or a planner override: the zone's
                # single anchor is the one stop on the tour.
                bx, by = anchors["booth"]
                booth_rows.append((bx, by, DWELL_DEFAULT))

        initial_positions = config.get("initial_positions") or [] if scenario == "Evacuation" else []
        order = SCENARIO_BUCKETS[scenario]
        for i in range(n):
            # bucket assignment: the distribution splits occupants by what they
            # DO, never by where they start — origins come from the seating plan
            bucket, seen = order[-1], 0
            for key in order:
                seen += counts.get(key, 0)
                if i < seen:
                    bucket = key
                    break
            seat = seat_for(i)
            if i < len(initial_positions):
                x, y = _project_out_of_rect(
                    (float(initial_positions[i][0]), float(initial_positions[i][1])),
                    rects, w, h)
            else:
                x, y = start_point(i, seat)
            # `stay` is the canonical key for the stay-put share; `seated` is
            # its legacy synonym (old Lunch/Keynote payloads).
            passive = bucket in ("seated", "stay")
            wps, holds = None, None
            if passive:
                pass  # stays put for the whole run
            elif scenario == "Circulation & Activity":
                if bucket == "food":
                    # Nearest buffet queue; served and balked diners alike go
                    # back to their own seat (survey Q9/Q15).
                    qi = assign_nearest((x, y), [q["slots"][0] for q in queues])
                    wps = [(*queues[qi]["slots"][0], None, "food")]
                elif bucket == "booth":
                    # A dwell tour: nearest booth first, then a co-prime stride
                    # through the hall holding dwell_s at every stop. After the
                    # last booth the visitor returns to its own seat, or stands
                    # where it started when the plan has no chair.
                    origin = seat if seat is not None else (x, y)
                    first = assign_nearest(origin, [row[:2] for row in booth_rows])
                    tour = booth_sequence(first, len(booth_rows))
                    wps = [(booth_rows[k][0], booth_rows[k][1], None, "booth")
                           for k in tour]
                    holds = [booth_rows[k][2] for k in tour]
                    wps.append((*seat, None, "seat") if seat is not None
                               else (x, y, None, "seat"))
                    holds.append(None)
                elif bucket == "stage":
                    stages = assets["stage"] or [anchors["stage"]]
                    wps = [(*stages[assign_nearest((x, y), stages)], None, "stage")]
                elif bucket == "comfort":
                    wps = [(anchors["comfort"][0], anchors["comfort"][1], None, "comfort")]
                else:  # exit
                    ex, ey, ei = _nearest_exit(x, y, exit_centers)
                    wps = [(ex, ey, ei, "exit")]
            else:  # Evacuation: walk through the nearest exit door and 2 m outside
                ex, ey, ei = _nearest_exit(x, y, exit_centers)
                ox, oy = opening_inside(exit_doors[ei], w, h, -2.0)
                wps = [(ox, oy, ei, "exit")]

            ag = _Agent(x, y, wps or [(x, y, None, "seat")],
                        patience=_patience_factor(i), holds=holds)
            ag.seat = seat
            if passive:
                # Non-participants sit this transition out. They are terminal from
                # tick 1 (so the run can end), static (so they never inflate the
                # heatmap), and excluded from every success metric — they are
                # reported as `seated_static_count`, not as failures.
                ag.passive = True
                ag.done = True
                ag.seated = True
                if seat is not None:
                    _sit_down(ag)
            elif scenario == "Circulation & Activity" and bucket == "food":
                ag.q_skip_arrival = True
                ag.post_wp = ((*seat, None, "seat") if seat is not None
                              else queues[qi]["post"])
                qstate[id(ag)] = {"queue": qi, "hold": None, "target": "tail",
                                  "joined": False, "served": False, "balked": False}
            if not passive and scenario == "Disperse" and config.get("departure_window_s") is not None:
                ag.waiting_inside = True
                pending.append((release_tick(i, counts["exit"], config["departure_window_s"], DT), ag))
            elif not passive and scenario == "Evacuation" and config.get("pre_movement_delay_s"):
                ag.waiting_inside = True
                pending.append((1 + int(math.ceil(config["pre_movement_delay_s"] / DT)), ag))
            else:
                agents.append(ag)

    # primary-zone proximity check (per tick, for Far_MaxCrowdCount)
    primary_centers = (exit_centers if primary == "exit"
                       else (assets.get(primary) or [anchors[primary]]))

    # ---------------------------------------------------------------- main loop
    all_initial_agents = agents + [ag for _, ag in pending]
    for uid, ag in enumerate(all_initial_agents):
        ag.uid = uid
        ag.desired_speed = walking_speeds.sample()
    prepared_frame = [coordinate for ag in all_initial_agents
                      for coordinate in (round(ag.x, 2), round(ag.y, 2))]
    prepared_ids = [ag.uid for ag in all_initial_agents]
    heatmap_acc = [0.0] * (gx * gy)
    zone_mass_acc = {zone: 0.0 for zone in zone_map_data["zones"]}
    sampled_ticks = 0
    last_sample_tick = 0
    frames, frame_ids, frame_numbers = [], [], 0
    frame_times = []
    record_every = RECORD_STRIDE
    per_minute = []
    max_crowd = 0
    best_cell = None  # bottleneck: (count, cell_index, tick)
    sim_seconds = 0.0

    def arrival_state():
        return arrival_counts(requested_occupancy, len(agents),
                              sum(ag.seated and ag.seat is not None for ag in agents),
                              sum(ag.done and ag.seat is None for ag in agents),
                              no_target=max(0, n - len(seats) - len(arrival_standing)))

    run_steps = (int(round(horizon_s / DT)) if any(config.get(k) is not None for k in
                 ("arrival_window_s", "departure_window_s", "pre_movement_delay_s")) else MAX_STEPS)
    next_progress = 0.0
    for tick in range(1, run_steps + 1):
        now = time.monotonic()
        if now >= next_progress:
            report("simulating", engine="builtin-sfm", simulated_seconds=round(tick * DT, 2),
                   horizon_seconds=horizon_s, requested_people=n,
                   active_agents=sum(not ag.exited and not ag.seated for ag in agents),
                   pending_agents=len(pending), exited_agents=sum(ag.exited for ag in agents),
                   static_agents=sum(ag.seated for ag in agents),
                   **({"arrival": arrival_state()} if scenario == "Arrival & Settling" else {}))
            next_progress = now + 1
        while pending and pending[0][0] <= tick:
            ag = pending[0][1]
            if scenario == "Arrival & Settling":
                start = len(agents) % len(arrival_entries)
                available = next((arrival_entries[(start + offset) % len(arrival_entries)]
                                  for offset in range(len(arrival_entries))
                                  if all(other.seated or other.exited or
                                         math.dist(arrival_entries[(start + offset) % len(arrival_entries)],
                                                   (other.x, other.y)) >= 0.55 for other in agents)), None)
                if available is None:
                    break
                ag.x, ag.y = ag.sx, ag.sy = available
            pending.pop(0)
            ag.wp_since = tick  # arrival-radius clock starts at activation
            ag.waiting_inside = False
            agents.append(ag)
        if not agents and not pending:
            break

        # spatial hash over everyone WALKING in the room. Seated occupants are
        # static furniture-adjacent bodies: excluded here so they neither push
        # walkers around nor get pushed off their chairs. Both engines model
        # them the same way (jupedsim removes them from its C++ core outright),
        # which is what keeps the two run_simulation contracts identical.
        buckets = {}
        for ag in agents:
            if not ag.exited and not ag.seated:
                buckets.setdefault((int(ag.x), int(ag.y)), []).append(ag)

        # queue lines: joined agents shift up to their current slot; waiting
        # agents steer toward the current tail, or fall back to their holding
        # spot while the line is full (Arrival's dispersed holding area). The
        # waypoint is refreshed in place so a retarget never resets wp_since —
        # the balk clock must keep counting while an attendee waits.
        for qi, q in enumerate(queues):
            qlist = q["list"]
            for idx, ag in enumerate(qlist):
                if not ag.done and not ag.exited and not ag.seated:
                    ag.waypoints[ag.wi] = (*q["slots"][min(idx, QUEUE_SLOTS - 1)], None, q["zone"])
            tail_slot = q["slots"][min(len(qlist), QUEUE_SLOTS - 1)]
            for ag in agents:
                if ag.done or ag.exited:
                    continue
                st = qstate.get(id(ag))
                if st is None or st["queue"] != qi:
                    continue
                if st["joined"] or st["served"] or st["balked"]:
                    continue
                hold = st["hold"]
                if len(qlist) >= QUEUE_SLOTS:
                    # Full line: wait at the holding spot instead of pressing in.
                    if hold is not None:
                        st["target"] = "hold"
                elif st["target"] == "hold" and hold is not None:
                    # Retry once settled at the holding spot — an attendee still
                    # walking there keeps its place instead of oscillating.
                    if math.hypot(ag.x - hold[0], ag.y - hold[1]) <= ZONE_RADIUS:
                        st["target"] = "tail"
                if st["target"] == "hold" and hold is not None:
                    ag.waypoints[ag.wi] = (*hold, None, q["zone"])
                else:
                    ag.waypoints[ag.wi] = (*tail_slot, None, q["zone"])

        for ag in agents:
            if ag.done or ag.exited:
                continue
            _step_agent(ag, w, h, ag.desired_speed, V_MAX_FACTOR * ag.desired_speed,
                        wall_segs, rects, buckets, exit_doors, tick,
                        config.get("personal_space_scale", 1))
            if ag.exited:
                if ag.arrived_at is None:
                    ag.arrived_at = tick * DT
            elif ag.done:
                if ag.arrived_at is None:
                    ag.arrived_at = tick * DT
                if _reached_own_seat(ag):
                    _sit_down(ag)
            # Forced completion: an agent jammed for 2.5+ min of sim time is part of
            # the crowd in reality (people do reach the buffet); the jam is an
            # artifact of soft repulsion. Evacuation is exempt — exit doors must
            # be physically crossed for RSET to stay honest. Joined queue agents
            # are exempt too (waiting in line is their purpose, not a jam), and so
            # is an agent holding a booth dwell: it is doing exactly what it was
            # told, so the hold runs to completion (the 5-minute cap still ends
            # the run).
            elif (scenario not in ("Evacuation", "Arrival & Settling")) and ag.wp_arrived is None \
                    and (tick - ag.wp_since) * DT >= FORCED_AFTER \
                    and not qstate.get(id(ag), {}).get("joined", False):
                if ag.arrived_at is None:
                    ag.arrived_at = tick * DT
                ag.done = True
                if _reached_own_seat(ag):
                    _sit_down(ag)

        _enforce_pedestrian_spacing(agents, rects, w, h)

        # queue joins, balking (survey Q15), and head service
        if queues:
            for ag in agents:
                if ag.done or ag.exited:
                    continue
                st = qstate.get(id(ag))
                if st is None or st["joined"] or st["served"] or st["balked"]:
                    continue
                q = queues[st["queue"]]
                qlist = q["list"]
                # only join when a slot is free — overflow waits at the tail or
                # its holding spot and eventually balks (survey Q15), never
                # queueing forever
                if len(qlist) >= QUEUE_SLOTS:
                    continue
                tail_slot = q["slots"][min(len(qlist), QUEUE_SLOTS - 1)]
                if math.hypot(ag.x - tail_slot[0], ag.y - tail_slot[1]) < 1.0:
                    st["joined"] = True
                    st["joined_at"] = tick
                    qlist.append(ag)
            for ag in agents:
                if ag.done or ag.exited:
                    continue
                st = qstate.get(id(ag))
                if st is None or st["served"] or st["balked"]:
                    continue
                q = queues[st["queue"]]
                if st["joined"]:
                    # waited in line for 4+ min — leave it (survey Q15)
                    if ((tick - st.get("joined_at", tick)) * DT
                            >= BALK_QUEUED_AFTER * ag.patience):
                        st["balked"] = True
                        ag.q_skip_arrival = False
                        ag.wi = 0
                        ag.waypoints = [ag.post_wp or q["post"]]
                        ag.wp_since = tick
                        if ag in q["list"]:
                            q["list"].remove(ag)
                    continue
                if (tick - ag.wp_since) * DT >= BALK_AFTER * ag.patience:
                    # never accepted into the line — leave it (survey Q15)
                    st["balked"] = True
                    ag.q_skip_arrival = False
                    ag.wi = 0
                    ag.waypoints = [ag.post_wp or q["post"]]
                    ag.wp_since = tick
            for q in queues:
                qlist = q["list"]
                if not qlist:
                    continue
                head = qlist[0]
                if math.hypot(head.x - q["slots"][0][0],
                              head.y - q["slots"][0][1]) < 1.2:
                    if q["head"] is None:
                        q["head"] = tick * DT
                    elif tick * DT - q["head"] >= q["service"]:
                        qstate[id(head)]["served"] = True
                        head.q_skip_arrival = False
                        head.wi = 0
                        head.waypoints = [head.post_wp or q["post"]]
                        head.wp_since = tick
                        qlist.pop(0)
                        q["head"] = None
                else:
                    q["head"] = None

        # peak crowd within the primary zone (every tick; crowd-footprint radius)
        cnt = sum(1 for ag in agents
                  if not ag.exited and not ag.seated
                  and _centers_dist2(ag.x, ag.y, primary_centers) <= ZONE_CROWD_RADIUS ** 2)
        if cnt > max_crowd:
            max_crowd = cnt

        # bottleneck: highest simultaneous cell occupancy (exact, every tick)
        for (bx, by), lst in buckets.items():
            if len(lst) > (best_cell[0] if best_cell else 0):
                best_cell = (len(lst), bx, by, tick)

        # recorded frame for playback + heatmap accumulation
        if tick % record_every == 0:
            # Each sample stands for the ticks since the previous one. The
            # recording stride can double on long runs, so weighting by that
            # interval keeps the density average time-accurate instead of
            # over-weighting the earlier, denser samples.
            sample_weight = max(1, tick - last_sample_tick)
            last_sample_tick = tick
            sampled_ticks += sample_weight
            frame = []
            f_ids = []
            for ag in agents:
                if ag.exited:
                    continue
                # Everyone in the room is drawn (seated occupants cluster at the
                # tables), but only WALKING occupants accumulate density: a
                # seated crowd is an occupant load, not congestion.
                frame += [round(ag.x, 2), round(ag.y, 2)]
                f_ids.append(ag.uid)
                if ag.seated:
                    continue
                cx, cy = int(ag.x), int(ag.y)
                if 0 <= cx < gx and 0 <= cy < gy:
                    cell_index = cy * gx + cx
                    heatmap_acc[cell_index] += float(sample_weight)
                    zone = zone_map_data["map"][cell_index]
                    if zone:
                        zone_mass_acc[zone] += float(sample_weight)
            for _release_tick, waiting_agent in pending:
                if getattr(waiting_agent, "waiting_inside", False):
                    frame += [round(waiting_agent.x, 2), round(waiting_agent.y, 2)]
                    f_ids.append(waiting_agent.uid)
            frames.append(frame)
            frame_ids.append(f_ids)
            frame_times.append(round(tick * DT, 2))
            frame_numbers += len(frame)
            if frame_numbers > RECORD_BUDGET:
                record_every = min(record_every * 2, 40)  # adaptive stride cap for stuck runs

        # crowd snapshot for the Charts tab (every 5 s of sim time)
        if tick % 50 == 0:
            per_minute.append(
                _zone_snapshot(agents, zone_map_data["map"], gx, gy, tick * DT,
                               waiting=sum(bool(getattr(ag, "waiting_inside", False)) for _, ag in pending)))
            if scenario == "Arrival & Settling":
                per_minute[-1]["arrival"] = arrival_state()

        sim_seconds = tick * DT
        if all(ag.done or ag.exited for ag in agents) and not pending:
            break

    # Capture the actual stopping state even when the run ends between regular
    # recording samples. Otherwise playback can stop before the last person
    # settles or exits.
    if not frames or frame_times[-1] < round(sim_seconds, 2):
        frames.append([coordinate for ag in agents if not ag.exited
                       for coordinate in (round(ag.x, 2), round(ag.y, 2))])
        frame_ids.append([ag.uid for ag in agents if not ag.exited])
        frame_times.append(round(sim_seconds, 2))

    # final snapshot so short runs still get a data point at the end
    if not per_minute or per_minute[-1]["t"] < sim_seconds:
        per_minute.append(_zone_snapshot(agents, zone_map_data["map"], gx, gy, sim_seconds,
                                         waiting=sum(bool(getattr(ag, "waiting_inside", False)) for _, ag in pending)))
    if scenario == "Arrival & Settling" and per_minute:
        per_minute[-1]["arrival"] = arrival_state()

    # ------------------------------------------------------------------ metrics
    # Success metrics are computed over PARTICIPANTS — the occupants the
    # distribution actually sent somewhere. Occupants that sit the transition
    # out never tried to reach anything, so counting them either way would be a
    # lie: they are reported as `seated_static_count` instead (and, for an
    # evacuation, that is exactly the "did not evacuate" safety finding).
    participants = [ag for ag in agents if not ag.passive]
    static_seated = [ag for ag in agents if ag.passive]
    # "Finished" = completed the journey this occupant was assigned, whichever
    # destination that was. A booth tour can outlast the 5-minute cap, so its
    # visitor counts once the first dwell completed (`arrived_at`) even while
    # the remaining stops only enrich the heatmap. Counting arrivals at the
    # phase's single primary zone instead made a Lunch Break where everyone
    # leaves report 2% here while the jupedsim adapter reported 100% for the
    # same run.
    finished = [ag for ag in participants
                if ag.done or ag.exited or ag.arrived_at is not None]
    exited = [ag for ag in participants if ag.exited]
    reached = len(finished)
    arrival_times = [ag.arrived_at for ag in finished if ag.arrived_at is not None]
    unseated = max(0, n - len(seats)) if scenario == "Arrival & Settling" else sum(1 for ag in agents if ag.seat is None)

    avg_time = round(sum(arrival_times) / len(arrival_times), 2) if arrival_times else None
    # RSET = last exit time, and only when this run actually measured an
    # evacuation: a Disperse or Circulation exit is a casual leaving, and
    # reading it as a safe-egress time would be a safety claim it never made.
    rset = (round(max(ag.arrived_at for ag in exited), 2)
            if exited and scenario == "Evacuation" else None)
    nearest_exit = (
        round(sum(min(math.hypot(ag.sx - cx, ag.sy - cy) for cx, cy in exit_centers)
                   for ag in agents) / len(agents), 2) if agents else None
    )

    # The heat grid and the zone shares come from the same weighted sample, so
    # a "% of crowd" bar is exactly the grid mass inside that zone. The final
    # playback frame appended above is deliberately not part of this average:
    # it carries no accumulated density.
    samples = sampled_ticks
    grid = [round(v / samples, 2) if samples else 0.0 for v in heatmap_acc]
    grid_max = max(grid) if grid else 0.0
    share_payload = zone_share_payload(
        zone_map_data, zone_mass_acc, sum(heatmap_acc), per_minute, zone_sources, scenario,
        sampled_ticks=samples)
    bottleneck = None
    if best_cell:
        bx, by = min(best_cell[1], gx - 1), min(best_cell[2], gy - 1)
        cx, cy = (bx + 0.5) * CELL, (by + 0.5) * CELL
        near = min(anchors, key=lambda z: (cx - anchors[z][0]) ** 2 + (cy - anchors[z][1]) ** 2)
        bottleneck = {"cell": [round(cx, 2), round(cy, 2)], "count": best_cell[0],
                      "zone": near, "step": best_cell[3]}

    return {
        "arrival": arrival_state() if scenario == "Arrival & Settling" else None,
        "heatmap": {"grid": grid, "gx": gx, "gy": gy, "cell": CELL, "max": round(grid_max, 2)},
        "timesteps": {"frames": frames, "frame_ids": frame_ids, "dt": DT, "stride": record_every,
                      "frame_times": frame_times, "prepared_frame": prepared_frame,
                      "prepared_ids": prepared_ids,
                      "preview_kind": "arrival-staging" if scenario == "Arrival & Settling" else "initial-positions"},
        "per_minute": per_minute,
        "zone_anchors": {**anchors, "exits": [list(c) for c in exit_centers]},
        "zone_sources": zone_sources,
        "zone_assets": zone_assets,
        "zone_shares": share_payload["zones"],
        "circulation_share_pct": share_payload["circulation_share_pct"],
        "share_basis": share_payload["share_basis"],
        "sampled_ticks": samples,
        "bottleneck": bottleneck,
        "metrics": {
            "agent_count": len(agents) if scenario == "Arrival & Settling" else n,
            "requested_occupancy": requested_occupancy,
            # Arrivals may remain outside when entry/standing space is full.
            # The builtin solver has no soft-wall ejection path.
            "spawn_failed_count": max(0, n - len(agents)) if scenario == "Arrival & Settling" else 0,
            "ejected_count": 0,
            # Seating plan vs. head count. `unseated_count` is a non-fatal
            # finding, not an error: those occupants stand instead of sitting.
            "seat_capacity": len(seats),
            "unseated_count": unseated,
            "seated_static_count": len(static_seated),
            "participant_count": len(participants),
            "reach_denominator": requested_occupancy if scenario == "Arrival & Settling" else len(participants),
            # Occupant load for RA 9514 counts EVERY occupant in the room,
            # seated included — only the density figures above are walkers-only.
            "occupant_load": len(agents) if scenario == "Arrival & Settling" else n,
            "reached_count": reached,
            "exited_count": len(exited),
            # Raw elapsed exit clock. qualify_result separates the configured
            # pre-movement delay from walking time and leaves full RSET null.
            "rset": rset,
            "aset": None,
            "aset_model": "not-modelled",
            "avg_time_to_zone": avg_time,
            "crowd_reach_percent": (round(100.0 * reached / requested_occupancy, 2)
                                    if scenario == "Arrival & Settling" else round(100.0 * reached / len(participants), 2)
                                    if participants else None),
            "max_crowd_count": max_crowd,
            "nearest_exit_dist": nearest_exit,
            "sim_seconds": round(sim_seconds, 2),
            "run_aborted": False,
            "abort_reason": None,
        },
        "phase": scenario,
    }


def run_simulation(inputs, config):
    if ((inputs.get("boundary") or {}).get("kind") == "polygon"
            or inputs.get("partitions") or any(c.get("shape") == "circle" for c in inputs.get("columns", []))
            or any(p.get("footprint") for p in inputs.get("placements", []))):
        raise SimulationGeometryError("This venue structure requires the JuPedSim solver. Install or enable JuPedSim before running this layout.")
    report("geometry", engine="builtin-sfm")
    build_walkable_geometry(max(float(inputs.get("width") or 20.0), 5.0),
                            max(float(inputs.get("height") or 15.0), 5.0),
                            simulation_placements(inputs), _obb_corners)
    return qualify_result(_simulate(inputs, config), inputs, config,
                          engine="builtin-sfm", parameters={
                              "dt_s": DT, "seed": config.get("seed", DEFAULT_SEED),
                              "speed_std_mps": config.get("speed_std_mps", 0),
                              "personal_space_scale": config.get("personal_space_scale", 1),
                              "base_speed_m_s": V0,
                              "max_duration_s": run_horizon_s(config),
                          })
