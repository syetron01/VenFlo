"""Billing & Premium checkout routes."""

from datetime import datetime, timedelta, timezone
from secrets import token_hex
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.system_log import write_log
from app.auth.middleware import get_current_user
from app.billing.credentials import CredentialValidationError, validate_and_mask_credentials
from app.billing.plans import PAYMENT_METHODS, PLANS, VALID_PAYMENT_METHOD_IDS
from app.billing.provider import get_payment_provider
from app.config import settings
from app.models import PaymentTransaction, Subscription, User
from database import get_db

router = APIRouter(prefix="/billing", tags=["Billing"])


class CheckoutRequest(BaseModel):
    plan_id: str = Field(..., description="Plan identifier, e.g. 'premium_monthly' or 'premium_annual'")
    payment_method: str = Field(..., description="One of: gcash, maya, card, bank_transfer")
    payment_credentials: dict | None = Field(
        default=None,
        description="Method-specific payment credentials (validated and masked before storage).",
    )
    billing_name: str | None = Field(default=None, max_length=150)
    billing_email: str | None = Field(default=None, max_length=150)
    company: str | None = Field(default=None, max_length=150)
    notes: str | None = Field(default=None, max_length=300)


class ConfirmCheckoutRequest(BaseModel):
    outcome: Literal["paid", "failed", "cancelled"] = "paid"


class CancelSubscriptionRequest(BaseModel):
    immediate: bool = False


def _generate_reference() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return f"VF-PAY-{stamp}-{token_hex(4).upper()}"


def _tx_to_dict(tx: PaymentTransaction) -> dict:
    return {
        "Pay_ID": tx.Pay_ID,
        "Pay_Reference": tx.Pay_Reference,
        "Pay_Plan": tx.Pay_Plan,
        "Pay_Method": tx.Pay_Method,
        "Pay_Provider": tx.Pay_Provider,
        "Pay_ProviderSessionId": tx.Pay_ProviderSessionId,
        "Pay_AmountCentavos": tx.Pay_AmountCentavos,
        "Pay_Amount": tx.Pay_AmountCentavos / 100,
        "Pay_Currency": tx.Pay_Currency,
        "Pay_Status": tx.Pay_Status,
        "Pay_Meta": tx.Pay_Meta or {},
        "Pay_PaidAt": tx.Pay_PaidAt.isoformat() if tx.Pay_PaidAt else None,
        "Pay_CreatedAt": tx.Pay_CreatedAt.isoformat() if tx.Pay_CreatedAt else None,
    }


def _sub_to_dict(sub: Subscription) -> dict:
    return {
        "Sub_ID": sub.Sub_ID,
        "Sub_Plan": sub.Sub_Plan,
        "Sub_Status": sub.Sub_Status,
        "Sub_Provider": sub.Sub_Provider,
        "Sub_AmountCentavos": sub.Sub_AmountCentavos,
        "Sub_Amount": sub.Sub_AmountCentavos / 100,
        "Sub_Currency": sub.Sub_Currency,
        "Sub_CurrentPeriodStart": sub.Sub_CurrentPeriodStart.isoformat() if sub.Sub_CurrentPeriodStart else None,
        "Sub_CurrentPeriodEnd": sub.Sub_CurrentPeriodEnd.isoformat() if sub.Sub_CurrentPeriodEnd else None,
        "Sub_CancelAtPeriodEnd": bool(sub.Sub_CancelAtPeriodEnd),
        "Sub_CreatedAt": sub.Sub_CreatedAt.isoformat() if sub.Sub_CreatedAt else None,
    }


@router.get("/plans")
async def list_plans():
    """Return the Premium plan catalog and supported payment methods."""
    provider = get_payment_provider()
    return {
        "plans": [plan.to_dict() for plan in PLANS.values()],
        "payment_methods": list(PAYMENT_METHODS),
        "currency": "PHP",
        "provider": provider.name,
        "sandbox": provider.name == "mock",
    }


