"""
Deterministic Social-Force-Model crowd simulation engine (Module 5 — Flow Analytics).

VenFlo v1 is a rule-based, deterministic engine: no RNG, no ML. The same inputs
always produce the same outputs, so runs are reproducible and explainable.

The engine is pure — it takes plain dicts and returns plain dicts, with no DB
or async I/O — so it can be smoke-tested in a REPL and replayed at will.

Model (simplified Helbing & Molnár 1995 social force model, unit-mass agents):

    F_des = (V0 * ê − v) / TAU                      motive force toward the current waypoint
    F_obs = Σ A_W · exp(−d / B_W) · n̂               wall/placement repulsion (d < R_W)
    F_ped = Σ A_P · exp(−d_ij / B_P) · n̂_ij         pedestrian repulsion (d_ij < R_P)
    v ← v + (F_des + F_obs + F_ped) · DT;  |v| clamped to V_MAX;  x ← x + v · DT

Phase behaviors (Sim_EventPhase):
    Registration  — attendees stream in through the entrance door toward the registration zone
    Lunch Break   — everyone spawned at t=0; food/comfort/exit destinations per zone distribution
    Keynote Rush  — everyone spawned at t=0 at food/comfort/exit anchors, rushing the stage
    Event Close   — everyone spawned at t=0, evacuating to the nearest exit door (feeds RSET)
    (unknown)     — treated as Event Close (safe default)

ASET is a documented v1 approximation: 60 s detection time + linear smoke-fill
growth for a medium-growth fire in a 3 m-ceiling room → ASET = 60 + 0.6·(W·H).
"""

import math
from app.simulation.hazard import Hazard, parse_hazard

# ---------------------------------------------------------------------------
# Constants (documented here for the capstone defense write-up)
# ---------------------------------------------------------------------------
DT = 0.1                  # s per simulation tick
MAX_STEPS = 3000          # 5-minute simulation cap. For evacuations this is a safety
                          # semantic, not just a backstop: agents still inside at the
                          # cap are reported as "did not evacuate" (honest RSET finding).
RECORD_STRIDE = 5         # record a playback frame every 0.5 s of sim time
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
QUEUE_SPACING = 0.8           # m between queue positions — must exceed the SFM
                              # repulsion equilibrium (~0.8 m) or the line jams
BALK_AFTER = 90.0             # s approaching without joining → skip the line (Q15)
BALK_QUEUED_AFTER = 240.0     # s waiting *in* the line before leaving it (Q15)
BALK_SPREAD = 0.4         # ± fraction by which an individual's patience varies.
                          # Lunch Break spawns everyone at t=0, so a single
                          # global threshold expired on the same tick for every
                          # agent still waiting: the whole overflow abandoned the
                          # buffet in one synchronized stampede, which no real
                          # event produces. Derived per agent from the index, so
                          # runs stay reproducible — no RNG enters the engine.
MAX_AGENTS = 600          # hard cap derived from Proj_Occupancy
SQ2 = 1.4142135624        # deterministic jitter constants (√2, √3, √5 are
SQ3 = 1.7320508076        # linearly independent, so (x, y) pairs do not collapse
SQ5 = 2.2360679775        # onto a line and patience does not track position)

ALLOWED_PHASES = ("Registration", "Lunch Break", "Keynote Rush", "Event Close")

# Placement label keywords → zone (matched case-insensitively against label + name)
ZONE_KEYWORDS = {
    "food": ("buffet", "food", "catering", "canteen"),
    "comfort": ("restroom", "comfort", "toilet", "c.r."),
    "registration": ("registration", "reception", "check-in"),
    "stage": ("stage", "platform"),
}

PRIMARY_ZONE = {
    "Registration": "registration",
    "Lunch Break": "food",
    "Keynote Rush": "stage",
    "Event Close": "exit",
}

# ---------------------------------------------------------------------------
# Geometry helpers (duplicated from app/compliance/router.py — keep in sync)
# ---------------------------------------------------------------------------


