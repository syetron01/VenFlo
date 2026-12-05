"""Two checks landing on one project must not race the stored verdict.

Live symptom: "Run check" returned 500 with
`InvalidRequestError: Could not refresh instance '<ComplianceViolation ...>'`
because the second request's delete-and-insert removed the first's rows while
the first was still refreshing them.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_compliance_check_concurrency.py -q
"""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy.exc import InvalidRequestError  # noqa: E402

from app.compliance import router as cr  # noqa: E402


class FakeSession:
    """Records the statements a real AsyncSession would receive."""

    def __init__(self, refresh_error=None):
        self.statements = []
        self.committed = False
        self.refresh_error = refresh_error

    async def execute(self, statement, *args, **kwargs):
        self.statements.append(statement)
        return SimpleNamespace()

    async def get(self, model, ident):
        return None

    def add_all(self, rows):
        pass

    async def commit(self):
        self.committed = True

    async def refresh(self, obj):
        if self.refresh_error:
            raise self.refresh_error


def verdict():
    return ([{"Proj_ID": 7, "Vltn_Severity": "warning", "Vltn_Description": "x"}],
            {"score": 80})


def test_check_takes_the_project_row_lock():
    db = FakeSession()
    asyncio.run(cr.apply_check_state(7, *verdict(), db))

    locked = [s for s in db.statements if getattr(s, "_for_update_arg", None) is not None]
    assert locked, "the check must lock the project row before replacing the verdict"
    assert "project" in str(locked[0]).lower()


def test_persist_check_commits_and_refreshes_returned_rows():
    db = FakeSession()
    rows = asyncio.run(cr._persist_check(7, *verdict(), db))

    assert db.committed
    # apply_check_state staged exactly one violation row.
    assert len(rows) == 1


def test_persist_check_survives_a_row_vanishing_before_refresh():
    # Something bypassed the lock and deleted the row after the commit.
    class VanishedSelectSession(FakeSession):
        async def execute(self, statement, *args, **kwargs):
            self.statements.append(statement)
            return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: []))

    db = VanishedSelectSession()
    rows = asyncio.run(cr._persist_check(7, *verdict(), db))

    assert db.committed
    assert rows == []
