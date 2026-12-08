"""The builtin fallback must enforce the same body floor as the CFM adapter."""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import MIN_PEDESTRIAN_DIST, run_simulation  # noqa: E402

INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 60,
    "doors": [
        {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
        {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
    ],
    "placements": [],
}
CONFIG = {
    "phase": "Arrival & Settling", "arrival_window_s": 15,
    "zone_distribution": {}, "spawn_points": [], "seed": 42,
}


def _min_pair(frame):
    points = [(frame[i], frame[i + 1]) for i in range(0, len(frame), 2)]
    if len(points) < 2:
        return None
    return min(
        math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1])
        for i in range(len(points)) for j in range(i + 1, len(points))
    )


def test_builtin_walkers_keep_the_body_spacing_floor():
    result = run_simulation(INPUTS, CONFIG)
    assert result["quality"]["status"] == "complete"
    frames = result["timesteps"]["frames"]
    sampled = [_min_pair(frames[i]) for i in range(0, len(frames), max(1, len(frames) // 20))]
    sampled = [distance for distance in sampled if distance is not None]
    assert min(sampled) >= MIN_PEDESTRIAN_DIST - 0.06
    # Once everyone has settled, the standing plan itself is at least the
    # body diameter apart.
    assert _min_pair(frames[-1]) >= MIN_PEDESTRIAN_DIST - 0.01
