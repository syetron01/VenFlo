"""Two check-in desks must share the line and hold beside their own desk."""

import math
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import choose_queue, run_simulation as run_builtin  # noqa: E402

DOORS = [
    {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
]
DESKS = [
    {"id": 100, "x": 4.0, "y": 12.0, "w": 2.0, "h": 0.6, "rotation": 0,
     "name": "Registration Desk", "label": "Registration Desk", "seats": 0,
     "role": "queue", "role_zone": "registration", "behavior": "queue", "service_s": 10.0},
    {"id": 101, "x": 14.0, "y": 12.0, "w": 2.0, "h": 0.6, "rotation": 0,
     "name": "Registration Desk", "label": "Registration Desk", "seats": 0,
     "role": "queue", "role_zone": "registration", "behavior": "queue", "service_s": 10.0},
]
INPUTS = {"width": 20.0, "height": 15.0, "occupancy": 40,
          "doors": DOORS, "placements": DESKS}
CONFIG = {"phase": "Arrival & Settling", "arrival_window_s": 60,
          "zone_distribution": {}, "spawn_points": [], "seed": 42}


def test_queue_choice_balances_before_distance():
    queues = [{"slots": [(0.0, 0.0)] * 15}, {"slots": [(10.0, 0.0)] * 15}]
    assigned = [0, 0]
    assert choose_queue((0.0, 0.0), queues, assigned) == 0
    assigned[0] = 1
    # Queue 1 is farther from this origin, but it is the shorter line.
    assert choose_queue((0.0, 0.0), queues, assigned) == 1
    assigned[1] = 1
    # Equal lines: the nearer tail wins.
    assert choose_queue((9.0, 0.0), queues, assigned) == 1


def _near(frame, cx, cy, radius):
    points = [(frame[i], frame[i + 1]) for i in range(0, len(frame), 2)]
    return sum(1 for x, y in points if math.hypot(x - cx, y - cy) <= radius)


def test_both_desks_receive_and_hold_their_own_guests():
    result = run_builtin(INPUTS, CONFIG)
    frames = result["timesteps"]["frames"]
    frame = frames[min(100, len(frames) - 1)]
    # Desk centres are (5, 12.3) and (15, 12.3); the entrance is at x=10.
    assert _near(frame, 5.0, 12.3, 4.0) > 0
    assert _near(frame, 15.0, 12.3, 4.0) > 0


def test_each_checkin_desk_gets_its_own_holding_band(monkeypatch):
    from app.simulation import engine

    calls = []
    original = engine.holding_positions

    def recording(anchor, *args, **kwargs):
        calls.append(tuple(round(value, 2) for value in anchor))
        return original(anchor, *args, **kwargs)

    monkeypatch.setattr(engine, "holding_positions", recording)
    run_builtin(INPUTS, CONFIG)
    assert set(calls) == {(5.0, 12.3), (15.0, 12.3)}


def test_adapter_builds_holding_per_desk_and_admits_everyone(monkeypatch):
    pytest.importorskip("jupedsim")
    from app.simulation import engine_jupedsim

    calls = []
    original = engine_jupedsim.holding_positions

    def recording(anchor, *args, **kwargs):
        calls.append(tuple(round(value, 2) for value in anchor))
        return original(anchor, *args, **kwargs)

    monkeypatch.setattr(engine_jupedsim, "holding_positions", recording)
    result = engine_jupedsim.run_simulation({**INPUTS, "occupancy": 20},
                                            {**CONFIG, "arrival_window_s": 120})
    assert set(calls) == {(5.0, 12.3), (15.0, 12.3)}
    assert result["arrival"]["admitted"] == 20
    assert result["arrival"]["waiting_to_enter"] == 0
