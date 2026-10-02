"""Frozen report artifacts stored on disk.

Generated reports are immutable snapshots: the bytes are rendered once and
re-read verbatim on download, so later layout edits, rule changes, or
simulation runs cannot alter an existing report. Mirrors the simulation
payload convention (backend/storage/simulation/run_{id}.json).
"""

from pathlib import Path

STORAGE_DIR = Path(__file__).resolve().parent.parent.parent / "storage"
REPORTS_DIR = STORAGE_DIR / "reports"

MEDIA_TYPES = {"PDF": "application/pdf", "CSV": "text/csv"}
EXTENSIONS = {"PDF": "pdf", "CSV": "csv"}


def report_extension(rprt_format: str) -> str:
    return EXTENSIONS.get(str(rprt_format).upper(), "bin")


def report_media_type(rprt_format: str) -> str:
    return MEDIA_TYPES.get(str(rprt_format).upper(), "application/octet-stream")


def report_path(rprt_id: int, rprt_format: str) -> Path:
    return REPORTS_DIR / f"report_{rprt_id}.{report_extension(rprt_format)}"


def save_report_bytes(rprt_id: int, rprt_format: str, data: bytes) -> Path:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    path = report_path(rprt_id, rprt_format)
    path.write_bytes(data)
    return path


def read_report_bytes(path: Path) -> bytes:
    return path.read_bytes()
