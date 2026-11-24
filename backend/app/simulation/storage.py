"""Stored simulation payloads (heatmap grid, timesteps, chart series).

Extracted from the simulation router so the public share routes can read a
pinned run's heatmap without importing the engine modules.
"""

import json
from pathlib import Path

from app.simulation.quality import qualify_legacy_payload

STORAGE_DIR = Path(__file__).resolve().parent.parent.parent / "storage" / "simulation"


def load_run_payload(sim_id: int, fallback: dict | None = None) -> dict:
    """Load the stored engine payload for a run (falling back to DB snapshot)."""
    path = STORAGE_DIR / f"run_{sim_id}.json"
    if path.exists():
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(payload, dict):
                return qualify_legacy_payload(payload)
        except (OSError, ValueError):
            pass
    if isinstance(fallback, dict) and fallback:
        return qualify_legacy_payload(fallback)
    return {}
