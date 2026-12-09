"""
Firebase Auth middleware for FastAPI.

Usage:
    @router.get("/protected")
    async def endpoint(current_user = Depends(get_current_user)):
        ...

    @router.delete("/admin-only")
    async def admin_endpoint(current_user = Depends(require_admin)):
        ...
"""

import os
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
import anyio
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select
from app.models import User
from app.config import settings
from app.auth.security import read_session
from database import get_db

logger = logging.getLogger(__name__)

# Firebase Admin SDK — lazy init (works in dev without credentials for testing)
_firebase_app = None
_BACKEND_ROOT = Path(__file__).resolve().parents[2]


def _resolve_credentials_path(raw_path: str) -> str:
    if not raw_path:
        return ""
    candidate = Path(raw_path)
    if candidate.exists():
        return str(candidate)
    rel = _BACKEND_ROOT / raw_path
    if rel.exists():
        return str(rel)
    return raw_path


def _get_firebase_auth():
    """Lazy-init Firebase Admin SDK.

    Supports either an inline JSON string (``FIREBASE_CREDENTIALS_JSON``) or
    a file path (``FIREBASE_CREDENTIALS``). Falls back to a no-op in dev mode
    — but NEVER in production. The dev fallback treats the bearer token as the
    user's UID verbatim, so allowing it to engage in production would mean no
    authentication at all.
    """
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app

    # Read via pydantic-settings, NOT os.getenv: settings are loaded from the
    # .env file into the Settings object and are never exported to os.environ,
    # so os.getenv("FIREBASE_CREDENTIALS") always returned "" and silently
    # forced every deployment into the dev bypass below.
    creds_json = settings.FIREBASE_CREDENTIALS_JSON or os.getenv("FIREBASE_CREDENTIALS_JSON", "")
    creds_path = _resolve_credentials_path(
        settings.FIREBASE_CREDENTIALS or os.getenv("FIREBASE_CREDENTIALS", "")
    )

    if creds_json.strip():
        import firebase_admin
        from firebase_admin import credentials
        try:
            _firebase_app = firebase_admin.get_app()
        except ValueError:
            cred = credentials.Certificate(json.loads(creds_json))
            _firebase_app = firebase_admin.initialize_app(cred)
        return _firebase_app

    if creds_path and os.path.exists(creds_path):
        import firebase_admin
        from firebase_admin import credentials
        try:
            _firebase_app = firebase_admin.get_app()
        except ValueError:
            cred = credentials.Certificate(creds_path)
            _firebase_app = firebase_admin.initialize_app(cred)
        return _firebase_app

    if settings.ENV == "production":
        raise RuntimeError(
            "FIREBASE_CREDENTIALS is unset or points at a missing file "
            f"({creds_path!r}) while ENV=production. Refusing to start the "
            "dev authentication bypass, which would accept any bearer token "
            "as a user ID."
        )

    # Dev fallback — no Firebase, tokens are accepted as-is
    return None


def is_firebase_configured() -> bool:
    """Return True when Firebase Admin SDK is initialized and verifying ID tokens."""
    return _get_firebase_auth() is not None


def get_firebase_auth_module():
    """Return ``firebase_admin.auth`` when Firebase is configured, else ``None``."""
    if _get_firebase_auth() is None:
        return None
    from firebase_admin import auth as firebase_auth
    return firebase_auth


def verify_firebase_token(token: str, check_revoked: bool = True) -> dict:
    """Verify a Firebase ID token and return its decoded claims.

    Raises HTTP 401 when the token is invalid, expired, or revoked.
    """
    fb_auth = get_firebase_auth_module()
    if fb_auth is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase authentication is not configured on this server.",
        )
    try:
        # Tolerate minor local-vs-Google clock drift (Firebase allows 0-60s) so
        # freshly issued tokens aren't rejected as "Token used too early".
        return fb_auth.verify_id_token(
            token,
            check_revoked=check_revoked,
            clock_skew_seconds=60,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Firebase token verification failed (%s): %s", type(exc).__name__, exc)
        revoked_err = getattr(fb_auth, "RevokedIdTokenError", None)
        if revoked_err and isinstance(exc, revoked_err):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has been revoked. Please sign in again.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )


security = HTTPBearer(auto_error=False)


def build_blocked_payload(user: User) -> dict:
    blocked_at = getattr(user, "User_BlockedAt", None)
    blocked_until = getattr(user, "User_BlockedUntil", None)
    reason = getattr(user, "User_BlockReason", None)
    notes = getattr(user, "User_BlockNotes", None)
    return {
        "code": "ACCOUNT_BLOCKED",
        "message": "Your account has been suspended.",
        "reason": reason or "Access suspended by an administrator.",
        "notes": notes,
        "blockedAt": blocked_at.isoformat() if blocked_at else None,
        "blockedUntil": blocked_until.isoformat() if blocked_until else None,
        "isPermanent": blocked_until is None,
    }


