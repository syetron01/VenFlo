"""Queue behaviour in the crowd engine (Module 5).

Covers the balk model. Lunch Break spawns every agent at t=0, so a single
global patience threshold expired on the same tick for everyone still waiting
and the whole buffet overflow left in one synchronized wave — a stampede no
real event produces, and an artifact a defence panel would rightly ask about.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import (  # noqa: E402
    BALK_AFTER,
    BALK_SPREAD,
    _patience_factor,
    run_simulation,
)


class TestPatienceFactor:
    def test_deterministic(self):
        # The engine takes no RNG — reruns must be byte-identical.
        assert [_patience_factor(i) for i in range(50)] == [_patience_factor(i) for i in range(50)]

    def test_within_the_declared_spread(self):
        for i in range(500):
            assert 1.0 - BALK_SPREAD <= _patience_factor(i) <= 1.0 + BALK_SPREAD

    def test_actually_varies(self):
        # A constant factor would reintroduce the synchronized exodus.
        values = {round(_patience_factor(i), 3) for i in range(100)}
        assert len(values) > 80

    def test_centred_on_the_nominal_threshold(self):
        mean = sum(_patience_factor(i) for i in range(1000)) / 1000
        assert mean == pytest.approx(1.0, abs=0.02)

    def test_spans_a_meaningful_wall_clock_range(self):
        seconds = [BALK_AFTER * _patience_factor(i) for i in range(200)]
        assert max(seconds) - min(seconds) > 60.0


class TestLunchBreakHasNoStampede:
    """End-to-end: nobody should see the crowd teleport between two frames."""

    INPUTS = {"width": 20, "height": 15, "doors": None, "placements": [], "occupancy": 100}
    CONFIG = {"phase": "Lunch Break",
              "zone_distribution": {"food": 60, "comfort": 25, "exit": 15},
              "speed_multiplier": 1.0, "spawn_points": [], "hazard": None}

    def _comfort_series(self):
        result = run_simulation(dict(self.INPUTS), dict(self.CONFIG))
        return [s["zones"]["comfort"] for s in result["per_minute"]]

    def test_comfort_zone_fills_gradually(self):
        series = self._comfort_series()
        jumps = [b - a for a, b in zip(series, series[1:])]
        # Before the fix a single 5 s snapshot gained 21 people at once.
        assert max(jumps) <= 10, f"largest single-snapshot jump was {max(jumps)}"

    def test_the_crowd_still_ends_up_there(self):
        # The spread must stagger the balk, not suppress it.
        series = self._comfort_series()
        assert series[-1] > series[0] + 20

    def test_run_is_reproducible(self):
        a = run_simulation(dict(self.INPUTS), dict(self.CONFIG))
        b = run_simulation(dict(self.INPUTS), dict(self.CONFIG))
        assert a["timesteps"]["frames"] == b["timesteps"]["frames"]
        assert a["metrics"] == b["metrics"]
