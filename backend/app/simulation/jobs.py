"""Single-host simulation jobs with durable status and killable CPU workers.

SQLite serializes admission across API processes. Model inputs and recordings
live beside existing simulation storage, never in a browser or an auth token.
An API-process lease makes interrupted jobs visible after a crash/restart.
"""

import asyncio
from contextlib import closing, suppress
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
from uuid import uuid4

import anyio

from app.simulation.storage import STORAGE_DIR
from app.system_log import write_system_log_standalone

logger = logging.getLogger("simulation.jobs")
ACTIVE = ("queued", "running", "cancelling", "saving")
TERMINAL = ("completed", "failed", "cancelled", "timed_out", "interrupted")
LEASE_SECONDS = 60
MAX_WALL_SECONDS = 600


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def write_json(path, value):
    """Publish a whole snapshot, including on Windows while it is being polled."""
    path = Path(path)
    temporary = path.with_name(f"{path.name}.{uuid4().hex}.tmp")
    try:
        temporary.write_text(json.dumps(value, allow_nan=False), encoding="utf-8")
        # Windows readers (and antivirus scanners) can briefly deny renaming
        # an open destination even though replacement is atomic on POSIX.
        for attempt in range(12):
            try:
                os.replace(temporary, path)
                break
            except PermissionError:
                if attempt == 11:
                    raise
                time.sleep(0.01 * (attempt + 1))
    finally:
        temporary.unlink(missing_ok=True)


def read_json(path):
    for attempt in range(12):
        try:
            return json.loads(Path(path).read_text(encoding="utf-8"))
        except PermissionError:
            if attempt == 11:
                raise
            time.sleep(0.01 * (attempt + 1))


class JobStore:
    def __init__(self, root=None):
        self.root = Path(root) if root is not None else STORAGE_DIR / "jobs"

    def connect(self):
        self.root.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.root / "jobs.sqlite3", timeout=15)
        conn.execute("PRAGMA busy_timeout=15000")
        with suppress(sqlite3.OperationalError):
            conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("CREATE TABLE IF NOT EXISTS jobs "
                     "(id TEXT PRIMARY KEY, project INTEGER, owner INTEGER, active INTEGER, document TEXT)")
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS one_active_project "
                     "ON jobs(project) WHERE active=1")
        return conn

    def _decode(self, conn, row):
        if row is None:
            return None
        job = json.loads(row[0])
        if job["status"] in ACTIVE and time.time() - job["heartbeat"] > LEASE_SECONDS:
            job.update(status="interrupted", finished_at=utc_now(),
                       error="The simulation worker lost contact with the server. Start a new run.")
            conn.execute("UPDATE jobs SET active=0, document=? WHERE id=?",
                         (json.dumps(job), job["id"]))
        return job

    def get(self, job_id):
        with closing(self.connect()) as conn, conn:
            return self._decode(conn, conn.execute(
                "SELECT document FROM jobs WHERE id=?", (job_id,)).fetchone())

    def latest(self, project, owner, *, active_only=False):
        with closing(self.connect()) as conn, conn:
            suffix = " AND active=1" if active_only else ""
            return self._decode(conn, conn.execute(
                "SELECT document FROM jobs WHERE project=? AND owner=?" + suffix +
                " ORDER BY rowid DESC LIMIT 1", (project, owner)).fetchone())

    def admit(self, project, owner, inputs, config, context):
        with closing(self.connect()) as conn, conn:
            conn.execute("BEGIN IMMEDIATE")
            existing = self._decode(conn, conn.execute(
                "SELECT document FROM jobs WHERE project=? AND active=1", (project,)).fetchone())
            if existing and existing["status"] in ACTIVE:
                # An ownership transfer must not reveal a former owner's job.
                if existing["owner_id"] != owner:
                    raise ValueError("A simulation is already running for this project. Try again later.")
                return existing, False
            job_id = uuid4().hex
            directory = self.root / job_id
            directory.mkdir()
            job = {"id": job_id, "project_id": project, "owner_id": owner,
                   "status": "queued", "stage": "queued", "created_at": utc_now(),
                   "started_at": None, "finished_at": None, "heartbeat": time.time(),
                   "wall_limit_s": MAX_WALL_SECONDS, "scenario": config["phase"],
                   "population": inputs["occupancy"], "progress": {}, "diagnostics": [],
                   "error": None, "run_id": None,
                   # "Notify me when done" — carried on the job so the client can
                   # read it back after a reload, not just at submit time.
                   "notify_on_complete": bool(context.get("notify_on_complete"))}
            write_json(directory / "request.json", {
                "inputs": inputs, "config": config, "context": context})
            conn.execute("INSERT INTO jobs VALUES (?, ?, ?, 1, ?)",
                         (job_id, project, owner, json.dumps(job)))
            return job, True

    # Changes that only record a preference, not progress towards completion.
    # They must apply even to a queued job and must not be mistaken for the
    # worker reporting a stage.
    PREFERENCE_KEYS = ("notify_on_complete",)

    def update(self, job_id, **changes):
        with closing(self.connect()) as conn, conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT document FROM jobs WHERE id=?", (job_id,)).fetchone()
            if row is None:
                raise KeyError(job_id)
            job = json.loads(row[0])
            if job["status"] in TERMINAL:
                return job
            if job["status"] == "saving" and changes.get("status") in ("cancelling", "cancelled"):
                return job
            # Cancelling wins a race with calculation completion. Once saving
            # starts, cancellation is refused to avoid an ambiguous DB commit.
            if job["status"] == "cancelling" and changes.get("status") in ("running", "saving", "completed"):
                return job
            job.update(changes)
            if job["status"] in TERMINAL and not job.get("finished_at"):
                job["finished_at"] = utc_now()
            conn.execute("UPDATE jobs SET active=?, document=? WHERE id=?",
                         (int(job["status"] in ACTIVE), json.dumps(job), job_id))
            return job


