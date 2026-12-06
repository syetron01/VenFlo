"""Read-only platform health probes for the admin diagnostics screen.

Four real probes run per request:

  1. ``api``             — Backend (DigitalOcean) event-loop scheduling delay.
  2. ``frontend``        — Frontend (Vercel) HTTP reachability when FRONTEND_URL is set.
  3. ``database``        — Database (Supabase) read-only ``SELECT 1`` on the session.
  4. ``fire_code_rules`` — active Fire Code rules grouped by category.

Status meanings:

  healthy      Every probe completed and passed. No action needed.
  degraded     The platform is serving and the database responds, but a non-critical
               capability is impaired: no active Fire Code rules are loaded, the
               frontend probe degraded, or a provider reports a major incident.
  unavailable  A critical dependency failed or timed out: API responsiveness,
               frontend reachability (when configured), or database connectivity.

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
import re
import time
from collections.abc import Callable
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import func, select, text

from app.config import settings
from app.models import FireCodeRule, FireCodeSourceVerification

logger = logging.getLogger("venflo.platform_health")

# Worst-case total is 18 s (2 + 4 + 6 + 6). The web client waits 20 s for
# /admin/health (PLATFORM_HEALTH_CLIENT_TIMEOUT_MS in venflo-web), so a
# slow-but-successful run is never aborted mid-probe.
DEFAULT_TIMEOUTS: dict[str, float] = {
    "api": 2.0,
    "frontend": 4.0,
    "database": 6.0,
    "fire_code_rules": 6.0,
}

API_LAG_DEGRADED_MS = 250.0
API_LAG_UNAVAILABLE_MS = 1000.0
FRONTEND_SLOW_MS = 2500.0

PROVIDER_STATUS_URLS: dict[str, str] = {
    "DigitalOcean": "https://status.digitalocean.com/api/v2/status.json",
    "Vercel": "https://www.vercel-status.com/api/v2/status.json",
    "Supabase": "https://status.supabase.com/api/v2/status.json",
}
PROVIDER_STATUS_TTL_S = 60.0
_provider_status_cache: dict[str, tuple[float, dict | None]] = {}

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


def detect_backend_provider() -> str:
    return settings.BACKEND_HOST_PROVIDER.strip() or "DigitalOcean"


def detect_frontend_provider() -> str:
    return settings.FRONTEND_HOST_PROVIDER.strip() or "Vercel"


def detect_database_provider() -> str:
    explicit = settings.DATABASE_HOST_PROVIDER.strip()
    if explicit:
        return explicit
    if "supabase" in (settings.DATABASE_URL or "").lower():
        return "Supabase"
    return "PostgreSQL"


def detect_backend_service_url(provider: str) -> str:
    low = (provider or "").lower()
    if "digitalocean" in low:
        return "https://cloud.digitalocean.com/droplets"
    if "render" in low:
        return "https://dashboard.render.com"
    return ""


def detect_frontend_service_url(provider: str) -> str:
    low = (provider or "").lower()
    if "vercel" in low:
        return "https://vercel.com/dashboard"
    return settings.FRONTEND_URL.strip()


def detect_database_service_url(provider: str) -> str:
    if "supabase" not in (provider or "").lower():
        return ""
    match = re.search(r"postgres\.([a-z0-9]+)@", settings.DATABASE_URL or "", re.IGNORECASE)
    if match:
        return f"https://supabase.com/dashboard/project/{match.group(1)}"
    return "https://supabase.com/dashboard"


async def fetch_provider_status(provider: str) -> dict | None:
    """Best-effort cached lookup of a provider's public Statuspage v2 JSON feed."""
    if not settings.ENABLE_PROVIDER_STATUS_FEEDS:
        return None
    url = PROVIDER_STATUS_URLS.get(provider)
    if not url:
        return None

    now = time.monotonic()
    cached = _provider_status_cache.get(provider)
    if cached and (now - cached[0]) < PROVIDER_STATUS_TTL_S:
        return cached[1]

    result: dict | None = None
    try:
        async with httpx.AsyncClient(timeout=2.0, follow_redirects=True) as client:
            resp = await client.get(url)
            if resp.status_code == 200:
                payload = resp.json()
                status_block = payload.get("status") if isinstance(payload, dict) else None
                if isinstance(status_block, dict):
                    result = {
                        "indicator": str(status_block.get("indicator") or "none"),
                        "description": str(status_block.get("description") or "All Systems Operational"),
                    }
    except Exception:
        logger.debug("Provider status feed %r unavailable", provider, exc_info=True)
        result = None

    _provider_status_cache[provider] = (now, result)
    return result


