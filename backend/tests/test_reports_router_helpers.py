"""Reports router shaping: response fields and download filenames.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_reports_router_helpers.py -v
"""

import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.reports.router import _report_to_response, download_filename  # noqa: E402


def make_report(**overrides):
    values = {
        "Rprt_ID": 9,
        "Proj_ID": 3,
        "Rprt_Type": "Project Statistics",
        "Rprt_Format": "CSV",
        "Rprt_FileURL": "/reports/9/download",
        "Rprt_GeneratedAt": datetime(2026, 5, 1, tzinfo=timezone.utc),
        "Rprt_SourceVersion": 4,
        "Rprt_SourceRun": None,
        "Rprt_Meta": {"version_count": 4},
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def test_report_to_response_exposes_traceability():
    body = _report_to_response(make_report())
    assert body["Rprt_ID"] == 9
    assert body["Rprt_SourceVersion"] == 4
    assert body["Rprt_Meta"] == {"version_count": 4}


def test_download_filename_is_stable_per_type():
    project = SimpleNamespace(Proj_Name="Gala Night / Ballroom")
    assert download_filename(make_report(), project) == "Gala-Night---Ballroom-Project-Statistics.csv"
    assert download_filename(
        make_report(Rprt_Type="Compliance Audit", Rprt_Format="PDF"), project
    ) == "Gala-Night---Ballroom-Compliance-Audit.pdf"
    assert download_filename(
        make_report(Rprt_Type="Flow Analytics", Rprt_Format="PDF"), project
    ) == "Gala-Night---Ballroom-Flow-Analytics.pdf"


def test_download_filename_handles_unnamed_project():
    assert download_filename(make_report(), SimpleNamespace()).startswith("layout-")