def public_job(job):
    return {key: value for key, value in job.items() if key not in ("owner_id", "heartbeat")}


class JobManager:
    def __init__(self, store=None, *, wall_seconds=MAX_WALL_SECONDS, poll_seconds=1):
        self.store = store or JobStore()
        self.wall_seconds = wall_seconds
        self.poll_seconds = poll_seconds
        self.tasks = {}
        self.slots = None

    async def submit(self, project, owner, inputs, config, context, persist):
        job, created = await anyio.to_thread.run_sync(
            lambda: self.store.admit(project, owner, inputs, config, context))
        if created:
            task = asyncio.create_task(self._drive(job["id"], persist))
            self.tasks[job["id"]] = task
            task.add_done_callback(lambda _task: self.tasks.pop(job["id"], None))
        return public_job(job)

    async def _update(self, job_id, **changes):
        return await anyio.to_thread.run_sync(lambda: self.store.update(job_id, **changes))

    async def _lease(self, job_id, directory):
        while True:
            try:
                await self._update(job_id, heartbeat=time.time())
                await anyio.to_thread.run_sync(
                    lambda: write_json(directory / "lease.json", {"heartbeat": time.time()}))
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Simulation job %s lease update failed: %s", job_id, exc)
            await asyncio.sleep(2)

    async def _stop(self, process):
        if process is not None and process.poll() is None:
            with suppress(ProcessLookupError, OSError):
                process.kill()
            await anyio.to_thread.run_sync(lambda: process.wait(timeout=10))

    async def _drive(self, job_id, persist):
        directory = self.store.root / job_id
        process = None
        lease = asyncio.create_task(self._lease(job_id, directory))
        # Bound CPU concurrency per API process, independent of request threads.
        if self.slots is None:
            self.slots = asyncio.Semaphore(1)
        try:
            async with self.slots:
                job = await anyio.to_thread.run_sync(lambda: self.store.get(job_id))
                if job["status"] == "cancelling":
                    await self._update(job_id, status="cancelled", finished_at=utc_now())
                    return
                if job["status"] not in ACTIVE:
                    return
                started = time.monotonic()
                job = await self._update(job_id, status="running", stage="starting", started_at=utc_now(),
                                         wall_limit_s=self.wall_seconds)
                if job["status"] != "running":
                    if job["status"] == "cancelling":
                        await self._update(job_id, status="cancelled", finished_at=utc_now())
                    return
                await anyio.to_thread.run_sync(lambda: write_json(
                    directory / "lease.json", {"heartbeat": time.time()}))
                with (directory / "worker.log").open("wb") as log:
                    # Popen also works under Uvicorn's Windows selector event
                    # loop, where asyncio subprocess transports are unavailable.
                    process = await anyio.to_thread.run_sync(lambda: subprocess.Popen(
                        [sys.executable, "-m", "app.simulation.worker", str(directory.resolve()),
                         str(self.wall_seconds)], cwd=str(Path(__file__).resolve().parents[2]),
                        stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)))
                logger.info("Simulation job %s worker started (pid=%s)", job_id, process.pid)
                await self._update(job_id, worker_pid=process.pid)
                last_progress = None
                while True:
                    job = await anyio.to_thread.run_sync(lambda: self.store.get(job_id))
                    elapsed = round(time.monotonic() - started, 2)
                    if job["status"] == "cancelling":
                        await self._stop(process)
                        await self._update(job_id, status="cancelled", finished_at=utc_now(), elapsed_s=elapsed)
                        return
                    if job["status"] in TERMINAL:
                        await self._stop(process)
                        return
                    if elapsed >= self.wall_seconds:
                        await self._stop(process)
                        await self._update(job_id, status="timed_out", finished_at=utc_now(), elapsed_s=elapsed,
                            error=f"Calculation exceeded {self.wall_seconds:g} seconds during {job['stage']}. "
                                  "The worker was stopped. Copy the simulation debug report for investigation.")
                        await write_system_log_standalone(
                            severity="error",
                            module="Simulation",
                            event="Simulation job timed out",
                            detail=f"Project {project}, job {job_id}, stage {job['stage']} ({elapsed}s)",
                            subject=owner,
                        )
                        return
                    progress_path = directory / "progress.json"
                    if progress_path.exists():
                        progress = await anyio.to_thread.run_sync(lambda: read_json(progress_path))
                        if progress != last_progress:
                            await self._update(job_id, **progress, elapsed_s=elapsed)
                            last_progress = progress
                    if process.poll() is not None:
                        break
                    await asyncio.sleep(self.poll_seconds)
                failure_path = directory / "error.json"
                if failure_path.exists():
                    failure = await anyio.to_thread.run_sync(lambda: read_json(failure_path))
                    await self._update(job_id, status="failed", finished_at=utc_now(),
                                       error=failure["message"], failure=failure, elapsed_s=elapsed)
                    await write_system_log_standalone(
                        severity="error",
                        module="Simulation",
                        event="Simulation job failed",
                        detail=f"Project {project}, job {job_id}: {str(failure.get('message') or '')[:180]}",
                        subject=owner,
                    )
                    return
                if process.returncode != 0:
                    raise RuntimeError(f"Simulation worker exited with code {process.returncode}.")
                job = await self._update(job_id, status="saving", stage="saving")
                if job["status"] == "cancelling":
                    await self._update(job_id, status="cancelled", finished_at=utc_now())
                    return
                if job["status"] != "saving":
                    return
                request = await anyio.to_thread.run_sync(lambda: read_json(directory / "request.json"))
                result = await anyio.to_thread.run_sync(lambda: read_json(directory / "engine-result.json"))
                result["execution"] = {"job_id": job_id, "calculation_seconds": elapsed,
                                       "diagnostics": job.get("diagnostics", [])}
                # The planner may have asked to be notified after the run
                # started, so read the preference at completion rather than
                # trusting only what arrived in the original request.
                latest = await anyio.to_thread.run_sync(lambda: self.store.get(job_id))
                if latest.get("notify_on_complete"):
                    request = {**request,
                               "context": {**request["context"], "notify_on_complete": True}}
                else:
                    request = {**request,
                               "context": {**request["context"], "notify_on_complete": False}}
                response = await persist(request, result)
                await self._update(job_id, run_id=response["run"]["Sim_ID"])
                await anyio.to_thread.run_sync(lambda: write_json(directory / "result.json", response))
                await self._update(job_id, status="completed", stage="completed", finished_at=utc_now(),
                                   run_id=response["run"]["Sim_ID"], elapsed_s=round(time.monotonic() - started, 2))
                logger.info("Simulation job %s completed as run %s", job_id, response["run"]["Sim_ID"])
        except asyncio.CancelledError:
            await self._stop(process)
            await self._update(job_id, status="interrupted", finished_at=utc_now(),
                               error="The server stopped before this run finished. Start a new run.")
            raise
        except Exception as exc:
            await self._stop(process)
            logger.exception("Simulation job %s failed", job_id)
            await self._update(job_id, status="failed", finished_at=utc_now(),
                               error="The simulation could not finish. Copy the debug report and check the server logs.")
            await write_system_log_standalone(
                severity="error",
                module="Simulation",
                event="Simulation job crashed",
                detail=f"Project {project}, job {job_id} ({type(exc).__name__})",
                subject=owner,
            )
        finally:
            lease.cancel()
            with suppress(asyncio.CancelledError):
                await lease

    async def shutdown(self):
        tasks = list(self.tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


manager = JobManager()
