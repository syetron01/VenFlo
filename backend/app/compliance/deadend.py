"""Dead-end pocket detection for fr7 (RA 9514 RIRR 2019 s10.2.5.2 para I).

A dead-end corridor is a pocket with a single direction of egress travel. The
test is geometric rather than rule-based:

  1. The walkable floor (already rasterized by the engine's blocked grid) is
     thinned to a one-cell skeleton.
  2. A skeleton endpoint is the tip of a pocket.
  3. The floor is "open" where the free half-width exceeds CORRIDOR_HALF_WIDTH;
     cells within EXIT_TOLERANCE of an exit are route ends. A single multi-source
     Dijkstra from all open/exit cells gives every tip its distance to the
     pocket mouth or the nearest exit - the dead-end depth.
  4. A tip deeper than the statutory limit is a finding pinned at the tip.

Skeleton spurs in open rooms end next to open floor, so their depth is ~0 and
they never become findings. Slivers narrower than MIN_TIP_HALF_WIDTH are ignored
(they are not walkable passages), which keeps furniture shadows quiet.
"""

import heapq
import math

import numpy as np

try:
    from scipy.ndimage import distance_transform_edt as _distance_transform_edt
except ImportError:  # pragma: no cover - scipy is a declared dependency
    _distance_transform_edt = None

CORRIDOR_HALF_WIDTH = 2.5   # free half-width (m) above which space is a room, not a passage
MIN_TIP_HALF_WIDTH = 0.35   # ignore slivers narrower than 0.7 m
EXIT_TOLERANCE = 1.5        # a tip this close to an exit is a route end, not a dead end
DEDUPE_RADIUS = 2.0         # one finding per pocket

_NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1))


def dead_end_analysis_available():
    """False when scipy is missing, so fr7 can degrade to a warning."""
    return _distance_transform_edt is not None


def analyze_dead_ends(blocked, cell, exit_segments, max_depth):
    """Return pockets deeper than `max_depth`, deepest first.

    `blocked` is the engine's boolean obstacle grid (True = not walkable),
    `cell` its resolution in metres, `exit_segments` the (x1, y1, x2, y2)
    openings treated as route ends. Each finding is {"x", "y", "depth"} in
    metres. Returns None when the optional distance transform is unavailable.
    """
    if _distance_transform_edt is None:
        return None
    blocked = np.asarray(blocked, dtype=bool)
    if blocked.size == 0 or blocked.all():
        return []
    free = ~blocked
    # The grid stops at the venue outline, but the outline is a wall. Pad the
    # mask so the distance transform measures to the outer wall as well as to
    # furniture and columns; without it an empty room has no zero-distance
    # source and every cell looks wide open.
    padded = np.pad(free, 1, mode="constant", constant_values=False)
    half_width = _distance_transform_edt(padded, sampling=cell)[1:-1, 1:-1]
    skeleton = _thin(free)
    if not skeleton.any():
        return []
    tips = _endpoints(skeleton)
    if not tips:
        return []

    open_floor = half_width > CORRIDOR_HALF_WIDTH
    terminals = open_floor | _near_segments(exit_segments, free.shape, cell, EXIT_TOLERANCE)
    depth_field = _distance_to_terminals(free, terminals, cell)

    findings = []
    for j, i in tips:
        if half_width[j, i] < MIN_TIP_HALF_WIDTH:
            continue
        depth = depth_field[j, i]
        if not math.isfinite(depth) or depth <= max_depth:
            continue
        findings.append({
            "x": round(i * cell, 2),
            "y": round(j * cell, 2),
            "depth": round(float(depth), 2),
        })

    # Cluster the tips of one pocket: keep the deepest, drop neighbours.
    findings.sort(key=lambda finding: -finding["depth"])
    kept = []
    for finding in findings:
        if all(
            (finding["x"] - other["x"]) ** 2 + (finding["y"] - other["y"]) ** 2
            > DEDUPE_RADIUS ** 2
            for other in kept
        ):
            kept.append(finding)
    return kept


