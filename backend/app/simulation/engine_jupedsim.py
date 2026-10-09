"""
JuPedSim adapter — academically validated pedestrian dynamics engine.

Wraps JuPedSim (Forschungszentrum Jülich, https://www.jupedsim.org) behind the
SAME contract as the builtin `engine.py`: `run_simulation(inputs, config) -> dict`,
so the router can swap engines transparently and the frontend needs no changes.

- Model: Helbing & Molnár Social Force Model (jps.SocialForceModel,
  DOI 10.1038/35035023) for all phases — matches the manuscript KB's
  "Agent-Based Model using Social Force Model" claim. (The project KB's
  model comparison prefers velocity models at normal densities, but CFSM
  deadlocks in dense gathering scenarios — see the validation notes.)
  The two queue scenarios (Arrival, Circulation) soften the body-contact
  stiffness 20x: the published k=1.2e5 with an explicit 0.01-0.02 s step
  diverges on the transient overlaps a packing queue produces and flings
  agents through the walls. The social/motive forces are untouched.
- Internal dt = 0.01 s for Evacuation and Arrival (SFM is numerically stiff
  with packed bodies at 0.1), 0.02 s for the other scenarios, so every
  builtin semantic maps 1:1; frames are recorded every 0.5 s of sim time —
  the same playback stride as the builtin.
- Deterministic: fixed seeds, single-threaded C++ core, no RNG elsewhere.
- Pure module: no DB, no async I/O — same purity contract as engine.py.

Seating parity: occupants sit in the seats their assets declare
(Asset_BehaviorRules, KB Table 10) exactly as the builtin engine does. An
occupant that is seated and static is NOT handed to the jupedsim core at all
(and is removed from it the moment it sits back down) — it is carried as a
fixed point that is appended to every recorded frame, so the playback shows the
seated crowd while the physics, the heatmap, the bottleneck and the peak-crowd
metrics see only the walkers. That mirrors the builtin engine, which drops
seated agents from its spatial hash for the same reason.

Geometry: the room rect minus placement footprints (shapely polygon with
holes, rotated placements cut out as rotated polygons);
exit stages are 0.3 m-deep boxes floating just INSIDE each exit door opening
with a gap from the wall (jupedsim requires exits fully inside the walkable
area — flush or straddling stages fail). Zone anchors often sit inside
placement rects — they are projected to the nearest walkable point for
waypoint stages, but the OUTPUT `zone_anchors` stays unprojected for
frontend-marker parity with the builtin engine.
"""

import importlib.metadata
import logging
import math

import jupedsim as jps
from jupedsim.serialization import TrajectoryWriter
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

# Contract source + reusable pure helpers/constants (no circular imports)
from app.simulation.engine import (
    ARRIVAL_GROWTH, CELL, DT, FORCED_AFTER, MAX_AGENTS, MAX_STEPS, _append_seat,
    RECORD_BUDGET, RECORD_STRIDE, SEAT_ARRIVAL_RADIUS, SEAT_RADIUS, V0,
    WALL_MARGIN, ZONE_CROWD_RADIUS, ZONE_RADIUS,
    # Queue model — imported rather than restated so the two engines cannot
    # drift into simulating different crowds from the same inputs.
    BALK_AFTER, BALK_QUEUED_AFTER, DWELL_DEFAULT, QUEUE_SLOTS, QUEUE_SPACING,
    SERVICE_FOOD, SERVICE_REGISTRATION,
    # Asset-driven rework (Tasks 1–4): the shared scenario vocabulary, the
    # zone/asset resolver and its placement/queue helpers.
    ACTIVITY_ZONES, SCENARIO_BUCKETS,
    _centers_dist2, _door_inside_point, _empty_result, _grid_spawn, _jitter_around,
    _nearest_exit, _obb_corners, _patience_factor, _primary_zone, _seat_ring,
    _zone_payload, assign_nearest, booth_sequence, holding_positions,
    normalize_distribution, phase_buckets, placement_behavior, resolve_scenario,
    resolve_zone_anchors, seat_order,
)

logger = logging.getLogger("simulation")

# Logic-tick mapping: 10 internal iterations (dt 0.01) = 1 logic tick (0.1 s)
ITERS_PER_TICK = 10
FRAME_ITERS = RECORD_STRIDE * ITERS_PER_TICK       # 50 → a frame every 0.5 s sim
MAX_ITERATIONS = MAX_STEPS * ITERS_PER_TICK        # 30,000 → 300 s (5-min cap)
ARRIVAL_GROWTH_PER_SEC = ARRIVAL_GROWTH / DT       # 0.15 m/s (builtin: 0.015 m/tick)
STREAM_SLOTS = 12                                  # distinct entry points just inside the
                                                   # door; attendees cycle through them as
                                                   # they stream in and walk off. The
                                                   # per-agent stagger itself is the
                                                   # builtin formula (occupant i activates
                                                   # at tick int(i * 1.2)) in the loop.
SEED = 42
AGENT_RADIUS = 0.25
SPAWN_CLEARANCE = 0.35     # m an agent must keep from the geometry when it is
                           # PLACED (jupedsim's own packer enforces the same via
                           # distance_to_polygon). SFM's walls are soft: agents
                           # that start closer than this get pushed through the
                           # boundary under crowd pressure and are lost as
                           # `ejected_count`, which is a failed run, not a result.
SPAWN_SPACING = 0.6        # m an unseated occupant must keep from a seated one —
                           # jps.distribute_by_number only spaces the agents it
                           # places itself, so the seats have to be carved out.
EXIT_RADIUS = 1.0          # m from the exit-stage center → agent has evacuated
                           # (an agent can move ~0.4 m per logic tick, so the
                           # radius must exceed that to catch it before the wall)
ENGINE_MODEL = "social-force-model"

# Queue model — calibrated from the Event Attendees Survey (n = 46,
# KB appendix 32: "dwell times at entrances/food areas ... directly inform the
# parameters of VenFlo's Social Force Model"):
#   Q7/Q9 (dominant 5-15 min dwell buckets)  → per-person service times
#   Q15 (67.4% avoid long queues)            → balk after BALK_AFTER seconds
# The values themselves live in app/simulation/engine.py and are imported
# above, so the two engines cannot drift into different crowds.

# deterministic position nudges when add_agent hits the proximity constraint
NUDGE_OFFSETS = ((0.55, 0.0), (-0.55, 0.0), (0.0, 0.55), (0.0, -0.55),
                 (0.55, 0.55), (-0.55, 0.55), (0.55, -0.55), (-0.55, -0.55))

try:
    JPS_VERSION = importlib.metadata.version("jupedsim")
except importlib.metadata.PackageNotFoundError:
    JPS_VERSION = "unknown"

ENGINE_NAME = f"jupedsim-{JPS_VERSION}"


