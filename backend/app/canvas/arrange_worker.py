"""Run layout calculations in a short-lived worker, away from the API loop."""

import faulthandler
import logging
import pickle
import subprocess
import sys
import time
import traceback
from contextlib import redirect_stdout, suppress
from pathlib import Path
from threading import Event, Lock, Timer
from types import SimpleNamespace

import anyio
from fastapi import HTTPException


logger = logging.getLogger(__name__)
TIME_LIMIT_SECONDS = 30
IDLE_SECONDS = 30
_worker_slot = Lock()
_backend_dir = Path(__file__).resolve().parents[2]
_worker = None
_idle_timer = None


def layout_snapshot(inputs):
    """Copy calculation inputs without sending ORM rows into the subprocess."""
    snapshot = {
        key: inputs[key] for key in (
            "width", "height", "doors", "placements", "columns", "partitions",
            "boundary", "occupancy", "occupancy_class", "occupancy_class_confirmed",
            "geometry_source", "geometry_limitations",
        ) if key in inputs
    }
    snapshot["rules"] = {
        metric: SimpleNamespace(
            Frcode_ID=getattr(rule, "Frcode_ID", None),
            Frcode_Value=rule.Frcode_Value,
            Frcode_Title=rule.Frcode_Title,
            Frcode_Section=rule.Frcode_Section,
            Frcode_ComplianceLevel=rule.Frcode_ComplianceLevel,
        )
        for metric, rule in inputs["rules"].items()
    }
    return snapshot


def _discard_worker():
    """Close the worker while holding its slot."""
    global _worker
    if _worker is not None:
        with suppress(ProcessLookupError):
            _worker.kill()
        _worker.wait()
        with suppress(OSError):
            _worker.stdin.close()
        _worker.stdout.close()
        _worker = None


def _close_when_idle():
    global _idle_timer

    def expire():
        global _idle_timer
        with _worker_slot:
            if _idle_timer is timer:
                _idle_timer = None
                _discard_worker()

    timer = Timer(IDLE_SECONDS, expire)
    timer.daemon = True
    _idle_timer = timer
    timer.start()


def _exchange(worker, request, remaining):
    timed_out = Event()

    def stop():
        timed_out.set()
        with suppress(ProcessLookupError):
            worker.kill()

    # A blocked pipe read or write also ends when the deadline kills the child.
    timer = Timer(remaining, stop)
    timer.daemon = True
    timer.start()
    try:
        pickle.dump(request, worker.stdin)
        worker.stdin.flush()
        return pickle.load(worker.stdout)
    finally:
        timer.cancel()
        timer.join()
        if timed_out.is_set():
            raise TimeoutError from None


def _run_process(mode, project_id, inputs, started_at, generation):
    global _worker, _idle_timer
    # The waiting thread owns the slot through cleanup, including cancellation.
    if not _worker_slot.acquire(blocking=False):
        raise HTTPException(503, "Auto-Arrange is busy. Try again shortly.",
                            headers={"Retry-After": "5"})
    try:
        if _idle_timer is not None:
            _idle_timer.cancel()
            _idle_timer = None
        remaining = TIME_LIMIT_SECONDS - (time.monotonic() - started_at)
        if remaining <= 0:
            raise TimeoutError
        if _worker is None or _worker.poll() is not None:
            _discard_worker()
            _worker = subprocess.Popen(
                [sys.executable, "-m", "app.canvas.arrange_worker"],
                cwd=_backend_dir,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            remaining = TIME_LIMIT_SECONDS - (time.monotonic() - started_at)
            if remaining <= 0:
                raise TimeoutError
        # Both ends are our own Python processes. The payload is assembled from
        # application data, never unpickled from a request or external source.
        result = _exchange(_worker, (mode, project_id, inputs, generation), remaining)
        if isinstance(result, tuple) and len(result) == 2 and result[0] == "__worker_error__":
            _discard_worker()
            logger.error("Auto-Arrange %s calculation raised in worker for project %s:\n%s",
                         mode, project_id, result[1])
            raise HTTPException(500, "Auto-Arrange could not complete. Please try again.")
        _close_when_idle()
        return result
    except TimeoutError:
        _discard_worker()
        logger.warning("Auto-Arrange %s timed out for project %s", mode, project_id)
        raise HTTPException(
            504, "Auto-Arrange exceeded its time limit. Try simplifying the layout.",
        ) from None
    except (OSError, pickle.PickleError, EOFError) as exc:
        exit_code = _worker.poll() if _worker is not None else None
        _discard_worker()
        logger.error("Auto-Arrange %s worker failed for project %s (%s, exit=%s)",
                     mode, project_id, type(exc).__name__, exit_code)
        raise HTTPException(500, "Auto-Arrange could not complete. Please try again.") from None
    finally:
        _worker_slot.release()


async def run_layout_calculation(mode, project_id, inputs, *, started_at, generation=None):
    return await anyio.to_thread.run_sync(_run_process, mode, project_id, inputs, started_at, generation)


def _calculate(mode, project_id, inputs, generation):
    if mode in ("preview", "score"):
        from app.compliance.router import evaluate_layout

        _, before = evaluate_layout(project_id, inputs)
        if mode == "score":
            return before

    from app.canvas.solver import arrange_placements, solve_layout

    geometry = (inputs["width"], inputs["height"], inputs["doors"])
    structure = {key: inputs.get(key) for key in ("columns", "boundary", "partitions")}
    if mode == "generate":
        occupancy, assets_by_name = generation
        return solve_layout(*geometry, occupancy, assets_by_name, inputs["rules"], **structure)

    arranged, notes = arrange_placements(
        *geometry, inputs["placements"], inputs["rules"], **structure,
    )
    if mode == "preview":
        after = before
        if not notes["no_useful_changes"]:
            _, after = evaluate_layout(project_id, {**inputs, "placements": arranged})
        return arranged, notes, before, after
    return arranged, notes


if __name__ == "__main__":
    output = sys.stdout.buffer
    while True:
        try:
            request = pickle.load(sys.stdin.buffer)
        except EOFError:
            break
        # The subprocess also exits on its own if the API dies mid-calculation.
        faulthandler.dump_traceback_later(TIME_LIMIT_SECONDS + 1, exit=True)
        try:
            with redirect_stdout(sys.stderr):
                result = _calculate(*request)
        except Exception:
            result = ("__worker_error__", traceback.format_exc())
        finally:
            faulthandler.cancel_dump_traceback_later()
        pickle.dump(result, output)
        output.flush()
        del request, result
