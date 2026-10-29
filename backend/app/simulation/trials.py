"""Descriptive repeat-trial statistics, never an accuracy or safety rating."""

import math
from statistics import mean


TRIAL_METRICS = {
    "evacuation_elapsed_time": "Complete evacuation elapsed time (s)",
    "evacuation_travel_time": "Complete evacuation travel time (s)",
    "avg_time_to_zone": "Average time to destination (s)",
    "max_crowd_count": "Maximum crowd in watched zone (people)",
    "crowd_reach_percent": "Participants reaching destination (%)",
}


def summarize_trials(records):
    complete = [row for row in records if row["quality"]["status"] == "complete"]
    same_engine = len({row["engine"] for row in records}) == 1
    summaries = {}
    if same_engine:
        for key in TRIAL_METRICS:
            values = [row["metrics"].get(key) for row in complete]
            values = sorted(value for value in values
                            if isinstance(value, (int, float)) and not isinstance(value, bool)
                            and math.isfinite(value))
            if values:
                # Linear interpolation, explicitly descriptive of this sample.
                position = (len(values) - 1) * .95
                lo, hi = math.floor(position), math.ceil(position)
                summaries[key] = {
                    "n": len(values), "min": round(values[0], 2), "max": round(values[-1], 2),
                    "mean": round(mean(values), 2),
                    "p95": round(values[lo] + (values[hi] - values[lo]) * (position - lo), 2),
                }
    return {
        "count": len(records), "complete_count": len(complete), "same_engine": same_engine,
        "representative_trial": 1, "records": records, "summary": summaries,
        "interpretation": (
            "Playback, heatmap and headline metrics show trial 1. Ranges include only complete trials "
            "from a single solver. Seed variation tests sensitivity to modelled walking speeds and "
            "JuPedSim placement; it does not measure venue accuracy or provide confidence bounds."
        ),
    }
