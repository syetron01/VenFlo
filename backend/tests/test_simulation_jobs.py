"""Job admission, ownership, lifecycle and real subprocess termination."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sys
import time
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.simulation.jobs import JobManager, JobStore, TERMINAL, public_job, write_json, read_json

INPUTS = {"width": 20, "height": 15, "occupancy": 3, "placements": [],
          "doors": [{"wall": "right", "position": 7.5, "width": 2, "type": "exit"}]}
CONFIG = {"phase": "Evacuation", "zone_distribution": {}, "spawn_points": [],
          "speed_multiplier": 1, "pre_movement_delay_s": 0}


def test_atomic_snapshots_retry_transient_windows_sharing_violations(tmp_path, monkeypatch):
    from app.simulation import jobs
    replace = jobs.os.replace
    calls = []
    path = tmp_path / "progress.json"
    write_json(path, {"stage": "packing"})

    def sharing_violation(source, destination):
        calls.append(destination)
        if len(calls) < 3:
            assert read_json(path) == {"stage": "packing"}
            raise PermissionError("Windows sharing violation")
        replace(source, destination)
    monkeypatch.setattr(jobs.os, "replace", sharing_violation)
    write_json(path, {"stage": "simulating"})
    assert read_json(path) == {"stage": "simulating"}
    assert len(calls) == 3
    assert not list(tmp_path.glob("*.tmp"))


async def wait_job(manager, job_id, predicate=lambda job: job["status"] in TERMINAL):
    async def poll():
        while True:
            job = manager.store.get(job_id)
            if predicate(job):
                return job
            await asyncio.sleep(0.03)
    return await asyncio.wait_for(poll(), timeout=45)


def test_admission_is_atomic_across_store_instances(tmp_path):
    def admit(_):
        return JobStore(tmp_path).admit(14, 7, INPUTS, CONFIG, {})
    with ThreadPoolExecutor(max_workers=6) as pool:
        jobs = list(pool.map(admit, range(12)))
    assert len({job[0]["id"] for job in jobs}) == 1
    assert sum(created for _, created in jobs) == 1
    assert "owner_id" not in public_job(jobs[0][0])
    assert "heartbeat" not in public_job(jobs[0][0])
    with pytest.raises(ValueError, match="already running"):
        JobStore(tmp_path).admit(14, 8, INPUTS, CONFIG, {})


def test_expired_lease_releases_project_and_reports_interruption(tmp_path):
    store = JobStore(tmp_path)
    first, _ = store.admit(14, 7, INPUTS, CONFIG, {})
    store.update(first["id"], heartbeat=time.time() - 90, status="running", stage="packing")
    second, created = store.admit(14, 7, INPUTS, CONFIG, {})
    assert created and second["id"] != first["id"]
    interrupted = store.get(first["id"])
    assert interrupted["status"] == "interrupted"
    assert interrupted["stage"] == "packing"
    assert "lost contact" in interrupted["error"]


def test_cancellation_cannot_be_overwritten_by_calculation_completion(tmp_path):
    store = JobStore(tmp_path)
    job, _ = store.admit(14, 7, INPUTS, CONFIG, {})
    store.update(job["id"], status="cancelling")
    assert store.update(job["id"], status="running")["status"] == "cancelling"
    assert store.update(job["id"], status="saving")["status"] == "cancelling"
    store.update(job["id"], status="cancelled")
    assert store.update(job["id"], status="completed")["status"] == "cancelled"


@pytest.mark.parametrize("trial_count", [1, 3])
def test_real_worker_returns_recording_and_persists_once(tmp_path, trial_count):
    async def exercise():
        manager = JobManager(JobStore(tmp_path), poll_seconds=0.05)
        saved = []

        async def persist(request, result):
            saved.append((request, result))
            return {"run": {"Sim_ID": 91}, **result}

        try:
            config = {**CONFIG, "trial_count": trial_count, "seed": 77, "speed_std_mps": .15}
            job = await manager.submit(14, 7, INPUTS, config, {}, persist)
            duplicate = await manager.submit(14, 7, INPUTS, config, {}, persist)
            assert duplicate["id"] == job["id"]
            completed = await wait_job(manager, job["id"])
            assert completed["status"] == "completed", completed
            assert completed["run_id"] == 91
            assert len(saved) == 1
            result = json.loads((tmp_path / job["id"] / "result.json").read_text())
            assert result["timesteps"]["frames"]
            assert result["metrics"]["requested_occupancy"] == 3
            assert result["execution"]["job_id"] == job["id"]
            assert result["execution"]["diagnostics"]
            assert any(event["stage"] == "simulating" for event in completed["diagnostics"])
            if trial_count > 1:
                assert result["trials"]["count"] == 3
                assert [row["seed"] for row in result["trials"]["records"]] == [77, 78, 79]
                assert {event.get("trial_index") for event in completed["diagnostics"]
                        if event["stage"] == "trial"} == {1, 2, 3}
                assert saved[0][0]["config"]["trial_count"] == 3
        finally:
            await manager.shutdown()
    asyncio.run(exercise())


def test_arrival_capacity_failure_returns_actionable_error_without_saving(tmp_path):
    async def exercise():
        manager = JobManager(JobStore(tmp_path), poll_seconds=0.05)
        saved = []

        async def persist(request, result):
            saved.append(result)
            raise AssertionError("An impossible arrival plan must not be saved")

        try:
            inputs = {"width": 5, "height": 5, "occupancy": 100, "placements": [],
                      "doors": [{"wall": "bottom", "position": 2.5, "width": 1.2,
                                 "type": "entrance"}]}
            job = await manager.submit(14, 7, inputs,
                                       {"phase": "Arrival & Settling", "arrival_window_s": 240},
                                       {}, persist)
            failed = await wait_job(manager, job["id"])
            assert failed["status"] == "failed", failed
            assert failed["failure"]["type"] == "SimulationGeometryError"
            assert "people have no destination" in failed["error"]
            assert "Reduce the population" in failed["error"]
            assert not saved
            assert not any(event["stage"] == "simulating" for event in failed["diagnostics"])
        finally:
            await manager.shutdown()
    asyncio.run(exercise())


@pytest.mark.parametrize("stop", ["cancel", "timeout", "shutdown"])
def test_real_worker_is_stopped_without_persisting_partial_result(tmp_path, monkeypatch, stop):
    from app.simulation import jobs
    processes = []
    original_popen = jobs.subprocess.Popen

    def launch(*args, **kwargs):
        process = original_popen(*args, **kwargs)
        processes.append(process)
        return process
    monkeypatch.setattr(jobs.subprocess, "Popen", launch)

    async def exercise():
        manager = JobManager(JobStore(tmp_path), wall_seconds=0.2 if stop == "timeout" else 600,
                             poll_seconds=0.02)
        async def forbidden(*_args):
            pytest.fail("An interrupted calculation must not publish analytics")
        try:
            job = await manager.submit(14, 7, INPUTS, CONFIG, {}, forbidden)
            await wait_job(manager, job["id"], lambda current: bool(current.get("worker_pid")))
            if stop == "cancel":
                manager.store.update(job["id"], status="cancelling")
            elif stop == "shutdown":
                await manager.shutdown()
            terminal = await wait_job(manager, job["id"])
            assert terminal["status"] == {"cancel": "cancelled", "timeout": "timed_out",
                                           "shutdown": "interrupted"}[stop]
            assert processes and processes[0].poll() is not None
            assert not (tmp_path / job["id"] / "result.json").exists()
        finally:
            await manager.shutdown()
    asyncio.run(exercise())


def test_cancelled_queue_does_not_launch_a_worker(tmp_path, monkeypatch):
    from app.simulation import jobs
    def forbidden(*_args, **_kwargs):
        pytest.fail("A cancelled queued job must not launch a process")
    monkeypatch.setattr(jobs.subprocess, "Popen", forbidden)

    async def exercise():
        manager = JobManager(JobStore(tmp_path))
        manager.slots = asyncio.Semaphore(0)
        job = await manager.submit(14, 7, INPUTS, CONFIG, {}, forbidden)
        manager.store.update(job["id"], status="cancelled")
        manager.slots.release()
        await asyncio.gather(*manager.tasks.values())
        assert manager.store.get(job["id"])["status"] == "cancelled"
        await manager.shutdown()
    asyncio.run(exercise())


def test_job_routes_check_project_and_job_ownership_before_reading_result(tmp_path, monkeypatch):
    from app.simulation import router
    from fastapi import HTTPException
    manager = JobManager(JobStore(tmp_path))
    job, _ = manager.store.admit(14, 7, INPUTS, CONFIG, {})
    monkeypatch.setattr(router, "job_manager", manager)
    ownership_calls = []
    async def owned(project, owner, _db):
        ownership_calls.append((project, owner))
    monkeypatch.setattr(router, "get_owned_project", owned)
    for project, owner in [(15, 7), (14, 8)]:
        with pytest.raises(HTTPException) as exc:
            asyncio.run(router._owned_job(project, job["id"], SimpleNamespace(User_ID=owner), None))
        assert exc.value.status_code == 404
    assert ownership_calls == [(15, 7), (14, 8)]


def test_http_job_lifecycle_returns_202_then_ready_recording(tmp_path, monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.simulation import router
    manager = JobManager(JobStore(tmp_path), poll_seconds=0.05)
    project = SimpleNamespace(Proj_ID=14, Owner_ID=7, Proj_Name="Test venue")

    async def load(*_args):
        return {**INPUTS, "project": project}

    async def owned(proj_id, user_id, _db):
        if proj_id != 14 or user_id != 7:
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Project not found")
        return project

    async def persist(request, result):
        assert "project" not in request["inputs"]
        return {"run": {"Sim_ID": 98}, **result}

    async def db_override():
        yield None

    @asynccontextmanager
    async def lifespan(_app):
        yield
        await manager.shutdown()

    monkeypatch.setattr(router, "job_manager", manager)
    monkeypatch.setattr(router, "_load_simulation_inputs", load)
    monkeypatch.setattr(router, "get_owned_project", owned)
    monkeypatch.setattr(router, "_persist_job", persist)
    api = FastAPI(lifespan=lifespan)
    api.include_router(router.router)
    api.dependency_overrides[router.require_premium] = lambda: SimpleNamespace(User_ID=7)
    api.dependency_overrides[router.get_db] = db_override
    prefix = "/simulation/projects/14/jobs"
    with TestClient(api) as client:
        response = client.post(prefix, json={"Sim_EventPhase": "Evacuation", "Sim_Occupancy": 3})
        assert response.status_code == 202, response.text
        job_id = response.json()["id"]
        duplicate = client.post(prefix, json={"Sim_EventPhase": "Evacuation", "Sim_Occupancy": 3})
        assert duplicate.json()["id"] == job_id
        assert client.get(f"{prefix}/{job_id}/result").status_code == 409
        assert client.get(f"/simulation/projects/15/jobs/{job_id}").status_code == 404
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            status = client.get(f"{prefix}/{job_id}").json()
            if status["status"] in TERMINAL:
                break
            time.sleep(0.05)
        assert status["status"] == "completed", status
        result = client.get(f"{prefix}/{job_id}/result")
        assert result.status_code == 200
        assert result.json()["run"]["Sim_ID"] == 98
        assert result.json()["timesteps"]["frames"]
        assert client.get(f"{prefix}/latest").json()["run_id"] == 98
        assert client.post(f"{prefix}/{job_id}/cancel").json()["status"] == "completed"


@pytest.mark.parametrize("count", [4, 45, 120])
def test_vectorized_sampler_matches_pinned_jupedsim_candidates(count):
    jps = pytest.importorskip("jupedsim")
    from shapely.geometry import box
    from app.simulation.engine_jupedsim import _distribute
    polygon = box(0, 0, 20, 15).difference(box(4, 4, 7, 10))
    expected = jps.distribute_by_number(polygon=polygon, number_of_agents=count,
        distance_to_agents=0.5, distance_to_polygon=0.35, seed=42)
    assert _distribute(polygon, count, distance_to_polygon=0.35) == expected