def _thin(mask):
    """Zhang-Suen thinning: reduce the free floor to a one-cell skeleton."""
    image = mask.astype(np.uint8).copy()
    while True:
        changed = False
        for step in (0, 1):
            padded = np.pad(image, 1)
            p2 = padded[:-2, 1:-1]
            p3 = padded[:-2, 2:]
            p4 = padded[1:-1, 2:]
            p5 = padded[2:, 2:]
            p6 = padded[2:, 1:-1]
            p7 = padded[2:, :-2]
            p8 = padded[1:-1, :-2]
            p9 = padded[:-2, :-2]
            neighbours = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
            sequence = (p2, p3, p4, p5, p6, p7, p8, p9, p2)
            transitions = sum(
                ((sequence[index] == 0) & (sequence[index + 1] == 1)).astype(np.uint8)
                for index in range(8)
            )
            if step == 0:
                remove = (
                    (image == 1) & (neighbours >= 2) & (neighbours <= 6)
                    & (transitions == 1) & ((p2 * p4 * p6) == 0) & ((p4 * p6 * p8) == 0)
                )
            else:
                remove = (
                    (image == 1) & (neighbours >= 2) & (neighbours <= 6)
                    & (transitions == 1) & ((p2 * p4 * p8) == 0) & ((p2 * p6 * p8) == 0)
                )
            if remove.any():
                image[remove] = 0
                changed = True
        if not changed:
            return image.astype(bool)


def _endpoints(skeleton):
    """Skeleton cells with exactly one 8-connected neighbour (pocket tips)."""
    height, width = skeleton.shape
    degree = np.zeros((height, width), dtype=np.int8)
    for dy, dx in _NEIGHBOURS:
        source = skeleton[
            max(0, dy):height + min(0, dy),
            max(0, dx):width + min(0, dx),
        ]
        degree[
            max(0, -dy):height + min(0, -dy),
            max(0, -dx):width + min(0, -dx),
        ] += source
    ys, xs = np.nonzero(skeleton & (degree == 1))
    return list(zip(ys.tolist(), xs.tolist()))


def _near_segments(segments, shape, cell, tolerance):
    """Cells whose centre is within `tolerance` of any opening segment."""
    height, width = shape
    mask = np.zeros((height, width), dtype=bool)
    if not segments:
        return mask
    xs = (np.arange(width, dtype=np.float64) + 0.5) * cell
    ys = (np.arange(height, dtype=np.float64) + 0.5) * cell
    dx = xs[None, :]
    dy = ys[:, None]
    for ax, ay, bx, by in segments:
        vx, vy = bx - ax, by - ay
        length_sq = vx * vx + vy * vy
        to_x = dx - ax
        to_y = dy - ay
        if length_sq <= 1e-12:
            distance = np.hypot(to_x, to_y)
        else:
            t = np.clip((to_x * vx + to_y * vy) / length_sq, 0.0, 1.0)
            distance = np.hypot(to_x - t * vx, to_y - t * vy)
        mask |= distance <= tolerance
    return mask


def _distance_to_terminals(free, terminals, cell):
    """Shortest walkable path from every cell to the nearest open/exit cell."""
    height, width = free.shape
    distance = np.full((height, width), math.inf, dtype=np.float64)
    heap = []
    ys, xs = np.nonzero(terminals & free)
    for y, x in zip(ys.tolist(), xs.tolist()):
        distance[y, x] = 0.0
        heap.append((0.0, y, x))
    heapq.heapify(heap)
    diagonal = cell * math.sqrt(2.0)
    while heap:
        current, y, x = heapq.heappop(heap)
        if current > distance[y, x]:
            continue
        for dy, dx in _NEIGHBOURS:
            ny, nx = y + dy, x + dx
            if ny < 0 or ny >= height or nx < 0 or nx >= width or not free[ny, nx]:
                continue
            step = diagonal if dx and dy else cell
            candidate = current + step
            if candidate < distance[ny, nx]:
                distance[ny, nx] = candidate
                heapq.heappush(heap, (candidate, ny, nx))
    return distance
