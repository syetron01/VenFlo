"""Tests for structured account blocking and automatic timed-block expiry."""

import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.middleware import build_blocked_payload, check_or_expire_block  # noqa: E402


class FakeDB:
    def __init__(self):
        self.added = []
        self.committed = False

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        self.committed = True


def _make_user(**overrides):
    base = dict(
        User_ID=42,
        User_Email="planner@venflo.com",
        User_Status="blocked",
        User_BlockReason="Terms of Service violation",
        User_BlockNotes="Contact support@venflo.com to appeal.",
        User_BlockedAt=datetime.now(timezone.utc) - timedelta(hours=2),
        User_BlockedUntil=None,
        User_BlockedBy=1,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def test_permanent_block_returns_structured_payload():
    user = _make_user(User_BlockedUntil=None)
    payload = asyncio.run(check_or_expire_block(user, FakeDB()))
    assert payload is not None
    assert payload["code"] == "ACCOUNT_BLOCKED"
    assert payload["isPermanent"] is True
    assert payload["reason"] == "Terms of Service violation"
    assert payload["notes"] == "Contact support@venflo.com to appeal."
    assert payload["blockedUntil"] is None


def test_future_timed_block_stays_blocked():
    until = datetime.now(timezone.utc) + timedelta(days=7)
    user = _make_user(User_BlockedUntil=until)
    db = FakeDB()
    payload = asyncio.run(check_or_expire_block(user, db))
    assert payload is not None
    assert payload["isPermanent"] is False
    assert payload["blockedUntil"] == until.isoformat()
    assert user.User_Status == "blocked"
    assert db.committed is False


def test_expired_timed_block_auto_restores_account():
    until = datetime.now(timezone.utc) - timedelta(minutes=5)
    user = _make_user(User_BlockedUntil=until)
    db = FakeDB()
    payload = asyncio.run(check_or_expire_block(user, db))
    assert payload is None
    assert user.User_Status == "active"
    assert user.User_BlockReason is None
    assert user.User_BlockedUntil is None
    assert db.committed is True
    assert len(db.added) == 1
    assert "expired" in db.added[0].SysLog_Event.lower()