async def check_api() -> ProbeResult:
    status, message = classify_api_lag(await measure_event_loop_lag_ms())
    return status, message, None


async def check_frontend(frontend_url: str | None = None) -> ProbeResult:
    target = (frontend_url if frontend_url is not None else settings.FRONTEND_URL).strip()
    provider = detect_frontend_provider()
    if not target:
        return (
            "healthy",
            f"No FRONTEND_URL configured; set FRONTEND_URL to probe the {provider} app.",
            {"provider": provider, "configured": False},
        )

    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=3.5, follow_redirects=True) as client:
            resp = await client.head(target)
            if resp.status_code == 405:
                resp = await client.get(target)
    except httpx.TimeoutException:
        return "unavailable", f"{provider} frontend did not respond in time.", {"provider": provider, "configured": True}
    except Exception:
        logger.exception("Frontend probe failed")
        return "unavailable", f"Could not reach the {provider} frontend.", {"provider": provider, "configured": True}

    elapsed_ms = (time.perf_counter() - started) * 1000.0
    details = {
        "provider": provider,
        "configured": True,
        "httpStatus": resp.status_code,
    }
    if resp.status_code >= 500 or resp.status_code >= 400:
        return "degraded", f"{provider} frontend returned HTTP {resp.status_code}.", details
    if elapsed_ms >= FRONTEND_SLOW_MS:
        return "degraded", f"{provider} frontend responded slowly ({elapsed_ms:.0f} ms).", details
    return "healthy", f"{provider} frontend is online (HTTP {resp.status_code}).", details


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


def evaluate_source_verification(
    stored_status: str | None,
    last_verified_at: datetime | None,
    review_interval_days: int = 90,
    *,
    now: datetime | None = None,
) -> tuple[str, str | None]:
    """Return ('verified' | 'outdated' | 'review_due', warning_message)."""
    if stored_status == "outdated":
        return (
            "outdated",
            "Flagged as outdated against the official BFP RIRR page — review Fire Code Rules.",
        )
    if last_verified_at is not None and review_interval_days > 0:
        ref_now = now or datetime.now(timezone.utc)
        verified_dt = (
            last_verified_at.replace(tzinfo=timezone.utc)
            if last_verified_at.tzinfo is None
            else last_verified_at
        )
        if ref_now - verified_dt >= timedelta(days=review_interval_days):
            return (
                "review_due",
                f"Not verified against BFP in over {review_interval_days} days — review Fire Code Rules.",
            )
    return "verified", None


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
    details: dict = {
        "activeRuleCount": total,
        "categoryCount": len(categories),
        "categories": categories,
    }

    # Best-effort lookup of BFP source verification status; skipped gracefully
    # if the migration hasn't run yet or if a test FakeDB is used.
    try:
        ver_res = await db.execute(
            select(FireCodeSourceVerification).where(FireCodeSourceVerification.FrcSrc_ID == 1)
        )
        ver = ver_res.scalar_one_or_none() if hasattr(ver_res, "scalar_one_or_none") else None
        if ver is not None:
            v_status, v_msg = evaluate_source_verification(
                ver.FrcSrc_Status,
                ver.FrcSrc_LastVerifiedAt,
                ver.FrcSrc_ReviewIntervalDays or 90,
            )
            details["verificationStatus"] = v_status
            details["edition"] = ver.FrcSrc_Edition
            details["lastVerifiedAt"] = (
                ver.FrcSrc_LastVerifiedAt.isoformat() if ver.FrcSrc_LastVerifiedAt else None
            )
            details["reviewIntervalDays"] = ver.FrcSrc_ReviewIntervalDays
            if ver.FrcSrc_Url:
                details["serviceUrl"] = ver.FrcSrc_Url
            if ver.FrcSrc_Note:
                details["note"] = ver.FrcSrc_Note
            if v_status in ("outdated", "review_due") and status == "healthy":
                status = "degraded"
                message = v_msg or message
    except Exception:
        logger.debug("FireCodeSourceVerification lookup skipped", exc_info=True)

    return status, message, details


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


