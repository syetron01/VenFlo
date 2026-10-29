"""Isolated, bounded calculation process. No credentials or database session."""

import json
import logging
import os
from pathlib import Path
import sys
import threading
import time
import traceback

from app.simulation.jobs import LEASE_SECONDS, write_json, read_json
from app.simulation.progress import reporting


def main(directory, wall_seconds):
    directory = Path(directory)
    started = time.monotonic()
    events = []
    stage_times = {}
    last_stage = None
    stage_started = started
    last_write = 0

    def emit(stage, details):
        nonlocal last_stage, stage_started, last_write
        now = time.monotonic()
        if stage == last_stage and now - last_write < 1:
            return
        if stage != last_stage:
            if last_stage is not None:
                stage_times[last_stage] = round(stage_times.get(last_stage, 0) + now - stage_started, 3)
            stage_started = now
        last_stage, last_write = stage, now
        event = {"stage": stage, "elapsed_s": round(now - started, 3), **details}
        events.append(event)
        # Keep stage boundaries and the latest movement samples; cap the report.
        if len(events) > 240:
            del events[next((i for i, e in enumerate(events) if e["stage"] == "simulating"), 1)]
        write_json(directory / "progress.json", {
            "stage": stage, "progress": details, "diagnostics": events,
            "stage_seconds": {**stage_times, stage: round(now - stage_started, 3)}})
        logging.getLogger("simulation.worker").info("%s", json.dumps(event))

    def watchdog():
        while True:
            time.sleep(2)
            try:
                lease = read_json(directory / "lease.json")
                expired = time.time() - lease["heartbeat"] > LEASE_SECONDS
            except (OSError, ValueError, KeyError):
                expired = True
            if expired or time.monotonic() - started > wall_seconds + 5:
                # Also bounds native solver code after an API crash. os._exit
                # is intentional here: this process owns only this calculation.
                os._exit(124)

    threading.Thread(target=watchdog, daemon=True).start()
    try:
        with reporting(emit):
            emit("starting", {})
            from app.simulation.execution import execute
            request = read_json(directory / "request.json")
            result = execute(request["inputs"], request["config"])
            emit("recording", {"frames": len(result.get("timesteps", {}).get("frames", [])),
                               "engine": result.get("engine"), "quality": result.get("quality")})
            write_json(directory / "engine-result.json", result)
            emit("calculated", {"engine": result.get("engine"), "metrics": result.get("metrics")})
    except Exception as exc:
        logging.getLogger("simulation.worker").exception("Simulation calculation failed")
        write_json(directory / "error.json", {
            "message": str(exc), "type": type(exc).__name__, "stage": last_stage,
            "traceback": traceback.format_exc()[-12000:]})
        return 1
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    sys.exit(main(sys.argv[1], float(sys.argv[2])))