def _door_center(door, w, h):
    return {
        "bottom": (door["position"], h),
        "top": (door["position"], 0.0),
        "left": (0.0, door["position"]),
        "right": (w, door["position"]),
    }.get(door.get("wall"), (w / 2, h / 2))


def _door_inside_point(door, w, h):
    """Point just inside the room from a door (used as a spawn anchor)."""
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


def _closest_point_on_rect(px, py, rx, ry, rw, rh):
    return (min(max(px, rx), rx + rw), min(max(py, ry), ry + rh))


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


def _largest_remainder(dist, n):
    """Deterministic percentage allocation (largest-remainder method, no RNG)."""
    order = ("food", "comfort", "exit")
    total = sum(dist.get(k, 0.0) for k in order)
    if total <= 0:
        return {"exit": n}
    raw = {k: n * dist.get(k, 0.0) / total for k in order}
    counts = {k: int(math.floor(raw[k])) for k in order}
    leftover = n - sum(counts.values())
    ranked = sorted(order, key=lambda k: (-(raw[k] - counts[k]), order.index(k)))
    for k in ranked[:leftover]:
        counts[k] += 1
    return counts


def _resolve_anchors(width, height, doors, placements, spawn_points, blocked_exits=()):
    """Zone anchor resolution: spawn points → placement labels → geometric fallback.

    `blocked_exits` removes doors from the egress set without changing the
    geometry — a fire-blocked door is still a hole in the wall, it just stops
    being somewhere anyone can leave through.
    """
    blocked = {str(b) for b in (blocked_exits or [])}
    usable = [d for d in doors if str(d.get("id")) not in blocked] or list(doors)
    # Occupants evacuate through ANY egress door, not only ones labelled
    # "exit" — most people leave the way they came in. This previously routed
    # to type == "exit" alone, which disagreed with the compliance engine
    # (it counts entrance + exit for the number-of-exits rule). A venue rated
    # as having two exits was simulated with one, making RSET pessimistic and
    # putting the predicted bottleneck at the wrong door.
    exit_doors = [d for d in usable
                  if str(d.get("type", "")).lower() in ("exit", "entrance")] or usable
    exit_centers = [_door_center(d, width, height) for d in exit_doors]
    entrance = next((d for d in doors if d.get("type") == "entrance"), (doors[0] if doors else None))
    entrance_center = _door_center(entrance, width, height) if entrance else (width / 2, height)

    anchors = {}
    for zone in ("food", "comfort", "registration", "stage"):
        pt = None
        for sp in spawn_points:
            if isinstance(sp, dict) and sp.get("zone") == zone and sp.get("x") is not None:
                pt = (float(sp["x"]), float(sp["y"]))
                break
        if pt is None:
            for p in placements:
                label = f"{p.get('label') or ''} {p.get('name') or ''}".lower()
                if any(k in label for k in ZONE_KEYWORDS[zone]):
                    pt = (p["x"] + p["w"] / 2, p["y"] + p["h"] / 2)
                    break
        if pt is None:
            pt = {
                "registration": entrance_center,
                "stage": (0.5 * width, 0.25 * height),
                "food": (0.8 * width, 0.2 * height),
                "comfort": (0.2 * width, 0.85 * height),
            }[zone]
        anchors[zone] = pt
    return anchors, exit_doors, exit_centers, entrance_center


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
    agent's patience is not correlated with where it happens to stand.
    """
    return 1.0 + (((i + 1) * SQ5 % 1.0) - 0.5) * 2 * BALK_SPREAD


def _grid_spawn(i, w, h):
    """Deterministic grid spawn across the whole venue (Lunch Break)."""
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
    return any(rx <= x <= rx + rw and ry <= y <= ry + rh for (rx, ry, rw, rh) in rects)


def _project_out_of_rect(pt, rects, w, h):
    """Nearest walkable point to pt: points inside a placement rect project to
    the nearest rect edge nudged 0.5 m outward, then clamp to wall margins."""
    x, y = pt
    for (rx, ry, rw, rh) in rects:
        if rx <= x <= rx + rw and ry <= y <= ry + rh:
            l, r, t, b = x - rx, rx + rw - x, y - ry, ry + rh - y
            m = min(l, r, t, b)
            if m == l:
                x = rx - 0.5
            elif m == r:
                x = rx + rw + 0.5
            elif m == t:
                y = ry - 0.5
            else:
                y = ry + rh + 0.5
            break
    return (min(max(x, WALL_MARGIN), w - WALL_MARGIN),
            min(max(y, WALL_MARGIN), h - WALL_MARGIN))


def _queue_slots(service_point, w, h, rects):
    """Queue slot positions along the axis with the longest clear run from the
    asset front (walls/placements end the run) — a desk against a wall forms
    its line along the wall, not into it. Mirrors the jupedsim adapter.
    Returns (slots, post_point)."""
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
        if run > best_run:
            best_axis, best_run = (ax, ay), run
    ux, uy = best_axis
    slots = [_project_out_of_rect(
        (service_point[0] + k * QUEUE_SPACING * ux,
         service_point[1] + k * QUEUE_SPACING * uy), rects, w, h)
        for k in range(QUEUE_SLOTS)]
    post = _project_out_of_rect(
        (service_point[0] - 2.5 * uy, service_point[1] + 2.5 * ux), rects, w, h)
    return slots, post


class _Agent:
    __slots__ = ("x", "y", "vx", "vy", "waypoints", "wi", "sx", "sy",
                 "zone", "wp_since", "done", "exited", "arrived_at", "reached_primary",
                 "q_skip_arrival", "patience")

    def __init__(self, x, y, waypoints, wp_since=0, patience=1.0):
        self.x, self.y = x, y
        self.vx = self.vy = 0.0
        self.waypoints = waypoints  # (x, y, exit_door_index|None, zone_name)
        self.wi = 0
        self.sx, self.sy = x, y
        self.zone = waypoints[0][3] if waypoints else None
        self.wp_since = wp_since  # tick the current waypoint was set
        self.done = False       # arrived at final waypoint
        self.exited = False     # evacuated through an exit door
        self.arrived_at = None  # sim seconds at completion (done or exited)
        self.reached_primary = False
        self.q_skip_arrival = False  # queue-bound: waypoint arrival is queue-managed
        self.patience = patience     # multiplier on the balk thresholds


def _step_agent(ag, w, h, speed, v_max, wall_segs, rects, buckets, exit_doors, tick):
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

    # --- obstacle repulsion: placement rects
    for (rx, ry, rw, rh) in rects:
        if ag.x < rx - R_W or ag.x > rx + rw + R_W or ag.y < ry - R_W or ag.y > ry + rh + R_W:
            continue
        cx, cy = _closest_point_on_rect(ag.x, ag.y, rx, ry, rw, rh)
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
                    f = A_P * math.exp(-d / B_P)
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

    # --- hard collision: project out of placement rects
    for (rx, ry, rw, rh) in rects:
        if rx < nx < rx + rw and ry < ny < ry + rh:
            l, r, t, b = nx - rx, rx + rw - nx, ny - ry, ry + rh - ny
            m = min(l, r, t, b)
            if m == l:
                nx = rx - 0.05
            elif m == r:
                nx = rx + rw + 0.05
            elif m == t:
                ny = ry - 0.05
            else:
                ny = ry + rh + 0.05

    # --- wall clamp (the wall a door waypoint sits on is exempt within its span)
    exempt = None
    if wp[2] is not None:
        door = exit_doors[wp[2]]
        cx, cy = _door_center(door, w, h)
        if abs(nx - cx) <= door["width"] / 2 + 0.2:
            exempt = door.get("wall", "bottom")
    lo_x, hi_x = WALL_MARGIN, w - WALL_MARGIN
    lo_y, hi_y = WALL_MARGIN, h - WALL_MARGIN
    if exempt == "bottom":
        hi_y = h
    elif exempt == "top":
        lo_y = 0.0
    elif exempt == "left":
        lo_x = 0.0
    elif exempt == "right":
        hi_x = w
    ag.x, ag.y = min(max(nx, lo_x), hi_x), min(max(ny, lo_y), hi_y)

    # --- door crossing → evacuated
    if wp[2] is not None:
        door = exit_doors[wp[2]]
        cx, cy = _door_center(door, w, h)
        if abs(ag.x - cx) <= door["width"] / 2 + 0.25:
            wall = door.get("wall", "bottom")
            beyond = {
                "bottom": ag.y >= h - 0.15,
                "top": ag.y <= 0.15,
                "left": ag.x <= 0.15,
                "right": ag.x >= w - 0.15,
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
    # machinery owns their waypoint progression.
    if wp[2] is None and not ag.q_skip_arrival:
        d_target = math.hypot(wp[0] - ag.x, wp[1] - ag.y)
        radius = min(ZONE_RADIUS + ARRIVAL_GROWTH * (tick - ag.wp_since), ZONE_CROWD_RADIUS)
        if d_target < radius or (near_done and d_target < ZONE_CROWD_RADIUS):
            ag.wi += 1
            ag.wp_since = tick
            if ag.wi < len(ag.waypoints):
                ag.zone = ag.waypoints[ag.wi][3]
            else:
                ag.done = True


def _zone_dist2(x, y, anchors):
    return min((x - ax) ** 2 + (y - ay) ** 2 for ax, ay in anchors.values())


def _centers_dist2(x, y, centers):
    """Squared distance to the nearest point in a list of centers."""
    return min((x - ax) ** 2 + (y - ay) ** 2 for ax, ay in centers)


def _zone_snapshot(agents, anchors, exit_centers, t):
    """Count agents per zone at sim time t (for the Charts tab time series)."""
    zone_counts = {z: 0 for z in ("food", "comfort", "registration", "stage", "exit")}
    for ag in agents:
        if ag.exited:
            continue
        for z in ("food", "comfort", "registration", "stage"):
            if _zone_dist2(ag.x, ag.y, {z: anchors[z]}) <= ZONE_CROWD_RADIUS ** 2:
                zone_counts[z] += 1
                break
        if _centers_dist2(ag.x, ag.y, exit_centers) <= ZONE_CROWD_RADIUS ** 2:
            zone_counts["exit"] += 1
    return {"t": round(t, 2), "active": sum(1 for ag in agents if not ag.exited),
            "zones": zone_counts}


def _empty_result(w, h, gx, gy, phase, anchors, exit_centers, hazard=None):
    return {
        "heatmap": {"grid": [0.0] * (gx * gy), "gx": gx, "gy": gy, "cell": CELL, "max": 0.0},
        "timesteps": {"frames": [], "dt": DT, "stride": RECORD_STRIDE},
        "per_minute": [],
        "zone_anchors": {**anchors, "exits": [list(c) for c in exit_centers]},
        "bottleneck": None,
        "metrics": {
            "agent_count": 0, "requested_occupancy": 0,
            "spawn_failed_count": 0, "ejected_count": 0,
            "reached_count": 0, "exited_count": 0,
            "rset": None, "rset_travel": None,
            "rset_delay": hazard.delay_seconds if hazard else 0.0,
            "aset": round(60 + 0.6 * w * h, 2),
            "aset_model": "placeholder-linear-area",
            "avg_time_to_zone": None, "crowd_reach_percent": None,
            "max_crowd_count": None, "nearest_exit_dist": None,
            "sim_seconds": 0.0,
        },
        "hazard": hazard.to_dict() if hazard else Hazard().to_dict(),
        "phase": phase,
    }


def run_simulation(inputs, config):
    """Run a deterministic SFM simulation. Returns plain dicts/JSON-safe values."""
    w = max(float(inputs.get("width") or 20.0), 5.0)
    h = max(float(inputs.get("height") or 15.0), 5.0)
    doors = list(inputs.get("doors") or [])
    placements = list(inputs.get("placements") or [])
    if not doors:
        # Default blueprint (mirrors app/compliance/router.py default fallback)
        doors = [
            {"id": "d1", "wall": "bottom", "position": w / 2, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "top", "position": w * 0.75, "width": 0.91, "type": "exit"},
        ]

    phase = str(config.get("phase") or "Event Close")
    if phase not in ALLOWED_PHASES:
        phase = "Event Close"
    dist = {k: max(0.0, float((config.get("zone_distribution") or {}).get(k) or 0.0))
            for k in ("food", "comfort", "exit")}
    mult = min(3.0, max(0.25, float(config.get("speed_multiplier") or 1.0)))
    # ---- hazard scenario (fire / earthquake): configuration over this same
    # engine, never a separate model. See app/simulation/hazard.py.
    hazard = parse_hazard(config.get("hazard"))
    mult = max(0.25, min(3.0, mult * hazard.speed_modifier))
    spawn_points = list(config.get("spawn_points") or [])
    requested_occupancy = max(int(inputs.get("occupancy") or 0), 0)
    n = min(requested_occupancy, MAX_AGENTS)

    speed = V0 * mult
    v_max = V_MAX_FACTOR * speed
    gx, gy = max(1, int(math.ceil(w / CELL))), max(1, int(math.ceil(h / CELL)))

    anchors, exit_doors, exit_centers, entrance_center = _resolve_anchors(
        w, h, doors, placements, spawn_points, hazard.blocked_exits)

    if n == 0:
        return _empty_result(w, h, gx, gy, phase, anchors, exit_centers)

    rects = [(float(p["x"]), float(p["y"]), float(p["w"]), float(p["h"])) for p in placements]
    wall_segs = _wall_segments(w, h, doors)

    # ------------------------------------------------------------------ agents
    agents, pending = [], []  # pending: [(spawn_tick, agent)] for Registration streaming
    primary = PRIMARY_ZONE[phase]
    queue = None             # {"slots", "post" (4-tuple waypoint), "service", "zone"}
    queue_list = []          # agent refs, front first
    head_clock = None        # sim seconds when the current head reached the front
    qstate = {}              # id(ag) -> {"joined", "served", "balked"}

    if phase == "Registration":
        # Queue at the registration desk (survey Q7/Q9/Q15 calibration):
        # agents stream in, line up at the asset front, are served every
        # SERVICE_REGISTRATION seconds, then step aside to the post point.
        entrance = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        bx, by = _door_inside_point(entrance, w, h)
        queue_slots, post_point = _queue_slots(
            _project_out_of_rect(anchors["registration"], rects, w, h), w, h, rects)
        queue = {"slots": queue_slots,
                 "post": (*post_point, None, "registration"),
                 "service": SERVICE_REGISTRATION, "zone": "registration"}
        for i in range(n):
            tx, ty = _jitter_around((bx, by), i, w, h, spread=0.6)
            ag = _Agent(tx, ty, [(*queue_slots[0], None, "registration")],
                        patience=_patience_factor(i))
            ag.q_skip_arrival = True
            pending.append((int(i * 1.2), ag))
            qstate[id(ag)] = {"joined": False, "served": False, "balked": False}
        # NOTE: pending agents' wp_since is set to their spawn tick at activation
        # (see the main loop) so late-streaming agents do not inherit a huge
        # arrival-radius bonus from the run start.
    else:
        counts = _largest_remainder(dist, n)
        if phase == "Lunch Break":
            # food bucket queues at the buffet; served/balked agents move on
            # to the comfort room (survey Q9/Q15)
            food_slots, _food_post = _queue_slots(
                _project_out_of_rect(anchors["food"], rects, w, h), w, h, rects)
            queue = {"slots": food_slots,
                     "post": (anchors["comfort"][0], anchors["comfort"][1], None, "comfort"),
                     "service": SERVICE_FOOD, "zone": "food"}
        for i in range(n):
            if i < counts.get("food", 0):
                bucket = "food"
            elif i < counts.get("food", 0) + counts.get("comfort", 0):
                bucket = "comfort"
            else:
                bucket = "exit"
            if phase == "Lunch Break":
                x, y = _grid_spawn(i, w, h)
                if bucket == "food":
                    wps = [(*queue["slots"][0], None, "food")]
                elif bucket == "comfort":
                    wps = [(anchors["comfort"][0], anchors["comfort"][1], None, "comfort")]
                else:
                    ex, ey, ei = _nearest_exit(x, y, exit_centers)
                    wps = [(ex, ey, ei, "exit")]
            elif phase == "Keynote Rush":
                anchor = {"food": anchors["food"], "comfort": anchors["comfort"],
                          "exit": entrance_center}[bucket]
                x, y = _jitter_around(anchor, i, w, h)
                wps = [(anchors["stage"][0], anchors["stage"][1], None, "stage")]
            else:  # Event Close
                anchor = {"food": anchors["food"], "comfort": anchors["comfort"],
                          "exit": entrance_center}[bucket]
                x, y = _jitter_around(anchor, i, w, h)
                ex, ey, ei = _nearest_exit(x, y, exit_centers)
                wps = [(ex, ey, ei, "exit")]
            ag = _Agent(x, y, wps, patience=_patience_factor(i))
            if phase == "Lunch Break" and bucket == "food":
                ag.q_skip_arrival = True
                qstate[id(ag)] = {"joined": False, "served": False, "balked": False}
            agents.append(ag)

    # primary-zone proximity check (per tick, for Far_MaxCrowdCount)
    primary_centers = (exit_centers if primary == "exit"
                       else [anchors[primary]])

    # ---------------------------------------------------------------- main loop
    heatmap_acc = [0.0] * (gx * gy)
    frames, frame_numbers = [], 0
    record_every = RECORD_STRIDE
    per_minute = []
    max_crowd = 0
    best_cell = None  # bottleneck: (count, cell_index, tick)
    sim_seconds = 0.0

    for tick in range(1, MAX_STEPS + 1):
        while pending and pending[0][0] <= tick:
            ag = pending.pop(0)[1]
            ag.wp_since = tick  # arrival-radius clock starts at activation
            agents.append(ag)
        if not agents and not pending:
            break

        # spatial hash over everyone still in the room
        buckets = {}
        for ag in agents:
            if not ag.exited:
                buckets.setdefault((int(ag.x), int(ag.y)), []).append(ag)

        # queue line: joined agents shift up to their current slot; approaching
        # agents steer toward the current tail (survey-calibrated queue model)
        if queue is not None:
            for idx, ag in enumerate(queue_list):
                if not ag.done and not ag.exited:
                    ag.waypoints[ag.wi] = (*queue["slots"][min(idx, QUEUE_SLOTS - 1)], None, queue["zone"])
            tail_slot = queue["slots"][min(len(queue_list), QUEUE_SLOTS - 1)]
            for ag in agents:
                if ag.done or ag.exited:
                    continue
                st = qstate.get(id(ag))
                if st is not None and not st["joined"] and not st["served"] and not st["balked"]:
                    ag.waypoints[ag.wi] = (*tail_slot, None, queue["zone"])

        for ag in agents:
            if ag.done or ag.exited:
                continue
            _step_agent(ag, w, h, speed, v_max, wall_segs, rects, buckets, exit_doors, tick)
            if ag.exited:
                ag.arrived_at = tick * DT
                ag.reached_primary = (primary == "exit")
            elif ag.done:
                ag.arrived_at = tick * DT
                ag.reached_primary = (primary != "exit")
            # Forced completion: an agent jammed for 4+ min of sim time is part of
            # the crowd in reality (people do reach the buffet); the jam is an
            # artifact of soft repulsion. Event Close is exempt — exit doors must
            # be physically crossed for RSET to stay honest. Joined queue agents
            # are exempt too (waiting in line is their purpose, not a jam).
            elif (phase != "Event Close") and (tick - ag.wp_since) * DT >= FORCED_AFTER \
                    and not qstate.get(id(ag), {}).get("joined", False):
                ag.arrived_at = tick * DT
                ag.reached_primary = (primary != "exit")
                ag.done = True

        # queue joins, balking (survey Q15), and head service
        if queue is not None:
            for ag in agents:
                if ag.done or ag.exited:
                    continue
                st = qstate.get(id(ag))
                if st is None or st["joined"] or st["served"] or st["balked"]:
                    continue
                # only join when a slot is free — overflow waits at the tail
                # and eventually balks (survey Q15), never queueing forever
                if len(queue_list) >= QUEUE_SLOTS:
                    continue
                tail_slot = queue["slots"][min(len(queue_list), QUEUE_SLOTS - 1)]
                if math.hypot(ag.x - tail_slot[0], ag.y - tail_slot[1]) < 1.0:
                    st["joined"] = True
                    st["joined_at"] = tick
                    queue_list.append(ag)
            for ag in agents:
                if ag.done or ag.exited:
                    continue
                st = qstate.get(id(ag))
                if st is None or st["served"] or st["balked"]:
                    continue
                if st["joined"]:
                    # waited in line for ~4 min — leave it (survey Q15)
                    if (tick - st.get("joined_at", tick)) * DT >= BALK_QUEUED_AFTER * ag.patience:
                        st["balked"] = True
                        ag.q_skip_arrival = False
                        ag.wi = 0
                        ag.waypoints = [queue["post"]]
                        ag.wp_since = tick
                        if ag in queue_list:
                            queue_list.remove(ag)
                    continue
                if (tick - ag.wp_since) * DT >= BALK_AFTER * ag.patience:
                    # never accepted into the line — leave it (survey Q15)
                    st["balked"] = True
                    ag.q_skip_arrival = False
                    ag.wi = 0
                    ag.waypoints = [queue["post"]]
                    ag.wp_since = tick
            if queue_list:
                head = queue_list[0]
                if math.hypot(head.x - queue["slots"][0][0],
                              head.y - queue["slots"][0][1]) < 1.2:
                    if head_clock is None:
                        head_clock = tick * DT
                    elif tick * DT - head_clock >= queue["service"]:
                        qstate[id(head)]["served"] = True
                        head.q_skip_arrival = False
                        head.wi = 0
                        head.waypoints = [queue["post"]]
                        head.wp_since = tick
                        queue_list.pop(0)
                        head_clock = None
                else:
                    head_clock = None

        # peak crowd within the primary zone (every tick; crowd-footprint radius)
        cnt = sum(1 for ag in agents
                  if not ag.exited and _centers_dist2(ag.x, ag.y, primary_centers) <= ZONE_CROWD_RADIUS ** 2)
        if cnt > max_crowd:
            max_crowd = cnt

        # bottleneck: highest simultaneous cell occupancy (exact, every tick)
        for (bx, by), lst in buckets.items():
            if len(lst) > (best_cell[0] if best_cell else 0):
                best_cell = (len(lst), bx, by, tick)

        # recorded frame for playback + heatmap accumulation
        if tick % record_every == 0:
            frame = []
            for ag in agents:
                if ag.exited:
                    continue
                frame += [round(ag.x, 2), round(ag.y, 2)]
                idx = int(ag.y) * gx + int(ag.x)
                if 0 <= idx < gx * gy:
                    heatmap_acc[idx] += 1.0
            frames.append(frame)
            frame_numbers += len(frame)
            if frame_numbers > RECORD_BUDGET:
                record_every = min(record_every * 2, 40)  # adaptive stride cap for stuck runs

        # crowd snapshot for the Charts tab (every 5 s of sim time)
        if tick % 50 == 0:
            per_minute.append(_zone_snapshot(agents, anchors, exit_centers, tick * DT))

        sim_seconds = tick * DT
        if all(ag.done or ag.exited for ag in agents) and not pending:
            break

    # final snapshot so short runs still get a data point at the end
    if not per_minute or per_minute[-1]["t"] < sim_seconds:
        per_minute.append(_zone_snapshot(agents, anchors, exit_centers, sim_seconds))

    # ------------------------------------------------------------------ metrics
    finished = [ag for ag in agents if ag.done or ag.exited]
    exited = [ag for ag in agents if ag.exited]
    reached = sum(1 for ag in agents if ag.reached_primary)
    arrival_times = [ag.arrived_at for ag in finished if ag.arrived_at is not None]

    avg_time = round(sum(arrival_times) / len(arrival_times), 2) if arrival_times else None
    # RSET = last exit time (evacuation phases only); None when nobody evacuated,
    # so non-evacuation phases never produce a misleading RSET-vs-ASET verdict.
    rset = round(max(ag.arrived_at for ag in exited), 2) if exited else None
    nearest_exit = (
        round(sum(min(math.hypot(ag.sx - cx, ag.sy - cy) for cx, cy in exit_centers)
                   for ag in agents) / n, 2)
    )

    samples = max(1, len(frames))
    grid = [round(v / samples, 2) for v in heatmap_acc]
    grid_max = max(grid) if grid else 0.0
    bottleneck = None
    if best_cell:
        bx, by = min(best_cell[1], gx - 1), min(best_cell[2], gy - 1)
        cx, cy = (bx + 0.5) * CELL, (by + 0.5) * CELL
        near = min(anchors, key=lambda z: (cx - anchors[z][0]) ** 2 + (cy - anchors[z][1]) ** 2)
        bottleneck = {"cell": [round(cx, 2), round(cy, 2)], "count": best_cell[0],
                      "zone": near, "step": best_cell[3]}

    return {
        "heatmap": {"grid": grid, "gx": gx, "gy": gy, "cell": CELL, "max": round(grid_max, 2)},
        "timesteps": {"frames": frames, "dt": DT, "stride": record_every},
        "per_minute": per_minute,
        "zone_anchors": {**anchors, "exits": [list(c) for c in exit_centers]},
        "bottleneck": bottleneck,
        "metrics": {
            "agent_count": n,
            "requested_occupancy": requested_occupancy,
            # Builtin engine spawns on a deterministic grid and has no soft-wall
            # ejection path, so these are structurally zero — reported anyway so
            # both engines return an identical contract.
            "spawn_failed_count": 0,
            "ejected_count": 0,
            "reached_count": reached,
            "exited_count": len(exited),
            # Travel time only — what the model measured.
            "rset_travel": rset,
            # Fire engineering defines RSET as detection + alarm + pre-movement
            # + travel. The engine measures travel; the hazard supplies the rest,
            # and both are reported so neither is hidden inside the other.
            "rset": round(rset + hazard.delay_seconds, 2) if rset is not None else None,
            "rset_delay": hazard.delay_seconds,
            "aset": round(60 + 0.6 * w * h, 2),
            "aset_model": "placeholder-linear-area",  # NOT a fire model — see SIMULATION-ENGINE.md
            "avg_time_to_zone": avg_time,
            "crowd_reach_percent": round(100.0 * reached / n, 2),
            "max_crowd_count": max_crowd,
            "nearest_exit_dist": nearest_exit,
            "sim_seconds": round(sim_seconds, 2),
        },
        "hazard": hazard.to_dict(),
        "phase": phase,
    }