async def check_or_expire_block(user: User, db: AsyncSession) -> dict | None:
    """Return a structured block payload if the user is still blocked.

    If a timed block has expired, automatically restore the account to active.
    """
    if user.User_Status != "blocked":
        return None
    blocked_until = getattr(user, "User_BlockedUntil", None)
    if blocked_until is not None:
        now_utc = datetime.now(timezone.utc)
        until_utc = blocked_until.replace(tzinfo=timezone.utc) if blocked_until.tzinfo is None else blocked_until
        if until_utc <= now_utc:
            from app.system_log import write_log

            user.User_Status = "active"
            user.User_BlockReason = None
            user.User_BlockNotes = None
            user.User_BlockedAt = None
            user.User_BlockedUntil = None
            user.User_BlockedBy = None
            write_log(
                db,
                severity="info",
                module="Manage Accounts",
                event=f"Account block expired — '{user.User_Email}'",
                subject=user.User_ID,
                detail="Timed suspension expired; account restored to active.",
            )
            await db.commit()
            return None
    return build_blocked_payload(user)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: AsyncSession = Depends(get_db),
    request: Request = None,
) -> User:
    """
    Verify Firebase ID token from Authorization header and return the User ORM object.

    In dev mode (no FIREBASE_CREDENTIALS), accepts the token as the user's
    Firebase UID directly for local testing.
    """
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing authorization header")

    token = credentials.credentials

    # Admin sessions are signed tokens issued only after the password and the
    # clock-code challenge. Try those first; a raw Firebase UID falls through.
    session_user_id = read_session(token)
    if session_user_id is not None:
        result = await db.execute(select(User).where(User.User_ID == session_user_id))
        user = result.scalar_one_or_none()
    else:
        firebase_uid: str | None = None
        decoded_email: str | None = None
        decoded_email_verified = False

        # Outside the try: a production misconfiguration must surface as itself,
        # not be laundered into a misleading "invalid token" 401.
        fb = _get_firebase_auth()

        if fb is not None:
            decoded = await anyio.to_thread.run_sync(
                lambda: verify_firebase_token(token, check_revoked=False)
            )
            firebase_uid = decoded.get("uid")
            raw_email = (decoded.get("email") or "").strip()
            decoded_email = raw_email or None
            decoded_email_verified = bool(decoded.get("email_verified"))
        else:
            # Dev mode only (ENV != production, enforced above) — treat the
            # token as the Firebase UID directly.
            firebase_uid = token

        if not firebase_uid:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Could not extract user from token")

        result = await db.execute(select(User).where(User.User_FirebaseUID == firebase_uid))
        user = result.scalar_one_or_none()

        # Sync verified Firebase email updates back into PostgreSQL once the
        # user completes Firebase's verifyBeforeUpdateEmail link.
        if (
            user is not None
            and decoded_email
            and decoded_email_verified
            and decoded_email.lower() != (user.User_Email or "").strip().lower()
        ):
            conflict = await db.execute(
                select(User.User_ID).where(
                    func.lower(User.User_Email) == decoded_email.lower(),
                    User.User_ID != user.User_ID,
                )
            )
            if conflict.scalar_one_or_none() is None:
                user.User_Email = decoded_email
                await db.commit()

        # A raw UID is not strong enough for the admin surface. Admins must
        # complete the password + clock-code challenge, which issues the signed
        # session token handled above.
        if user is not None and user.User_Type == "admin":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Admin accounts must sign in with a password and time code.",
            )

    if user is None:
        # 401, not 404: a distinct "user not found" reply would let an
        # unauthenticated caller probe which UIDs exist.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )

    blocked = await check_or_expire_block(user, db)
    if blocked is not None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=blocked)

    if user.User_Tier == "premium" and user.User_Type != "admin":
        try:
            from app.billing.expiry import reconcile_subscription_expiry

            await reconcile_subscription_expiry(user, db)
        except Exception as exc:
            logger.debug("Subscription expiry check skipped: %s", exc)

    if request is not None:
        request.state.current_user = user
    from app.gemini_usage import set_gemini_user_id
    set_gemini_user_id(user.User_ID)
    return user


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Guard: only allow admin users."""
    if current_user.User_Type != "admin" and getattr(current_user, "User_Role", None) != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return current_user



def require_premium(current_user: User = Depends(get_current_user)) -> User:
    """Guard: only allow premium users. Raises 402 Payment Required.

    The Free/Premium split is the KB feature matrix
    (22-chapter3-storyboard.md): a free account gets manual layout, the
    standard asset library and the real-time compliance auditor, but not
    AI venue capture, the heuristic solver, AI auto-fix, crowd simulation,
    flow analytics or the preliminary RA 9514 report export.

    402 rather than 403: the account is authenticated and permitted, it
    simply has not paid for this feature. The client keys its upgrade
    prompt off that status, so the distinction is load-bearing.
    """
    if current_user.User_Tier != "premium":
        raise HTTPException(
            status_code=402,
            detail="Premium subscription required. Upgrade your plan to access this feature.",
        )
    return current_user
