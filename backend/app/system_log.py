"""System log writer.

Every audit entry names an actor (`source`) and, for account-scoped events,
the account it concerns (`subject`). The per-user audit trail reads both — an
administrator blocking a planner shows up in the planner's trail even though
the administrator is the source.
"""

import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SystemLog

logger = logging.getLogger("venflo.system_log")

# How the dashboard presents each project creation path. The API receives the
# short ids; the log reads as the planner saw it.
CREATION_MODE_LABELS = {
    "manual": "Custom",
    "assist": "AI-Assisted",
    "capture": "Snap-a-Photos",
}

SYSTEM_INFRA_MODULES = ("API Server", "Platform Health")
AI_ENGINE_MODULES = ("Gemini AI", "Simulation", "Venue Capture")
SECURITY_ADMIN_MODULES = (
    "Security",
    "Manage Accounts",
    "Fire Code Module",
    "Display Management",
    "Admin Settings",
    "System Logs",
)
OPERATIONAL_MODULES = SYSTEM_INFRA_MODULES + AI_ENGINE_MODULES + SECURITY_ADMIN_MODULES
ROUTINE_USER_MODULES = ("Account", "Projects", "Sharing", "Billing")


def client_ip_from_request(request) -> str | None:
    """Extract client IP from X-Forwarded-For or request.client.host."""
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for") if hasattr(request, "headers") else None
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first[:45]
    client = getattr(request, "client", None)
    host = getattr(client, "host", None) if client else None
    return host[:45] if host else None


def creation_mode_label(mode: str | None) -> str | None:
    return CREATION_MODE_LABELS.get(mode)


def write_log(
    db: AsyncSession,
    *,
    severity: str,
    module: str,
    event: str,
    source: int | None = None,
    subject: int | None = None,
    detail: str | None = None,
    ip: str | None = None,
) -> None:
    """Stage a log entry. The caller owns the commit, so the entry lands in
    the same transaction as the change it describes."""
    db.add(SystemLog(
        SysLog_Severity=severity,
        SysLog_Module=module,
        SysLog_Event=event,
        SysLog_Detail=detail,
        SysLog_Source=source,
        SysLog_Subject=subject,
        SysLog_IPAddress=ip,
    ))


async def write_system_log_standalone(
    *,
    severity: str,
    module: str,
    event: str,
    source: int | None = None,
    subject: int | None = None,
    detail: str | None = None,
    ip: str | None = None,
) -> None:
    """Persist a system log entry in an independent best-effort session."""
    try:
        from app.database import AsyncSessionLocal

        async with AsyncSessionLocal() as session:
            write_log(
                session,
                severity=severity,
                module=module,
                event=event,
                source=source,
                subject=subject,
                detail=detail,
                ip=ip,
            )
            await session.commit()
    except Exception as exc:  # pragma: no cover - never break callers on logging
        logger.debug("Could not persist standalone system log: %s", exc)
