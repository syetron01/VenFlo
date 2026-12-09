"""
JuPedSim adapter — academically validated pedestrian dynamics engine.

Wraps JuPedSim (Forschungszentrum Jülich, https://www.jupedsim.org) behind the
SAME contract as the builtin `engine.py`: `run_simulation(inputs, config) -> dict`,
so the router can swap engines transparently and the frontend needs no changes.

- Model: per phase, both inside JuPedSim (the engine cited by the manuscript).
  Arrival & Settling uses CollisionFreeSpeedModelV2: a collision-aware,
  per-agent velocity model that keeps personal space in queues. Evacuation keeps the
  Helbing & Molnár Social Force Model (DOI 10.1038/35035023) used by the
  evacuation validation and RSET discussion. The queue phase previously used
  SFM with softened body contact, which allowed packed queues to overlap
  because the body force is intentionally soft.
- Internal dt = 0.02 s for the Arrival collision-free model and 0.01 s for
  the Evacuation SFM; frames are recorded every 0.2 s of sim time — the same
  playback stride as the builtin.
- Reproducible: saved placement/speed seeds and a single-threaded C++ core.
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
import time
import numpy as np
import shapely
import math

import jupedsim as jps
from jupedsim.serialization import TrajectoryWriter
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points, unary_union

from app.simulation.quality import SimulationGeometryError, qualify_result
from app.simulation.event_config import DEFAULT_SEED, WalkingSpeeds, release_tick, run_horizon_s, validate_calibration
from app.simulation.geometry import (arrival_exterior_apron,
                                     build_walkable_geometry,
                                     door_exterior_apron,
                                     exit_stage_polygon as _exit_stage_polygon,
                                     exit_stage_regions,
                                     exterior_entry_spawn_region,
                                     exterior_exit_stage_regions)

# Contract source + reusable pure helpers/constants (no circular imports)
from app.simulation.engine import (
    ARRIVAL_GROWTH, CELL, DT, FORCED_AFTER, MAX_AGENTS, MAX_STEPS, _append_seat,
    RECORD_BUDGET, RECORD_STRIDE, SEAT_ARRIVAL_RADIUS, SEAT_RADIUS, V0,
    ZONE_CROWD_RADIUS, ZONE_RADIUS,
    # Queue model — imported rather than restated so the two engines cannot
    # drift into simulating different crowds from the same inputs.
    BALK_AFTER, BALK_QUEUED_AFTER, DWELL_DEFAULT, QUEUE_DOOR_CLEAR, QUEUE_SLOTS, QUEUE_SPACING,
    SERVICE_FOOD, SERVICE_REGISTRATION,
    # Asset-driven rework (Tasks 1–4): the shared scenario vocabulary, the
    # zone/asset resolver and its placement/queue helpers.
    ACTIVITY_ZONES, SCENARIO_BUCKETS,
    _centers_dist2, _door_inside_point, _empty_result, _grid_spawn, _jitter_around,
    _nearest_exit, _obb_corners, _patience_factor, _primary_zone, _seat_ring,
    _zone_payload, assign_nearest, booth_sequence, build_zone_cell_map, choose_queue, holding_positions,
    normalize_distribution, phase_buckets, placement_behavior, resolve_scenario,
    resolve_zone_anchors, seat_order, zone_share_payload,
)

from app.simulation.progress import report
from app.simulation.arrival import (STANDING_RADIUS, arrival_counts, arrival_space,
                                    standing_destinations, validate_arrival_capacity)
from app.venue_geometry import enrich_opening, opening_inside, simulation_placements

logger = logging.getLogger("simulation")

# Logic-tick mapping: the phase model selects 5 (CFM, dt 0.02) or 10
# (SFM, dt 0.01) internal iterations per 0.1 s logic tick.
ITERS_PER_TICK = 10
FRAME_ITERS = RECORD_STRIDE * ITERS_PER_TICK       # 50 → a frame every 0.5 s sim
MAX_ITERATIONS = MAX_STEPS * ITERS_PER_TICK        # Legacy baseline; timing can extend it.
ARRIVAL_GROWTH_PER_SEC = ARRIVAL_GROWTH / DT       # 0.15 m/s (builtin: 0.015 m/tick)
STREAM_SLOTS = 12                                  # distinct entry points just inside the
                                                   # door; attendees cycle through them as
                                                   # they stream in and walk off. The
                                                   # per-agent stagger itself is the
                                                   # builtin formula (occupant i activates
                                                   # at tick int(i * 1.2)) in the loop.
SEED = 42
AGENT_RADIUS = 0.25
AGENT_MODEL_SFM = "social-force-model"
AGENT_MODEL_CFM = "collision-free-speed-v2"
CFM_TIME_GAP = 1.0        # s; V2's optimal-velocity time gap at personal space 1
SPAWN_CLEARANCE = 0.35     # m an agent must keep from the geometry when it is
                           # PLACED (jupedsim's own packer enforces the same via
                           # distance_to_polygon). SFM's walls are soft: agents
                           # that start closer than this get pushed through the
                           # boundary under crowd pressure and are lost as
                           # `ejected_count`, which is a failed run, not a result.
SPAWN_SPACING = 0.6        # m an unseated occupant must keep from a seated one —
                           # jps.distribute_by_number only spaces the agents it
                           # places itself, so the seats have to be carved out.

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
        self.frame_ids = []
        self.frame_ticks = []
        self.total_numbers = 0
        # Seated occupants are not jupedsim agents. Their fixed positions are
        # appended to the tail of every frame so the playback shows them, while
        # `walking_lens[i]` marks where the walkers end in frames[i] — density
        # aggregation reads only that prefix.
        self.static = []
        self.static_ids = []
        self.waiting = {}
        self.waiting_ids = {}
        self.agent_uid_by_jps_id = {}
        self.seated_jps_ids = set()
        self.walking_lens = []

    def begin_writing(self, simulation):
        pass

    def write_iteration_state(self, simulation):
        if simulation.iteration_count() % self._every_nth_frame != 0:
            return
        walking_coords = []
        walking_ids = []
        seated_coords = []
        seated_ids = []
        for agent in simulation.agents():
            pos = agent.position
            coords = (round(pos[0], 2), round(pos[1], 2))
            uid = self.agent_uid_by_jps_id.get(agent.id, agent.id)
            if agent.id in self.seated_jps_ids:
                seated_coords.extend(coords)
                seated_ids.append(uid)
            else:
                walking_coords.extend(coords)
                walking_ids.append(uid)
        self.walking_lens.append(len(walking_coords))
        frame = walking_coords + seated_coords + self.static
        f_ids = walking_ids + seated_ids + self.static_ids
        for key, (x, y) in self.waiting.items():
            frame += [round(x, 2), round(y, 2)]
            f_ids.append(self.waiting_ids.get(key, f"w:{key}"))
        self.frames.append(frame)
        self.frame_ids.append(f_ids)
        self.frame_ticks.append(simulation.iteration_count() // self._iters_per_tick)
        self.total_numbers += len(frame)

    def seat(self, x, y, uid=None):
        """An occupant sat down: from the next frame on it is a static point."""
        self.static += [round(x, 2), round(y, 2)]
        self.static_ids.append(uid if uid is not None else f"s:{len(self.static_ids)}")

    def every_nth_frame(self):
        return self._every_nth_frame

    def double_stride(self):
        self._every_nth_frame = min(self._every_nth_frame * 2, self._cap)


# ---------------------------------------------------------------------------
# Geometry
# ---------------------------------------------------------------------------

def _build_geometry(w, h, placements, boundary=None):
    """Walkable area = room minus placement footprints (shapely), with cleanup.

    Placements are cut out as their ROTATED footprint — the shape the canvas
    draws — so a turned stage is an obstacle the crowd walks around exactly as
    the planner sees it.
    """
    return build_walkable_geometry(w, h, placements, _obb_corners, boundary)


def _pick_exit_connected_polygon(geom, doors, w, h):
    """Return a single Polygon from `geom`, preferring the largest component
    that touches a usable door opening so isolated pockets are excluded."""
    if geom.is_empty:
        return geom
    if geom.geom_type == "Polygon":
        return geom
    polys = [g for g in getattr(geom, "geoms", ()) if g.geom_type == "Polygon" and not g.is_empty]
    if not polys:
        return geom
    door_zones = []
    for d in doors or ():
        if d.get("usable", True) and d.get("segment") and len(d["segment"]) >= 4:
            sx1, sy1, sx2, sy2 = map(float, d["segment"][:4])
            door_zones.append(LineString([(sx1, sy1), (sx2, sy2)]).buffer(0.35))
    if door_zones:
        dz = unary_union(door_zones)
        connected = [p for p in polys if p.intersects(dz)]
        if connected:
            return max(connected, key=lambda p: p.area)
    return max(polys, key=lambda p: p.area)


def _seal_narrow_passages(walkable, holes, doors, *, bridge_clearance=None):
    """Bridge sub-clearance gaps between obstacles and walls/other obstacles,
    then run morphological opening, so JuPedSim's shortest-path router never
    sends agents into SFM oscillation traps."""
    door_zones = []
    for d in doors or ():
        if d.get("usable", True) and d.get("segment") and len(d["segment"]) >= 4:
            sx1, sy1, sx2, sy2 = map(float, d["segment"][:4])
            door_zones.append(LineString([(sx1, sy1), (sx2, sy2)]).buffer(0.60))
    door_clear = unary_union(door_zones) if door_zones else None

    bridges = []
    if bridge_clearance and bridge_clearance > 0:
        ext = walkable.exterior
        for i, h1 in enumerate(holes):
            d_ext = h1.distance(ext)
            if 0.0 < d_ext < bridge_clearance:
                p1, p2 = nearest_points(h1, ext)
                bridge = p1.buffer(0.05).union(p2.buffer(0.05)).convex_hull
                if door_clear is None or not bridge.intersects(door_clear):
                    bridges.append(bridge)
            for j in range(i + 1, len(holes)):
                h2 = holes[j]
                d_hh = h1.distance(h2)
                if 0.0 < d_hh < bridge_clearance:
                    p1, p2 = nearest_points(h1, h2)
                    bridge = p1.buffer(0.05).union(p2.buffer(0.05)).convex_hull
                    if door_clear is None or not bridge.intersects(door_clear):
                        bridges.append(bridge)

    bridged = walkable.difference(unary_union(bridges)).buffer(0) if bridges else walkable
    bridged = _pick_exit_connected_polygon(bridged, doors, 0, 0)
    if bridged.geom_type != "Polygon" or bridged.is_empty:
        bridged = walkable

    routing_walkable = bridged
    eroded = bridged.buffer(-(AGENT_RADIUS - 0.01))
    if not eroded.is_empty:
        sealed = eroded.buffer(AGENT_RADIUS - 0.01, join_style=2).intersection(bridged).buffer(0)
        sealed = _pick_exit_connected_polygon(sealed, doors, 0, 0)
        if sealed.geom_type == "Polygon" and not sealed.is_empty:
            routing_walkable = sealed
    routing_holes = [Polygon(ring) for ring in routing_walkable.interiors]
    return routing_walkable, routing_holes


PROJECT_CLEARANCE = 0.12  # m a waypoint must keep from the walkable boundary.
                           # JuPedSim's navmesh rejects points that lie ON the
                           # boundary even though shapely's covers() accepts them.

def _project(pt, walkable, holes, w, h):
    """Snap a point strictly inside the walkable area.

    JuPedSim rejects agents and stages on or outside the navmesh boundary even
    when Shapely's ``covers()`` accepts the point. Queue slots, holding spots
    and seats therefore have to be nudged inside, not merely clamped to the
    project rectangle: a room boundary can be smaller than the canvas (an
    offset room inside a larger venue), and a desk can sit against that wall.
    Points inside OR ON a placement-hole boundary project 0.5 m away from the
    hole centroid first, then to the nearest point that keeps the solver's
    clearance. The final fallback is a guaranteed-inside representative point.
    """
    def _is_clear(candidate):
        cp = Point(candidate)
        return (walkable.contains(cp)
                and walkable.boundary.distance(cp) > PROJECT_CLEARANCE * 0.5
                and all(hole.distance(cp) > 1e-6 for hole in holes))

    def _nearest_clear(candidate):
        """Nearest strictly interior point with the solver's clearance."""
        interior = walkable.buffer(-PROJECT_CLEARANCE)
        if interior.is_empty:
            interior = walkable.buffer(-PROJECT_CLEARANCE * 0.25)
        if interior.is_empty:
            return None
        # Holes removed from the routed polygon (a desk sealed against a wall)
        # are still obstacles: do not let a waypoint land back inside one.
        if holes:
            interior = interior.difference(
                unary_union([hole.buffer(PROJECT_CLEARANCE * 0.5) for hole in holes]))
            if interior.is_empty:
                return None
        q = nearest_points(interior, Point(candidate))[0]
        if _is_clear((q.x, q.y)):
            return (float(q.x), float(q.y))
        return None

    p = Point(pt)
    if _is_clear(pt):
        return pt

    for hole in holes:
        if hole.contains(p) or hole.distance(p) <= 1e-6:
            near = hole.exterior.interpolate(hole.exterior.project(p))
            c = hole.centroid
            dx, dy = near.x - c.x, near.y - c.y
            d = math.hypot(dx, dy) or 1.0
            out = (near.x + 0.5 * dx / d, near.y + 0.5 * dy / d)
            if _is_clear(out):
                return out
            projected = _nearest_clear(out)
            if projected is not None:
                return projected

    projected = _nearest_clear(pt)
    if projected is not None:
        return projected

    # Last resort: an interior representative point. This keeps the solver
    # running instead of returning a boundary coordinate it will reject.
    rep = walkable.representative_point()
    return (float(rep.x), float(rep.y))


