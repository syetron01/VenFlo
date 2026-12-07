"""
Automated subscription expiry, 3-day grace period, and post-expiry auto-archiving.

Implements Section 2 of VenFlo's Terms & Conditions:
  - When an active Subscription passes Sub_CurrentPeriodEnd without renewal:
    * Within GRACE_PERIOD_DAYS (3 days): sends a one-time renewal reminder
      notification and retains Premium access.
    * After GRACE_PERIOD_DAYS: marks Subscription 'expired', downgrades
      User.User_Tier to 'free', keeps the 2 most recently updated active
      projects active, and sets Proj_Status='archived' on any excess active
      projects (never deleting them — they remain viewable and usable).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.legal.documents import GRACE_PERIOD_DAYS
from app.models import Notification, Project, Subscription, User
from app.system_log import write_log

logger = logging.getLogger(__name__)
FREE_ACTIVE_PROJECT_LIMIT = 2


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


async def reconcile_subscription_expiry(user: User, db: AsyncSession) -> dict | None:
    """Check if a Premium user's billing subscription is in grace period or expired.

    Returns:
      - None if the user is not Premium, has no billing Subscription row (e.g.
        admin-granted Premium), or the active period has not ended yet.
      - {"state": "grace_period", "period_end": ..., "grace_until": ...}
      - {"state": "downgraded", "archived_count": int}
    """
    if user.User_Tier != "premium" or user.User_Type == "admin":
        return None

    res = await db.execute(
        select(Subscription)
        .where(
            Subscription.User_ID == user.User_ID,
            Subscription.Sub_Status == "active",
        )
        .order_by(desc(Subscription.Sub_ID))
        .limit(1)
    )
    sub = res.scalar_one_or_none()
    if sub is None or sub.Sub_CurrentPeriodEnd is None:
        return None

    now_utc = datetime.now(timezone.utc)
    period_end = _as_utc(sub.Sub_CurrentPeriodEnd)
    if period_end is None or now_utc <= period_end:
        return None

    grace_until = period_end + timedelta(days=GRACE_PERIOD_DAYS)

    # 1. Within 3-day grace period: keep Premium active and send one reminder.
    if now_utc < grace_until:
        reminder_title = "Premium Subscription Grace Period"
        existing_notif = await db.execute(
            select(Notification.Notif_ID)
            .where(
                Notification.User_ID == user.User_ID,
                Notification.Notif_Title == reminder_title,
                Notification.Notif_CreatedAt >= period_end,
            )
            .limit(1)
        )
        if existing_notif.scalar_one_or_none() is None:
            days_left = max(1, int((grace_until - now_utc).total_seconds() // 86400) + 1)
            db.add(
                Notification(
                    User_ID=user.User_ID,
                    Notif_Type="system",
                    Notif_Title=reminder_title,
                    Notif_Message=(
                        f"Your Premium billing period ended. Renew within {days_left} day(s) "
                        f"(by {grace_until.strftime('%b %d, %Y')}) to keep unlimited active projects "
                        "and Premium tools without interruption."
                    ),
                    Notif_ActionLink="/planner/settings/billing",
                )
            )
            write_log(
                db,
                severity="warning",
                module="Billing",
                event=f"Subscription entered {GRACE_PERIOD_DAYS}-day grace period — '{user.User_Email}'",
                subject=user.User_ID,
                detail=f"Sub_ID={sub.Sub_ID} · Grace until {grace_until.isoformat()}",
            )
            await db.commit()
        return {
            "state": "grace_period",
            "period_end": period_end.isoformat(),
            "grace_until": grace_until.isoformat(),
        }

    # 2. Grace period elapsed: downgrade to Free and auto-archive excess projects.
    sub.Sub_Status = "expired"
    user.User_Tier = "free"

    proj_res = await db.execute(
        select(Project)
        .where(
            Project.Owner_ID == user.User_ID,
            Project.Proj_DeletedAt.is_(None),
            Project.Proj_Status != "archived",
        )
        .order_by(desc(Project.Proj_UpdatedAt), desc(Project.Proj_ID))
    )
    active_projects = list(proj_res.scalars().all())
    excess_projects = active_projects[FREE_ACTIVE_PROJECT_LIMIT:]
    archived_ids: list[int] = []
    for proj in excess_projects:
        proj.Proj_Status = "archived"
        archived_ids.append(proj.Proj_ID)

    archive_note = (
        f" {len(archived_ids)} excess project(s) were automatically archived and remain viewable and usable."
        if archived_ids
        else ""
    )
    db.add(
        Notification(
            User_ID=user.User_ID,
            Notif_Type="system",
            Notif_Title="Subscription Downgraded to Free Tier",
            Notif_Message=(
                "Your Premium grace period ended and your account has been transitioned to the Free tier."
                f"{archive_note} Renew anytime to restore unlimited active projects and Pro tools."
            ),
            Notif_ActionLink="/planner/settings/billing",
        )
    )
    write_log(
        db,
        severity="info",
        module="Billing",
        event=f"Subscription expired & auto-downgraded — '{user.User_Email}'",
        subject=user.User_ID,
        detail=(
            f"Sub_ID={sub.Sub_ID} · Tier premium -> free · "
            f"Auto-archived {len(archived_ids)} excess project(s)"
        ),
    )
    await db.commit()
    return {
        "state": "downgraded",
        "archived_count": len(archived_ids),
        "archived_project_ids": archived_ids,
    }
