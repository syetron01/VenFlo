"""Regulatory update fan-out.

When an administrator commits Fire Code Rule changes, every active user gets a
notification telling them the thresholds moved and offering the Acknowledge /
Apply actions. The copy is built here as a pure function so it can be tested
without a database; the fan-out itself only needs a session.
"""

from datetime import datetime, timezone
import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notification, User

_PROJ_LINK_RE = re.compile(r"/projects/(\d+)/")


def _project_id_from_notif(notif: Notification) -> int | None:
    meta = notif.Notif_Meta if isinstance(notif.Notif_Meta, dict) else {}
    raw = meta.get("project_id")
    if raw is not None:
        try:
            return int(raw)
        except (TypeError, ValueError):
            pass
    if notif.Notif_ActionLink:
        m = _PROJ_LINK_RE.search(notif.Notif_ActionLink)
        if m:
            return int(m.group(1))
    return None


def _repeat_count(notif: Notification) -> int:
    meta = notif.Notif_Meta if isinstance(notif.Notif_Meta, dict) else {}
    try:
        return max(1, int(meta.get("repeat_count", 1)))
    except (TypeError, ValueError):
        return 1


async def resolve_project_critical_notifications(
    db: AsyncSession, user_id: int, project_id: int
) -> int:
    """Mark unread critical alerts for this project as read once criticals are gone."""
    result = await db.execute(
        select(Notification).where(
            Notification.User_ID == user_id,
            Notification.Notif_Type == CRITICAL_TYPE,
            Notification.Notif_ReadFlag.is_(False),
        )
    )
    resolved = 0
    for row in result.scalars().all():
        if _project_id_from_notif(row) == project_id:
            row.Notif_ReadFlag = True
            resolved += 1
    return resolved


async def compact_duplicate_notifications(db: AsyncSession, user_id: int) -> int:
    """Collapse duplicate unread rows per (type, project) so legacy 99+ inboxes shrink cleanly."""
    result = await db.execute(
        select(Notification)
        .where(
            Notification.User_ID == user_id,
            Notification.Notif_ReadFlag.is_(False),
        )
        .order_by(Notification.Notif_CreatedAt.desc(), Notification.Notif_ID.desc())
    )
    unread = result.scalars().all()
    if len(unread) < 2:
        return 0

    kept: dict[tuple, Notification] = {}
    extra_counts: dict[tuple, int] = {}
    removed = 0

    for row in unread:
        key = None
        if row.Notif_Type in (CRITICAL_TYPE, SIMULATION_TYPE):
            pid = _project_id_from_notif(row)
            if pid is not None:
                key = (row.Notif_Type, pid)
        elif row.Notif_Type == REGULATORY_TYPE:
            key = (REGULATORY_TYPE, row.Notif_Title or "", row.Notif_Message or "")

        if key is None:
            continue
        if key not in kept:
            kept[key] = row
            extra_counts[key] = _repeat_count(row)
        else:
            extra_counts[key] += _repeat_count(row)
            await db.delete(row)
            removed += 1

    if removed:
        for key, keeper in kept.items():
            total = extra_counts[key]
            if total > _repeat_count(keeper):
                meta = dict(keeper.Notif_Meta) if isinstance(keeper.Notif_Meta, dict) else {}
                meta["repeat_count"] = total
                keeper.Notif_Meta = meta
    return removed

# The Notification kind that carries Acknowledge / Apply behaviour. Stored in
# Notif_Type, which the frontend keeps alongside its severity bucket.
REGULATORY_TYPE = "regulatory"
# A layout the planner edited was checked on exit and had critical findings.
CRITICAL_TYPE = "critical"
# A background simulation the planner asked to be told about finished.
SIMULATION_TYPE = "simulation"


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


