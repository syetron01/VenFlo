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


def test_missing_file_uses_db_fallback_payload(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    fallback = {"layout": {"geometry": {"width": 20, "height": 15}, "placements": []}, "per_minute": [{"t": 0, "active": 5, "seated": 0}]}
    assert storage.load_run_payload(404, fallback=fallback) == fallback


def test_disk_file_takes_precedence_over_fallback(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    disk_payload = {"heatmap": {"grid": [2.0], "gx": 1, "gy": 1, "cell": 1.0, "max": 2.0}}
    (tmp_path / "run_5.json").write_text(json.dumps(disk_payload), encoding="utf-8")
    assert storage.load_run_payload(5, fallback={"heatmap": None}) == disk_payload
