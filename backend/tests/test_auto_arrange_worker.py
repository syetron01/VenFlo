import asyncio
import subprocess
import sys
from threading import Event
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient

from app.auth.middleware import require_premium
from app.canvas import arrange_worker, router as canvas
from app.compliance import router as compliance
from app.main import app
from database import get_db


@pytest.fixture
def inputs():
    return {
        "width": 20, "height": 15, "doors": [], "rules": {}, "occupancy": 0,
        "placements": [{
            "id": 1, "asset_id": 2, "x": 3.0, "y": 3.0, "w": 1.0, "h": 1.0,
            "rotation": 0, "label": "Table", "name": "Table", "category": "Furniture & Seating",
        }],
    }


def test_slow_preview_keeps_health_responsive_and_releases_worker(monkeypatch, inputs):
    db = SimpleNamespace(rollback=AsyncMock(), flush=AsyncMock(), commit=AsyncMock())
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: db)
    monkeypatch.setitem(app.dependency_overrides, require_premium, lambda: SimpleNamespace(User_ID=1))
    monkeypatch.setattr(canvas, "get_owned_project", AsyncMock())
    monkeypatch.setattr(compliance, "_load_engine_inputs", AsyncMock(return_value=inputs))

    started = Event()
    start_process = subprocess.Popen

    def slow_process(_command, **kwargs):
        started.set()
        return start_process([sys.executable, "-c", "import time; time.sleep(60)"], **kwargs)

    async def exercise():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            path = "/canvas/projects/1/auto-arrange?preview=true"
            with monkeypatch.context() as worker_patch:
                worker_patch.setattr(arrange_worker, "TIME_LIMIT_SECONDS", 2)
                worker_patch.setattr(subprocess, "Popen", slow_process)
                preview = asyncio.create_task(client.post(path))
                try:
                    assert await asyncio.to_thread(started.wait, 5)
                    health = await client.get("/health")
                    assert health.status_code == 200
                    assert not preview.done()
                    busy = await client.post(path)
                    assert busy.status_code == 503
                    assert busy.headers["Retry-After"] == "5"
                finally:
                    timed_out = await preview
                assert timed_out.status_code == 504

            with monkeypatch.context() as idle_patch:
                idle_patch.setattr(arrange_worker, "IDLE_SECONDS", 2)
                retried = await client.post(path)
                assert retried.status_code == 200, retried.text
                result = retried.json()
                assert result["placements"][0]["AsstP_ID"] == 1
                assert result["before_summary"] == result["after_summary"]

                worker = arrange_worker._worker
                repeated = await client.post(path)
                assert repeated.status_code == 200
                assert arrange_worker._worker is worker
                await asyncio.to_thread(worker.wait, 5)

    asyncio.run(exercise())
    db.flush.assert_not_awaited()
    db.commit.assert_not_awaited()


def test_apply_does_not_commit_if_scoring_times_out(monkeypatch, inputs):
    row = SimpleNamespace(
        AsstP_ID=1, AsstP_X=3.0, AsstP_Y=3.0, AsstP_Rotation=0,
        AsstP_Width=1.0, AsstP_Height=1.0, AsstP_Label="Table",
    )
    db = SimpleNamespace(
        rollback=AsyncMock(), flush=AsyncMock(), refresh=AsyncMock(), commit=AsyncMock(),
    )
    monkeypatch.setattr(canvas, "get_owned_project", AsyncMock())
    monkeypatch.setattr(compliance, "_load_engine_inputs", AsyncMock(return_value=inputs))
    monkeypatch.setattr(canvas, "_lock_current_canvas", AsyncMock(return_value={1: row}))
    monkeypatch.setattr(canvas, "run_layout_calculation", AsyncMock(side_effect=HTTPException(504)))

    with pytest.raises(HTTPException) as error:
        asyncio.run(canvas.auto_arrange(
            1, current_user=SimpleNamespace(User_ID=1), db=db, generate=False,
            preview=False, apply=True, body={"placements": [{"id": 1, "x": 5, "y": 5}]},
        ))

    assert error.value.status_code == 504
    db.flush.assert_awaited_once()
    db.commit.assert_not_awaited()
