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
- Internal dt = 0.01 s (SFM is numerically stiff at 0.1). 10 iterations = 1
  logic tick (0.1 s), so every builtin semantic maps 1:1; frames are recorded
  every 50 iterations (0.5 s — the same playback stride as the builtin).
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

Geometry: the room rect minus placement rects (shapely polygon with holes);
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
from shapely.geometry import Point, box
from shapely.ops import unary_union

# Contract source + reusable pure helpers/constants (no circular imports)
from app.simulation.engine import (
    ALLOWED_PHASES, PHASE_BUCKETS, PRIMARY_ZONE,
    ARRIVAL_GROWTH, CELL, DT, FORCED_AFTER, MAX_AGENTS, MAX_STEPS, _append_seat,
    RECORD_BUDGET, RECORD_STRIDE, SEAT_ARRIVAL_RADIUS, SEAT_RADIUS, V0,
    WALL_MARGIN, ZONE_CROWD_RADIUS, ZONE_RADIUS,
    # Queue model — imported rather than restated so the two engines cannot
    # drift into simulating different crowds from the same inputs.
    BALK_AFTER, QUEUE_SLOTS, QUEUE_SPACING,
    SERVICE_FOOD, SERVICE_REGISTRATION,
    _centers_dist2, _door_inside_point, _empty_result, _grid_spawn, _jitter_around,
    _nearest_exit, _patience_factor, _resolve_anchors, _seat_ring,
    normalize_distribution, phase_buckets, seat_order,
)
from app.simulation.hazard import parse_hazard

logger = logging.getLogger("simulation")

# Logic-tick mapping: 10 internal iterations (dt 0.01) = 1 logic tick (0.1 s)
ITERS_PER_TICK = 10
FRAME_ITERS = RECORD_STRIDE * ITERS_PER_TICK       # 50 → a frame every 0.5 s sim
MAX_ITERATIONS = MAX_STEPS * ITERS_PER_TICK        # 30,000 → 300 s (5-min cap)
ARRIVAL_GROWTH_PER_SEC = ARRIVAL_GROWTH / DT       # 0.15 m/s (builtin: 0.015 m/tick)
STREAM_INTERVAL = 0.12                             # s per agent (Registration, builtin parity)
STREAM_SLOTS = 12                                  # distinct entry points just inside the
                                                   # door; attendees cycle through them as
                                                   # they stream in and walk off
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
    """Walkable area = room minus placement holes (shapely), with cleanup."""
    room = box(0.0, 0.0, w, h)
    holes = []
    for p in placements:
        hole = box(p["x"], p["y"], p["x"] + p["w"], p["y"] + p["h"]).intersection(room)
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


