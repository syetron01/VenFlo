"""Project Statistics report contents and honest missing-data handling.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_reports_statistics.py -v
"""

import csv
import io
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.reports.statistics import (  # noqa: E402
    build_statistics_csv,
    build_statistics_pdf,
    statistics_meta,
)


def make_project():
    return SimpleNamespace(
        Proj_Name="Gala Night",
        Proj_VenueName="Grand Ballroom",
        Proj_EventDate=date(2026, 5, 1),
        Proj_Occupancy=320,
        Proj_OccupancyClass="A-1",
        Proj_Version=3,
        Proj_Status="active",
        Proj_CustomDimensions={"width": 20.0, "height": 15.0},
        Proj_CreatedAt=datetime(2026, 4, 1, tzinfo=timezone.utc),
        Proj_SafetyScore=85.0,
        Proj_LastCheckedAt=None,
    )


def version(n, score=None, changes=None):
    return SimpleNamespace(
        ProjV_Version=n,
        ProjV_SafetyCompliance=score,
        ProjV_Changes=changes,
        ProjV_CreatedAt=datetime(2026, 4, n, tzinfo=timezone.utc),
    )


def csv_rows(payload):
    return list(csv.reader(io.StringIO(payload.decode("utf-8"))))


def test_statistics_csv_has_project_header_and_versions():
    payload = build_statistics_csv(make_project(), [
        version(1, None, "Initial version created"),
        version(2, 85.0, "Moved stage"),
    ])
    rows = csv_rows(payload)
    flat = ["|".join(r) for r in rows]
    assert any(r.startswith("Project|Gala Night") for r in flat)
    assert any(r.startswith("Venue|Grand Ballroom") for r in flat)
    assert ["Version", "Date", "Compliance", "Changes"] in rows
    assert ["1", "01 Apr 2026, 00:00 UTC", "", "Initial version created"] in rows
    assert ["2", "02 Apr 2026, 00:00 UTC", "85.0", "Moved stage"] in rows


def test_statistics_csv_guards_formula_injection():
    payload = build_statistics_csv(make_project(), [
        version(1, 90.0, "=HYPERLINK(\"http://evil\")"),
    ])
    assert "'=HYPERLINK" in payload.decode("utf-8")


def test_statistics_meta_counts_only_measured_scores():
    meta = statistics_meta([
        version(1, None, "Initial"),
        version(2, 80.0, "Fix"),
        version(3, 90.0, "Fix more"),
    ])
    assert meta == {
        "version_count": 3,
        "latest_version": 3,
        "latest_score": 90.0,
        "measured_versions": 2,
    }


def test_statistics_pdf_is_generated_with_versions():
    pdf = build_statistics_pdf(make_project(), [
        version(1, None, "Initial version created"),
        version(2, 85.0, "Moved stage"),
    ])
    assert pdf.startswith(b"%PDF")
    assert len(pdf) > 1000


def test_statistics_pdf_survives_unmeasured_scores():
    pdf = build_statistics_pdf(make_project(), [
        version(1, None, "Initial version created"),
        version(2, None, "Second save"),
    ])
    assert pdf.startswith(b"%PDF")


def test_statistics_pdf_survives_no_versions():
    pdf = build_statistics_pdf(make_project(), [])
    assert pdf.startswith(b"%PDF")