def format_change(change: dict | str) -> str:
    if isinstance(change, str):
        return change
    unit = f" {change['unit']}" if change.get("unit") else ""
    action = change.get("action")
    if action == "added" or (change.get("old") is None and change.get("new") is not None and action != "restored"):
        return f"{change['title']}: added ({_fmt(change['new'])}{unit})"
    if action == "restored":
        suffix = f" ({_fmt(change['new'])}{unit})" if change.get("new") is not None else ""
        return f"{change['title']}: restored{suffix}"
    if action == "archived":
        return f"{change['title']}: archived"
    if action == "removed" or (change.get("new") is None and change.get("old") is not None):
        return f"{change['title']}: removed"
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


def critical_layout_message(project_name: str, criticals: list[dict]) -> tuple[str, str]:
    """Title and body for the "you left a layout with criticals" alert.

    One notification per edit session, not per finding: the body lists what was
    found so the planner can decide whether to reopen the editor, and the
    action takes them straight to the violation check.
    """
    count = len(criticals)
    listed = "; ".join(c.get("description") or "Unnamed finding" for c in criticals[:3])
    more = f" (+{count - 3} more)" if count > 3 else ""
    return (
        f"{count} critical violation{'s' if count != 1 else ''} in {project_name}",
        f"Your saved layout has {count} critical finding{'s' if count != 1 else ''}: "
        f"{listed}{more}. Review them before the next check.",
    )


async def notify_critical_layout(db: AsyncSession, user_id: int, project_id: int,
                                 project_name: str, criticals: list[dict]) -> Notification | None:
    """Alert the planner about criticals in the layout they just left.

    Keeps at most one unread critical notification per (user, project):
    repeated exits update that row in place rather than flooding the inbox,
    and leaving with 0 criticals auto-resolves prior unread critical alerts.
    """
    if not criticals:
        await resolve_project_critical_notifications(db, user_id, project_id)
        return None
    user = await db.get(User, user_id)
    if user is None or not in_app_enabled(user.User_Preferences):
        return None
    title, message = critical_layout_message(project_name, criticals)
    existing_res = await db.execute(
        select(Notification)
        .where(
            Notification.User_ID == user_id,
            Notification.Notif_Type == CRITICAL_TYPE,
            Notification.Notif_ReadFlag.is_(False),
        )
        .order_by(Notification.Notif_CreatedAt.desc(), Notification.Notif_ID.desc())
    )
    matches = [n for n in existing_res.scalars().all() if _project_id_from_notif(n) == project_id]
    if matches:
        keeper = matches[0]
        total_repeats = sum(_repeat_count(m) for m in matches) + 1
        for dup in matches[1:]:
            await db.delete(dup)
        keeper.Notif_Title = title
        keeper.Notif_Message = message
        keeper.Notif_Action = "Review Violations"
        keeper.Notif_ActionLink = f"/planner/projects/{project_id}/compliance"
        keeper.Notif_CreatedAt = datetime.now(timezone.utc)
        keeper.Notif_Meta = {
            "project_id": project_id,
            "project_name": project_name,
            "criticals": criticals[:20],
            "repeat_count": total_repeats,
        }
        return keeper

    notif = Notification(
        User_ID=user_id,
        Notif_Title=title,
        Notif_Type=CRITICAL_TYPE,
        Notif_Severity="critical",
        Notif_Message=message,
        Notif_Action="Review Violations",
        Notif_ActionLink=f"/planner/projects/{project_id}/compliance",
        Notif_Meta={"project_id": project_id, "project_name": project_name,
                    "criticals": criticals[:20], "repeat_count": 1},
    )
    db.add(notif)
    return notif


def simulation_message(scenario: str, population: int, metrics: dict) -> tuple[str, str]:
    """Title and body for a finished background run."""
    parts = [f"{scenario} · {population} people"]
    rset = metrics.get("rset")
    if rset is not None:
        parts.append(f"RSET {float(rset):.0f}s")
    reach = metrics.get("crowd_reach_percent")
    if reach is not None:
        parts.append(f"{float(reach):.0f}% reached a safe zone")
    bottleneck = metrics.get("bottleneck")
    if isinstance(bottleneck, str) and bottleneck.strip():
        parts.append(f"bottleneck: {bottleneck.strip()}")
    return "Simulation complete", ". ".join(parts) + "."