@router.get("/status")
async def billing_status(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return the current user's tier, active subscription, and recent transactions."""
    from app.billing.expiry import reconcile_subscription_expiry
    from app.billing.quotas import get_monthly_usage_summary

    expiry_state = await reconcile_subscription_expiry(current_user, db)
    usage = await get_monthly_usage_summary(db, current_user)

    sub_result = await db.execute(
        select(Subscription)
        .where(Subscription.User_ID == current_user.User_ID)
        .order_by(desc(Subscription.Sub_ID))
        .limit(1)
    )
    latest_sub = sub_result.scalar_one_or_none()

    tx_result = await db.execute(
        select(PaymentTransaction)
        .where(PaymentTransaction.User_ID == current_user.User_ID)
        .order_by(desc(PaymentTransaction.Pay_ID))
        .limit(15)
    )
    transactions = list(tx_result.scalars().all())

    provider = get_payment_provider()
    return {
        "tier": current_user.User_Tier,
        "provider": provider.name,
        "sandbox": provider.name == "mock",
        "subscription": _sub_to_dict(latest_sub) if latest_sub else None,
        "transactions": [_tx_to_dict(tx) for tx in transactions],
        "grace_period": expiry_state if expiry_state and expiry_state.get("state") == "grace_period" else None,
        "usage": usage,
    }


@router.post("/checkout", status_code=status.HTTP_201_CREATED)
async def create_checkout(
    body: CheckoutRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a pending payment transaction and checkout session for Premium."""
    plan = PLANS.get(body.plan_id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown plan '{body.plan_id}'.",
        )

    if body.payment_method not in VALID_PAYMENT_METHOD_IDS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported payment method '{body.payment_method}'.",
        )

    try:
        credential_summary = validate_and_mask_credentials(
            body.payment_method, body.payment_credentials
        )
    except CredentialValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )

    billing_name = (
        (body.billing_name or "").strip()
        or f"{current_user.User_FirstName} {current_user.User_LastName}".strip()
    )
    billing_email = (body.billing_email or "").strip() or current_user.User_Email

    reference = _generate_reference()
    provider = get_payment_provider()
    session_result = await provider.create_checkout_session(
        reference=reference,
        plan=plan,
        method=body.payment_method,
        user_email=billing_email,
        billing_name=billing_name,
    )

    tx = PaymentTransaction(
        User_ID=current_user.User_ID,
        Pay_Reference=reference,
        Pay_Plan=plan.id,
        Pay_Method=body.payment_method,
        Pay_Provider=session_result.provider,
        Pay_ProviderSessionId=session_result.session_id,
        Pay_AmountCentavos=plan.amount_centavos,
        Pay_Currency=plan.currency,
        Pay_Status="pending",
        Pay_Meta={
            "billing_name": billing_name,
            "billing_email": billing_email,
            "company": (body.company or "").strip() or current_user.User_Company,
            "notes": (body.notes or "").strip() or None,
            "plan_name": plan.name,
            "credential_summary": credential_summary,
        },
    )
    db.add(tx)
    await db.flush()
    write_log(
        db,
        severity="info",
        module="Billing",
        event=f"Checkout initiated ({plan.name})",
        source=current_user.User_ID,
        subject=current_user.User_ID,
        detail=f"Ref {reference} via {body.payment_method} ({plan.amount_centavos / 100:.2f} {plan.currency})",
    )
    await db.commit()
    await db.refresh(tx)

    return {
        "transaction": _tx_to_dict(tx),
        "plan": plan.to_dict(),
        "checkout_mode": session_result.checkout_mode,
        "checkout_url": session_result.checkout_url,
    }


@router.post("/checkout/{reference}/confirm")
async def confirm_checkout(
    reference: str,
    body: ConfirmCheckoutRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Confirm or simulate completion of a pending checkout session.

    In production with the mock provider, self-service confirmation is blocked
    so free accounts cannot bypass real gateway verification.
    """
    provider = get_payment_provider()
    if settings.ENV == "production" and provider.name == "mock":
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Live payment gateway integration is not configured yet.",
        )

    result = await db.execute(
        select(PaymentTransaction).where(
            PaymentTransaction.Pay_Reference == reference,
            PaymentTransaction.User_ID == current_user.User_ID,
        )
    )
    tx = result.scalar_one_or_none()
    if tx is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment transaction not found.",
        )

    if tx.Pay_Status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Transaction is already '{tx.Pay_Status}'.",
        )

    if body.outcome in ("failed", "cancelled"):
        tx.Pay_Status = body.outcome
        write_log(
            db,
            severity="warning" if body.outcome == "failed" else "info",
            module="Billing",
            event=f"Checkout {body.outcome}",
            source=current_user.User_ID,
            subject=current_user.User_ID,
            detail=f"Ref {tx.Pay_Reference} ({tx.Pay_Method})",
        )
        await db.commit()
        await db.refresh(tx)
        return {
            "detail": f"Payment {body.outcome}.",
            "tier": current_user.User_Tier,
            "transaction": _tx_to_dict(tx),
            "subscription": None,
        }

    plan = PLANS.get(tx.Pay_Plan)
    duration_days = plan.duration_days if plan else 30
    now = datetime.now(timezone.utc)
    period_end = now + timedelta(days=duration_days)

    # Mark any previous active subscriptions as superseded/cancelled
    prev_subs = await db.execute(
        select(Subscription).where(
            Subscription.User_ID == current_user.User_ID,
            Subscription.Sub_Status == "active",
        )
    )
    for old_sub in prev_subs.scalars().all():
        old_sub.Sub_Status = "superseded"

    sub = Subscription(
        User_ID=current_user.User_ID,
        Sub_Plan=tx.Pay_Plan,
        Sub_Status="active",
        Sub_Provider=tx.Pay_Provider,
        Sub_ProviderRef=tx.Pay_ProviderSessionId,
        Sub_AmountCentavos=tx.Pay_AmountCentavos,
        Sub_Currency=tx.Pay_Currency,
        Sub_CurrentPeriodStart=now,
        Sub_CurrentPeriodEnd=period_end,
        Sub_CancelAtPeriodEnd=False,
    )
    db.add(sub)
    await db.flush()

    tx.Pay_Status = "paid"
    tx.Pay_PaidAt = now
    tx.Sub_ID = sub.Sub_ID

    current_user.User_Tier = "premium"
    write_log(
        db,
        severity="info",
        module="Billing",
        event="Premium subscription activated",
        source=current_user.User_ID,
        subject=current_user.User_ID,
        detail=f"Ref {tx.Pay_Reference} — {tx.Pay_Plan} via {tx.Pay_Method} ({tx.Pay_Provider})",
    )
    await db.commit()
    await db.refresh(tx)
    await db.refresh(sub)

    return {
        "detail": "Payment confirmed. Premium is now active.",
        "tier": current_user.User_Tier,
        "transaction": _tx_to_dict(tx),
        "subscription": _sub_to_dict(sub),
    }


