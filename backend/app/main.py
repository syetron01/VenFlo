"""
VenFlo API — FastAPI application entry point.
"""

import asyncio
import logging
import re
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from app.config import settings
from app.system_log import client_ip_from_request, write_system_log_standalone
from app.venue_types import StructureValidationError


# Import routers
from app.auth.router import router as auth_router
from app.projects.router import router as projects_router
from app.canvas.router import router as canvas_router
from app.compliance.router import router as compliance_router
from app.simulation.router import router as simulation_router
from app.kb.router import router as kb_router
from app.notifications.router import router as notifications_router
from app.admin.router import router as admin_router
from app.share.router import router as share_router
from app.capture.router import router as capture_router
from app.capture.blueprint_router import router as blueprint_router
from app.assistant.router import router as assistant_router
from app.reports.router import router as reports_router
from app.billing.router import router as billing_router
from app.legal.router import router as legal_router
from app.realtime import router as realtime_router, publish_mutation

logger = logging.getLogger("venflo")


class _IgnoreModelProbe(logging.Filter):
    """Hide an unrelated local OpenAI-compatible model-discovery probe."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        return not (
            isinstance(args, tuple)
            and len(args) == 5
            and args[1] == "GET"
            and args[2] == "/v1/models"
            and args[4] == 404
        )


logging.getLogger("uvicorn.access").addFilter(_IgnoreModelProbe())


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Fail fast on an unsafe production configuration.

    Catching this at startup — rather than per-request — means a
    misconfigured deployment never accepts a single request, instead of
    serving 500s that leak a traceback on every call.
    """
    if settings.ENV == "production":
        from app.auth.middleware import _get_firebase_auth
        _get_firebase_auth()          # raises if the dev bypass would engage
        if settings.DEBUG:
            raise RuntimeError(
                "DEBUG must be false when ENV=production — debug mode returns "
                "stack traces to clients."
            )
        logger.info("Startup checks passed (ENV=production).")
    else:
        logger.warning(
            "ENV=%s — Firebase verification is bypassed and bearer tokens are "
            "accepted as user IDs. Never expose this outside local development.",
            settings.ENV,
        )
    if settings.JWT_SECRET == "change-me-in-production":
        logger.warning(
            "JWT_SECRET is the default value — admin tokens are signed with "
            "ADMIN_PASSWORD instead. Set JWT_SECRET before sharing this deployment."
        )
    if settings.ADMIN_PASSWORD == "VenFloAdmin!2026":
        logger.warning(
            "ADMIN_PASSWORD is the built-in default. Set ADMIN_PASSWORD before "
            "sharing this deployment."
        )
    await write_system_log_standalone(
        severity="info",
        module="API Server",
        event="API server started",
        detail=f"ENV={settings.ENV}",
    )
    try:
        yield
    finally:
        from app.simulation.jobs import manager
        await manager.shutdown()


app = FastAPI(
    title="VenFlo API",
    description="AI-powered spatial optimization and regulatory-compliance platform for event floor planning.",
    version="0.1.0",
    debug=settings.DEBUG,
    lifespan=lifespan,
)

# CORS — allow all origins for web, Vercel deployments, and mobile clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Register routers
app.include_router(auth_router)
app.include_router(projects_router)
app.include_router(canvas_router)
app.include_router(compliance_router)
app.include_router(simulation_router)
app.include_router(kb_router)
app.include_router(notifications_router)
app.include_router(admin_router)
app.include_router(share_router)
app.include_router(capture_router)
app.include_router(blueprint_router)
app.include_router(assistant_router)
app.include_router(reports_router)
app.include_router(billing_router)
app.include_router(legal_router)
app.include_router(realtime_router)


async def _publish_mutation_safe(request: Request, response):
    try:
        await publish_mutation(request, response)
    except Exception:
        logger.exception('Could not broadcast saved project change')


SLOW_REQUEST_THRESHOLD_MS = 8000.0
_SLOW_LOG_COOLDOWN_S = 300.0
_LONG_RUNNING_PREFIXES = (
    "/admin/health",
    "/simulation/",
    "/capture/",
    "/blueprint",
    "/compliance/",
    "/assistant/",
    "/reports/",
)
_LONG_RUNNING_SUFFIXES = (
    "/layout-exit",
    "/structure/preview",
    "/auto-resolve",
    "/export",
    "/pdf",
)
_NUMERIC_SEGMENT_RE = re.compile(r"/\d+(?=/|$)")
_last_slow_log_at: dict[tuple[str, str], float] = {}


def _is_long_running_path(path: str) -> bool:
    return path.startswith(_LONG_RUNNING_PREFIXES) or path.endswith(_LONG_RUNNING_SUFFIXES)


def _should_log_slow_request(
    method: str,
    path: str,
    elapsed_ms: float,
    status_code: int,
    *,
    now: float | None = None,
) -> bool:
    if elapsed_ms < SLOW_REQUEST_THRESHOLD_MS or status_code >= 500 or _is_long_running_path(path):
        return False
    ts = time.monotonic() if now is None else now
    key = (method.upper(), _NUMERIC_SEGMENT_RE.sub("/{id}", path))
    last = _last_slow_log_at.get(key)
    if last is not None and (ts - last) < _SLOW_LOG_COOLDOWN_S:
        return False
    _last_slow_log_at[key] = ts
    if len(_last_slow_log_at) > 500:
        cutoff = ts - _SLOW_LOG_COOLDOWN_S
        for k in [k for k, v in _last_slow_log_at.items() if v < cutoff]:
            _last_slow_log_at.pop(k, None)
    return True


@app.middleware('http')
async def project_change_events(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 1)

    if response.status_code >= 500 and not getattr(request.state, "_unhandled_logged", False):
        await write_system_log_standalone(
            severity="error",
            module="API Server",
            event=f"HTTP {response.status_code} response",
            detail=f"{request.method} {request.url.path} ({elapsed_ms} ms)",
            ip=client_ip_from_request(request),
        )
    elif _should_log_slow_request(request.method, request.url.path, elapsed_ms, response.status_code):
        await write_system_log_standalone(
            severity="warning",
            module="API Server",
            event="Slow API request",
            detail=f"{request.method} {request.url.path} ({elapsed_ms} ms)",
            ip=client_ip_from_request(request),
        )

    if request.method in ('POST', 'PUT', 'PATCH', 'DELETE') and response.status_code < 300:
        asyncio.create_task(_publish_mutation_safe(request, response))
    return response


@app.exception_handler(StructureValidationError)
async def structure_validation_exception_handler(request: Request, exc: StructureValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": exc.detail, "error_node_id": exc.error_node_id},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    request.state._unhandled_logged = True
    await write_system_log_standalone(
        severity="critical",
        module="API Server",
        event="Unhandled server error",
        detail=f"{request.method} {request.url.path} ({type(exc).__name__})",
        ip=client_ip_from_request(request),
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error."},
    )



@app.get("/")
async def root():
    return {"status": "ok", "app": "VenFlo API"}


@app.get("/health")
async def health():
    return {"status": "healthy", "env": settings.ENV}
