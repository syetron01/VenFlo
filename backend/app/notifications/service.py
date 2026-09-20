"""Regulatory update fan-out.

When an administrator commits Fire Code Rule changes, every active user gets a
notification telling them the thresholds moved and offering the Acknowledge /
Apply actions. The copy is built here as a pure function so it can be tested
without a database; the fan-out itself only needs a session.
"""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notification, User

# The Notification kind that carries Acknowledge / Apply behaviour. Stored in
# Notif_Type, which the frontend keeps alongside its severity bucket.
REGULATORY_TYPE = "regulatory"


def in_app_enabled(user_prefs) -> bool:
    """Whether the in-app notification centre is on for this user.

    The stored key is still `push` from before the channel was renamed; it now
    means the in-app bell. Only an explicit False turns it off — missing keys,
    legacy empty payloads and admin-created accounts default to on, so a junk
    preference can never silence a planner by accident.
    """
    prefs = user_prefs if isinstance(user_prefs, dict) else {}
    channel = prefs.get("notifications")
    if not isinstance(channel, dict):
        return True
    return channel.get("push") is not False



def _fmt(value) -> str:
    """Trim float noise: 1.1000000000000001 -> 1.1, 30.0 -> 30."""
    return f"{float(value):g}"


def format_change(change: dict) -> str:
    unit = f" {change['unit']}" if change.get("unit") else ""
    return (f"{change['title']} {_fmt(change['old'])}{unit} "
            f"→ {_fmt(change['new'])}{unit}")


def regulatory_message(changes: list[dict]) -> tuple[str, str]:
    """Title and body for the fan-out notification."""
    count = len(changes)
    listed = "; ".join(format_change(c) for c in changes)
    return (
        "Fire Code Rules Updated",
        f"{count} parameter{'s' if count != 1 else ''} changed: {listed}. "
        "Review the changes and apply the new thresholds to your projects — "
        "open Notifications and choose Apply to re-check them.",
    )


async def notify_regulatory_update(db: AsyncSession, changes: list[dict]) -> int:
    """Give every active user the update. Returns the recipient count.

    Planners and administrators both hear about it: planners apply it to their
    projects, administrators may need to review the ruleset they now enforce.
    The committing administrator is not excluded — the notification is the
    durable record that the update went out.
    """
    title, message = regulatory_message(changes)
    result = await db.execute(select(User).where(User.User_Status == "active"))
    recipients = result.scalars().all()
    for user in recipients:
        planner = user.User_Type == "planner"
        db.add(Notification(
            User_ID=user.User_ID,
            Notif_Title=title,
            Notif_Type=REGULATORY_TYPE,
            Notif_Severity="warning",
            Notif_Message=message,
            Notif_Action="View Fire Code References" if planner else "Review Rules",
            Notif_ActionLink=("/planner/regulations/fire-codes" if planner
                              else "/admin/fire-code-rules"),
        ))
    return len(recipients)
