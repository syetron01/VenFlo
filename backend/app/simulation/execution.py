"""Engine selection without importing the API, authentication or database."""

import logging
from copy import deepcopy

from app.simulation.engine import run_simulation as run_simulation_builtin
from app.simulation.event_config import DEFAULT_SEED, MAX_SEED, validate_calibration
from app.simulation.progress import report, progress_context
from app.simulation.quality import SimulationGeometryError
from app.simulation.trials import summarize_trials

logger = logging.getLogger("simulation")
try:
    from app.simulation.engine_jupedsim import run_simulation as run_simulation_jupedsim
    ENGINE_NAME = "jupedsim"
except ImportError:
    run_simulation_jupedsim = None
    ENGINE_NAME = "builtin-sfm"


def _execute_one(inputs, config, preferred, builtin):
    reason = "jupedsim-unavailable"
    if preferred is not None:
        report("engine", engine="jupedsim")
        try:
            return preferred(inputs, config)
        except SimulationGeometryError:
            raise
        except Exception as exc:
            logger.warning("jupedsim engine failed — falling back to builtin SFM", exc_info=True)
            reason = "jupedsim-runtime-failure"
            report("fallback", engine="builtin-sfm", reason=reason,
                   exception_type=type(exc).__name__, message=str(exc))
    report("engine", engine="builtin-sfm", fallback_reason=reason)
    result = builtin(inputs, config)
    result.setdefault("engine", "builtin-sfm")
    result.setdefault("engine_model", "social-force-model")
    result["engine_fallback"] = {"requested": "jupedsim", "reason": reason}
    result["quality"]["warnings"].append(
        f"JuPedSim fallback: {reason}. Results use the builtin solver.")
    return result


def execute(inputs, config, preferred=run_simulation_jupedsim, builtin=run_simulation_builtin):
    """Run a bounded set against one snapshot; keep trial 1 as the recording.

    Summaries retain every trial's integrity and solver. Trial metrics are never
    pooled across different solvers or presented as empirical confidence bounds.
    The existing worker deadline and cancellation apply to the whole batch.
    """
    validate_calibration(config)
    count = config.get("trial_count", 1)
    if count == 1:
        return _execute_one(inputs, config, preferred, builtin)
    primary = None
    records = []
    for index in range(count):
        seed = (config.get("seed", DEFAULT_SEED) + index) % (MAX_SEED + 1)
        trial_config = {**config, "seed": seed, "trial_count": 1}
        with progress_context(trial_index=index + 1, trial_count=count, seed=seed):
            report("trial", trial_index=index + 1, trial_count=count, seed=seed)
            result = _execute_one(inputs, trial_config, preferred, builtin)
        if primary is None:
            primary = result
        records.append({
            "index": index + 1, "seed": seed, "engine": result.get("engine"),
            "engine_fallback": result.get("engine_fallback"),
            "quality": deepcopy(result["quality"]), "metrics": deepcopy(result["metrics"]),
            "arrival": deepcopy(result.get("arrival")),
            "input_sha256": result["reproducibility"]["input_sha256"],
        })
    primary["trials"] = summarize_trials(records)
    if primary["trials"]["complete_count"] < count:
        primary["quality"]["warnings"] = [*primary["quality"]["warnings"],
            "Some repeat trials were incomplete or invalid. Review all trial outcomes before using the result."]
    if not primary["trials"]["same_engine"]:
        primary["quality"]["warnings"] = [*primary["quality"]["warnings"],
            "Repeat trials used different solvers; pooled ranges are unavailable."]
    return primary
