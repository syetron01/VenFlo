"""
Tests for VenFlo's canonical Terms & Conditions, consent tracking,
automated 5-step strike ladder, subscription 3-day grace period + auto-archiving,
and authentication throttling.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException

from app.auth.throttle import AuthThrottle
from app.billing.expiry import reconcile_subscription_expiry
from app.legal.documents import (
    APPEAL_EMAIL,
    CURRENT_TERMS_VERSION,
    GRACE_PERIOD_DAYS,
    STRIKE_DECAY_DAYS,
    STRIKE_LADDER,
    get_legal_document,
    get_legal_documents_bundle,
)
from app.moderation.service import _action_for_strike_count, record_strike


def test_canonical_legal_documents_bundle():
    bundle = get_legal_documents_bundle()
    assert bundle["terms_version"] == CURRENT_TERMS_VERSION
    assert bundle["appeal_email"] == APPEAL_EMAIL
    assert bundle["terms"]["gracePeriodDays"] == GRACE_PERIOD_DAYS == 3
    assert bundle["terms"]["strikeDecayDays"] == STRIKE_DECAY_DAYS == 30
    assert len(bundle["terms"]["sections"]) == 8
    assert len(bundle["privacy"]["sections"]) == 6
    assert get_legal_document("terms")["version"] == CURRENT_TERMS_VERSION
    assert get_legal_document("unknown") is None


def test_strike_ladder_progression_matches_terms():
    assert len(STRIKE_LADDER) == 5
    assert _action_for_strike_count(1) == ("warning", None)
    assert _action_for_strike_count(2) == ("flagged", None)
    assert _action_for_strike_count(3) == ("block_24h", 24)
    assert _action_for_strike_count(4) == ("block_7d", 168)
    assert _action_for_strike_count(5) == ("block_permanent", None)
    assert _action_for_strike_count(8) == ("block_permanent", None)


def test_record_strike_escalates_and_keeps_flagged_active_access(monkeypatch):
    async def _run():
        user = SimpleNamespace(
            User_ID=42,
            User_Email="planner@example.com",
            User_FirebaseUID="uid-42",
            User_Type="planner",
            User_Status="active",
            User_BlockReason=None,
            User_BlockNotes=None,
            User_BlockedAt=None,
            User_BlockedUntil=None,
            User_BlockedBy=None,
        )
        db = MagicMock()
        db.add = MagicMock()
        db.commit = AsyncMock()

        # Strike 1 -> warning (stays active)
        monkeypatch.setattr("app.moderation.service.count_active_strikes", AsyncMock(return_value=0))
        res1 = await record_strike(db, user, trigger="tier_bypass", reason="Repeated bypass")
        assert res1["action"] == "warning"
        assert res1["blocked"] is False
        assert user.User_Status == "active"

        # Strike 2 -> flagged (full access retained)
        monkeypatch.setattr("app.moderation.service.count_active_strikes", AsyncMock(return_value=1))
        res2 = await record_strike(db, user, trigger="tier_bypass", reason="Repeated bypass")
        assert res2["action"] == "flagged"
        assert res2["blocked"] is False
        assert user.User_Status == "flagged"

        # Strike 3 -> 24h timed block
        monkeypatch.setattr("app.moderation.service.count_active_strikes", AsyncMock(return_value=2))
        monkeypatch.setattr("app.moderation.service.get_firebase_auth_module", lambda: None)
        notify_mock = AsyncMock()
        monkeypatch.setattr("app.moderation.service.rules_watchers.notify_account_blocked", notify_mock)
        res3 = await record_strike(db, user, trigger="tier_bypass", reason="Repeated bypass")
        assert res3["action"] == "block_24h"
        assert res3["duration_hours"] == 24
        assert res3["blocked"] is True
        assert user.User_Status == "blocked"
        assert user.User_BlockedUntil is not None
        notify_mock.assert_awaited_once()

    asyncio.run(_run())


def test_subscription_grace_period_and_auto_archive_on_downgrade():
    async def _run():
        now = datetime.now(timezone.utc)

        # Case A: 1 day past period end (inside 3-day grace period) -> retains premium
        user_grace = SimpleNamespace(
            User_ID=10,
            User_Email="grace@example.com",
            User_Tier="premium",
            User_Type="planner",
        )
        sub_grace = SimpleNamespace(
            Sub_ID=100,
            Sub_Status="active",
            Sub_CurrentPeriodEnd=now - timedelta(days=1),
        )

        sub_res = MagicMock()
        sub_res.scalar_one_or_none.return_value = sub_grace
        notif_res = MagicMock()
        notif_res.scalar_one_or_none.return_value = None

        db_grace = MagicMock()
        db_grace.execute = AsyncMock(side_effect=[sub_res, notif_res])
        db_grace.add = MagicMock()
        db_grace.commit = AsyncMock()

        out_grace = await reconcile_subscription_expiry(user_grace, db_grace)
        assert out_grace["state"] == "grace_period"
        assert user_grace.User_Tier == "premium"

        # Case B: 4 days past period end (past 3-day grace period) -> downgrade + auto-archive excess (>2)
        user_exp = SimpleNamespace(
            User_ID=11,
            User_Email="expired@example.com",
            User_Tier="premium",
            User_Type="planner",
        )
        sub_exp = SimpleNamespace(
            Sub_ID=101,
            Sub_Status="active",
            Sub_CurrentPeriodEnd=now - timedelta(days=4),
        )
        projects = [
            SimpleNamespace(Proj_ID=1, Proj_Status="active"),
            SimpleNamespace(Proj_ID=2, Proj_Status="active"),
            SimpleNamespace(Proj_ID=3, Proj_Status="active"),
            SimpleNamespace(Proj_ID=4, Proj_Status="draft"),
        ]
        sub_res2 = MagicMock()
        sub_res2.scalar_one_or_none.return_value = sub_exp
        proj_res = MagicMock()
        proj_res.scalars.return_value.all.return_value = projects

        db_exp = MagicMock()
        db_exp.execute = AsyncMock(side_effect=[sub_res2, proj_res])
        db_exp.add = MagicMock()
        db_exp.commit = AsyncMock()

        out_exp = await reconcile_subscription_expiry(user_exp, db_exp)
        assert out_exp["state"] == "downgraded"
        assert user_exp.User_Tier == "free"
        assert sub_exp.Sub_Status == "expired"
        assert out_exp["archived_count"] == 2
        assert projects[0].Proj_Status == "active"
        assert projects[1].Proj_Status == "active"
        assert projects[2].Proj_Status == "archived"
        assert projects[3].Proj_Status == "archived"

    asyncio.run(_run())


def test_auth_throttle_blocks_after_max_attempts():
    throttle = AuthThrottle(max_attempts=3, window_seconds=60)
    throttle.check("login", "user@example.com")
    throttle.record_failure("login", "user@example.com")
    throttle.record_failure("login", "user@example.com")
    throttle.record_failure("login", "user@example.com")
    with pytest.raises(HTTPException) as exc:
        throttle.check("login", "user@example.com")
    assert exc.value.status_code == 429
    throttle.record_success("login", "user@example.com")
    throttle.check("login", "user@example.com")
