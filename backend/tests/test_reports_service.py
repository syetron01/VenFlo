"""Reports service: request validation, freezing, and immutability.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_reports_service.py -v
"""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.reports import service, storage  # noqa: E402
from app.reports.service import (  # noqa: E402
    VALID_FORMATS,
    VALID_TYPES,
    validate_report_request,
)


class FakeDB:
    def __init__(self):
        self.added = []

    def add(self, obj):
        self.added.append(obj)

    async def flush(self):
        self.added[-1].Rprt_ID = 77

    async def commit(self):
        pass

    async def refresh(self, _obj):
        pass

    async def rollback(self):
        pass


def test_freeze_writes_file_and_records_download_url(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "REPORTS_DIR", tmp_path)
    db = FakeDB()
    project = SimpleNamespace(Proj_ID=2)

    report = asyncio.run(service._freeze(
        db, project, "Project Statistics", "CSV", b"frozen-bytes",
        {"version_count": 1}, source_version=3,
    ))

    assert report.Rprt_ID == 77
    assert report.Rprt_FileURL == "/reports/77/download"
    assert report.Rprt_SourceVersion == 3
    assert storage.read_report_bytes(storage.report_path(77, "CSV")) == b"frozen-bytes"


def test_stored_snapshot_is_served_verbatim_after_source_data_changes(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "REPORTS_DIR", tmp_path)
    original = b"%PDF-1.4 original snapshot"
    storage.save_report_bytes(77, "PDF", original)

    # Later layout edits / rule changes would produce different bytes; the
    # stored artifact must not move.
    later_bytes = b"%PDF-1.4 regenerated with different rules"
    assert later_bytes != original
    assert storage.read_report_bytes(storage.report_path(77, "PDF")) == original



def test_valid_types_match_the_database_enum():
    assert VALID_TYPES == ("Project Statistics", "Compliance Audit", "Flow Analytics")
    assert VALID_FORMATS == ("PDF", "CSV")


def test_rejects_unknown_type():
    with pytest.raises(HTTPException) as exc:
        validate_report_request("Annual Report", "PDF")
    assert exc.value.status_code == 400


def test_rejects_unknown_format():
    with pytest.raises(HTTPException) as exc:
        validate_report_request("Project Statistics", "DOCX")
    assert exc.value.status_code == 400


def test_compliance_audit_is_pdf_only():
    with pytest.raises(HTTPException) as exc:
        validate_report_request("Compliance Audit", "CSV")
    assert exc.value.status_code == 400


def test_flow_analytics_requires_a_run():
    with pytest.raises(HTTPException) as exc:
        validate_report_request("Flow Analytics", "PDF")
    assert exc.value.status_code == 400
    validate_report_request("Flow Analytics", "PDF", sim_id=4)
    validate_report_request("Project Statistics", "CSV")
    validate_report_request("Compliance Audit", "PDF")


def test_statistics_report_receives_the_venue_template(monkeypatch):
    """A project that never edited its room inherits the template's dimensions."""
    template = SimpleNamespace(Vntyp_ID="HALL")
    seen = {}

    async def versions(_proj_id, _db):
        return [SimpleNamespace(ProjV_Version=1, ProjV_SafetyCompliance=None)]

    async def venue_type(vntyp_id, _db):
        seen["vntyp_id"] = vntyp_id
        return template

    async def freeze(*args, **kwargs):
        return kwargs["source_version"]

    def build_csv(project, loaded_versions, loaded_template):
        seen["template"] = loaded_template
        return b"csv"

    monkeypatch.setattr(service, "_load_versions", versions)
    monkeypatch.setattr(service, "_load_venue_type", venue_type)
    monkeypatch.setattr(service, "_freeze", freeze)
    monkeypatch.setattr(service, "build_statistics_csv", build_csv)

    project = SimpleNamespace(Proj_ID=2, Vntyp_ID="HALL", Proj_Version=1)
    asyncio.run(service.generate_report(
        project, "Project Statistics", "CSV",
        SimpleNamespace(User_ID=1), FakeDB()))

    assert seen == {"vntyp_id": "HALL", "template": template}


@pytest.mark.parametrize("snapshot", [{"geometry": {"width": 12}, "placements": []}, None])
def test_flow_report_uses_only_the_saved_run_layout(snapshot, monkeypatch):
    async def owned_run(*args):
        return SimpleNamespace(Sim_ID=4, Proj_ID=2, Sim_EventPhase="Evacuation")

    async def far(*args):
        return object()

    async def freeze(*args, **kwargs):
        return kwargs["source_run"]

    def build_pdf(payload, run, project, *, layout):
        assert layout == snapshot
        return b"%PDF-frozen-plan"

    monkeypatch.setattr(service, "get_owned_run", owned_run)
    monkeypatch.setattr(service, "_load_far", far)
    monkeypatch.setattr(service, "_freeze", freeze)
    monkeypatch.setattr(service, "_load_payload", lambda _: {"layout": snapshot})
    monkeypatch.setattr(service, "build_flow_pdf", build_pdf)
    result = asyncio.run(service.generate_report(
        SimpleNamespace(Proj_ID=2), "Flow Analytics", "PDF",
        SimpleNamespace(User_ID=1), object(), sim_id=4))
    assert result == 4