def _exit_stage_regions(door, w, h, walkable):
    return exit_stage_regions(door, w, h, walkable, agent_radius=AGENT_RADIUS)


def _build_exit_stages(sim, doors, w, h, walkable, exterior=False):
    ids, centers, blocked, warnings = [], [], [], []
    for door in doors:
        regions, obstructed = (
            exterior_exit_stage_regions(door, w, h, walkable, agent_radius=AGENT_RADIUS)
            if exterior else _exit_stage_regions(door, w, h, walkable)
        )
        label = str(door.get("id") or door.get("wall", "unknown"))
        if not regions:
            blocked.append(door)
            warnings.append(
                f"Exit {label} is obstructed or too narrow for the model's 0.5 m body diameter; "
                "it was excluded from egress routes. Move the blocking asset or revise the doorway.")
            continue
        if obstructed:
            warnings.append(f"Exit {label} is partially obstructed; only its clear opening was used.")
        for region in regions:
            try:
                ids.append(sim.add_exit_stage(region))
            except RuntimeError as exc:
                raise SimulationGeometryError(
                    f"Exit {label} could not be placed inside the walkable area. Check assets near that doorway.") from exc
            centers.append((region.centroid.x, region.centroid.y))
    if not ids:
        raise SimulationGeometryError(
            "No usable exit remains: the door approaches are obstructed or narrower than the model's 0.5 m body diameter.")
    return ids, centers, blocked, warnings


def _queue_slots(service_point, walkable, holes, w, h, doors=None):
    """Queue slot positions extending from the asset front.

    The queue axis is the wall-aligned direction with the LONGEST clear run
    from the service point. Walls, placements and a doorway's approach end the
    run: a line across an entrance blocks the people it serves, so the next
    axis is chosen instead. Returns (slots, post) where slots[0] is the service
    position and post is 2.5 m perpendicular to the axis — served and balked
    agents walk there (registration) or onward.
    """
    door_centers = [opening_inside(d, w, h, 0.0) for d in (doors or [])]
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
            if any(math.hypot(x - dx, y - dy) < QUEUE_DOOR_CLEAR for dx, dy in door_centers):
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

    # Step-aside point: choose the perpendicular side with more clearance from
    # walls and doorways. The +90-degree point can be outside the room or at
    # the entrance, blocking the queue it serves.
    candidates = [
        (service_point[0] - 2.5 * uy, service_point[1] + 2.5 * ux),
        (service_point[0] + 2.5 * uy, service_point[1] - 2.5 * ux),
    ]

    def post_score(point):
        wall = walkable.boundary.distance(Point(point))
        door = (min(math.hypot(point[0] - dx, point[1] - dy) for dx, dy in door_centers)
                if door_centers else 99.0)
        return (door, wall)

    projected = [_project(p, walkable, holes, w, h) for p in candidates]
    post = max(projected, key=post_score)
    return slots, post