class _MemTrajectoryWriter(TrajectoryWriter):
    """In-memory frame collector (KB custom-serialization.md pattern, no file).

    Records one flat [x1,y1,x2,y2,...] array per frame (2-decimal meter coords)
    for every agent currently in the simulation — the exact playback format the
    frontend expects. Stride doubles when the RECORD_BUDGET is exceeded.
    """

    def __init__(self, every_nth_frame=FRAME_ITERS, iters_per_tick=ITERS_PER_TICK):
        if every_nth_frame < 1:
            raise TrajectoryWriter.Exception("'every_nth_frame' must be > 0")
        self._every_nth_frame = every_nth_frame
        self._iters_per_tick = iters_per_tick
        self._cap = every_nth_frame * 8
        self.frames = []
        self.frame_ticks = []
        self.total_numbers = 0
        # Seated occupants are not jupedsim agents. Their fixed positions are
        # appended to the tail of every frame so the playback shows them, while
        # `walking_lens[i]` marks where the walkers end in frames[i] — density
        # aggregation reads only that prefix.
        self.static = []
        self.walking_lens = []

    def begin_writing(self, simulation):
        pass

    def write_iteration_state(self, simulation):
        if simulation.iteration_count() % self._every_nth_frame != 0:
            return
        frame = []
        for agent in simulation.agents():
            pos = agent.position
            frame += [round(pos[0], 2), round(pos[1], 2)]
        self.walking_lens.append(len(frame))
        frame += self.static
        self.frames.append(frame)
        self.frame_ticks.append(simulation.iteration_count() // self._iters_per_tick)
        self.total_numbers += len(frame)

    def seat(self, x, y):
        """An occupant sat down: from the next frame on it is a static point."""
        self.static += [round(x, 2), round(y, 2)]

    def every_nth_frame(self):
        return self._every_nth_frame

    def double_stride(self):
        self._every_nth_frame = min(self._every_nth_frame * 2, self._cap)


# ---------------------------------------------------------------------------
# Geometry
# ---------------------------------------------------------------------------

def _build_geometry(w, h, placements):
    """Walkable area = room minus placement footprints (shapely), with cleanup.

    Placements are cut out as their ROTATED footprint — the shape the canvas
    draws — so a turned stage is an obstacle the crowd walks around exactly as
    the planner sees it.
    """
    room = box(0.0, 0.0, w, h)
    holes = []
    for p in placements:
        corners = _obb_corners(float(p["x"]), float(p["y"]), float(p["w"]),
                               float(p["h"]), float(p.get("rotation") or 0))
        hole = Polygon(corners).intersection(room)
        if not hole.is_empty and hole.area > 1e-9:
            holes.append(hole)
    try:
        walkable = room.difference(unary_union(holes)) if holes else room
        walkable = walkable.buffer(0)  # cleans degenerate hole boundaries
        if walkable.geom_type == "MultiPolygon":
            # a hole spanning wall-to-wall splits the venue: keep the largest part
            walkable = max(walkable.geoms, key=lambda g: g.area)
        if walkable.is_empty or walkable.area < 1.0:
            raise ValueError("walkable area too small")
        return walkable, holes
    except Exception:
        logger.warning("Invalid geometry from placements — falling back to the bare room")
        return room, []


def _clamp_room(pt, w, h):
    return (min(max(pt[0], WALL_MARGIN), w - WALL_MARGIN),
            min(max(pt[1], WALL_MARGIN), h - WALL_MARGIN))


def _project(pt, walkable, holes, w, h):
    """Snap a point into the walkable area (jupedsim raises on outside agents).

    Points inside OR ON a placement-hole boundary (shapely covers() accepts
    boundary points but jupedsim's navmesh rejects them) project to the
    nearest boundary point nudged 0.5 m outward — away from the hole
    centroid; anything else clamps to the wall margins; final fallback is a
    guaranteed-inside representative point of the walkable area.
    """
    p = Point(pt)
    if walkable.covers(p) and all(hole.distance(p) > 1e-6 for hole in holes):
        return pt
    for hole in holes:
        if hole.contains(p) or hole.distance(p) <= 1e-6:
            near = hole.exterior.interpolate(hole.exterior.project(p))
            c = hole.centroid
            dx, dy = near.x - c.x, near.y - c.y
            d = math.hypot(dx, dy) or 1.0
            out = _clamp_room((near.x + 0.5 * dx / d, near.y + 0.5 * dy / d), w, h)
            if walkable.covers(Point(out)) and all(hole.distance(Point(out)) > 1e-6 for hole in holes):
                return out
    out = _clamp_room(pt, w, h)
    if walkable.covers(Point(out)):
        return out
    rep = walkable.representative_point()
    return (float(rep.x), float(rep.y))


def _exit_stage_polygon(door, w, h):
    """0.3 m-deep exit-stage box just INSIDE the door opening.

    Empirically verified (jps_exit_test): exit stages must FLOAT fully inside
    the walkable area with a gap from the wall — flush-inside stages never
    trigger removal and boundary-straddling stages raise ("not inside walkable
    area"). The KB getting-started Wuppertal exit uses the same floating style.
    """
    p, hw = door["position"], door["width"] / 2
    lo = max(0.15, p - hw + 0.05)
    hi = min({"bottom": w - 0.15, "top": w - 0.15, "left": h - 0.15, "right": h - 0.15}[door.get("wall", "bottom")], p + hw - 0.05)
    if hi <= lo:  # door narrower than the inset: center a minimal box
        mid = min(max(p, 0.15), {"bottom": w, "top": w, "left": h, "right": h}[door.get("wall", "bottom")] - 0.15)
        lo, hi = mid - 0.2, mid + 0.2
    return {
        "bottom": box(lo, h - 0.45, hi, h - 0.15),
        "top": box(lo, 0.15, hi, 0.45),
        "left": box(0.15, lo, 0.45, hi),
        "right": box(w - 0.45, lo, w - 0.15, hi),
    }.get(door.get("wall", "bottom"))


def _queue_slots(service_point, walkable, holes, w, h):
    """Queue slot positions extending from the asset front.

    The queue axis is the wall-aligned direction with the LONGEST clear run
    from the service point (stopping at walls/placements) — so a desk against
    a wall forms its line along the wall, not into it. Returns (slots, post)
    where slots[0] is the service position and post is 2.5 m perpendicular to
    the axis — served and balked agents walk there (registration) or onward.
    """
    best_axis, best_run = (1.0, 0.0), -1.0
    for ax, ay in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        run, x, y = 0.0, service_point[0], service_point[1]
        while run < max(w, h) + 2.0:
            x += 0.25 * ax
            y += 0.25 * ay
            run += 0.25
            p = Point((x, y))
            if not walkable.covers(p) or any(hole.contains(p) for hole in holes):
                break
        if run > best_run:
            best_axis, best_run = (ax, ay), run
    ux, uy = best_axis
    slots = [
        _project((service_point[0] + k * QUEUE_SPACING * ux,
                  service_point[1] + k * QUEUE_SPACING * uy),
                 walkable, holes, w, h)
        for k in range(QUEUE_SLOTS)
    ]
    post = _project((service_point[0] - 2.5 * uy, service_point[1] + 2.5 * ux),
                    walkable, holes, w, h)
    return slots, post


def _standing_positions(walkable, taken, count):
    """Deterministic positions for occupants the seating plan cannot hold.

    jupedsim's own seeded packer does the placing, so the model's minimum
    spacing and its clearance from the geometry both hold; candidates that
    would land on a seated occupant are then rejected, because the packer only
    spaces the agents IT places and seated occupants are not among them.
    Without that rejection a standing occupant is dropped onto a chair, the
    add-time nudge walks it into the furniture, and SFM's soft walls eject it —
    a lost agent that shows up as a failed run rather than a result.
    """
    if count <= 0:
        return []
    if taken:
        limit = SPAWN_SPACING ** 2
        for factor in (3, 6, 12):
            candidates = _distribute(walkable, min(count * factor, 2000),
                                     distance_to_polygon=SPAWN_CLEARANCE)
            if candidates is None:
                break
            kept = [p for p in candidates
                    if all((p[0] - sx) ** 2 + (p[1] - sy) ** 2 >= limit for sx, sy in taken)]
            if len(kept) >= count:
                return kept[:count]
        logger.warning("standing occupants could not be kept clear of the seats "
                       "(%d needed) - falling back to a plain distribution", count)
    return _distribute(walkable, count, distance_to_polygon=SPAWN_CLEARANCE)


def _distribute(polygon, n, distance_to_polygon=0.2):
    """Seeded jupedsim distribution; relaxes the minimum spacing on failure."""
    for spacing in (0.5, 0.45, 0.4, 0.35):
        try:
            return list(jps.distribute_by_number(
                polygon=polygon, number_of_agents=n,
                distance_to_agents=spacing, distance_to_polygon=distance_to_polygon,
                seed=SEED,
            ))
        except Exception:
            continue
    logger.warning("distribute_by_number failed — falling back to jitter spawn")
    return None


def _snapshot(agents_now, anchors, assets, exit_centers, t, seated=0):
    """Crowd snapshot every 5 s (builtin `_zone_snapshot` parity, jupedsim agents).

    `agents_now` is the walking crowd only — seated occupants were never handed
    to the core — so the seated head count is passed in alongside it.
    Membership is proximity to ANY anchor of the zone (several buffets are one
    "food" zone), falling back to the primary anchor when no asset anchors it;
    the zone list matches the builtin's ACTIVITY_ZONES + exit."""
    zone_counts = {z: 0 for z in (*ACTIVITY_ZONES, "exit")}
    for ag in agents_now:
        x, y = ag.position
        for z in ACTIVITY_ZONES:
            if _centers_dist2(x, y, assets.get(z) or [anchors[z]]) <= ZONE_CROWD_RADIUS ** 2:
                zone_counts[z] += 1
                break
        if _centers_dist2(x, y, exit_centers) <= ZONE_CROWD_RADIUS ** 2:
            zone_counts["exit"] += 1
    return {"t": round(t, 2), "active": len(agents_now), "seated": seated,
            "zones": zone_counts}


def _build_seats(placements, walkable, holes, w, h):
    """Builtin `build_seats` with jupedsim's walkable-area projection.

    Identical ring geometry (`_seat_ring`); only the "snap the point somewhere
    legal" step differs, because jupedsim rejects agents that are not strictly
    inside the navmesh."""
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
            _append_seat(seats, _project(pt, walkable, holes, w, h))
    return seats


def run_simulation(inputs, config):
    """Run the JuPedSim SFM simulation. Returns the builtin contract dict."""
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

    # `phase` stays the stored/legacy tag; `scenario` is the canonical
    # vocabulary every branch below dispatches on (builtin `engine.py` parity:
    # legacy Registration/Lunch Break/Keynote Rush/Event Close names resolve
    # through the shared alias table).
    phase = str(config.get("phase") or "Event Close")
    scenario = resolve_scenario(phase)
    dist = normalize_distribution(config.get("zone_distribution"))
    mult = min(3.0, max(0.25, float(config.get("speed_multiplier") or 1.0)))
    spawn_points = list(config.get("spawn_points") or [])
    requested_occupancy = max(int(inputs.get("occupancy") or 0), 0)
    n = min(requested_occupancy, MAX_AGENTS)

    gx, gy = max(1, int(math.ceil(w / CELL))), max(1, int(math.ceil(h / CELL)))

    # Shared asset-driven resolver: anchors, per-activity asset lists and the
    # source provenance ("asset" / "override" / "fallback") both engines and
    # the payload agree on.
    resolved = resolve_zone_anchors(w, h, doors, placements, spawn_points)
    anchors, assets = resolved["zones"], resolved["assets"]
    sources = resolved["sources"]
    exit_doors, exit_centers = resolved["exit_doors"], resolved["exit_centers"]
    zone_sources, zone_assets = _zone_payload(scenario, resolved)

    if n == 0:
        result = _empty_result(w, h, gx, gy, scenario, anchors, exit_centers, resolved)
        result["engine"] = ENGINE_NAME
        result["engine_model"] = ENGINE_MODEL
        return result

    # ---------------------------------------------------------------- geometry
    walkable, holes = _build_geometry(w, h, placements)
    rects = [(float(p["x"]), float(p["y"]), float(p["w"]), float(p["h"]),
              float(p.get("rotation") or 0)) for p in placements]
    waypoints = {z: _project(anchors[z], walkable, holes, w, h) for z in ACTIVITY_ZONES}
    counts = phase_buckets(scenario, dist, n)
    primary = _primary_zone(scenario, counts)
    primary_centers = (exit_centers if primary == "exit"
                       else (assets.get(primary) or [anchors[primary]]))

    # ---------------------------------------------------------------- setup
    # SFM everywhere (manuscript claim). Evacuation pushing at doors needs the
    # fine 0.01 s dt, and Arrival takes the same step because its holding band
    # packs bodies at the 0.5 m seating floor — a smaller step keeps contact
    # resolution tighter. The other scenarios run at 0.02 s to halve the C++
    # workload; dense contact forces make 0.01 s runs take minutes of wall
    # time.
    is_evac = scenario == "Evacuation"
    dt_internal = 0.01 if scenario in ("Evacuation", "Arrival & Settling") else 0.02
    iters_per_tick = int(round(DT / dt_internal))
    frame_iters = RECORD_STRIDE * iters_per_tick

    writer = _MemTrajectoryWriter(every_nth_frame=frame_iters, iters_per_tick=iters_per_tick)
    # Queue scenarios pack bodies at the 0.5 m seating-plan floor (the holding
    # bands and queue lines), and the published SFM body-contact stiffness
    # (jupedsim default body_force=1.2e5, friction=2.4e5) diverges on transient
    # overlaps at the 0.01-0.02 s integration steps this adapter can afford:
    # explicit Euler flings the contacting agents out through the geometry.
    # The compliance is softened 20x for the queue scenarios only — the social
    # and motive forces are untouched, so the queueing/balking/walking semantics
    # are unchanged — while Disperse and Evacuation keep the published defaults
    # so their results stay comparable with earlier runs.
    if scenario in ("Arrival & Settling", "Circulation & Activity"):
        model = jps.SocialForceModel(body_force=6000, friction=12000)
    else:
        model = jps.SocialForceModel()
    sim = jps.Simulation(
        model=model,
        geometry=walkable,
        trajectory_writer=writer,
        dt=dt_internal,
    )
    exit_ids = [sim.add_exit_stage(_exit_stage_polygon(d, w, h)) for d in exit_doors]
    wp_ids = {z: sim.add_waypoint_stage(waypoints[z], 1.0) for z in ACTIVITY_ZONES}

    speed = V0 * mult
    tracker = {}          # agent_id -> per-agent journey bookkeeping (see scenario setup)
    static_seated = []    # positions of occupants that stay put for the whole run
    queues = []           # queue configs: {stage, service, post_jid, post_sid, ...}

    def add_agent(jid, sid, pos):
        aid = sim.add_agent(jps.SocialForceModelAgentParameters(
            journey_id=jid, stage_id=sid, position=pos,
            desired_speed=speed, radius=AGENT_RADIUS,
        ))
        return aid

    def add_agent_safe(jid, sid, pos):
        """add_agent with deterministic nudges around jupedsim's proximity
        constraint ("too close to agent") — returns None if nothing fits.

        Callers retry with further candidate positions, so a None here is not
        a lost agent; the true shortfall is measured at the end as
        `requested - len(tracker)`."""
        for dx, dy in NUDGE_OFFSETS:
            try:
                return add_agent(jid, sid, pos)
            except RuntimeError:
                pos = _project((pos[0] + dx, pos[1] + dy), walkable, holes, w, h)
        return None

    def sit_out(pos):
        """An occupant that takes no part in this phase: never enters the core."""
        static_seated.append(pos)
        writer.seat(pos[0], pos[1])

    # ----------------------------------------------------------------- seating
    # Occupants sit in the seats their placed assets declare; whatever the
    # seating plan cannot hold stands instead, spread by the seeded jupedsim
    # packer exactly as every occupant used to be.
    seats = _build_seats(placements, walkable, holes, w, h)
    seat_perm = seat_order(len(seats))
    overflow_n = max(0, n - len(seats))
    overflow_pos = []
    if overflow_n:
        taken = [seats[seat_perm[i]] for i in range(min(n, len(seats)))]
        overflow_pos = (_standing_positions(walkable, taken, overflow_n)
                        or [_grid_spawn(i, w, h) for i in range(overflow_n)])

    def seat_for(i):
        return seats[seat_perm[i]] if i < len(seats) else None

    def start_point(i, seat):
        if seat is not None:
            return seat
        return _project(overflow_pos[i - len(seats)], walkable, holes, w, h)

    bucket_order = SCENARIO_BUCKETS[scenario]

    def bucket_for(i):
        seen = 0
        for key in bucket_order:
            seen += counts.get(key, 0)
            if i < seen:
                return key
        return bucket_order[-1]

    # ------------------------------------------------------------- scenarios
    arrival_plans = []    # (jid, sid, rec template) per occupant, streamed on the builtin stagger
    stream_positions = []

    if scenario == "Arrival & Settling":
        # Attendees stream in through the entrance on the builtin stagger
        # (occupant i activates at tick int(i * 1.2), engine.py `pending`) and
        # walk to the nearest registration desk's line (survey Q7/Q9/Q15).
        # When the line is full they wait at a dispersed holding spot around
        # the desk and retry as slots free; served and balked attendees walk
        # to their own chair, or aside to the post point. No check-in asset in
        # the layout (`sources["registration"] == "fallback"`): nobody queues
        # — the design says walk straight to seats, so the unseated step aside
        # to the post point and stand it out.
        entrance = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        bx, by = _door_inside_point(entrance, w, h)
        wall = entrance.get("wall", "bottom")
        # spawn 1.6 m inside the door (0.6 m inside point + 1.0 m inward shift):
        # streaming right at the wall packs the doorway and SFM's soft walls
        # can eject agents through the boundary under crowd pressure.
        if wall == "bottom":
            by -= 1.0
        elif wall == "top":
            by += 1.0
        elif wall == "left":
            bx += 1.0
        else:
            bx -= 1.0
        spawn_poly = box(bx - 1.0, by - 1.0, bx + 1.0, by + 1.0).intersection(walkable)
        slots = min(n, STREAM_SLOTS)
        positions = None
        if not spawn_poly.is_empty:
            positions = _distribute(spawn_poly, slots, distance_to_polygon=0.15)
        if positions is None:
            positions = [_jitter_around((bx, by), i, w, h, spread=1.0) for i in range(slots)]
        stream_positions = [_project(p, walkable, holes, w, h) for p in positions]

        if sources.get("registration") == "fallback":
            # No check-in point: walk straight to seats; the unseated step
            # aside to the queue's post point and stay on their feet.
            _slots, post = _queue_slots(waypoints["registration"], walkable, holes, w, h)
            post_sid = sim.add_waypoint_stage(post, 1.0)
            post_jid = sim.add_journey(jps.JourneyDescription([post_sid]))
            for i in range(n):
                seat = seat_for(i)
                if seat is None:
                    jid, sid, targets = post_jid, post_sid, [post]
                else:
                    sid = sim.add_waypoint_stage(seat, SEAT_ARRIVAL_RADIUS)
                    jid, targets = sim.add_journey(jps.JourneyDescription([sid])), [seat]
                arrival_plans.append({
                    "jid": jid, "sid": sid,
                    "rec": {"mode": None, "targets": targets, "holds": None,
                            "stage_ids": None, "jid": jid, "stage": 0,
                            "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                            "exited": False, "ejected": False, "spawn": None,
                            "exit_center": None, "seat": seat,
                            "seat_target": seat is not None, "post_done": True}})
        else:
            # One queue per registration anchor, in placement order, each with
            # its own service clock (the asset's `service_s`, or the survey
            # default for an override).
            q_services = []
            if sources.get("registration") == "asset":
                for p in placements:
                    behavior = placement_behavior(p)
                    if behavior["type"] == "queue" and behavior["zone"] == "registration":
                        q_services.append(behavior["service_s"] or SERVICE_REGISTRATION)
            for idx, q_anchor in enumerate(assets["registration"]):
                service = q_services[idx] if idx < len(q_services) else SERVICE_REGISTRATION
                q_slots, post = _queue_slots(
                    _project(q_anchor, walkable, holes, w, h), walkable, holes, w, h)
                qid = sim.add_queue_stage(q_slots)
                post_sid = sim.add_waypoint_stage(post, 1.0)
                post_jid = sim.add_journey(jps.JourneyDescription([post_sid]))
                enter = jps.JourneyDescription([qid, post_sid])
                enter.set_transition_for_stage(
                    qid, jps.Transition.create_fixed_transition(post_sid))
                queues.append({"stage": qid, "slots": q_slots, "post": post,
                               "post_sid": post_sid, "post_jid": post_jid,
                               "enter_jid": sim.add_journey(enter),
                               "service": service, "zone": "registration"})

            # Deterministic dispersed holding band around the primary desk
            # (builtin `holding_positions`); every attendee gets its own spot.
            holding = holding_positions(anchors["registration"], w, h, rects, n)
            queue_tails = [q["slots"][0] for q in queues]

            for i in range(n):
                hold_pt = _project(holding[i], walkable, holes, w, h)
                hold_sid = sim.add_waypoint_stage(hold_pt, ZONE_RADIUS)
                hold_jid = sim.add_journey(jps.JourneyDescription([hold_sid]))
                seat = seat_for(i)
                # nearest-queue assignment from the spawn point, exactly as
                # the builtin does at activation
                qi = assign_nearest(stream_positions[i % len(stream_positions)], queue_tails)
                q = queues[qi]
                if seat is None:
                    enter_jid, post_jid = q["enter_jid"], q["post_jid"]
                    post_sid, post_targets = q["post_sid"], [q["post"]]
                else:
                    seat_sid = sim.add_waypoint_stage(seat, SEAT_ARRIVAL_RADIUS)
                    enter = jps.JourneyDescription([q["stage"], seat_sid])
                    enter.set_transition_for_stage(
                        q["stage"], jps.Transition.create_fixed_transition(seat_sid))
                    enter_jid = sim.add_journey(enter)
                    post_jid = sim.add_journey(jps.JourneyDescription([seat_sid]))
                    post_sid, post_targets = seat_sid, [seat]
                arrival_plans.append({
                    "jid": hold_jid, "sid": hold_sid,
                    "rec": {"mode": "queue", "targets": None, "holds": None,
                            "stage_ids": None, "jid": hold_jid, "stage": 0,
                            "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                            "exited": False, "ejected": False, "spawn": None,
                            "exit_center": None, "seat": seat, "seat_target": False,
                            "post_done": False, "queue_id": q["stage"],
                            "switched": False, "joined_at": None,
                            "was_enqueued": False, "since": 0.0,
                            "enter_jid": enter_jid, "enter_sid": q["stage"],
                            "post_jid": post_jid, "post_sid": post_sid,
                            "post_targets": post_targets, "hold": hold_pt,
                            "patience": _patience_factor(i)}})

    elif scenario == "Circulation & Activity":
        # Occupants start at their places. The distribution says where each
        # one GOES: the food share queues at the nearest buffet and returns to
        # its OWN seat; the booth share tours the exhibition holding dwell_s
        # at every stop and returns to its own seat; the stage share gathers
        # at the nearest stage; comfort walks to the comfort room; exit leaves
        # through the nearest door; `stay` sits the transition out.
        food_services = []
        if sources.get("food") == "asset":
            for p in placements:
                behavior = placement_behavior(p)
                if behavior["type"] == "queue" and behavior["zone"] == "food":
                    food_services.append(behavior["service_s"] or SERVICE_FOOD)
        for idx, food_anchor in enumerate(assets["food"] or [anchors["food"]]):
            service = food_services[idx] if idx < len(food_services) else SERVICE_FOOD
            q_slots, post = _queue_slots(
                _project(food_anchor, walkable, holes, w, h), walkable, holes, w, h)
            qid = sim.add_queue_stage(q_slots)
            enter = jps.JourneyDescription([qid, wp_ids["comfort"]])
            enter.set_transition_for_stage(
                qid, jps.Transition.create_fixed_transition(wp_ids["comfort"]))
            queues.append({"stage": qid, "slots": q_slots,
                           "post": waypoints["comfort"], "post_sid": wp_ids["comfort"],
                           "post_jid": sim.add_journey(
                               jps.JourneyDescription([wp_ids["comfort"]])),
                           "enter_jid": sim.add_journey(enter),
                           "service": service, "zone": "food", "anchor": food_anchor})

        # Booth rows: one (centre, dwell_s) per dwelling booth; a planner
        # override or the geometric fallback keeps the tour alive at the
        # zone's single anchor with the survey default dwell.
        booth_rows = []
        if sources.get("booth") == "asset":
            for p in placements:
                behavior = placement_behavior(p)
                if behavior["type"] == "dwell" and behavior["zone"] == "booth":
                    booth_rows.append((p["x"] + p["w"] / 2.0, p["y"] + p["h"] / 2.0,
                                       behavior["dwell_s"] or DWELL_DEFAULT))
        else:
            bax, bay = anchors["booth"]
            booth_rows.append((bax, bay, DWELL_DEFAULT))
        booth_pts = [_project((rx, ry), walkable, holes, w, h) for rx, ry, _d in booth_rows]
        booth_sids = [sim.add_waypoint_stage(pt, 1.0) for pt in booth_pts]

        stage_anchors = assets["stage"] or [anchors["stage"]]
        stage_pts = [_project(a, walkable, holes, w, h) for a in stage_anchors]
        stage_sids = [sim.add_waypoint_stage(pt, 1.0) for pt in stage_pts]

        # Holding spots near each food anchor: the overflow waits dispersed
        # instead of pressing into a full line. The C++ core does not bounce
        # overflow back out of a full queue the way the builtin's tail/hold
        # retarget does, so a mass journey switch would crush the queue and
        # eject agents; the spots plus the admission gate below model the same
        # "wait aside, then retry" behavior safely.
        for q in queues:
            q["spots"] = [_project(sp, walkable, holes, w, h)
                          for sp in holding_positions(q["anchor"], w, h, rects, n)]

        queue_tails = [q["slots"][0] for q in queues]

        for i in range(n):
            seat = seat_for(i)
            pos = start_point(i, seat)
            bucket = bucket_for(i)
            if bucket in ("seated", "stay"):
                # Non-participants sit this transition out.
                sit_out(pos)
                continue
            x, y = pos
            if bucket == "food":
                # Nearest buffet queue; served and balked diners alike go back
                # to their own seat (survey Q9/Q15).
                qi = assign_nearest((x, y), queue_tails)
                q = queues[qi]
                if seat is None:
                    enter_jid, post_jid = q["enter_jid"], q["post_jid"]
                    post_sid, post_targets = q["post_sid"], [waypoints["comfort"]]
                else:
                    seat_sid = sim.add_waypoint_stage(seat, SEAT_ARRIVAL_RADIUS)
                    enter = jps.JourneyDescription([q["stage"], seat_sid])
                    enter.set_transition_for_stage(
                        q["stage"], jps.Transition.create_fixed_transition(seat_sid))
                    enter_jid = sim.add_journey(enter)
                    post_jid = sim.add_journey(jps.JourneyDescription([seat_sid]))
                    post_sid, post_targets = seat_sid, [seat]
                hold_pt = q["spots"][i] if q["spots"] else pos
                hold_sid = sim.add_waypoint_stage(hold_pt, ZONE_RADIUS)
                hold_jid = sim.add_journey(jps.JourneyDescription([hold_sid]))
                aid = add_agent_safe(hold_jid, hold_sid, pos)
                if aid is None:
                    continue
                tracker[aid] = {"mode": "queue", "targets": None, "holds": None,
                                "stage_ids": None, "jid": hold_jid, "stage": 0,
                                "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                                "exited": False, "ejected": False, "spawn": pos,
                                "exit_center": None, "seat": seat, "seat_target": False,
                                "post_done": False, "queue_id": q["stage"],
                                "switched": False, "joined_at": None,
                                "was_enqueued": False, "since": 0.0,
                                "enter_jid": enter_jid, "enter_sid": q["stage"],
                                "post_jid": post_jid, "post_sid": post_sid,
                                "post_targets": post_targets, "hold": hold_pt,
                                "patience": _patience_factor(i)}
                continue
            if bucket == "booth":
                # A dwell tour: nearest booth first, then a co-prime stride
                # through the hall. The agent's journey lists every stop with
                # no transitions, so it stops at each booth; the tracker holds
                # it there for dwell_s and then switches it to the next stop
                # (jupedsim has no per-stage dwell clock). After the last booth
                # the visitor walks back to its own seat, or stands where it
                # started when the plan has no chair.
                origin = seat if seat is not None else (x, y)
                first = assign_nearest(origin,
                                       [(rx, ry) for rx, ry, _d in booth_rows])
                tour = booth_sequence(first, len(booth_rows))
                if seat is None:
                    final_sid = sim.add_waypoint_stage(
                        _project((x, y), walkable, holes, w, h), SEAT_ARRIVAL_RADIUS)
                    final_target = (x, y)
                else:
                    final_sid = sim.add_waypoint_stage(seat, SEAT_ARRIVAL_RADIUS)
                    final_target = seat
                stage_ids = [booth_sids[k] for k in tour] + [final_sid]
                jid = sim.add_journey(jps.JourneyDescription(stage_ids))
                aid = add_agent_safe(jid, stage_ids[0], pos)
                if aid is None:
                    continue
                tracker[aid] = {"mode": "tour",
                                "targets": [booth_pts[k] for k in tour] + [final_target],
                                "holds": [booth_rows[k][2] for k in tour] + [None],
                                "stage_ids": stage_ids, "jid": jid, "stage": 0,
                                "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                                "exited": False, "ejected": False, "spawn": pos,
                                "exit_center": None, "seat": seat, "seat_target": False,
                                "post_done": False}
                continue
            if bucket == "stage":
                si = assign_nearest((x, y), stage_anchors)
                sid = stage_sids[si]
                jid = sim.add_journey(jps.JourneyDescription([sid]))
                aid = add_agent_safe(jid, sid, pos)
                if aid is None:
                    continue
                tracker[aid] = {"mode": None, "targets": [stage_pts[si]], "holds": None,
                                "stage_ids": None, "jid": jid, "stage": 0,
                                "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                                "exited": False, "ejected": False, "spawn": pos,
                                "exit_center": None, "seat": seat, "seat_target": False,
                                "post_done": True}
                continue
            if bucket == "comfort":
                sid = wp_ids["comfort"]
                jid = sim.add_journey(jps.JourneyDescription([sid]))
                aid = add_agent_safe(jid, sid, pos)
                if aid is None:
                    continue
                tracker[aid] = {"mode": None, "targets": [waypoints["comfort"]],
                                "holds": None, "stage_ids": None, "jid": jid, "stage": 0,
                                "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                                "exited": False, "ejected": False, "spawn": pos,
                                "exit_center": None, "seat": seat, "seat_target": False,
                                "post_done": True}
                continue
            # exit: leave through the nearest door
            ex, ey, ei = _nearest_exit(x, y, exit_centers)
            jid = sim.add_journey(jps.JourneyDescription([exit_ids[ei]]))
            aid = add_agent_safe(jid, exit_ids[ei], pos)
            if aid is None:
                continue
            tracker[aid] = {"mode": None, "targets": None, "holds": None,
                            "stage_ids": None, "jid": jid, "stage": 0,
                            "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                            "exited": False, "ejected": False, "spawn": pos,
                            "exit_center": (ex, ey), "seat": seat,
                            "seat_target": False, "post_done": True}

    else:  # Disperse / Evacuation
        # The exit share walks out through the nearest door — a casual
        # end-of-event leaving in Disperse, an evacuation under threat in
        # Evacuation — while `stay` sits the transition out and is reported as
        # seated_static_count (in an evacuation, the "did not evacuate"
        # safety finding).
        for i in range(n):
            seat = seat_for(i)
            pos = start_point(i, seat)
            if bucket_for(i) in ("seated", "stay"):
                sit_out(pos)
                continue
            ex, ey, ei = _nearest_exit(pos[0], pos[1], exit_centers)
            jid = sim.add_journey(jps.JourneyDescription([exit_ids[ei]]))
            aid = add_agent_safe(jid, exit_ids[ei], pos)
            if aid is None:
                continue
            tracker[aid] = {"mode": None, "targets": None, "holds": None,
                            "stage_ids": None, "jid": jid, "stage": 0,
                            "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                            "exited": False, "ejected": False, "spawn": pos,
                            "exit_center": (ex, ey), "seat": seat,
                            "seat_target": False, "post_done": True}

    # ---------------------------------------------------------------- main loop
    max_crowd = 0
    per_minute = []
    seen_removed = set()
    q_clocks = {}         # queue stage id -> t when the current service interval started
    next_i = 0            # Arrival streaming index

    def _sit(rec, agent_id):
        """An occupant that has finished its errand sits back down: it leaves the
        jupedsim core (so it stops pushing the crowd and stops accumulating
        density) and becomes a fixed point in the playback. `arrived_at` is
        already set at this point, so the removal bookkeeping below correctly
        leaves it alone instead of counting it as an evacuation."""
        seat = rec.get("seat")
        if seat is None or rec.get("seated"):
            return
        rec["seated"] = True
        writer.seat(seat[0], seat[1])
        try:
            sim.mark_agent_for_removal(agent_id)
        except RuntimeError:
            pass

    def _begin_post(rec, t):
        """Send a served/balked queue agent on to its follow-on target."""
        rec["mode"] = "post"
        rec["targets"] = rec["post_targets"]
        rec["stage"] = 0
        rec["wp_since"] = t
        rec["wp_arrived"] = None
        rec["post_done"] = False

    def _switch_to_post(ag, rec, t):
        """Balk: leave the queue (or the holding spot) for the post target.
        A served agent is popped by the queue and follows its fixed
        transition, so only balks need the explicit journey switch."""
        _begin_post(rec, t)
        try:
            sim.switch_agent_journey(ag.id, rec["post_jid"], rec["post_sid"])
        except RuntimeError:
            pass

    def _queue_step(ag, rec, t, enq_map, targeting_map):
        """One logic tick of queue bookkeeping (serve, balk, holding retry).

        Returns "post" once the agent is served or balks; "queue" while the
        queue still owns its movement (builtin queue machinery parity)."""
        if ag.id in enq_map[rec["queue_id"]]:
            rec["was_enqueued"] = True
            if rec.get("joined_at") is None:
                rec["joined_at"] = t
            # waited in line 4+ min: leave it (survey Q15)
            if t - rec["joined_at"] >= BALK_QUEUED_AFTER * rec.get("patience", 1.0):
                _switch_to_post(ag, rec, t)
            return rec["mode"]
        if rec.get("was_enqueued"):
            # popped = served; the fixed transition walks the agent on
            _begin_post(rec, t)
            return "post"
        # never accepted into the line: balk after BALK_AFTER since activation
        # (survey Q15)
        if t - rec.get("since", 0.0) >= BALK_AFTER * rec.get("patience", 1.0):
            _switch_to_post(ag, rec, t)
            return rec["mode"]
        # Holding retry: when the line has room AND this agent has settled at
        # its holding spot, switch its journey into the queue (the builtin
        # target=tail retry). The targeting count is the jupedsim-native
        # "committed to this queue" head count; without it every waiting agent
        # would switch on the same tick and crush the queue in the C++ core,
        # which does not bounce overflow back out the way the builtin retarget
        # does.
        if not rec.get("switched") and rec.get("hold") is not None \
                and targeting_map.get(rec["queue_id"], 0) < QUEUE_SLOTS:
            hx, hy = rec["hold"]
            if math.hypot(ag.position[0] - hx, ag.position[1] - hy) <= ZONE_RADIUS:
                try:
                    sim.switch_agent_journey(ag.id, rec["enter_jid"], rec["enter_sid"])
                    rec["switched"] = True
                except RuntimeError:
                    pass
        return rec["mode"]

    def _post_step(ag, rec, t):
        """Walk a served/balked agent to its follow-on target (own seat or the
        queue's post point) and finish the task there (builtin `post_wp`)."""
        if rec.get("post_done", True):
            return
        tx, ty = rec["targets"][rec["stage"]]
        d = math.hypot(ag.position[0] - tx, ag.position[1] - ty)
        # a seat is one specific chair, not a zone: fixed tight radius, no
        # growing-radius allowance (builtin `SEAT_ARRIVAL_RADIUS`)
        heading_home = rec.get("seat") is not None
        radius = (SEAT_ARRIVAL_RADIUS if heading_home else
                  min(ZONE_RADIUS + ARRIVAL_GROWTH_PER_SEC * (t - rec["wp_since"]),
                      ZONE_CROWD_RADIUS))
        if d < radius:
            rec["stage"] += 1
            rec["wp_since"] = t
            if rec["stage"] >= len(rec["targets"]):
                rec["post_done"] = True
                if rec["arrived_at"] is None:
                    rec["arrived_at"] = t
                _sit(rec, ag.id)
        elif scenario != "Evacuation" and (t - rec["wp_since"]) >= FORCED_AFTER:
            rec["post_done"] = True
            if rec["arrived_at"] is None:
                rec["arrived_at"] = t
            _sit(rec, ag.id)

    def _tour_step(ag, rec, t):
        """Booth tour: hold dwell_s at the current stop, then switch the agent
        to the next one. The journey has no stage transitions, so the agent
        stops at each booth on its own; the tracker's `wp_since`/`wp_arrived`
        clock is what enforces the dwell (jupedsim has no per-stage wait)."""
        if rec.get("post_done"):
            return
        tx, ty = rec["targets"][rec["stage"]]
        d = math.hypot(ag.position[0] - tx, ag.position[1] - ty)
        is_seat = rec["stage"] == len(rec["targets"]) - 1
        radius = (SEAT_ARRIVAL_RADIUS if is_seat else
                  min(ZONE_RADIUS + ARRIVAL_GROWTH_PER_SEC * (t - rec["wp_since"]),
                      ZONE_CROWD_RADIUS))
        hold = rec["holds"][rec["stage"]] if rec["holds"] else None
        if d >= radius:
            rec["wp_arrived"] = None
            if rec["arrived_at"] is None and scenario != "Evacuation" \
                    and (t - rec["wp_since"]) >= FORCED_AFTER:
                # jammed on the way to a stop: the crowd in reality still gets
                # there; the 5-minute cap ends the run regardless, so the tour
                # is reported finished with its remaining stops uncompleted.
                rec["arrived_at"] = t
                rec["post_done"] = True
                _sit(rec, ag.id)
            return
        if rec["wp_arrived"] is None:
            rec["wp_arrived"] = t
        if hold is not None and (t - rec["wp_arrived"]) < hold:
            return  # dwelling at the booth
        # stop complete: advance along the tour
        rec["stage"] += 1
        rec["wp_since"] = t
        rec["wp_arrived"] = None
        if rec["arrived_at"] is None:
            # Reached = the first booth dwell completed; the remaining stops
            # only enrich the heatmap (builtin arrival semantics).
            rec["arrived_at"] = t
        if rec["stage"] >= len(rec["targets"]):
            rec["post_done"] = True
            _sit(rec, ag.id)
        else:
            try:
                sim.switch_agent_journey(ag.id, rec["jid"], rec["stage_ids"][rec["stage"]])
            except RuntimeError:
                pass

    for tick in range(1, MAX_STEPS + 1):
        t = tick * DT

        if scenario == "Arrival & Settling":
            # Builtin streaming parity: occupant i activates at tick
            # int(i * 1.2) (engine.py `pending`). jupedsim's proximity
            # constraint can block a spawn — retry on a later tick
            # (deterministic deferral).
            while next_i < n and tick >= int(next_i * 1.2):
                plan = arrival_plans[next_i]
                pos = stream_positions[next_i % len(stream_positions)]
                try:
                    aid = add_agent(plan["jid"], plan["sid"], pos)
                except RuntimeError:
                    break  # spawn blocked; retry next tick
                rec = dict(plan["rec"])
                rec["spawn"] = pos
                rec["wp_since"] = t
                rec["since"] = t
                tracker[aid] = rec
                next_i += 1

        try:
            sim.iterate(iters_per_tick)
        except RuntimeError:
            # SFM walls are soft: extreme crowd pressure can push an agent
            # through the geometry boundary, which jupedsim reports as an
            # error. This is a SIMULATION FAILURE, not an outcome: the agent
            # never reached anything. Mark it `ejected` and exclude it from
            # every success metric — reporting it as "arrived" would inflate
            # crowd_reach_percent to a meaningless 100%.
            removed_one = False
            for ag in list(sim.agents()):
                if not walkable.covers(Point(ag.position)):
                    rec = tracker.get(ag.id)
                    if rec is not None and rec["arrived_at"] is None:
                        rec["ejected"] = True
                        rec["ejected_at"] = t
                        rec["post_done"] = True  # terminal: satisfies the break check
                    try:
                        sim.mark_agent_for_removal(ag.id)
                    except RuntimeError:
                        pass
                    removed_one = True
            if not removed_one:
                break  # unrecoverable — end the run at the cap-equivalent tick

        # backup: removals reported by the engine (never double-count).
        # Agents we removed ourselves after a geometry ejection surface here
        # too — they must NOT be reclassified as successful exits.
        for aid in sim.removed_agents():
            if aid in seen_removed:
                continue
            seen_removed.add(aid)
            rec = tracker.get(aid)
            if rec is not None and rec["arrived_at"] is None and not rec.get("ejected"):
                rec["arrived_at"] = t
                rec["exited"] = True

        # queue service: pop the front every SERVICE seconds (tick-counted)
        for qc in queues:
            q = sim.get_stage(qc["stage"])
            if q.count_enqueued() == 0:
                q_clocks.pop(qc["stage"], None)
            elif qc["stage"] not in q_clocks:
                q_clocks[qc["stage"]] = t
            elif t - q_clocks[qc["stage"]] >= qc["service"]:
                q.pop(1)
                q_clocks[qc["stage"]] = t

        # enqueued/targeting agent counts per queue (queue-mode decisions)
        q_enqueued = {qc["stage"]: set(sim.get_stage(qc["stage"]).enqueued())
                      for qc in queues}
        q_targeting = {qc["stage"]: sim.get_stage(qc["stage"]).count_targeting()
                       for qc in queues}

        agents_now = list(sim.agents())
        # reconciliation: an agent absent from the sim but unfinished was
        # silently dropped at an exit (only exit stages remove agents)
        present = {ag.id for ag in agents_now}
        for aid, rec in tracker.items():
            if rec["arrived_at"] is None and aid not in present and not rec.get("ejected"):
                rec["arrived_at"] = t
                rec["exited"] = True
                rec["post_done"] = True
        for ag in agents_now:
            rec = tracker.get(ag.id)
            if rec is None:
                continue
            mode = rec.get("mode")
            if mode == "queue":
                mode = _queue_step(ag, rec, t, q_enqueued, q_targeting)
                if mode == "queue":
                    continue  # still queued/holding — the queue owns movement
            if mode == "post":
                _post_step(ag, rec, t)
                continue
            if mode == "tour":
                _tour_step(ag, rec, t)
                continue
            if rec["arrived_at"] is not None:
                continue
            # exit journeys: Disperse/Evacuation exits complete near the
            # exit-stage center (jupedsim silently drops agents at exits —
            # the tracker owns truth)
            if rec["targets"] is None and rec["exit_center"] is not None:
                ec = rec["exit_center"]
                if (ag.position[0] - ec[0]) ** 2 + (ag.position[1] - ec[1]) ** 2 < EXIT_RADIUS ** 2:
                    rec["arrived_at"] = t
                    rec["exited"] = True
                    try:
                        sim.mark_agent_for_removal(ag.id)
                    except RuntimeError:
                        pass
                continue
            # waypoint arrival (growing radius) + forced completion (every
            # scenario but Evacuation: an exit must be physically crossed for
            # RSET to stay honest)
            if rec["targets"] is not None and rec["stage"] < len(rec["targets"]):
                tx, ty = rec["targets"][rec["stage"]]
                d = math.hypot(ag.position[0] - tx, ag.position[1] - ty)
                # a seat is one specific chair, not a zone: step-arrival recs
                # aim at one (fallback Arrival) and take the fixed radius
                is_seat = bool(rec.get("seat_target")) \
                    and rec["stage"] == len(rec["targets"]) - 1
                radius = (SEAT_ARRIVAL_RADIUS if is_seat else
                          min(ZONE_RADIUS + ARRIVAL_GROWTH_PER_SEC * (t - rec["wp_since"]),
                              ZONE_CROWD_RADIUS))
                if d < radius:
                    rec["stage"] += 1
                    rec["wp_since"] = t
                    if rec["stage"] >= len(rec["targets"]):
                        rec["arrived_at"] = t
                        if is_seat:
                            _sit(rec, ag.id)
            if rec["arrived_at"] is None and scenario != "Evacuation" \
                    and (t - rec["wp_since"]) >= FORCED_AFTER:
                rec["arrived_at"] = t  # jammed agents are part of the crowd in reality
                if rec.get("seat_target"):
                    _sit(rec, ag.id)

        # peak crowd within the primary zone (every logic tick)
        cnt = sum(1 for ag in agents_now
                  if _centers_dist2(ag.position[0], ag.position[1], primary_centers)
                  <= ZONE_CROWD_RADIUS ** 2)
        if cnt > max_crowd:
            max_crowd = cnt

        # crowd snapshot every 5 s of sim time
        if tick % 50 == 0:
            per_minute.append(_snapshot(agents_now, anchors, assets, exit_centers, t,
                                        seated=len(writer.static) // 2))

        # adaptive stride for very long/stuck runs
        if writer.total_numbers > RECORD_BUDGET and writer.every_nth_frame() < writer._cap:
            writer.double_stride()

        pending_stream = scenario == "Arrival & Settling" and next_i < n
        if not pending_stream and sim.agent_count() == 0:
            break
        # A run is over once every participant has resolved (arrived, or
        # ejected as a run failure). Evacuation's `stay` share never enters
        # the core, so `sim.agent_count() == 0` ends it above.
        if not is_evac and not pending_stream and all(
                (rec["arrived_at"] is not None or rec.get("ejected"))
                and rec.get("post_done", True) for rec in tracker.values()):
            break

    sim_seconds = tick * DT
    if not per_minute or per_minute[-1]["t"] < sim_seconds:
        per_minute.append(_snapshot(list(sim.agents()), anchors, assets, exit_centers,
                                    sim_seconds, seated=len(writer.static) // 2))

    try:
        writer.close()
    except Exception:
        pass

    # ---------------------------------------------------------------- aggregation
    heatmap_acc = [0.0] * (gx * gy)
    best_cell = None
    for fi, frame in enumerate(writer.frames):
        cell_counts = {}
        # only the walking prefix of each frame counts toward density: the tail
        # is the seated crowd, which is an occupant load, not congestion
        walking = writer.walking_lens[fi] if fi < len(writer.walking_lens) else len(frame)
        for i in range(0, walking, 2):
            cx, cy = int(frame[i]), int(frame[i + 1])
            if 0 <= cx < gx and 0 <= cy < gy:
                idx = cy * gx + cx
                heatmap_acc[idx] += 1.0
                cell_counts[idx] = cell_counts.get(idx, 0) + 1
        for key, c in cell_counts.items():
            if best_cell is None or c > best_cell[0]:
                best_cell = (c, key % gx, key // gx, fi)

    samples = max(1, len(writer.frames))
    grid = [round(v / samples, 2) for v in heatmap_acc]
    grid_max = max(grid) if grid else 0.0

    bottleneck = None
    if best_cell:
        cx, cy = (best_cell[1] + 0.5) * CELL, (best_cell[2] + 0.5) * CELL
        near = min(anchors, key=lambda z: (cx - anchors[z][0]) ** 2 + (cy - anchors[z][1]) ** 2)
        bottleneck = {"cell": [round(cx, 2), round(cy, 2)], "count": best_cell[0],
                      "zone": near, "step": writer.frame_ticks[best_cell[3]]}

    placed = len(tracker)  # honest count (proximity constraint may block a few spawns)
    # Occupants that sat this phase out never entered the core; they are still
    # in the room, so they count toward the occupant load and are reported on
    # their own rather than being folded into any success percentage.
    static_count = len(static_seated)
    participants_requested = n - static_count
    ejected = [rec for rec in tracker.values() if rec.get("ejected")]
    # Success metrics are computed over agents the simulation actually resolved.
    # Ejected agents (pushed through the geometry by SFM's soft walls) are a
    # failure of the run, not an outcome for the agent — they are reported
    # separately so the percentage below cannot be silently inflated to 100%.
    resolved = [rec for rec in tracker.values() if not rec.get("ejected")]
    finished = [rec for rec in resolved if rec["arrived_at"] is not None]
    exited = [rec for rec in resolved if rec["exited"]]
    arrival_times = [rec["arrived_at"] for rec in finished]

    avg_time = round(sum(arrival_times) / len(arrival_times), 2) if arrival_times else None
    # RSET = last exit time, and only when this run actually measured an
    # evacuation: a Disperse exit is a casual leaving, and reading it as a
    # safe-egress time would be a safety claim it never made.
    rset = (round(max(rec["arrived_at"] for rec in exited), 2)
            if exited and scenario == "Evacuation" else None)
    all_spawns = [rec["spawn"] for rec in tracker.values()] + static_seated
    nearest_exit = round(
        sum(min(math.hypot(sx - cx, sy - cy) for cx, cy in exit_centers)
            for sx, sy in all_spawns) / len(all_spawns), 2) if all_spawns else None

    return {
        "heatmap": {"grid": grid, "gx": gx, "gy": gy, "cell": CELL, "max": round(grid_max, 2)},
        "timesteps": {"frames": writer.frames, "dt": DT,
                      "stride": writer.every_nth_frame() // iters_per_tick},
        "per_minute": per_minute,
        "zone_anchors": {**anchors, "exits": [list(c) for c in exit_centers]},
        "zone_sources": zone_sources,
        "zone_assets": zone_assets,
        "bottleneck": bottleneck,
        "metrics": {
            "agent_count": placed + static_count,
            "requested_occupancy": requested_occupancy,
            # Agents the run intended to simulate but never got into the sim —
            # blocked by the model's minimum spacing, or never streamed in
            # before the time cap. Reported, not hidden.
            "spawn_failed_count": max(0, participants_requested - placed),
            "ejected_count": len(ejected),
            # Seating plan vs. head count. `unseated_count` is a non-fatal
            # finding, not an error: those occupants stand instead of sitting.
            "seat_capacity": len(seats),
            "unseated_count": max(0, n - len(seats)),
            "seated_static_count": static_count,
            "participant_count": placed,
            # Occupant load for RA 9514 counts EVERY occupant in the room,
            # seated included — only the density figures above are walkers-only.
            "occupant_load": placed + static_count,
            "reached_count": len(finished),
            "exited_count": len(exited),
            # Travel time only. RSET in fire engineering is detection + alarm +
            # pre-movement + travel; this engine measures the travel term, and
            # SIMULATION-ENGINE.md says so rather than implying the rest.
            "rset": rset,
            "aset": round(60 + 0.6 * w * h, 2),
            "aset_model": "placeholder-linear-area",  # NOT a fire model — see SIMULATION-ENGINE.md
            "avg_time_to_zone": avg_time,
            # Denominator is every agent placed, so ejected agents count as
            # "did not reach" — the conservative reading for a safety tool.
            "crowd_reach_percent": round(100.0 * len(finished) / placed, 2) if placed else None,
            "max_crowd_count": max_crowd,
            "nearest_exit_dist": nearest_exit,
            "sim_seconds": round(sim_seconds, 2),
        },
        "phase": scenario,
        "engine": ENGINE_NAME,
        "engine_model": ENGINE_MODEL,
    }
