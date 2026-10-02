"""Read-only platform health probes for the admin diagnostics screen.

Three real probes run per request:

  1. ``api``             — event-loop scheduling delay (``asyncio.sleep(0)`` round trip).
  2. ``database``        — a read-only ``SELECT 1`` on the request's session.
  3. ``fire_code_rules`` — active Fire Code rules grouped by category.

Status meanings:

  healthy      Every probe completed and passed. No action needed.
  degraded     The platform is serving and the database responds, but a non-critical
               capability is impaired: no active Fire Code rules are loaded, or the
               rules probe failed or timed out. Compliance checking cannot be trusted
               against the current rule set.
  unavailable  A critical dependency failed or timed out: API responsiveness or database
               connectivity. Project, layout, and compliance operations cannot be trusted.

The API probe runs inside the API process, so it proves the current request is being
served and measures event-loop responsiveness. It cannot detect a dead worker that is
not serving requests — Render's external check on ``/health`` is the liveness mechanism
for that case.

Not measured (returned in ``notMeasured`` and never allowed to affect the overall
status): system uptime, average API latency, queued jobs, and rule-category health.
Uptime history, latency aggregation, and a background job queue do not exist, and the
rule categories have no per-category probe.

Probe failures are logged server-side with the real exception; the report only carries a
generic message so credentials and internal errors never reach the UI.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable
from datetime import datetime, timezone

from sqlalchemy import func, select, text

from app.models import FireCodeRule

logger = logging.getLogger("venflo.platform_health")

# Worst-case total is 18 s (2 + 8 + 8). The web client waits 20 s for
# /admin/health (PLATFORM_HEALTH_CLIENT_TIMEOUT_MS in venflo-web), so a
# slow-but-successful run is never aborted mid-probe. Render (Singapore) talks
# to the Supabase Tokyo pooler, so the database probes allow for a cold
# connection. Keep this budget in step with the client constant.
DEFAULT_TIMEOUTS: dict[str, float] = {
    "api": 2.0,
    "database": 8.0,
    "fire_code_rules": 8.0,
}

API_LAG_DEGRADED_MS = 250.0
API_LAG_UNAVAILABLE_MS = 1000.0

NOT_MEASURED: list[dict[str, str]] = [
    {
        "id": "uptime",
        "label": "System Uptime",
        "reason": "No availability history is recorded; the platform does not export a process start time.",
    },
    {
        "id": "api_latency",
        "label": "API Latency",
        "reason": "No latency metrics are aggregated; the per-check durations are single samples, not an average.",
    },
    {
        "id": "queued_jobs",
        "label": "Queued Jobs",
        "reason": "Simulations run in-process and there is no background job queue to inspect.",
    },
    {
        "id": "rule_category_health",
        "label": "Rule Category Health",
        "reason": "Rule categories have no per-category probe; only that the active rule set loads is verified.",
    },
]

# A probe returns (status, message, details-or-None).
ProbeResult = tuple[str, str, dict | None]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def measure_event_loop_lag_ms() -> float:
    """Scheduling delay for a no-op callback on the running event loop."""
    started = time.perf_counter()
    await asyncio.sleep(0)
    return (time.perf_counter() - started) * 1000.0


def classify_api_lag(lag_ms: float) -> tuple[str, str]:
    if lag_ms >= API_LAG_UNAVAILABLE_MS:
        return (
            "unavailable",
            f"The API event loop took {lag_ms:.1f} ms to run a scheduled callback.",
        )
    if lag_ms >= API_LAG_DEGRADED_MS:
        return (
            "degraded",
            f"The API event loop is slow ({lag_ms:.1f} ms scheduling delay).",
        )
    return "healthy", f"Requests are being served; event loop responded in {lag_ms:.1f} ms."


async def check_api() -> ProbeResult:
    status, message = classify_api_lag(await measure_event_loop_lag_ms())
    return status, message, None


async def check_database(db) -> ProbeResult:
    await db.execute(text("SELECT 1"))
    return "healthy", "Read-only ping (SELECT 1) succeeded.", None


def classify_rule_counts(total: int, category_count: int) -> tuple[str, str]:
    if total <= 0:
        return (
            "degraded",
            "No active Fire Code rules are loaded; compliance checks cannot run.",
        )
    rule_word = "rule" if total == 1 else "rules"
    category_word = "category" if category_count == 1 else "categories"
    return (
        "healthy",
        f"{total} active {rule_word} loaded across {category_count} {category_word}.",
    )


async def check_fire_code_rules(db) -> ProbeResult:
    result = await db.execute(
        select(FireCodeRule.Frcode_Category, func.count(FireCodeRule.Frcode_ID))
        .where(FireCodeRule.Frcode_IsActive.is_(True))
        .group_by(FireCodeRule.Frcode_Category)
    )
    categories = {
        str(category) if category else "Uncategorized": int(count)
        for category, count in result.all()
    }
    total = sum(categories.values())
    status, message = classify_rule_counts(total, len(categories))
    return status, message, {
        "activeRuleCount": total,
        "categoryCount": len(categories),
        "categories": categories,
    }


def derive_overall(checks: list[dict]) -> str:
    """Worst per-check status wins."""
    if any(check.get("status") == "unavailable" for check in checks):
        return "unavailable"
    if any(check.get("status") == "degraded" for check in checks):
        return "degraded"
    return "healthy"


async def run_check(
    check_id: str,
    label: str,
    probe: Callable[[], object],
    *,
    timeout: float,
    failure_status: str,
) -> dict:
    """Time a probe, apply its timeout, and translate failures to generic messages."""
    started = time.perf_counter()
    details = None
    try:
        status, message, details = await asyncio.wait_for(probe(), timeout)
    except asyncio.TimeoutError:
        status = failure_status
        message = f"Probe did not complete within {timeout:g} seconds."
    except Exception:
        logger.exception("Platform health probe %r failed", check_id)
        status = failure_status
        message = "Probe failed; see the server logs for details."

    entry = {
        "id": check_id,
        "label": label,
        "status": status,
        "durationMs": round((time.perf_counter() - started) * 1000, 1),
        "message": message,
        "checkedAt": _now_iso(),
    }
    if details is not None:
        entry["details"] = details
    return entry


async def run_platform_health_checks(
    db,
    *,
    timeouts: dict[str, float] | None = None,
    probes: dict[str, Callable[[], object]] | None = None,
) -> dict:
    """Run the three probes and build the admin health report.

    ``probes`` overrides individual probes (used by tests); ``timeouts`` overrides the
    defaults per check id.
    """
    resolved_timeouts = {**DEFAULT_TIMEOUTS, **(timeouts or {})}
    overrides = probes or {}

    api_check = await run_check(
        "api",
        "API Availability",
        overrides.get("api", check_api),
        timeout=resolved_timeouts["api"],
        failure_status="unavailable",
    )

    database_probe = overrides.get("database") or (lambda: check_database(db))
    database_check = await run_check(
        "database",
        "Database Connectivity",
        database_probe,
        timeout=resolved_timeouts["database"],
        failure_status="unavailable",
    )

    if database_check["status"] == "unavailable":
        # The rules probe reads the same database; skipping it avoids a second full
        # timeout and a duplicate alarm. The skip is explicit, not a healthy pass.
        rules_check = {
            "id": "fire_code_rules",
            "label": "Fire Code Rule Loading",
            "status": "unavailable",
            "durationMs": 0.0,
            "message": "Skipped because the database probe did not succeed.",
            "checkedAt": _now_iso(),
        }
    else:
        rules_probe = overrides.get("fire_code_rules") or (lambda: check_fire_code_rules(db))
        rules_check = await run_check(
            "fire_code_rules",
            "Fire Code Rule Loading",
            rules_probe,
            timeout=resolved_timeouts["fire_code_rules"],
            failure_status="degraded",
        )

    checks = [api_check, database_check, rules_check]
    return {
        "status": derive_overall(checks),
        "checkedAt": _now_iso(),
        "checks": checks,
        "notMeasured": NOT_MEASURED,
    }
