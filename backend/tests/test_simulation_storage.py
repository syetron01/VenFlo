"""Durable PostgreSQL playback timesteps persistence (gzip+base64 in Far_Payload)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation import storage  # noqa: E402


def test_encode_and_decode_timesteps_round_trip():
    timesteps = {
        "dt": 0.1,
        "stride": 2,
        "prepared_frame": [1.0, 2.0, 3.0, 4.0],
        "frames": [[1.2, 2.2, 3.1, 4.1], [1.5, 2.5, 3.3, 4.3]],
        "frame_times": [0.2, 0.4],
    }
    encoded = storage.encode_timesteps(timesteps)
    assert isinstance(encoded, str) and len(encoded) > 0
    assert storage.decode_timesteps(encoded) == timesteps


def test_load_run_payload_restores_timesteps_from_db_fallback_without_local_file(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    timesteps = {"dt": 0.1, "stride": 2, "frames": [[5.0, 6.0]], "frame_times": [0.2]}
    fallback = {
        "phase": "Arrival & Settling",
        "metrics": {"agent_count": 1, "requested_occupancy": 1},
        "timesteps_gz": storage.encode_timesteps(timesteps),
    }

    with_ts = storage.load_run_payload(999, fallback=fallback, include_timesteps=True)
    assert with_ts["timesteps"] == timesteps
    assert "timesteps_gz" not in with_ts

    without_ts = storage.load_run_payload(999, fallback=fallback, include_timesteps=False)
    assert "timesteps" not in without_ts
    assert "timesteps_gz" not in without_ts


def test_delete_simulation_run_removes_db_row_and_local_cache(tmp_path, monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from app.simulation import router

    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    cached = tmp_path / "run_77.json"
    cached.write_text('{"phase": "Evacuation"}', encoding="utf-8")

    fake_run = SimpleNamespace(Sim_ID=77)
    deleted = []
    committed = []

    async def owned_run(run_id, user_id, db):
        assert run_id == 77
        return fake_run

    class FakeDB:
        async def delete(self, obj):
            deleted.append(obj)

        async def commit(self):
            committed.append(True)

    monkeypatch.setattr(router, "get_owned_run", owned_run)
    asyncio.run(router.delete_simulation_run(77, current_user=SimpleNamespace(User_ID=1), db=FakeDB()))
    assert deleted == [fake_run]
    assert committed == [True]
    assert not cached.exists()
