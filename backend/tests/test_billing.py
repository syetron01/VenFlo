"""Billing & Premium checkout tests (no live database required).

Run with:  .venv/Scripts/python.exe -m pytest tests/test_billing.py -v
"""

import asyncio
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.billing import router as billing_router  # noqa: E402
from app.config import settings  # noqa: E402
from app.models import PaymentTransaction, Subscription  # noqa: E402


class FakeResult:
    def __init__(self, rows):
        self._rows = list(rows) if isinstance(rows, list) else ([rows] if rows is not None else [])

    def scalar_one_or_none(self):
        return self._rows[0] if self._rows else None

    def scalars(self):
        return self

    def all(self):
        return list(self._rows)


class FakeDB:
    def __init__(self, responses=None):
        self._responses = list(responses or [])
        self.added = []
        self.committed = False
        self.flushed = False

    async def execute(self, _query):
        row = self._responses.pop(0) if self._responses else None
        return FakeResult(row)

    def add(self, obj):
        if isinstance(obj, PaymentTransaction) and getattr(obj, "Pay_ID", None) is None:
            obj.Pay_ID = 101
            obj.Pay_CreatedAt = datetime.now(timezone.utc)
        if isinstance(obj, Subscription) and getattr(obj, "Sub_ID", None) is None:
            obj.Sub_ID = 201
            obj.Sub_CreatedAt = datetime.now(timezone.utc)
        self.added.append(obj)

    async def flush(self):
        self.flushed = True

    async def commit(self):
        self.committed = True

    async def refresh(self, _obj):
        return None


def make_user(**overrides):
    defaults = {
        "User_ID": 1,
        "User_FirstName": "Alex",
        "User_LastName": "Reyes",
        "User_Email": "alex@venflo.test",
        "User_Type": "planner",
        "User_Tier": "free",
        "User_Company": "VenFlo Events",
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


def test_list_plans_returns_catalog():
    res = asyncio.run(billing_router.list_plans())
    plan_ids = [p["id"] for p in res["plans"]]
    method_ids = [m["id"] for m in res["payment_methods"]]
    assert plan_ids == ["premium_monthly", "premium_annual"]
    assert set(method_ids) == {"gcash", "maya", "card", "bank_transfer"}
    assert res["currency"] == "PHP"
    assert res["sandbox"] is True


def test_create_checkout_validates_plan_and_method():
    user = make_user()
    db = FakeDB()

    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            billing_router.create_checkout(
                billing_router.CheckoutRequest(plan_id="nonexistent", payment_method="gcash"),
                current_user=user,
                db=db,
            )
        )
    assert exc.value.status_code == 400

    with pytest.raises(HTTPException) as exc2:
        asyncio.run(
            billing_router.create_checkout(
                billing_router.CheckoutRequest(plan_id="premium_monthly", payment_method="bitcoin"),
                current_user=user,
                db=db,
            )
        )
    assert exc2.value.status_code == 400


def test_create_checkout_creates_pending_transaction():
    user = make_user()
    db = FakeDB()
    res = asyncio.run(
        billing_router.create_checkout(
            billing_router.CheckoutRequest(
                plan_id="premium_monthly",
                payment_method="gcash",
                billing_name="Alex Reyes",
            ),
            current_user=user,
            db=db,
        )
    )
    assert db.committed is True
    assert res["checkout_mode"] == "mock"
    tx = res["transaction"]
    assert tx["Pay_Reference"].startswith("VF-PAY-")
    assert tx["Pay_Status"] == "pending"
    assert tx["Pay_AmountCentavos"] == 49900
    assert tx["Pay_Method"] == "gcash"


def test_confirm_checkout_paid_upgrades_user_and_creates_subscription():
    user = make_user(User_Tier="free")
    tx = PaymentTransaction(
        Pay_ID=10,
        User_ID=1,
        Pay_Reference="VF-PAY-20261122-ABCD1234",
        Pay_Plan="premium_annual",
        Pay_Method="card",
        Pay_Provider="mock",
        Pay_ProviderSessionId="mock_cs_1234",
        Pay_AmountCentavos=479000,
        Pay_Currency="PHP",
        Pay_Status="pending",
        Pay_Meta={},
        Pay_CreatedAt=datetime.now(timezone.utc),
    )
    db = FakeDB(responses=[tx, []])  # tx lookup, then previous active subs
    res = asyncio.run(
        billing_router.confirm_checkout(
            "VF-PAY-20261122-ABCD1234",
            billing_router.ConfirmCheckoutRequest(outcome="paid"),
            current_user=user,
            db=db,
        )
    )
    assert db.committed is True
    assert user.User_Tier == "premium"
    assert res["tier"] == "premium"
    assert res["transaction"]["Pay_Status"] == "paid"
    assert res["subscription"]["Sub_Status"] == "active"
    assert res["subscription"]["Sub_Plan"] == "premium_annual"


def test_confirm_checkout_failed_keeps_free_tier():
    user = make_user(User_Tier="free")
    tx = PaymentTransaction(
        Pay_ID=11,
        User_ID=1,
        Pay_Reference="VF-PAY-20261122-FAIL0001",
        Pay_Plan="premium_monthly",
        Pay_Method="maya",
        Pay_Provider="mock",
        Pay_ProviderSessionId="mock_cs_fail",
        Pay_AmountCentavos=49900,
        Pay_Currency="PHP",
        Pay_Status="pending",
        Pay_Meta={},
        Pay_CreatedAt=datetime.now(timezone.utc),
    )
    db = FakeDB(responses=[tx])
    res = asyncio.run(
        billing_router.confirm_checkout(
            "VF-PAY-20261122-FAIL0001",
            billing_router.ConfirmCheckoutRequest(outcome="failed"),
            current_user=user,
            db=db,
        )
    )
    assert user.User_Tier == "free"
    assert res["tier"] == "free"
    assert res["transaction"]["Pay_Status"] == "failed"
    assert res["subscription"] is None