def _attach_provider_metadata(
    entry: dict,
    provider: str,
    provider_status: dict | None,
    extra: dict | None = None,
) -> None:
    details = dict(entry.get("details") or {})
    details.setdefault("provider", provider)
    if extra:
        for key, value in extra.items():
            if value:
                details.setdefault(key, value)
    if provider_status:
        details["providerStatus"] = provider_status
        indicator = provider_status.get("indicator")
        if entry["status"] == "healthy" and indicator in ("major", "critical"):
            entry["status"] = "degraded"
            desc = provider_status.get("description") or "Provider incident reported"
            entry["message"] = f"{entry['message']} ({provider}: {desc})"
    entry["details"] = details


_last_health_state: str | None = None


def reset_health_transition_state() -> None:
    """Reset cached health transition state (used by unit tests)."""
    global _last_health_state
    _last_health_state = None


async def record_health_transition(report: dict) -> None:
    """Log when overall platform health transitions to degraded or unavailable."""
    global _last_health_state
    overall = report.get("status")
    if overall in ("degraded", "unavailable") and overall != _last_health_state:
        from app.system_log import write_system_log_standalone

        failing = [
            f"{c.get('id')}: {c.get('status')}"
            for c in report.get("checks", [])
            if c.get("status") != "healthy"
        ]
        await write_system_log_standalone(
            severity="critical" if overall == "unavailable" else "warning",
            module="Platform Health",
            event=f"Platform health {overall}",
            detail="; ".join(failing) if failing else None,
        )
    _last_health_state = overall


async def run_platform_health_checks(
    db,
    *,
    timeouts: dict[str, float] | None = None,
    probes: dict[str, Callable[[], object]] | None = None,
) -> dict:
    """Run the four probes and build the admin health report.

    ``probes`` overrides individual probes (used by tests); ``timeouts`` overrides the
    defaults per check id.
    """
    resolved_timeouts = {**DEFAULT_TIMEOUTS, **(timeouts or {})}
    overrides = probes or {}

    backend_provider = detect_backend_provider()
    frontend_provider = detect_frontend_provider()
    database_provider = detect_database_provider()

    api_check = await run_check(
        "api",
        "API Availability",
        overrides.get("api", check_api),
        timeout=resolved_timeouts["api"],
        failure_status="unavailable",
    )
    frontend_task = run_check(
        "frontend",
        "Frontend Availability",
        overrides.get("frontend", check_frontend),
        timeout=resolved_timeouts["frontend"],
        failure_status="unavailable",
    )

    if overrides:
        frontend_check = await frontend_task
        backend_feed = frontend_feed = database_feed = None
    else:
        frontend_check, backend_feed, frontend_feed, database_feed = await asyncio.gather(
            frontend_task,
            fetch_provider_status(backend_provider),
            fetch_provider_status(frontend_provider),
            fetch_provider_status(database_provider),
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

    _attach_provider_metadata(
        api_check,
        backend_provider,
        backend_feed,
        {
            "region": settings.BACKEND_HOST_REGION.strip(),
            "serviceUrl": detect_backend_service_url(backend_provider),
        },
    )
    _attach_provider_metadata(
        frontend_check,
        frontend_provider,
        frontend_feed,
        {"serviceUrl": detect_frontend_service_url(frontend_provider)},
    )
    _attach_provider_metadata(
        database_check,
        database_provider,
        database_feed,
        {"serviceUrl": detect_database_service_url(database_provider)},
    )
    rules_details = dict(rules_check.get("details") or {})
    rules_details.setdefault("provider", "BFP · RA 9514 (2019 RIRR)")
    rules_details.setdefault(
        "serviceUrl",
        "https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/",
    )
    rules_check["details"] = rules_details

    checks = [api_check, frontend_check, database_check, rules_check]
    report = {
        "status": derive_overall(checks),
        "checkedAt": _now_iso(),
        "checks": checks,
        "notMeasured": NOT_MEASURED,
    }
    if not overrides:
        await record_health_transition(report)
    return report
