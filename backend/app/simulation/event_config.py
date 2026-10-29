"""Shared timing rules for the builtin and JuPedSim production adapters."""

import math
import random

from app.simulation.quality import SimulationGeometryError

MAX_SIMULATED_PEOPLE = 600
MAX_HORIZON_S = 1800
BASE_HORIZON_S = 300
DEFAULT_SEED = 42
MAX_SEED = 2**32 - 1


def validate_calibration(config):
    """Validate direct solver calls too; never turn bad settings into fallback."""
    seed = config.get("seed", DEFAULT_SEED)
    trials = config.get("trial_count", 1)
    if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed <= MAX_SEED:
        raise SimulationGeometryError("Seed must be a whole number from 0 to 4294967295.")
    if isinstance(trials, bool) or not isinstance(trials, int) or trials not in (1, 3, 5):
        raise SimulationGeometryError("Choose 1, 3 or 5 trials.")
    for key, low, high, default in (("speed_std_mps", 0, 0.5, 0),
                                     ("personal_space_scale", 0.5, 2, 1)):
        value = config.get(key, default)
        if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value) or not low <= value <= high:
            raise SimulationGeometryError(f"{key} must be finite and between {low} and {high}.")


class WalkingSpeeds:
    """Local seeded sampler, independent of packing RNG and process state.

    A normal draw is clipped to the supported 0.3–2.2 m/s interval. The input
    mean is the distribution centre before clipping, not a promised sample mean.
    A zero spread retains the legacy uniform-speed model exactly.
    """

    def __init__(self, config, base_speed):
        validate_calibration(config)
        self.centre = desired_speed(config, base_speed)
        self.spread = config.get("speed_std_mps", 0)
        self.rng = random.Random(config.get("seed", DEFAULT_SEED))

    def sample(self):
        if not self.spread:
            return self.centre
        return min(2.2, max(0.3, self.rng.gauss(self.centre, self.spread)))


def release_tick(index, count, window_s, dt, *, legacy_arrival=False):
    """Tick when person ``index`` starts moving; first person starts at tick 1.

    An explicit window spaces the first and last person across that duration.
    Old Arrival requests retain their original 0.12 s/person schedule.
    """
    if window_s is None and legacy_arrival:
        return max(1, int(index * 1.2))
    if not window_s or count <= 1:
        return 1
    return 1 + int(round(index * float(window_s) / (count - 1) / dt))


def run_horizon_s(config):
    """Allow the whole release schedule plus five minutes of movement.

    Older requests retain the 300 s cap. The API bounds explicit windows;
    direct engine callers cannot expand work beyond 30 minutes either.
    """
    windows = [config.get(key) for key in (
        "arrival_window_s", "departure_window_s", "pre_movement_delay_s")]
    latest = max((float(value) for value in windows if value is not None), default=0.0)
    if not math.isfinite(latest) or latest < 0 or latest > MAX_HORIZON_S:
        raise SimulationGeometryError("Simulation timing must be finite and within 30 minutes.")
    if all(value is None for value in windows):
        return BASE_HORIZON_S
    return min(MAX_HORIZON_S, max(BASE_HORIZON_S, int(math.ceil(latest)) + BASE_HORIZON_S))


def desired_speed(config, base_speed):
    value = config.get("desired_speed_mps")
    if value is None:
        return base_speed * min(3.0, max(0.25, float(config.get("speed_multiplier") or 1.0)))
    speed = float(value)
    if not math.isfinite(speed) or not 0.3 <= speed <= 2.2:
        raise SimulationGeometryError("Desired walking speed must be between 0.3 and 2.2 m/s.")
    return speed
