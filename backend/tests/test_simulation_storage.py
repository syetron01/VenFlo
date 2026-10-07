"""Stored engine payload loader. Run: .venv/Scripts/python.exe -m pytest tests/test_simulation_storage.py -v"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation import storage  # noqa: E402


def test_missing_file_returns_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    assert storage.load_run_payload(999) == {}


def test_bad_json_returns_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    (tmp_path / "run_7.json").write_text("{not json", encoding="utf-8")
    assert storage.load_run_payload(7) == {}


def test_valid_payload_round_trips(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    payload = {"heatmap": {"grid": [1.0, 0.0], "gx": 2, "gy": 1, "cell": 1.0, "max": 1.0}}
    (tmp_path / "run_3.json").write_text(json.dumps(payload), encoding="utf-8")
    assert storage.load_run_payload(3) == payload
