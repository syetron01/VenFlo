"""Lightweight JSONL field-testing log writer for mobile + server capture events.

Writes correlated mobile client logs and server capture milestones to
`backend/logs/mobile-field.jsonl` so developers and AI agents on the host
laptop can inspect real-device field runs without USB tethering.
"""

import json
import os
import threading
from datetime import datetime, timezone
from pathlib import Path

_LOG_DIR = Path(__file__).resolve().parents[2] / "logs"
_LOG_FILE = _LOG_DIR / "mobile-field.jsonl"
_MAX_BYTES = 5 * 1024 * 1024
_LOCK = threading.Lock()


def write_field_log(kind: str, payload: dict) -> None:
    """Append one JSONL record to `backend/logs/mobile-field.jsonl`. Never raises."""
    try:
        record = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "kind": kind,
            **payload,
        }
        line = json.dumps(record, default=str, ensure_ascii=False) + "\n"
        with _LOCK:
            _LOG_DIR.mkdir(parents=True, exist_ok=True)
            if _LOG_FILE.exists() and _LOG_FILE.stat().st_size > _MAX_BYTES:
                backup = _LOG_DIR / "mobile-field.jsonl.bak"
                if backup.exists():
                    backup.unlink()
                os.replace(_LOG_FILE, backup)
            with _LOG_FILE.open("a", encoding="utf-8") as f:
                f.write(line)
    except Exception:
        # Field logging must never break capture endpoints.
        pass