async def notify_simulation_complete(db: AsyncSession, user_id: int, project_id: int,
                                     project_name: str, run_id: int, scenario: str,
                                     population: int, metrics: dict) -> Notification | None:
    """Tell the planner a run they asked to be notified about has finished.

    Collapses consecutive unread simulation alerts for the same project into
    one row pointing to the latest run so rapid re-runs do not spam the bell.
    """
    user = await db.get(User, user_id)
    if user is None or not in_app_enabled(user.User_Preferences):
        return None
    title, message = simulation_message(scenario, population, metrics)
    existing_res = await db.execute(
        select(Notification)
        .where(
            Notification.User_ID == user_id,
            Notification.Notif_Type == SIMULATION_TYPE,
            Notification.Notif_ReadFlag.is_(False),
        )
        .order_by(Notification.Notif_CreatedAt.desc(), Notification.Notif_ID.desc())
    )
    matches = [n for n in existing_res.scalars().all() if _project_id_from_notif(n) == project_id]
    if matches:
        keeper = matches[0]
        total_repeats = sum(_repeat_count(m) for m in matches) + 1
        for dup in matches[1:]:
            await db.delete(dup)
        keeper.Notif_Title = title
        keeper.Notif_Message = f"{project_name}: {message}"
        keeper.Notif_Action = "View Results"
        keeper.Notif_ActionLink = f"/planner/projects/{project_id}/heatmap?run={run_id}"
        keeper.Notif_CreatedAt = datetime.now(timezone.utc)
        keeper.Notif_Meta = {
            "project_id": project_id,
            "project_name": project_name,
            "run_id": run_id,
            "scenario": scenario,
            "population": population,
            "metrics": metrics,
            "repeat_count": total_repeats,
        }
        return keeper

    notif = Notification(
        User_ID=user_id,
        Notif_Title=title,
        Notif_Type=SIMULATION_TYPE,
        Notif_Severity="info",
        Notif_Message=f"{project_name}: {message}",
        Notif_Action="View Results",
        Notif_ActionLink=f"/planner/projects/{project_id}/heatmap?run={run_id}",
        Notif_Meta={"project_id": project_id, "project_name": project_name,
                    "run_id": run_id, "scenario": scenario,
                    "population": population, "metrics": metrics,
                    "repeat_count": 1},
    )
    db.add(notif)
    return notif


async def notify_regulatory_update(db: AsyncSession, changes: list[dict]) -> int:
    """Give every active user the update. Returns the recipient count.

    Planners and administrators both hear about it: planners apply it to their
    projects, administrators may need to review the ruleset they now enforce.
    The committing administrator is not excluded — the notification is the
    durable record that the update went out.
    """
    title, message = regulatory_message(changes)
    # Planners only. The module specification lists "View and Manage
    # Notifications" as a Planner feature and gives administrators System Logs
    # instead (27-chapter3-program-specification-list-of-modules.md:39-40).
    # Administrators have no notification centre, so fanning out to them would
    # write rows nobody can read and that nobody can clear. The committing
    # administrator is still recorded in the audit trail by commit_rules.
    result = await db.execute(
        select(User).where(User.User_Status == "active", User.User_Type == "planner"))
    recipients = result.scalars().all()
    for user in recipients:
        db.add(Notification(
            User_ID=user.User_ID,
            Notif_Title=title,
            Notif_Type=REGULATORY_TYPE,
            Notif_Severity="warning",
            Notif_Message=message,
            Notif_Action="View Fire Code References",
            Notif_ActionLink="/planner/regulations/fire-codes",
        ))
    return len(recipients)