def _standing_positions(walkable, taken, count, seed=SEED):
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
    report("placing", requested_standing=count, occupied_seats=len(taken))
    if taken:
        limit = SPAWN_SPACING ** 2
        for factor in (3, 6, 12):
            candidates = _distribute(walkable, min(count * factor, 2000),
                                     distance_to_polygon=SPAWN_CLEARANCE, seed=seed)
            if candidates is None:
                break
            kept = [p for p in candidates
                    if all((p[0] - sx) ** 2 + (p[1] - sy) ** 2 >= limit for sx, sy in taken)]
            if len(kept) >= count:
                return kept[:count]
        logger.warning("standing occupants could not be kept clear of the seats "
                       "(%d needed) - falling back to a plain distribution", count)
    return _distribute(walkable, count, distance_to_polygon=SPAWN_CLEARANCE, seed=seed)


def _distribute(polygon, n, distance_to_polygon=0.2, seed=SEED):
    """Seeded rejection sampling with batched geometry tests.

    Match JuPedSim 1.4.2's seed, candidate order, strict interior test,
    minimum distances and 10,000 consecutive-failure budget. Its Python
    helper measures every obstacle ring separately for every candidate;
    GEOS can compute the same boundary distance in one vectorized call.
    The solver's forces, time step and occupant count are untouched.
    """
    if polygon.geom_type != "Polygon":
        return None
    boundary = polygon.boundary
    minx, miny, maxx, maxy = polygon.bounds
    for spacing in (0.5, 0.45, 0.4, 0.35):
        report("packing", requested_candidates=n, spacing_m=spacing,
               usable_area_m2=round(polygon.area, 2))
        rng = np.random.RandomState(seed)
        samples, cells = [], {}
        rejected = 0
        while len(samples) < n and rejected <= 10000:
            candidates = rng.uniform((minx, miny), (maxx, maxy), size=(2048, 2))
            valid = shapely.contains_xy(polygon, candidates[:, 0], candidates[:, 1]) & (
                shapely.distance(boundary, shapely.points(candidates)) >= distance_to_polygon)
            for index, point in enumerate(candidates):
                if rejected > 10000 or len(samples) >= n:
                    break
                x, y = float(point[0]), float(point[1])
                cell = (int((x - minx) // spacing), int((y - miny) // spacing))
                clear = valid[index] and all(
                    math.hypot(x - sx, y - sy) >= spacing
                    for dx in (-1, 0, 1) for dy in (-1, 0, 1)
                    for sx, sy in cells.get((cell[0] + dx, cell[1] + dy), ()))
                if clear:
                    samples.append((x, y))
                    cells.setdefault(cell, []).append((x, y))
                    rejected = 0
                else:
                    rejected += 1
        if len(samples) == n:
            return samples
    logger.warning("distribute_by_number failed — falling back to jitter spawn")
    return None


def _snapshot(agents_now, zone_map, gx, gy, t, seated=0):
    """Crowd snapshot every 5 s (builtin `_zone_snapshot` parity).

    `agents_now` is the walking crowd only — seated occupants were never handed
    to the core — so the seated head count is passed in alongside it.
    Membership comes from the run's zone cell map: each walker is counted in at
    most one participating zone, matching the heat overlay and the shares."""
    zone_counts = {z: 0 for z in (*ACTIVITY_ZONES, "exit")}
    for ag in agents_now:
        x, y = ag.position
        cx, cy = int(x), int(y)
        if 0 <= cx < gx and 0 <= cy < gy:
            zone = zone_map[cy * gx + cx]
            if zone in zone_counts:
                zone_counts[zone] += 1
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


def _simulate(inputs, config):
    """Run the JuPedSim SFM simulation. Returns the builtin contract dict."""
    w = max(float(inputs.get("width") or 20.0), 5.0)
    h = max(float(inputs.get("height") or 15.0), 5.0)
    doors = [enrich_opening(d, w, h, inputs.get("boundary")) for d in inputs.get("doors") or []]
    placements = simulation_placements(inputs)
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
    agent_model = AGENT_MODEL_CFM if scenario == "Arrival & Settling" else AGENT_MODEL_SFM
    dist = normalize_distribution(config.get("zone_distribution"))
    horizon_s = run_horizon_s(config)
    spawn_points = list(config.get("spawn_points") or [])
    requested_occupancy = max(int(inputs.get("occupancy") or 0), 0)
    n = min(requested_occupancy, MAX_AGENTS)

    gx, gy = max(1, int(math.ceil(w / CELL))), max(1, int(math.ceil(h / CELL)))

    # Shared asset-driven resolver: anchors, per-activity asset lists and the
    # source provenance ("asset" / "override" / "fallback") both engines and
    # the payload agree on.
    resolved = resolve_zone_anchors(w, h, doors, placements, spawn_points, inputs.get('boundary'))
    anchors, assets = resolved["zones"], resolved["assets"]
    sources = resolved["sources"]
    exit_doors, exit_centers = resolved["exit_doors"], resolved["exit_centers"]
    zone_sources, zone_assets = _zone_payload(scenario, resolved)

    if n == 0:
        result = _empty_result(w, h, gx, gy, scenario, anchors, exit_centers, resolved)
        result["engine"] = ENGINE_NAME
        result["engine_model"] = agent_model
        result["geometry_model"] = "venue-floor-v2"
        return result

    zone_map_data = build_zone_cell_map(
        w, h, gx, gy, anchors, assets, zone_sources, exit_centers, scenario)

    # ---------------------------------------------------------------- geometry
    report("geometry", placements=len(placements), requested_people=n)
    walkable, holes = _build_geometry(w, h, placements, inputs.get("boundary"))
    # Seal impassably narrow (< 2 * AGENT_RADIUS + 0.20 m) slivers and pinch
    # gaps between obstacles/walls so JuPedSim's shortest-path router routes
    # around obstacles instead of pushing people into SFM oscillation traps.
    bridge_clearance = (2 * AGENT_RADIUS + 0.20) if scenario in ("Evacuation", "Disperse") else None
    routing_walkable, routing_holes = _seal_narrow_passages(
        walkable, holes, doors, bridge_clearance=bridge_clearance
    )
    escape_clear = routing_walkable.buffer(-(AGENT_RADIUS + 0.12))
    if escape_clear.is_empty:
        escape_clear = routing_walkable.buffer(-AGENT_RADIUS)
    if escape_clear.is_empty:
        escape_clear = routing_walkable
    aprons = []
    if scenario == "Arrival & Settling":
        entrance_door = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        ent_regions, _ = _exit_stage_regions(entrance_door, w, h, walkable)
        if ent_regions:
            aprons.append(arrival_exterior_apron(entrance_door, w, h))
    else:
        for door in exit_doors:
            ex_regions, _ = _exit_stage_regions(door, w, h, walkable)
            if ex_regions:
                aprons.append(door_exterior_apron(door, w, h))
    sim_walkable = unary_union([routing_walkable, *aprons]).buffer(0) if aprons else routing_walkable
    if sim_walkable.geom_type != "Polygon":
        sim_walkable = walkable
    rects = [(float(p["x"]), float(p["y"]), float(p["w"]), float(p["h"]),
              float(p.get("rotation") or 0)) for p in placements]
    waypoints = {z: _project(anchors[z], routing_walkable, routing_holes, w, h) for z in ACTIVITY_ZONES}
    counts = phase_buckets(scenario, dist, n)
    primary = _primary_zone(scenario, counts)
    primary_centers = (exit_centers if primary == "exit"
                       else (assets.get(primary) or [anchors[primary]]))

    # ---------------------------------------------------------------- setup
    # Arrival uses JuPedSim's collision-free V2 model so queueing keeps
    # personal space; Evacuation uses the Social Force Model because pushing
    # behaviour at doors is what the paper and its validation describe. Both
    # phases remain JuPedSim; the CFM takes a 0.02 s operational step and the
    # SFM keeps 0.01 s for stability at packed exits.
    is_evac = scenario == "Evacuation"
    # CFM is a velocity model and is stable at the coarser step; halving the
    # iteration count keeps the 600 s wall-clock budget within reach for the
    # 150-person queue that timed out under the previous SFM/V3 setup.
    dt_internal = 0.02 if agent_model == AGENT_MODEL_CFM else 0.01
    iters_per_tick = int(round(DT / dt_internal))
    frame_iters = RECORD_STRIDE * iters_per_tick

    writer = _MemTrajectoryWriter(every_nth_frame=frame_iters, iters_per_tick=iters_per_tick)
    if agent_model == AGENT_MODEL_CFM:
        model = jps.CollisionFreeSpeedModelV2()
    else:
        model = jps.SocialForceModel()
    sim = jps.Simulation(
        model=model,
        geometry=sim_walkable,
        trajectory_writer=writer,
        dt=dt_internal,
    )
    exit_ids, routing_exit_centers, blocked_exits, geometry_warnings = _build_exit_stages(
        sim, exit_doors, w, h, walkable, exterior=is_evac)
    if scenario == "Arrival & Settling":
        entrance = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        if entrance in blocked_exits:
            raise SimulationGeometryError(
                f"Entrance {entrance.get('id') or entrance.get('wall')} is obstructed. "
                "Clear the entrance before simulating arrivals.")
    wp_ids = {z: sim.add_waypoint_stage(waypoints[z], 1.0) for z in ACTIVITY_ZONES}

    walking_speeds = WalkingSpeeds(config, V0)
    next_speed = walking_speeds.sample()
    seed = config.get("seed", DEFAULT_SEED)
    tracker = {}          # agent_id -> per-agent journey bookkeeping (see scenario setup)
    static_seated = []    # positions of occupants that stay put for the whole run
    static_fallback = []  # fallback positions when a static seated agent cannot enter sim
    queues = []           # queue configs: {stage, service, post_jid, post_sid, ...}
    pending_departures = []  # (release tick, index, journey, stage, position, record)
    seat_journeys = {}    # (round(x,2), round(y,2)) -> (jid, sid)

    next_uid = 0

    def _seat_journey(pos):
        key = (round(pos[0], 2), round(pos[1], 2))
        cached = seat_journeys.get(key)
        if cached is not None:
            return cached
        sid = sim.add_waypoint_stage(pos, 0.25)
        jid = sim.add_journey(jps.JourneyDescription([sid]))
        seat_journeys[key] = (jid, sid)
        return jid, sid

    def _agent_parameters(jid, sid, pos, desired_speed, radius, *, static=False):
        """Agent parameters for the phase's JuPedSim model.

        CFM V2 has per-agent time-gap/radius/repulsion parameters and no mass;
        SFM keeps the published mass/social-force fields. The calibration's
        personal-space multiplier maps to the CFM time gap, which controls the
        spacing the optimal-velocity relation maintains.
        """
        if agent_model == AGENT_MODEL_CFM:
            return jps.CollisionFreeSpeedModelV2AgentParameters(
                journey_id=jid, stage_id=sid, position=pos,
                desired_speed=desired_speed, radius=radius,
                time_gap=max(0.25, min(4.0, CFM_TIME_GAP * config.get("personal_space_scale", 1))),
            )
        return jps.SocialForceModelAgentParameters(
            journey_id=jid, stage_id=sid, position=pos,
            desired_speed=desired_speed, radius=radius,
            mass=50000.0 if static else 80.0,
            agent_scale=(60.0 if static else 2000.0) * config.get("personal_space_scale", 1),
            force_distance=0.05 if static else 0.08,
        )

    def add_agent(jid, sid, pos):
        nonlocal next_speed, next_uid
        before = {ag.id for ag in sim.agents()}
        try:
            aid = sim.add_agent(_agent_parameters(jid, sid, pos, next_speed, AGENT_RADIUS))
        except RuntimeError:
            # JuPedSim can partially insert an agent before rejecting its
            # journey/stage and raising. A caller retry would otherwise leave
            # an untracked "phantom" agent in the core (the run-249 failure).
            # Mark anything it created for removal before propagating.
            for candidate in {ag.id for ag in sim.agents()} - before:
                try:
                    sim.mark_agent_for_removal(candidate)
                except RuntimeError:
                    pass
            raise
        writer.agent_uid_by_jps_id[aid] = next_uid
        next_uid += 1
        # A rejected placement keeps its sampled speed on every retry; do not
        # bias the distribution or consume new draws when an entrance is busy.
        next_speed = walking_speeds.sample()
        return aid

    def add_agent_safe(jid, sid, pos):
        """add_agent with deterministic nudges around jupedsim's proximity
        constraint ("too close to agent") — returns None if nothing fits.

        Callers retry with further candidate positions, so a None here is not
        a lost agent; the true shortfall is measured at the end as
        `requested - len(tracker)`."""
        for dx, dy in ((0.0, 0.0), *NUDGE_OFFSETS):
            candidate = (
                pos if (dx == 0.0 and dy == 0.0)
                else _project((pos[0] + dx, pos[1] + dy), routing_walkable, routing_holes, w, h)
            )
            try:
                return add_agent(jid, sid, candidate)
            except RuntimeError:
                pass
        return None

    def sit_out(pos):
        """An occupant that takes no part in this phase: stays anchored in sim
        as a zero-speed high-mass agent so walkers steer around occupied seats."""
        nonlocal next_uid
        static_seated.append(pos)
        try:
            jid, sid = _seat_journey(pos)
            aid = sim.add_agent(_agent_parameters(jid, sid, pos, 0.0, 0.12, static=True))
            writer.agent_uid_by_jps_id[aid] = next_uid
            next_uid += 1
            writer.seated_jps_ids.add(aid)
        except RuntimeError:
            static_fallback.append(pos)
            writer.seat(pos[0], pos[1])

    # ----------------------------------------------------------------- seating
    # Occupants sit in the seats their placed assets declare; whatever the
    # seating plan cannot hold stands instead, spread by the seeded jupedsim
    # packer exactly as every occupant used to be.
    report("seating", requested_people=n)
    seats = _build_seats(placements, routing_walkable, routing_holes, w, h)
    seat_perm = seat_order(len(seats))
    overflow_n = max(0, n - len(seats))
    overflow_pos = []
    entry_space = None
    if scenario == "Arrival & Settling":
        entry_space = arrival_space(walkable, entrance, w, h)
        if entry_space is None:
            raise SimulationGeometryError("The entrance has no body-clear route into the venue. Clear its approach.")
        overflow_pos = standing_destinations(
            entry_space, doors, w, h, seats, overflow_n, seed)
        validate_arrival_capacity(n, len(seats), len(overflow_pos))
    elif overflow_n:
        taken = [seats[seat_perm[i]] for i in range(min(n, len(seats)))]
        overflow_pos = (_standing_positions(routing_walkable, taken, overflow_n, seed)
                        or [_grid_spawn(i, w, h) for i in range(overflow_n)])

    def seat_for(i):
        return seats[seat_perm[i]] if i < len(seats) else None

    def start_point(i, seat):
        if seat is not None:
            return seat
        return _project(overflow_pos[i - len(seats)], routing_walkable, routing_holes, w, h)

    bucket_order = SCENARIO_BUCKETS[scenario]

    def bucket_for(i):
        seen = 0
        for key in bucket_order:
            seen += counts.get(key, 0)
            if i < seen:
                return key
        return bucket_order[-1]

    # ------------------------------------------------------------- scenarios
    report("journeys", requested_people=n, seat_capacity=len(seats))
    arrival_plans = []    # (jid, sid, rec template) per occupant, streamed on the builtin stagger
    stream_positions = []

    if scenario == "Arrival & Settling":
        # Attendees stream in through the entrance on the builtin stagger
        # (occupant i activates at tick int(i * 1.2), engine.py `pending`) and
        # walk to the shortest check-in line (nearest desk on a tie; survey
        # Q7/Q9/Q15). When the line is full they wait at a dispersed holding
        # spot around that same desk and retry as slots free; served and balked attendees walk
        # to their own chair or separate standing destination. No check-in asset in
        # the layout (`sources["registration"] == "fallback"`): nobody queues
        # — guests walk directly to their assigned seat or standing spot.
        entrance = next((d for d in doors if d.get("type") == "entrance"), doors[0])
        if entry_space is None:
            raise SimulationGeometryError("The entrance has no body-clear route into the venue. Clear its approach.")
        # Stage arriving guests outside the entrance (0.45 m..2.0 m outside)
        # so they are visibly outside before walking through the doorway.
        spawn_poly = exterior_entry_spawn_region(entrance, w, h).intersection(sim_walkable)
        slots = STREAM_SLOTS
        positions = None
        if not spawn_poly.is_empty:
            positions = _distribute(spawn_poly, slots, distance_to_polygon=0.15, seed=seed)
        if not positions:
            cx, cy = opening_inside(entrance, w, h, -1.25)
            nx, ny = entrance.get("normal") or (0.0, 1.0)
            tx, ty = -ny, nx
            positions = [
                (cx + tx * dx + nx * dy, cy + ty * dx + ny * dy)
                for dy in (-0.5, 0.0, 0.5)
                for dx in (-0.2, 0.0, 0.2)
            ]
        stream_positions = [p for p in positions if sim_walkable.covers(Point(p))]
        if not stream_positions:
            raise SimulationGeometryError("No clear arrival position fits outside the entrance. Clear its approach.")

        def destination_for(i):
            seat = seat_for(i)
            if seat is not None:
                return seat
            index = i - len(seats)
            return overflow_pos[index] if index < len(overflow_pos) else None

        if sources.get("registration") == "fallback":
            # Each guest has a distinct final destination, including overflow.
            for i in range(n):
                seat = seat_for(i)
                destination = destination_for(i)
                if destination is None:
                    arrival_plans.append(None)
                    continue
                sid = sim.add_waypoint_stage(destination, SEAT_ARRIVAL_RADIUS if seat else STANDING_RADIUS)
                jid, targets = sim.add_journey(jps.JourneyDescription([sid])), [destination]
                arrival_plans.append({
                    "jid": jid, "sid": sid,
                    "rec": {"mode": None, "targets": targets, "holds": None,
                            "stage_ids": None, "jid": jid, "stage": 0,
                            "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                            "exited": False, "ejected": False, "spawn": None,
                            "exit_center": None, "seat": seat,
                            "standing_target": seat is None,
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
                    _project(q_anchor, routing_walkable, holes, w, h), routing_walkable, holes, w, h,
                    doors=doors)
                qid = sim.add_queue_stage(q_slots)
                post_sid = sim.add_waypoint_stage(post, 1.0)
                post_jid = sim.add_journey(jps.JourneyDescription([post_sid]))
                enter = jps.JourneyDescription([qid, post_sid])
                enter.set_transition_for_stage(
                    qid, jps.Transition.create_fixed_transition(post_sid))
                queues.append({"stage": qid, "slots": q_slots, "post": post,
                               "post_sid": post_sid, "post_jid": post_jid,
                               "enter_jid": sim.add_journey(enter),
                               "service": service, "zone": "registration",
                               "anchor": q_anchor})

            # Every desk owns its dispersed holding band. An attendee waiting
            # for queue 2 must wait beside desk 2, not walk to the primary desk
            # first and then cross back when a slot frees.
            for q in queues:
                q["holding"] = holding_positions(
                    q["anchor"], w, h, rects, n, doors=doors, walkable=routing_walkable)
            assigned = [0] * len(queues)

            for i in range(n):
                seat = seat_for(i)
                destination = destination_for(i)
                if destination is None:
                    arrival_plans.append(None)
                    continue
                # Balanced nearest-tail assignment from the spawn point,
                # exactly as the builtin does at activation.
                qi = choose_queue(stream_positions[i % len(stream_positions)], queues, assigned)
                assigned[qi] += 1
                q = queues[qi]
                hold_pt = _project(q["holding"][i], routing_walkable, holes, w, h)
                hold_sid = sim.add_waypoint_stage(hold_pt, ZONE_RADIUS)
                hold_jid = sim.add_journey(jps.JourneyDescription([hold_sid]))
                if seat is None:
                    post_sid = sim.add_waypoint_stage(destination, STANDING_RADIUS)
                    enter = jps.JourneyDescription([q["stage"], post_sid])
                    enter.set_transition_for_stage(q["stage"], jps.Transition.create_fixed_transition(post_sid))
                    enter_jid = sim.add_journey(enter)
                    post_jid = sim.add_journey(jps.JourneyDescription([post_sid]))
                    post_targets = [destination]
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
                            "standing_target": seat is None,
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
                _project(food_anchor, walkable, holes, w, h), walkable, holes, w, h, doors=doors)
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
                          for sp in holding_positions(q["anchor"], w, h, rects, n, doors=doors,
                                                      walkable=walkable)]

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
            ex, ey, ei = _nearest_exit(x, y, routing_exit_centers)
            jid = sim.add_journey(jps.JourneyDescription([exit_ids[ei]]))
            rec = {"mode": None, "targets": None, "holds": None,
                            "stage_ids": None, "jid": jid, "stage": 0,
                            "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                            "exited": False, "ejected": False, "spawn": pos,
                            "exit_center": (ex, ey), "seat": seat,
                            "seat_target": False, "post_done": True}
            aid = add_agent_safe(jid, exit_ids[ei], pos)
            if aid is not None:
                tracker[aid] = rec

    else:  # Evacuation
        # The exit share walks out through the nearest door — while `stay`
        # sits the transition out and is reported as seated_static_count.
        # When initial_positions from a prior Arrival & Settling run are
        # provided, evacuees start from those settled coordinates.
        initial_positions = config.get("initial_positions") or []
        for i in range(n):
            seat = seat_for(i)
            if i < len(initial_positions):
                pos = _project((float(initial_positions[i][0]), float(initial_positions[i][1])),
                               routing_walkable, routing_holes, w, h)
            else:
                pos = _project(start_point(i, seat), routing_walkable, routing_holes, w, h)
            if bucket_for(i) in ("seated", "stay"):
                sit_out(pos)
                continue
            ex, ey, ei = _nearest_exit(pos[0], pos[1], routing_exit_centers)
            jid = sim.add_journey(jps.JourneyDescription([exit_ids[ei]]))
            rec = {"mode": None, "targets": None, "holds": None,
                            "stage_ids": None, "jid": jid, "stage": 0,
                            "wp_since": 0.0, "wp_arrived": None, "arrived_at": None,
                            "exited": False, "ejected": False, "spawn": pos,
                            "exit_center": (ex, ey), "seat": seat,
                            "seat_target": False, "post_done": True}
            if scenario == "Disperse" and config.get("departure_window_s") is not None:
                release = release_tick(len(pending_departures), counts["exit"],
                                       config["departure_window_s"], DT)
                pending_departures.append((release, i, jid, exit_ids[ei], pos, rec))
                writer.waiting[i] = pos
            elif scenario == "Evacuation" and config.get("pre_movement_delay_s"):
                release = 1 + int(math.ceil(float(config["pre_movement_delay_s"]) / DT))
                pending_departures.append((release, i, jid, exit_ids[ei], pos, rec))
                writer.waiting[i] = pos
            else:
                aid = add_agent_safe(jid, exit_ids[ei], pos)
                if aid is None and scenario == "Evacuation":
                    for alt in (_standing_positions(routing_walkable, [pos], 4, seed + i) or []):
                        alt_proj = _project(alt, routing_walkable, routing_holes, w, h)
                        alt_ex, alt_ey, alt_ei = _nearest_exit(alt_proj[0], alt_proj[1], routing_exit_centers)
                        alt_jid = sim.add_journey(jps.JourneyDescription([exit_ids[alt_ei]]))
                        aid = add_agent_safe(alt_jid, exit_ids[alt_ei], alt_proj)
                        if aid is not None:
                            rec["spawn"] = alt_proj
                            rec["exit_center"] = (alt_ex, alt_ey)
                            break
                if aid is not None:
                    tracker[aid] = rec

    # ---------------------------------------------------------------- main loop
    agents_start = list(sim.agents())
    walking_start = [ag for ag in agents_start if ag.id not in writer.seated_jps_ids]
    seated_start = [ag for ag in agents_start if ag.id in writer.seated_jps_ids]
    prepared_positions = ([stream_positions[i % len(stream_positions)] for i in range(n)]
                          if scenario == "Arrival & Settling" else
                          [ag.position for ag in walking_start]
                          + [ag.position for ag in seated_start]
                          + static_fallback
                          + list(writer.waiting.values()))
    prepared_frame = [round(coordinate, 2) for pos in prepared_positions for coordinate in pos]
    prepared_ids = (list(range(len(prepared_positions))) if scenario == "Arrival & Settling"
                    else [writer.agent_uid_by_jps_id.get(ag.id, ag.id) for ag in walking_start]
                    + [writer.agent_uid_by_jps_id.get(ag.id, ag.id) for ag in seated_start]
                    + list(writer.static_ids)
                    + [writer.waiting_ids.get(k, f"w:{k}") for k in writer.waiting])
    max_crowd = 0
    per_minute = []
    seen_removed = set()
    q_clocks = {}         # queue stage id -> t when the current service interval started
    next_i = 0            # Arrival streaming index
    aborted_reason = None  # solver error that stopped the run before its horizon

    def arrival_state():
        return arrival_counts(requested_occupancy, len(tracker),
                              sum(bool(rec.get("seated")) for rec in tracker.values()),
                              sum(bool(rec.get("standing_target")) and rec["arrived_at"] is not None
                                  and not rec.get("ejected") for rec in tracker.values()),
                              sum(bool(rec.get("ejected")) for rec in tracker.values()),
                              max(0, overflow_n - len(overflow_pos)))

    def _stand_still(rec, agent_id):
        """A standing arrival that reached its destination settles calmly."""
        try:
            ag = sim.agent(agent_id)
            ag.model.desired_speed = 0.0
            ag.model.radius = 0.15
            if agent_model == AGENT_MODEL_SFM:
                ag.model.mass = 50000.0
                ag.model.agent_scale = 150.0 * config.get("personal_space_scale", 1)
                ag.model.force_distance = 0.05
                ag.model.velocity = (0.0, 0.0)
        except RuntimeError:
            pass

    def _sit(rec, agent_id):
        """An occupant that has finished its errand sits down: placed at its
        exact chair coordinate in playback and removed from jupedsim so
        latecomers can still reach inner seats around the same table."""
        seat = rec.get("seat")
        if seat is None or rec.get("seated"):
            return
        rec["seated"] = True
        writer.seat(seat[0], seat[1], uid=writer.agent_uid_by_jps_id.get(agent_id, agent_id))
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
                    targeting_map[rec["queue_id"]] = targeting_map.get(rec["queue_id"], 0) + 1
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
        radius = (SEAT_ARRIVAL_RADIUS if heading_home else STANDING_RADIUS if rec.get("standing_target") else
                  min(ZONE_RADIUS + ARRIVAL_GROWTH_PER_SEC * (t - rec["wp_since"]),
                      ZONE_CROWD_RADIUS))
        if d < radius:
            rec["stage"] += 1
            rec["wp_since"] = t
            if rec["stage"] >= len(rec["targets"]):
                rec["post_done"] = True
                if rec["arrived_at"] is None:
                    rec["arrived_at"] = t
                if rec.get("seat") is not None:
                    _sit(rec, ag.id)
                elif rec.get("standing_target"):
                    _stand_still(rec, ag.id)
        elif scenario not in ("Evacuation", "Arrival & Settling") and (t - rec["wp_since"]) >= FORCED_AFTER:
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
            if scenario != "Evacuation" and (t - rec["wp_since"]) >= FORCED_AFTER:
                # jammed on the way to a stop or returning to seat: the crowd
                # in reality still gets there; the 5-minute cap ends the run
                # regardless, so the tour is reported finished with remaining
                # stops uncompleted.
                if rec["arrived_at"] is None:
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

    run_steps = (int(round(horizon_s / DT)) if any(config.get(k) is not None for k in
                 ("arrival_window_s", "departure_window_s", "pre_movement_delay_s")) else MAX_STEPS)
    next_progress = 0.0
    for tick in range(1, run_steps + 1):
        t = tick * DT
        now = time.monotonic()
        if now >= next_progress:
            report("simulating", engine=ENGINE_NAME, simulated_seconds=round(t, 2),
                   horizon_seconds=horizon_s, active_agents=sim.agent_count(),
                   pending_agents=(n - next_i if scenario == "Arrival & Settling" else len(pending_departures)),
                   exited_agents=sum(bool(rec.get("exited")) for rec in tracker.values()),
                   ejected_agents=sum(bool(rec.get("ejected")) for rec in tracker.values()),
                   static_agents=len(static_seated), requested_people=n,
                   **({"arrival": arrival_state()} if scenario == "Arrival & Settling" else {}))
            next_progress = now + 1

        deferred = []
        while pending_departures and tick >= pending_departures[0][0]:
            release_t, index, jid, sid, pos, rec = pending_departures.pop(0)
            aid = add_agent_safe(jid, sid, pos)
            if aid is None and scenario == "Evacuation":
                for alt in (_standing_positions(routing_walkable, [pos], 4, seed + index) or []):
                    alt_proj = _project(alt, routing_walkable, routing_holes, w, h)
                    alt_ex, alt_ey, alt_ei = _nearest_exit(alt_proj[0], alt_proj[1], routing_exit_centers)
                    alt_jid = sim.add_journey(jps.JourneyDescription([exit_ids[alt_ei]]))
                    aid = add_agent_safe(alt_jid, exit_ids[alt_ei], alt_proj)
                    if aid is not None:
                        rec["spawn"] = alt_proj
                        rec["exit_center"] = (alt_ex, alt_ey)
                        break
            if aid is None:
                deferred.append((release_t, index, jid, sid, pos, rec))
                continue
            rec["wp_since"] = t
            tracker[aid] = rec
            writer.agent_uid_by_jps_id[aid] = writer.waiting_ids.pop(index, f"w:{index}")
            writer.waiting.pop(index, None)
        if deferred:
            pending_departures[:0] = deferred

        if scenario == "Arrival & Settling":
            # Builtin streaming parity: the configured arrival period determines
            # each release (legacy requests retain their old stagger). JuPedSim's proximity
            # constraint can block a spawn — retry on a later tick
            # (deterministic deferral).
            while next_i < n and tick >= release_tick(
                    next_i, n, config.get("arrival_window_s"), DT,
                    legacy_arrival=True):
                plan = arrival_plans[next_i]
                if plan is None:
                    break  # No standing space: retain the shortfall outside.
                aid = None
                for offset in range(len(stream_positions)):
                    pos = stream_positions[(next_i + offset) % len(stream_positions)]
                    try:
                        aid = add_agent(plan["jid"], plan["sid"], pos)
                        break
                    except RuntimeError:
                        continue
                if aid is None:
                    break  # Every entry position is busy; retry next tick.
                rec = dict(plan["rec"])
                rec["spawn"] = pos
                rec["wp_since"] = t
                rec["since"] = t
                tracker[aid] = rec
                next_i += 1

        # Early lateral sidestepping for head-on walkers so they pass smoothly
        # instead of bouncing nose-to-nose in aisles. This is an SFM-specific
        # safeguard; the CFM V2 state exposes no velocity to read here.
        walkers_step = [ag for ag in sim.agents() if ag.id not in writer.seated_jps_ids]
        if agent_model == AGENT_MODEL_SFM and len(walkers_step) >= 2:
            buckets_ss = {}
            for ag in walkers_step:
                key = (int(ag.position[0] // 1.6), int(ag.position[1] // 1.6))
                buckets_ss.setdefault(key, []).append(ag)
            for a in walkers_step:
                va = a.model.velocity
                sa = math.hypot(va[0], va[1])
                if sa <= 0.35:
                    continue
                ax, ay = a.position
                bx0, by0 = int(ax // 1.6), int(ay // 1.6)
                for ox in (-1, 0, 1):
                    for oy in (-1, 0, 1):
                        for b in buckets_ss.get((bx0 + ox, by0 + oy), ()):
                            if b.id <= a.id:
                                continue
                            dx = b.position[0] - ax
                            dy = b.position[1] - ay
                            d2 = dx * dx + dy * dy
                            if not (0.25 < d2 < 2.25):
                                continue
                            vb = b.model.velocity
                            sb = math.hypot(vb[0], vb[1])
                            if sb <= 0.35:
                                continue
                            if (va[0] * vb[0] + va[1] * vb[1]) / (sa * sb) >= -0.55:
                                continue
                            if dx * (vb[0] - va[0]) + dy * (vb[1] - va[1]) >= -0.2:
                                continue
                            if abs(dx * va[1] - dy * va[0]) / sa >= 0.45:
                                continue
                            # Right-hand lateral nudge (0.22 m/s), clamped to desired_speed
                            for ag_n, vx_n, vy_n, sp_n in ((a, va[0], va[1], sa), (b, vb[0], vb[1], sb)):
                                nx_v = vx_n + (-vy_n / sp_n) * 0.22
                                ny_v = vy_n + (vx_n / sp_n) * 0.22
                                nsp = math.hypot(nx_v, ny_v)
                                cap = ag_n.model.desired_speed or 1.3
                                if nsp > cap:
                                    nx_v *= cap / nsp
                                    ny_v *= cap / nsp
                                ag_n.model.velocity = (nx_v, ny_v)

        try:
            sim.iterate(iters_per_tick)
        except RuntimeError as exc:
            # SFM walls are soft: extreme crowd pressure can push an agent
            # through the geometry boundary, which jupedsim reports as an
            # error. This is a SIMULATION FAILURE, not an outcome: the agent
            # never reached anything. Mark it `ejected` and exclude it from
            # every success metric — reporting it as "arrived" would inflate
            # crowd_reach_percent to a meaningless 100%.
            removed_one = False
            for ag in list(sim.agents()):
                if not sim_walkable.covers(Point(ag.position)):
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
                # Do not present the unstreamed remainder as ordinary spawn
                # failures: the solver itself stopped. Keep the reason for the
                # quality contract and a clear completion warning.
                aborted_reason = f"{type(exc).__name__}: {exc}"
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
            settling_seat = rec.get("settling_seat")
            if settling_seat is not None:
                if rec.get("settling_seat_since") is None:
                    rec["settling_seat_since"] = t
                if (
                    math.hypot(ag.position[0] - settling_seat[0], ag.position[1] - settling_seat[1]) <= 0.22
                    or (t - rec["settling_seat_since"]) >= 2.0
                ):
                    ag.model.desired_speed = 0.0
                    if agent_model == AGENT_MODEL_SFM:
                        ag.model.mass = 50000.0
                        ag.model.velocity = (0.0, 0.0)
                    rec.pop("settling_seat", None)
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
            # Only JuPedSim's exit-stage removal confirms an exit (reconciled
            # above). Proximity to a doorway cannot establish that someone
            # passed its obstacles or reached the usable part of the opening.
            if rec["targets"] is None and rec["exit_center"] is not None:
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
                radius = (SEAT_ARRIVAL_RADIUS if is_seat else STANDING_RADIUS if rec.get("standing_target") else
                          min(ZONE_RADIUS + ARRIVAL_GROWTH_PER_SEC * (t - rec["wp_since"]),
                              ZONE_CROWD_RADIUS))
                if d < radius:
                    rec["stage"] += 1
                    rec["wp_since"] = t
                    if rec["stage"] >= len(rec["targets"]):
                        rec["arrived_at"] = t
                        if is_seat:
                            _sit(rec, ag.id)
                        elif rec.get("standing_target"):
                            _stand_still(rec, ag.id)
            if rec["arrived_at"] is None and scenario not in ("Evacuation", "Arrival & Settling") \
                    and (t - rec["wp_since"]) >= FORCED_AFTER:
                rec["arrived_at"] = t  # jammed agents are part of the crowd in reality
                if rec.get("seat_target"):
                    _sit(rec, ag.id)

        walkers_now = [ag for ag in agents_now if ag.id not in writer.seated_jps_ids]
        seated_jps_count = len(agents_now) - len(walkers_now)

        # Safeguard against SocialForceModel corner-repulsion equilibria: if a
        # lone evacuee/walker stalls (< 0.25 m net movement over 5.0 s with no
        # blocking crowd within 0.85 m), step it past the corner into
        # `escape_clear` while preserving its trajectory UID.
        if scenario in ("Evacuation", "Disperse") and tick % 10 == 0 and walkers_now:
            for ag in list(walkers_now):
                rec = tracker.get(ag.id)
                if rec is None or rec.get("exited") or rec.get("ejected"):
                    continue
                ax, ay = ag.position
                anchor = rec.get("stall_anchor")
                if anchor is None or math.hypot(ax - anchor[1], ay - anchor[2]) >= 0.25:
                    rec["stall_anchor"] = (t, ax, ay)
                    continue
                if t - anchor[0] < 5.0:
                    continue
                if any(o.id != ag.id and math.hypot(o.position[0] - ax, o.position[1] - ay) < 0.85
                       for o in walkers_now):
                    rec["stall_anchor"] = (t, ax, ay)
                    continue
                ox, oy = ag.orientation
                cands = [
                    (ax + ox * 0.55, ay + oy * 0.55),
                    (ax + ox * 0.35, ay + oy * 0.35),
                    (ax, ay),
                ]
                moved = False
                for cx, cy in cands:
                    np_pt = nearest_points(Point(cx, cy), escape_clear)[1]
                    cand = (float(np_pt.x), float(np_pt.y))
                    if math.hypot(cand[0] - ax, cand[1] - ay) < 0.15:
                        continue
                    try:
                        ex, ey, ei = _nearest_exit(cand[0], cand[1], routing_exit_centers)
                        new_jid = sim.add_journey(jps.JourneyDescription([exit_ids[ei]]))
                        new_aid = sim.add_agent(jps.SocialForceModelAgentParameters(
                            journey_id=new_jid, stage_id=exit_ids[ei], position=cand,
                            desired_speed=ag.model.desired_speed, radius=AGENT_RADIUS,
                            agent_scale=2000 * config.get("personal_space_scale", 1),
                            force_distance=0.08,
                        ))
                        sim.mark_agent_for_removal(ag.id)
                        writer.agent_uid_by_jps_id[new_aid] = writer.agent_uid_by_jps_id.pop(ag.id, next_uid)
                        rec["stall_anchor"] = (t, cand[0], cand[1])
                        rec["exit_center"] = (ex, ey)
                        tracker[new_aid] = tracker.pop(ag.id)
                        moved = True
                        break
                    except RuntimeError:
                        continue
                if not moved:
                    rec["stall_anchor"] = (t, ax, ay)

        # peak crowd within the primary zone (every logic tick)
        cnt = sum(1 for ag in walkers_now
                  if _centers_dist2(ag.position[0], ag.position[1], primary_centers)
                  <= ZONE_CROWD_RADIUS ** 2)
        if cnt > max_crowd:
            max_crowd = cnt

        # crowd snapshot every 5 s of sim time
        if tick % 50 == 0:
            per_minute.append(_snapshot(walkers_now, zone_map_data["map"], gx, gy, t,
                                        seated=seated_jps_count + len(writer.static) // 2 + len(writer.waiting)))
            if scenario == "Arrival & Settling":
                per_minute[-1]["arrival"] = arrival_state()

        # adaptive stride for very long/stuck runs
        if writer.total_numbers > RECORD_BUDGET and writer.every_nth_frame() < writer._cap:
            writer.double_stride()

        pending_stream = (scenario == "Arrival & Settling" and next_i < n) or bool(pending_departures)
        if not pending_stream and len(walkers_now) == 0:
            break
        # A run is over once every participant has resolved (arrived, or
        # ejected as a run failure). Evacuation's `stay` share never enters
        # the core, so `len(walkers_now) == 0` ends it above.
        if not is_evac and not pending_stream and all(
                (rec["arrived_at"] is not None or rec.get("ejected"))
                and rec.get("post_done", True) for rec in tracker.values()):
            break

    sim_seconds = tick * DT
    if not writer.frames or writer.frame_ticks[-1] < tick:
        agents_end = list(sim.agents())
        walking_end = [ag for ag in agents_end if ag.id not in writer.seated_jps_ids]
        seated_end = [ag for ag in agents_end if ag.id in writer.seated_jps_ids]
        frame = [round(coordinate, 2) for ag in walking_end for coordinate in ag.position]
        f_ids = [writer.agent_uid_by_jps_id.get(ag.id, ag.id) for ag in walking_end]
        writer.walking_lens.append(len(frame))
        frame += [round(coordinate, 2) for ag in seated_end for coordinate in ag.position]
        f_ids += [writer.agent_uid_by_jps_id.get(ag.id, ag.id) for ag in seated_end]
        frame += writer.static
        f_ids += writer.static_ids
        for key, pos in writer.waiting.items():
            frame += [round(coordinate, 2) for coordinate in pos]
            f_ids.append(writer.waiting_ids.get(key, f"w:{key}"))
        writer.frames.append(frame)
        writer.frame_ids.append(f_ids)
        writer.frame_ticks.append(tick)
    if not per_minute or per_minute[-1]["t"] < sim_seconds:
        agents_final = list(sim.agents())
        walkers_final = [ag for ag in agents_final if ag.id not in writer.seated_jps_ids]
        seated_final = len(agents_final) - len(walkers_final)
        per_minute.append(_snapshot(walkers_final, zone_map_data["map"], gx, gy,
                                    sim_seconds, seated=seated_final + len(writer.static) // 2 + len(writer.waiting)))
    if scenario == "Arrival & Settling" and per_minute:
        per_minute[-1]["arrival"] = arrival_state()

    try:
        writer.close()
    except Exception:
        pass

    # ---------------------------------------------------------------- aggregation
    report("aggregating", frames=len(writer.frames), simulated_seconds=sim_seconds)
    heatmap_acc = [0.0] * (gx * gy)
    zone_mass_acc = {zone: 0.0 for zone in zone_map_data["zones"]}
    sampled_ticks = 0
    last_sample_tick = 0
    best_cell = None
    for fi, frame in enumerate(writer.frames):
        # Weight each frame by the ticks it represents. `every_nth_frame` can
        # double on long runs, so equal per-frame weights would over-count the
        # earlier, denser part of the recording.
        frame_tick = int(writer.frame_ticks[fi]) if fi < len(writer.frame_ticks) else last_sample_tick
        sample_weight = max(1, frame_tick - last_sample_tick)
        last_sample_tick = frame_tick
        sampled_ticks += sample_weight
        cell_counts = {}
        # only the walking prefix of each frame counts toward density: the tail
        # is the seated crowd, which is an occupant load, not congestion
        walking = writer.walking_lens[fi] if fi < len(writer.walking_lens) else len(frame)
        for i in range(0, walking, 2):
            cx, cy = int(frame[i]), int(frame[i + 1])
            if 0 <= cx < gx and 0 <= cy < gy:
                idx = cy * gx + cx
                heatmap_acc[idx] += float(sample_weight)
                zone = zone_map_data["map"][idx]
                if zone:
                    zone_mass_acc[zone] += float(sample_weight)
                cell_counts[idx] = cell_counts.get(idx, 0) + 1
        for key, c in cell_counts.items():
            if best_cell is None or c > best_cell[0]:
                best_cell = (c, key % gx, key // gx, fi)

    samples = sampled_ticks
    grid = [round(v / samples, 2) if samples else 0.0 for v in heatmap_acc]
    grid_max = max(grid) if grid else 0.0
    share_payload = zone_share_payload(
        zone_map_data, zone_mass_acc, sum(heatmap_acc), per_minute, zone_sources, scenario,
        sampled_ticks=samples)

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
        "arrival": arrival_state() if scenario == "Arrival & Settling" else None,
        "heatmap": {"grid": grid, "gx": gx, "gy": gy, "cell": CELL, "max": round(grid_max, 2)},
        "timesteps": {"frames": writer.frames, "frame_ids": writer.frame_ids, "dt": DT,
                      "stride": writer.every_nth_frame() // iters_per_tick,
                      "frame_times": [round(t * DT, 2) for t in writer.frame_ticks],
                      "prepared_frame": prepared_frame,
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
            "reach_denominator": requested_occupancy if scenario == "Arrival & Settling" else placed,
            # Occupant load for RA 9514 counts EVERY occupant in the room,
            # seated included — only the density figures above are walkers-only.
            "occupant_load": placed + static_count,
            "reached_count": len(finished),
            "exited_count": len(exited),
            # Travel time only. RSET in fire engineering is detection + alarm +
            # pre-movement + travel; this engine measures the travel term, and
            # SIMULATION-ENGINE.md says so rather than implying the rest.
            "rset": rset,
            "aset": None,
            "aset_model": "not-modelled",
            "avg_time_to_zone": avg_time,
            # Arrival includes everyone requested, even those still outside.
            # Other scenarios retain the placed-participant denominator.
            "crowd_reach_percent": (round(100.0 * len(finished) / requested_occupancy, 2)
                                    if scenario == "Arrival & Settling" else
                                    round(100.0 * len(finished) / placed, 2) if placed else None),
            "max_crowd_count": max_crowd,
            "nearest_exit_dist": nearest_exit,
            "sim_seconds": round(sim_seconds, 2),
            "run_aborted": aborted_reason is not None,
            "abort_reason": aborted_reason,
        },
        "phase": scenario,
        "engine": ENGINE_NAME,
        "engine_model": agent_model,
        "geometry_model": "venue-floor-v2",
        "geometry_warnings": geometry_warnings,
        "blocked_exits": [d.get("id") or d.get("wall") for d in blocked_exits],
        "usable_exit_count": len(exit_doors) - len(blocked_exits),
    }


def run_simulation(inputs, config):
    validate_calibration(config)
    scenario = resolve_scenario(config.get("phase"))
    agent_model = AGENT_MODEL_CFM if scenario == "Arrival & Settling" else AGENT_MODEL_SFM
    parameters = {
        "dt_s": 0.02 if agent_model == AGENT_MODEL_CFM else 0.01,
        "seed": config.get("seed", DEFAULT_SEED), "base_speed_m_s": V0,
        "speed_std_mps": config.get("speed_std_mps", 0),
        "personal_space_scale": config.get("personal_space_scale", 1),
        "placement_sampler": "seeded-vectorized-v1",
        "max_duration_s": run_horizon_s(config),
        "agent_model": agent_model,
        "radius_m": AGENT_RADIUS,
    }
    if agent_model == AGENT_MODEL_CFM:
        parameters["time_gap_s"] = max(
            0.25, min(4.0, CFM_TIME_GAP * config.get("personal_space_scale", 1)))
    else:
        parameters.update({"force_distance": 0.08, "body_force": 120000, "friction": 240000})
    return qualify_result(_simulate(inputs, config), inputs, config,
                          engine=ENGINE_NAME, parameters=parameters)