def test_confirm_checkout_works_in_production_with_mock_provider_for_demo(monkeypatch):
    monkeypatch.setattr(settings, "ENV", "production")
    user = make_user()
    tx = PaymentTransaction(
        Pay_ID=4,
        User_ID=1,
        Pay_Reference="VF-PAY-20261122-PROD0001",
        Pay_Plan="premium_annual",
        Pay_Method="gcash",
        Pay_Provider="mock",
        Pay_ProviderSessionId="mock_cs_prod",
        Pay_AmountCentavos=479000,
        Pay_Currency="PHP",
        Pay_Status="pending",
        Pay_Meta={},
        Pay_CreatedAt=datetime.now(timezone.utc),
    )
    db = FakeDB(responses=[tx, []])
    res = asyncio.run(
        billing_router.confirm_checkout(
            "VF-PAY-20261122-PROD0001",
            billing_router.ConfirmCheckoutRequest(outcome="paid"),
            current_user=user,
            db=db,
        )
    )
    assert user.User_Tier == "premium"
    assert res["tier"] == "premium"
    assert res["transaction"]["Pay_Status"] == "paid"


def test_cancel_subscription_marks_cancel_at_period_end():
    user = make_user(User_Tier="premium")
    sub = Subscription(
        Sub_ID=5,
        User_ID=1,
        Sub_Plan="premium_monthly",
        Sub_Status="active",
        Sub_Provider="mock",
        Sub_AmountCentavos=49900,
        Sub_Currency="PHP",
        Sub_CancelAtPeriodEnd=False,
        Sub_CreatedAt=datetime.now(timezone.utc),
    )
    db = FakeDB(responses=[sub])
    res = asyncio.run(
        billing_router.cancel_subscription(
            billing_router.CancelSubscriptionRequest(immediate=False),
            current_user=user,
            db=db,
        )
    )
    assert db.committed is True
    assert res["subscription"]["Sub_CancelAtPeriodEnd"] is True
    assert user.User_Tier == "premium"


def test_create_checkout_validates_and_masks_payment_credentials():
    user = make_user()
    db = FakeDB()

    # Valid card credentials -> masked summary stored, no raw PAN/CVV
    res = asyncio.run(
        billing_router.create_checkout(
            billing_router.CheckoutRequest(
                plan_id="premium_monthly",
                payment_method="card",
                payment_credentials={
                    "cardholder_name": "Alex Reyes",
                    "card_number": "4242 4242 4242 4242",
                    "expiry": "12/28",
                    "cvv": "123",
                },
            ),
            current_user=user,
            db=db,
        )
    )
    summary = res["transaction"]["Pay_Meta"]["credential_summary"]
    assert summary["brand"] == "Visa"
    assert summary["last4"] == "4242"
    assert summary["display"] == "Visa •••• 4242"
    assert "card_number" not in summary
    assert "cvv" not in summary

    # Invalid card number -> 422
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            billing_router.create_checkout(
                billing_router.CheckoutRequest(
                    plan_id="premium_monthly",
                    payment_method="card",
                    payment_credentials={
                        "cardholder_name": "Alex Reyes",
                        "card_number": "1234",
                        "expiry": "12/28",
                        "cvv": "123",
                    },
                ),
                current_user=user,
                db=db,
            )
        )
    assert exc.value.status_code == 422


@pytest.mark.parametrize("mobile", ["9636467573", "+639636467573", "639636467573", "09636467573"])
def test_ewallet_accepts_ph_mobile_formats(mobile):
    from app.billing.credentials import validate_and_mask_credentials

    summary = validate_and_mask_credentials(
        "gcash",
        {"mobile_number": mobile, "account_name": "Tested Lastname"},
    )
    assert summary["type"] == "gcash"
    assert summary["masked_mobile"] == "0963••••573"


def test_billing_status_returns_subscription_and_transactions():
    user = make_user(User_Tier="premium")
    sub = Subscription(
        Sub_ID=5,
        User_ID=1,
        Sub_Plan="premium_monthly",
        Sub_Status="active",
        Sub_Provider="mock",
        Sub_AmountCentavos=49900,
        Sub_Currency="PHP",
        Sub_CancelAtPeriodEnd=False,
        Sub_CreatedAt=datetime.now(timezone.utc),
    )
    tx = PaymentTransaction(
        Pay_ID=10,
        User_ID=1,
        Sub_ID=5,
        Pay_Reference="VF-PAY-20261122-STAT0001",
        Pay_Plan="premium_monthly",
        Pay_Method="gcash",
        Pay_Provider="mock",
        Pay_AmountCentavos=49900,
        Pay_Currency="PHP",
        Pay_Status="paid",
        Pay_Meta={},
        Pay_CreatedAt=datetime.now(timezone.utc),
    )
    db = FakeDB(responses=[sub, [tx]])
    res = asyncio.run(billing_router.billing_status(current_user=user, db=db))
    assert res["tier"] == "premium"
    assert res["subscription"]["Sub_ID"] == 5
    assert len(res["transactions"]) == 1
    assert res["transactions"][0]["Pay_Reference"] == "VF-PAY-20261122-STAT0001"
