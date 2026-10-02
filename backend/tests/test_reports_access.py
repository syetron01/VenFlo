"""Report access rules: premium generation gate + owner-only resolution.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_reports_access.py -v
"""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.auth.middleware import require_premium  # noqa: E402
from app.ownership import get_owned_report  # noqa: E402
from app.schemas import ReportCreate, ReportOut  # noqa: E402


class FakeResult:
    def __init__(self, row):
        self._row = row

    def scalar_one_or_none(self):
        return self._row


class FakeDB:
    """Ignores the statement and returns a canned row."""

    def __init__(self, row):
        self.row = row

    async def execute(self, _query):
        return FakeResult(self.row)


def user(tier):
    return SimpleNamespace(User_ID=7, User_Tier=tier)


def test_require_premium_rejects_free_user():
    with pytest.raises(HTTPException) as exc:
        require_premium(user("free"))
    assert exc.value.status_code == 402


def test_require_premium_allows_premium_user():
    assert require_premium(user("premium")).User_Tier == "premium"


def test_get_owned_report_returns_owned_row():
    report = SimpleNamespace(Rprt_ID=3)
    result = asyncio.run(get_owned_report(3, 7, FakeDB(report)))
    assert result is report


def test_get_owned_report_hides_foreign_or_missing():
    with pytest.raises(HTTPException) as exc:
        asyncio.run(get_owned_report(3, 7, FakeDB(None)))
    assert exc.value.status_code == 404


def test_report_create_defaults_sim_id_to_none():
    body = ReportCreate(Rprt_Type="Project Statistics", Rprt_Format="CSV")
    assert body.Sim_ID is None


def test_report_out_exposes_traceability_fields():
    out = ReportOut(
        Rprt_ID=1, Proj_ID=2, Rprt_Type="Compliance Audit", Rprt_Format="PDF",
        Rprt_FileURL="/reports/1/download", Rprt_SourceVersion=4,
        Rprt_SourceRun=None, Rprt_Meta={"score": None},
    )
    assert out.Rprt_SourceVersion == 4
    assert out.Rprt_SourceRun is None
    assert out.Rprt_Meta == {"score": None}
