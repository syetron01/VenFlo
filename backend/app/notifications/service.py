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

    Silent when the user turned the in-app channel off. Never raises into the
    caller's request: the notification is an extra, and losing it must not turn
    leaving the editor into an error.
    """
    if not criticals:
        return None
    user = await db.get(User, user_id)
    if user is None or not in_app_enabled(user.User_Preferences):
        return None
    title, message = critical_layout_message(project_name, criticals)
    notif = Notification(
        User_ID=user_id,
        Notif_Title=title,
        Notif_Type=CRITICAL_TYPE,
        Notif_Severity="critical",
        Notif_Message=message,
        Notif_Action="Review Violations",
        Notif_ActionLink=f"/planner/projects/{project_id}/compliance",
        Notif_Meta={"project_id": project_id, "project_name": project_name,
                    "criticals": criticals[:20]},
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
    """Tell the planner a run they asked to be notified about has finished."""
    user = await db.get(User, user_id)
    if user is None or not in_app_enabled(user.User_Preferences):
        return None
    title, message = simulation_message(scenario, population, metrics)
    notif = Notification(
        User_ID=user_id,
        Notif_Title=title,
        Notif_Type=SIMULATION_TYPE,
        Notif_Severity="info",
        Notif_Message=f"{project_name}: {message}",
        Notif_Action="View Results",
        Notif_ActionLink=f"/planner/projects/{project_id}/flow-analytics?run={run_id}",
        Notif_Meta={"project_id": project_id, "project_name": project_name,
                    "run_id": run_id, "scenario": scenario,
                    "population": population, "metrics": metrics},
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