@router.post("/subscription/cancel")
async def cancel_subscription(
    body: CancelSubscriptionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Schedule cancellation at period end (or cancel immediately in dev)."""
    result = await db.execute(
        select(Subscription)
        .where(
            Subscription.User_ID == current_user.User_ID,
            Subscription.Sub_Status == "active",
        )
        .order_by(desc(Subscription.Sub_ID))
        .limit(1)
    )
    sub = result.scalar_one_or_none()
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active subscription found.",
        )

    if body.immediate and settings.ENV != "production":
        sub.Sub_Status = "cancelled"
        sub.Sub_CancelAtPeriodEnd = True
        current_user.User_Tier = "free"
        detail_msg = "Subscription cancelled immediately (sandbox mode)."
    else:
        sub.Sub_CancelAtPeriodEnd = True
        detail_msg = "Subscription will remain active until the end of the current billing period."

    write_log(
        db,
        severity="info",
        module="Billing",
        event="Subscription cancellation requested",
        source=current_user.User_ID,
        subject=current_user.User_ID,
        detail=f"Sub #{sub.Sub_ID} (immediate={body.immediate})",
    )
    await db.commit()
    await db.refresh(sub)

    return {
        "detail": detail_msg,
        "tier": current_user.User_Tier,
        "subscription": _sub_to_dict(sub),
    }


@router.post("/webhook")
async def payment_webhook():
    """Placeholder endpoint for future payment gateway webhooks (PayMongo / Stripe)."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Webhook handler will be enabled when a live payment gateway is configured.",
    )
