"""Stored simulation payloads (heatmap grid, timesteps, chart series).

Extracted from the simulation router so the public share routes can read a
pinned run's heatmap without importing the engine modules.
"""

import base64
import gzip
import json
import logging
from pathlib import Path

from app.simulation.quality import qualify_legacy_payload

logger = logging.getLogger("simulation")

STORAGE_DIR = Path(__file__).resolve().parent.parent.parent / "storage" / "simulation"
MAX_EMBEDDED_TIMESTEPS_B64 = 4 * 1024 * 1024  # 4 MiB base64 safety cap


def encode_timesteps(timesteps: dict | None) -> str | None:
    """Gzip + base64 encode playback timesteps for durable PostgreSQL storage."""
    if not isinstance(timesteps, dict) or not timesteps:
        return None
    try:
        raw = json.dumps(timesteps, separators=(",", ":")).encode("utf-8")
        encoded = base64.b64encode(gzip.compress(raw, compresslevel=6)).decode("ascii")
    except (TypeError, ValueError, OSError):
        return None
    if len(encoded) > MAX_EMBEDDED_TIMESTEPS_B64:
        logger.warning("Skipping DB timesteps_gz embed (%d bytes exceeds cap)", len(encoded))
        return None
    return encoded


def decode_timesteps(encoded: str | None) -> dict | None:
    """Decode base64-encoded gzipped timesteps back into a dict."""
    if not isinstance(encoded, str) or not encoded:
        return None
    try:
        raw = gzip.decompress(base64.b64decode(encoded.encode("ascii")))
        parsed = json.loads(raw.decode("utf-8"))
        return parsed if isinstance(parsed, dict) else None
    except (ValueError, OSError):
        return None


def _hydrate_db_fallback(fallback: dict, *, include_timesteps: bool) -> dict:
    payload = {k: v for k, v in fallback.items() if k != "timesteps_gz"}
    if include_timesteps and not payload.get("timesteps") and fallback.get("timesteps_gz"):
        decoded = decode_timesteps(fallback.get("timesteps_gz"))
        if decoded is not None:
            payload["timesteps"] = decoded
    return qualify_legacy_payload(payload)


def load_run_payload(sim_id: int, fallback: dict | None = None, *, include_timesteps: bool = True) -> dict:
    """Load the stored engine payload for a run (falling back to DB snapshot)."""
    path = STORAGE_DIR / f"run_{sim_id}.json"
    if path.exists():
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(payload, dict):
                payload.pop("timesteps_gz", None)
                return qualify_legacy_payload(payload)
        except (OSError, ValueError):
            pass
    if isinstance(fallback, dict) and fallback:
        return _hydrate_db_fallback(fallback, include_timesteps=include_timesteps)
    return {}


def delete_run_payload(sim_id: int) -> None:
    """Remove any cached local JSON file for a deleted simulation run."""
    path = STORAGE_DIR / f"run_{sim_id}.json"
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass
