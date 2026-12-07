"""
Automated 5-step strike ladder engine implementing Section 4 of VenFlo's
Terms & Conditions:

  Strike 1 -> Warning (in-app notice + SystemLog; account remains active)
  Strike 2 -> Flagged (User_Status='flagged'; full access retained pending admin review)
  Strike 3 -> 24-hour timed block (auto-unblocks on expiry)
  Strike 4 -> 7-day (168h) timed block (auto-unblocks on expiry)
  Strike 5+ -> Permanent block (pending admin appeal review)

Strikes decay automatically after STRIKE_DECAY_DAYS (30 days) of clean activity,
or immediately when an administrator approves/reinstates the account.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import anyio
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import build_blocked_payload, get_firebase_auth_module
from app.legal.documents import APPEAL_EMAIL, STRIKE_DECAY_DAYS
from app.models import Notification, User, UserStrike
from app.realtime import rules_watchers
from app.system_log import write_log

logger = logging.getLogger(__name__)


def _action_for_strike_count(strike_count: int) -> tuple[str, int | None]:
    """Return (action_code, duration_hours_or_none) for a 1-based strike count."""
    if strike_count <= 1:
        return ("warning", None)
    if strike_count == 2:
        return ("flagged", None)
    if strike_count == 3:
        return ("block_24h", 24)
    if strike_count == 4:
        return ("block_7d", 168)
    return ("block_permanent", None)


async def count_active_strikes(db: AsyncSession, user_id: int) -> int:
    """Count non-cleared, non-expired strikes for a user."""
    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        select(func.count(UserStrike.Strike_ID)).where(
            UserStrike.User_ID == user_id,
            UserStrike.Strike_ClearedAt.is_(None),
            UserStrike.Strike_ExpiresAt > now_utc,
        )
    )
    return int(res.scalar() or 0)


async def list_user_strikes(db: AsyncSession, user_id: int, limit: int = 25) -> list[dict]:
    """Return recent strikes (active and expired/cleared) for admin inspection."""
    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        select(UserStrike)
        .where(UserStrike.User_ID == user_id)
        .order_by(UserStrike.Strike_CreatedAt.desc())
        .limit(limit)
    )
    rows = res.scalars().all()
    items = []
    for row in rows:
        exp = row.Strike_ExpiresAt
        if exp and exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        is_active = row.Strike_ClearedAt is None and (exp is not None and exp > now_utc)
        items.append(
            {
                "Strike_ID": row.Strike_ID,
                "User_ID": row.User_ID,
                "Strike_Trigger": row.Strike_Trigger,
                "Strike_Reason": row.Strike_Reason,
                "Strike_Action": row.Strike_Action,
                "Strike_Detail": row.Strike_Detail,
                "Strike_CreatedAt": row.Strike_CreatedAt.isoformat() if row.Strike_CreatedAt else None,
                "Strike_ExpiresAt": row.Strike_ExpiresAt.isoformat() if row.Strike_ExpiresAt else None,
                "Strike_ClearedAt": row.Strike_ClearedAt.isoformat() if row.Strike_ClearedAt else None,
                "Strike_ClearedBy": row.Strike_ClearedBy,
                "isActive": is_active,
            }
        )
    return items


async def clear_active_strikes(
    db: AsyncSession,
    user_id: int,
    cleared_by: int | None = None,
) -> int:
    """Mark all currently active strikes as cleared (e.g. when an admin approves/unblocks)."""
    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        update(UserStrike)
        .where(
            UserStrike.User_ID == user_id,
            UserStrike.Strike_ClearedAt.is_(None),
        )
        .values(Strike_ClearedAt=now_utc, Strike_ClearedBy=cleared_by)
    )
    return int(res.rowcount or 0)


async def record_strike(
    db: AsyncSession,
    user: User,
    *,
    trigger: str,
    reason: str,
    detail: str | None = None,
    ip: str | None = None,
    immediate_action: str | None = None,
) -> dict:
    """Record a policy strike and apply the corresponding ladder action.

    Admin accounts are never auto-blocked; anomalies on admin accounts are
    logged to Security for manual review.
    """
    now_utc = datetime.now(timezone.utc)
    expires_at = now_utc + timedelta(days=STRIKE_DECAY_DAYS)

    existing_active = await count_active_strikes(db, user.User_ID)
    new_count = existing_active + 1

    if user.User_Type == "admin":
        action, duration_hours = ("warning", None)
    elif immediate_action in ("block_24h", "block_7d", "block_permanent"):
        action = immediate_action
        duration_hours = 24 if immediate_action == "block_24h" else (168 if immediate_action == "block_7d" else None)
    else:
        action, duration_hours = _action_for_strike_count(new_count)

    strike = UserStrike(
        User_ID=user.User_ID,
        Strike_Trigger=trigger[:64],
        Strike_Reason=reason[:500],
        Strike_Action=action,
        Strike_Detail=(detail or "")[:1000] or None,
        Strike_CreatedAt=now_utc,
        Strike_ExpiresAt=expires_at,
    )
    db.add(strike)

    just_blocked = False
    if action == "warning":
        db.add(
            Notification(
                User_ID=user.User_ID,
                Notif_Type="system",
                Notif_Title="Account Policy Warning (Strike 1 of 5)",
                Notif_Message=(
                    f"{reason} Your account remains active, but repeated policy violations "
                    "will flag or temporarily suspend your account under VenFlo's Terms & Conditions."
                ),
                Notif_ActionLink="/planner/settings/account",
            )
        )
        write_log(
            db,
            severity="warning",
            module="Security",
            event=f"Automated strike #{new_count} (warning) — '{user.User_Email}'",
            subject=user.User_ID,
            detail=f"Trigger: {trigger} · {reason}" + (f" · {detail}" if detail else ""),
            ip=ip,
        )
    elif action == "flagged":
        if user.User_Status == "active":
            user.User_Status = "flagged"
        db.add(
            Notification(
                User_ID=user.User_ID,
                Notif_Type="system",
                Notif_Title="Account Flagged for Review (Strike 2 of 5)",
                Notif_Message=(
                    f"{reason} Your account has been flagged for administrator review. "
                    "You retain full access while under review, but another violation will trigger a 24-hour suspension."
                ),
                Notif_ActionLink="/planner/settings/account",
            )
        )
        write_log(
            db,
            severity="warning",
            module="Manage Accounts",
            event=f"Account auto-flagged (strike #{new_count}) — '{user.User_Email}'",
            subject=user.User_ID,
            detail=f"Trigger: {trigger} · {reason}" + (f" · {detail}" if detail else ""),
            ip=ip,
        )
    else:
        # block_24h, block_7d, or block_permanent
        just_blocked = True
        user.User_Status = "blocked"
        user.User_BlockReason = reason[:500]
        user.User_BlockNotes = (
            f"Automated enforcement (Strike #{new_count}, trigger: {trigger}). "
            f"Appeal via {APPEAL_EMAIL}."
        )
        user.User_BlockedAt = now_utc
        user.User_BlockedBy = None
        user.User_BlockedUntil = (
            now_utc + timedelta(hours=duration_hours) if duration_hours is not None else None
        )
        duration_label = f"{duration_hours}h" if duration_hours is not None else "Permanent"
        write_log(
            db,
            severity="critical" if duration_hours is None else "warning",
            module="Manage Accounts",
            event=f"Account auto-blocked ({duration_label}, strike #{new_count}) — '{user.User_Email}'",
            subject=user.User_ID,
            detail=f"Trigger: {trigger} · Reason: {reason}" + (f" · {detail}" if detail else ""),
            ip=ip,
        )

    await db.commit()

    if just_blocked:
        fb_auth = get_firebase_auth_module()
        if fb_auth is not None:
            try:
                await anyio.to_thread.run_sync(fb_auth.revoke_refresh_tokens, user.User_FirebaseUID)
            except Exception:
                logger.debug("Best-effort Firebase token revoke skipped for UID %s", user.User_FirebaseUID)
        try:
            await rules_watchers.notify_account_blocked(user.User_ID, build_blocked_payload(user))
        except Exception:
            logger.debug("Best-effort WS block notification skipped for user %s", user.User_ID)

    return {
        "strike_count": new_count,
        "action": action,
        "duration_hours": duration_hours,
        "blocked": just_blocked,
    }