def _snapshot(agents_now, anchors, exit_centers, t, seated=0):
    """Crowd snapshot every 5 s (builtin `_zone_snapshot` parity, jupedsim agents).

    `agents_now` is the walking crowd only — seated occupants were never handed
    to the core — so the seated head count is passed in alongside it."""
    zone_counts = {z: 0 for z in ("food", "comfort", "registration", "stage", "exit")}
    for ag in agents_now:
        x, y = ag.position
        for z in ("food", "comfort", "registration", "stage"):
            if _centers_dist2(x, y, [anchors[z]]) <= ZONE_CROWD_RADIUS ** 2:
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
                          count, radius)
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

    phase = str(config.get("phase") or "Event Close")
    if phase not in ALLOWED_PHASES:
        phase = "Event Close"
    dist = normalize_distribution(config.get("zone_distribution"))
    mult = min(3.0, max(0.25, float(config.get("speed_multiplier") or 1.0)))
    # ---- hazard scenario (fire / earthquake): configuration over this same
    # engine, never a separate model. See app/simulation/hazard.py.
    hazard = parse_hazard(config.get("hazard")).resolve_against(doors)
    mult = max(0.25, min(3.0, mult * hazard.speed_modifier))
    spawn_points = list(config.get("spawn_points") or [])
    requested_occupancy = max(int(inputs.get("occupancy") or 0), 0)
    n = min(requested_occupancy, MAX_AGENTS)

    gx, gy = max(1, int(math.ceil(w / CELL))), max(1, int(math.ceil(h / CELL)))
    anchors, exit_doors, exit_centers, _entrance_center = _resolve_anchors(
        w, h, doors, placements, spawn_points, hazard.blocked_exits)

    if n == 0:
        result = _empty_result(w, h, gx, gy, phase, anchors, exit_centers, hazard)
        result["engine"] = ENGINE_NAME
        result["engine_model"] = ENGINE_MODEL
        return result

    # ---------------------------------------------------------------- geometry
    walkable, holes = _build_geometry(w, h, placements)
    waypoints = {z: _project(anchors[z], walkable, holes, w, h)
                 for z in ("food", "comfort", "registration", "stage")}
    primary = PRIMARY_ZONE[phase]
    primary_centers = (exit_centers if primary == "exit" else [anchors[primary]])

    # ---------------------------------------------------------------- setup
    # SFM everywhere (manuscript claim). Evacuation pushing at doors needs the
    # fine 0.01 s dt; crowd phases run at 0.02 s to halve the C++ workload —
    # dense contact forces make 0.01 s runs take minutes of wall time.
    is_evac = phase == "Event Close"
    dt_internal = 0.01 if is_evac else 0.02
    iters_per_tick = int(round(DT / dt_internal))
    frame_iters = RECORD_STRIDE * iters_per_tick
    max_iterations = MAX_STEPS * iters_per_tick

    writer = _MemTrajectoryWriter(every_nth_frame=frame_iters, iters_per_tick=iters_per_tick)
    sim = jps.Simulation(
        model=jps.SocialForceModel(),
        geometry=walkable,
        trajectory_writer=writer,
        dt=dt_internal,
    )
    exit_ids = [sim.add_exit_stage(_exit_stage_polygon(d, w, h)) for d in exit_doors]
    wp_ids = {z: sim.add_waypoint_stage(waypoints[z], 1.0) for z in waypoints}

    speed = V0 * mult
    tracker = {}          # agent_id -> {targets, exit_center, stage, wp_since, arrived_at, exited, spawn}
    next_i = 0            # Registration streaming index
    stream_positions = []
    queues = []           # queue configs: {stage, service, post_jid, post_sid}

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

    counts = phase_buckets(phase, dist, n)
    bucket_order = PHASE_BUCKETS[phase]

    def bucket_for(i):
        seen = 0
        for key in bucket_order:
            seen += counts.get(key, 0)
            if i < seen:
                return key
        return bucket_order[-1]

    def sit_out(pos):
        """An occupant that takes no part in this phase: never enters the core."""
        static_seated.append(pos)
        writer.seat(pos[0], pos[1])

    static_seated = []   # positions of occupants that stay put for the whole run

    if phase == "Event Close":
        for i in range(n):
            seat = seat_for(i)
            pos = start_point(i, seat)
            if bucket_for(i) == "seated":
                sit_out(pos)
                continue
            ex, ey, ei = _nearest_exit(pos[0], pos[1], exit_centers)
            jid = sim.add_journey(jps.JourneyDescription([exit_ids[ei]]))
            aid = add_agent_safe(jid, exit_ids[ei], pos)
            if aid is None:
                continue
            tracker[aid] = {"targets": None, "exit_center": (ex, ey), "stage": 0, "wp_since": 0.0,
                            "arrived_at": None, "exited": False, "spawn": pos}

    elif phase == "Registration":
        # Queue at the registration desk: agents line up single-file at the
        # asset front, are served every SERVICE_REGISTRATION seconds, then
        # step aside to the post-service point (survey Q7/Q9/Q15 calibration).
        entrance = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        queue_slots, post_point = _queue_slots(
            waypoints["registration"], walkable, holes, w, h)
        queue_id = sim.add_queue_stage(queue_slots)
        post_id = sim.add_waypoint_stage(post_point, 1.0)
        # One journey per seat: a served attendee walks to ITS OWN chair, not to
        # a shared "somewhere off to the side" point. Attendees the seating plan
        # cannot hold fall back to the post point and stay on their feet.
        seat_stages, seat_journeys = {}, {}
        for i in range(n):
            seat = seat_for(i)
            if seat is None or i in seat_stages:
                continue
            sid = sim.add_waypoint_stage(seat, SEAT_ARRIVAL_RADIUS)
            journey_seat = jps.JourneyDescription([queue_id, sid])
            journey_seat.set_transition_for_stage(
                queue_id, jps.Transition.create_fixed_transition(sid))
            seat_stages[i] = sid
            seat_journeys[i] = sim.add_journey(journey_seat)
        journey = jps.JourneyDescription([queue_id, post_id])
        journey.set_transition_for_stage(
            queue_id, jps.Transition.create_fixed_transition(post_id))
        jid = sim.add_journey(journey)
        jid_post = sim.add_journey(jps.JourneyDescription([post_id]))
        queues = [{"stage": queue_id, "service": SERVICE_REGISTRATION,
                   "post_jid": jid_post, "post_sid": post_id}]
        # spawn 1.6 m inside the door (0.6 m inside point + 1.0 m inward shift):
        # streaming right at the wall packs the doorway and SFM's soft walls
        # can eject agents through the boundary under crowd pressure.
        bx, by = _door_inside_point(entrance, w, h)
        wall = entrance.get("wall", "bottom")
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

    elif phase == "Keynote Rush":
        # The distribution is a PARTICIPATION split: the `stage` share stands up
        # and rushes the platform, the rest stay in their seats. Origins come
        # from the seating plan, never from the split (that inversion — the same
        # slider meaning "where people start" here and "where people end up" in
        # Lunch Break — is the bug this replaces).
        jid = sim.add_journey(jps.JourneyDescription([wp_ids["stage"]]))
        for i in range(n):
            seat = seat_for(i)
            pos = start_point(i, seat)
            if bucket_for(i) == "seated":
                sit_out(pos)
                continue
            aid = add_agent_safe(jid, wp_ids["stage"], pos)
            if aid is None:
                continue
            tracker[aid] = {"targets": [waypoints["stage"]], "stage": 0, "wp_since": 0.0,
                            "arrived_at": None, "exited": False, "spawn": pos,
                            "exit_center": None}

    else:  # Lunch Break
        # Occupants start at their tables. The distribution says where each one
        # GOES: the food share queues at the buffet (survey Q9 service rate) and
        # then returns to its OWN seat - not to a random point across the room -
        # while the others head for the comfort room or leave.
        food_slots, _food_post = _queue_slots(
            waypoints["food"], walkable, holes, w, h)
        queue_food_id = sim.add_queue_stage(food_slots)
        journey_fc = jps.JourneyDescription([queue_food_id, wp_ids["comfort"]])
        journey_fc.set_transition_for_stage(
            queue_food_id, jps.Transition.create_fixed_transition(wp_ids["comfort"]))
        jid_fc = sim.add_journey(journey_fc)
        jid_c = sim.add_journey(jps.JourneyDescription([wp_ids["comfort"]]))
        queues = [{"stage": queue_food_id, "service": SERVICE_FOOD,
                   "post_jid": jid_c, "post_sid": wp_ids["comfort"]}]
        # one buffet-queue-to-own-seat journey per seated diner
        seat_journeys, seat_stages = {}, {}
        for i in range(n):
            seat = seat_for(i)
            if seat is None or bucket_for(i) != "food":
                continue
            sid_seat = sim.add_waypoint_stage(seat, SEAT_ARRIVAL_RADIUS)
            journey_seat = jps.JourneyDescription([queue_food_id, sid_seat])
            journey_seat.set_transition_for_stage(
                queue_food_id, jps.Transition.create_fixed_transition(sid_seat))
            seat_stages[i] = sid_seat
            seat_journeys[i] = sim.add_journey(journey_seat)
        for i in range(n):
            seat = seat_for(i)
            pos = start_point(i, seat)
            bucket = bucket_for(i)
            if bucket == "food":
                jid = seat_journeys.get(i, jid_fc)
                sid = queue_food_id
                rec = {"mode": "queue", "targets": None, "stage": 0, "wp_since": 0.0,
                       "arrived_at": None, "exited": False, "spawn": pos,
                       "exit_center": None, "queue_id": queue_food_id,
                       "was_enqueued": False, "post_done": False,
                       "patience": _patience_factor(i),
                       "post_targets": [seat if seat is not None else waypoints["comfort"]],
                       "seat": seat,
                       "post_jid": seat_journeys.get(i, jid_c),
                       "post_sid": seat_stages.get(i, wp_ids["comfort"])}
            elif bucket == "comfort":
                jid, sid = jid_c, wp_ids["comfort"]
                rec = {"targets": [waypoints["comfort"]], "stage": 0, "wp_since": 0.0,
                       "arrived_at": None, "exited": False, "spawn": pos,
                       "exit_center": None}
            else:
                ex, ey, ei = _nearest_exit(pos[0], pos[1], exit_centers)
                jid = sim.add_journey(jps.JourneyDescription([exit_ids[ei]]))
                sid = exit_ids[ei]
                rec = {"targets": None, "stage": 0, "wp_since": 0.0,
                       "arrived_at": None, "exited": False, "spawn": pos,
                       "exit_center": (ex, ey)}
            aid = add_agent_safe(jid, sid, pos)
            if aid is None:
                continue
            tracker[aid] = rec

    # ---------------------------------------------------------------- main loop
    max_crowd = 0
    per_minute = []
    seen_removed = set()
    q_cfg = {qc["stage"]: qc for qc in queues}
    q_clocks = {}         # queue stage id -> t when the current service interval started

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

    for tick in range(1, MAX_STEPS + 1):
        t = tick * DT

        if phase == "Registration":
            # stream at 0.12 s intervals; jupedsim's proximity constraint may
            # block a spawn — retry on a later tick (deterministic deferral)
            while next_i < n and t >= next_i * STREAM_INTERVAL:
                pos = stream_positions[next_i % len(stream_positions)]
                seat = seat_for(next_i)
                # served (or balked) attendees head for their own chair; the
                # ones the seating plan cannot hold step aside and stand
                journey_id = seat_journeys.get(next_i, jid)
                post_sid = seat_stages.get(next_i, post_id)
                post_jid = seat_journeys.get(next_i, jid_post)
                try:
                    aid = add_agent(journey_id, queues[0]["stage"], pos)
                except RuntimeError:
                    break  # spawn blocked; retry next tick
                tracker[aid] = {"mode": "queue", "targets": None, "stage": 0,
                                "wp_since": t, "arrived_at": None, "exited": False,
                                "spawn": pos, "exit_center": None,
                                "queue_id": queues[0]["stage"], "was_enqueued": False,
                                "post_done": False, "patience": _patience_factor(next_i),
                                "post_targets": [seat if seat is not None else post_point],
                                "seat": seat, "post_jid": post_jid, "post_sid": post_sid}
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
                        rec["post_done"] = True  # queue-mode records satisfy the break check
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

        # enqueued agent ids per queue (queue-mode tracker decisions)
        q_enqueued = {qc["stage"]: set(sim.get_stage(qc["stage"]).enqueued())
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
            # queue-mode: joined → served when popped; never joined → balk (Q15)
            if rec.get("mode") == "queue":
                qc = q_cfg[rec["queue_id"]]
                if ag.id in q_enqueued[rec["queue_id"]]:
                    rec["was_enqueued"] = True
                elif rec["was_enqueued"]:
                    # popped = served; the fixed transition walks the agent on
                    rec["arrived_at"] = t
                    rec["mode"] = "post"
                    rec["targets"] = rec["post_targets"]
                    rec["stage"] = 0
                    rec["wp_since"] = t
                elif t - rec["wp_since"] >= BALK_AFTER * rec.get("patience", 1.0):
                    # never accepted into the line — leave it (survey Q15) and
                    # head for this agent's own follow-on target (its seat when
                    # it has one), not a shared post point
                    rec["arrived_at"] = t
                    rec["mode"] = "post"
                    rec["targets"] = rec["post_targets"]
                    rec["stage"] = 0
                    rec["wp_since"] = t
                    sim.switch_agent_journey(ag.id,
                                             rec.get("post_jid", qc["post_jid"]),
                                             rec.get("post_sid", qc["post_sid"]))
                if rec["arrived_at"] is None:
                    continue  # still queued/approaching — the queue owns movement
            # post-mode walk for served/balked agents (metrics already set)
            if rec.get("mode") == "post" and not rec.get("post_done", True):
                tx, ty = rec["targets"][rec["stage"]]
                d = math.hypot(ag.position[0] - tx, ag.position[1] - ty)
                # a seat is one specific chair, not a zone: fixed tight radius,
                # no growing-radius allowance (builtin `SEAT_ARRIVAL_RADIUS`)
                heading_home = rec.get("seat") is not None
                radius = (SEAT_ARRIVAL_RADIUS if heading_home else
                          min(ZONE_RADIUS + ARRIVAL_GROWTH_PER_SEC * (t - rec["wp_since"]),
                              ZONE_CROWD_RADIUS))
                if d < radius:
                    rec["stage"] += 1
                    rec["wp_since"] = t
                    if rec["stage"] >= len(rec["targets"]):
                        rec["post_done"] = True
                        _sit(rec, ag.id)
                elif phase != "Event Close" and (t - rec["wp_since"]) >= FORCED_AFTER:
                    rec["post_done"] = True
                    _sit(rec, ag.id)
                continue
            if rec["arrived_at"] is not None:
                continue
            # exit journeys: evacuation completes near the exit-stage center
            # (jupedsim silently drops agents at exits — the tracker owns truth)
            if rec["targets"] is None and rec["exit_center"] is not None:
                ec = rec["exit_center"]
                if (ag.position[0] - ec[0]) ** 2 + (ag.position[1] - ec[1]) ** 2 < EXIT_RADIUS ** 2:
                    rec["arrived_at"] = t
                    rec["exited"] = True
                    sim.mark_agent_for_removal(ag.id)
                continue
            # waypoint arrival (growing radius) + forced completion (non-evacuation)
            if rec["targets"] is not None and rec["stage"] < len(rec["targets"]):
                tx, ty = rec["targets"][rec["stage"]]
                d = math.hypot(ag.position[0] - tx, ag.position[1] - ty)
                radius = min(ZONE_RADIUS + ARRIVAL_GROWTH_PER_SEC * (t - rec["wp_since"]),
                             ZONE_CROWD_RADIUS)
                if d < radius:
                    rec["stage"] += 1
                    rec["wp_since"] = t
                    if rec["stage"] >= len(rec["targets"]):
                        rec["arrived_at"] = t
            if rec["arrived_at"] is None and phase != "Event Close" \
                    and (t - rec["wp_since"]) >= FORCED_AFTER:
                rec["arrived_at"] = t  # jammed agents are part of the crowd in reality

        # peak crowd within the primary zone (every logic tick)
        cnt = sum(1 for ag in agents_now
                  if _centers_dist2(ag.position[0], ag.position[1], primary_centers)
                  <= ZONE_CROWD_RADIUS ** 2)
        if cnt > max_crowd:
            max_crowd = cnt

        # crowd snapshot every 5 s of sim time
        if tick % 50 == 0:
            per_minute.append(_snapshot(agents_now, anchors, exit_centers, t,
                                        seated=len(writer.static) // 2))

        # adaptive stride for very long/stuck runs
        if writer.total_numbers > RECORD_BUDGET and writer.every_nth_frame() < writer._cap:
            writer.double_stride()

        pending_stream = phase == "Registration" and next_i < n
        if not pending_stream and sim.agent_count() == 0:
            break
        if phase != "Event Close" and not pending_stream \
                and all(rec["arrived_at"] is not None and rec.get("post_done", True)
                        for rec in tracker.values()):
            break

    sim_seconds = tick * DT
    if not per_minute or per_minute[-1]["t"] < sim_seconds:
        per_minute.append(_snapshot(list(sim.agents()), anchors, exit_centers, sim_seconds,
                                    seated=len(writer.static) // 2))

    try:
        writer.close()
    except Exception:
        pass

    # ---------------------------------------------------------------- aggregation
    heatmap_acc = [0.0] * (gx * gy)
    best_cell = None
    for fi, frame in enumerate(writer.frames):
        counts = {}
        # only the walking prefix of each frame counts toward density: the tail
        # is the seated crowd, which is an occupant load, not congestion
        walking = writer.walking_lens[fi] if fi < len(writer.walking_lens) else len(frame)
        for i in range(0, walking, 2):
            cx, cy = int(frame[i]), int(frame[i + 1])
            if 0 <= cx < gx and 0 <= cy < gy:
                idx = cy * gx + cx
                heatmap_acc[idx] += 1.0
                key = idx
                counts[key] = counts.get(key, 0) + 1
        for key, c in counts.items():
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
    rset = round(max(rec["arrived_at"] for rec in exited), 2) if exited else None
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
            # Travel time only — what the model measured.
            "rset_travel": rset,
            # Fire engineering defines RSET as detection + alarm + pre-movement
            # + travel. The engine measures travel; the hazard supplies the
            # rest, and both are reported so neither hides inside the other.
            "rset": round(rset + hazard.delay_seconds, 2) if rset is not None else None,
            "rset_delay": hazard.delay_seconds,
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
        "hazard": hazard.to_dict(),
        "phase": phase,
        "engine": ENGINE_NAME,
        "engine_model": "social-force-model",
    }
