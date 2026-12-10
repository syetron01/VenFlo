"""
Auth endpoints — register, login, profile, preferences, Firebase token verification.
Prefix: /auth
"""

import json
from datetime import datetime, timezone
from fastapi import APIRouter, Body, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr, field_validator
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select
from app.models import User
from app.schemas import (
    UserOut, UserUpdate, PreferencesUpdate,
)
from app.auth.email_validation import validate_strict_email
from app.auth.middleware import (
    check_or_expire_block,
    get_current_user,
    get_firebase_auth_module,
    is_firebase_configured,
    require_admin,
    security,
    verify_firebase_token,
)
from app.auth.security import (
    accepted_time_codes, generate_totp_secret, hash_admin_password,
    issue_challenge, issue_session, password_matches, read_challenge,
    totp_provisioning_uri, verify_totp,
)
from app.auth.throttle import auth_throttle, block_status_throttle
from app.config import settings
from app.legal import CURRENT_TERMS_VERSION
from app.system_log import client_ip_from_request, write_log
from database import get_db

router = APIRouter(prefix="/auth", tags=["auth"])

PLACEHOLDER_UID_PREFIXES = ("firebase-uid-", "dev-uid-", "invite-")


class RegisterBody(BaseModel):
    firebase_uid: str | None = None
    id_token: str | None = None
    first_name: str
    last_name: str
    email: EmailStr
    terms_version: str | None = None

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: EmailStr) -> str:
        return validate_strict_email(str(value))


class LoginBody(BaseModel):
    firebase_uid: str | None = None
    id_token: str | None = None


class DevLoginBody(BaseModel):
    email: str
    password: str | None = None


class DevLoginResponse(BaseModel):
    token: str | None = None
    requires_2fa: bool = False
    challenge_token: str | None = None
    user: UserOut


class TwoFAVerifyBody(BaseModel):
    challenge_token: str
    code: str


class TokenResponse(BaseModel):
    token: str
    user: UserOut


# ---- Auth capabilities ----
@router.get("/config")
async def auth_config():
    """Report which authentication modes and system status flags are active."""
    from app.admin.router import get_maintenance_mode

    return {
        "firebase_enabled": is_firebase_configured(),
        "dev_login_enabled": settings.ENV != "production",
        "maintenance_mode": get_maintenance_mode(),
    }


# ---- Register ----
@router.post("/register", response_model=UserOut, status_code=201)
async def register(
    body: RegisterBody,
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: AsyncSession = Depends(get_db),
):
    """Create a new planner account backed by a Firebase Auth user."""
    email_norm = str(body.email).strip().lower()

    if is_firebase_configured():
        token = body.id_token or (credentials.credentials if credentials else None)
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Firebase ID token required for registration.",
            )
        decoded = verify_firebase_token(token, check_revoked=False)
        firebase_uid = decoded.get("uid")
        if not firebase_uid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not extract user from token.",
            )
        token_email = (decoded.get("email") or "").strip().lower()
        if token_email and token_email != email_norm:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Email does not match the authenticated Firebase account.",
            )
    else:
        firebase_uid = body.firebase_uid or (credentials.credentials if credentials else None)
        if not firebase_uid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="firebase_uid is required when Firebase is not configured.",
            )

    existing = await db.execute(select(User).where(func.lower(User.User_Email) == email_norm))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    existing_uid = await db.execute(select(User).where(User.User_FirebaseUID == firebase_uid))
    if existing_uid.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Firebase account already registered")

    accepted_terms_version = (body.terms_version or "").strip() or CURRENT_TERMS_VERSION
    now_utc = datetime.now(timezone.utc)
    user = User(
        User_FirebaseUID=firebase_uid,
        User_FirstName=body.first_name.strip(),
        User_LastName=body.last_name.strip(),
        User_Email=str(body.email).strip(),
        User_Type="planner",
        User_Tier="free",
        User_Status="active",
        User_TermsVersion=accepted_terms_version,
        User_TermsAcceptedAt=now_utc,
        User_LastLogin=now_utc,
        User_Preferences={
            "language": "en", "timezone": "Asia/Manila",
            "dateFormat": "Mon D, YYYY", "units": "metric",
            "realTimeAuditor": True,
            "notifications": {"push": True, "sms": False},
            "theme": "navy",
        },
    )
    db.add(user)
    # Flush so the new row has an ID the audit entry can point at as its subject.
    await db.flush()
    write_log(db, severity="info", module="Account", event="Account created",
              source=user.User_ID, subject=user.User_ID,
              detail="Self-registered via Firebase Auth as Event Planner" if is_firebase_configured() else "Self-registered via web as Event Planner")
    await db.commit()
    await db.refresh(user)
    return _user_to_response(user)


class BlockStatusBody(BaseModel):
    email: EmailStr


@router.post("/block-status")
async def get_block_status(
    body: BlockStatusBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Return suspension details if the email belongs to a currently blocked account."""
    ip = client_ip_from_request(request) or "unknown"
    block_status_throttle.check("block-status", ip)
    block_status_throttle.record_failure("block-status", ip)
    result = await db.execute(
        select(User).where(func.lower(User.User_Email) == str(body.email).strip().lower())
    )
    user = result.scalar_one_or_none()
    if not user:
        return {"blocked": False, "block": None}
    blocked = await check_or_expire_block(user, db)
    if blocked is None:
        return {"blocked": False, "block": None}
    return {"blocked": True, "block": blocked}


# ---- Login ----
@router.post("/login", response_model=DevLoginResponse)
async def login(
    request: Request,
    body: LoginBody | None = Body(default=None),
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: AsyncSession = Depends(get_db),
):
    """Authenticate an existing VenFlo account using a verified Firebase ID token.

    For pre-existing or seeded demo accounts whose ``User_FirebaseUID`` still
    holds a placeholder prefix (``firebase-uid-``, ``dev-uid-``, ``invite-``),
    or when the Firebase token carries a verified email matching ``User_Email``,
    this endpoint automatically links the real Firebase UID on first sign-in.
    """
    if is_firebase_configured():
        # The API client may attach a saved session token to the request.
        token = (body.id_token if body else None) or (credentials.credentials if credentials else None)
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Firebase ID token required.",
            )
        decoded = verify_firebase_token(token, check_revoked=True)
        firebase_uid = decoded.get("uid")
        if not firebase_uid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not extract user from token.",
            )
        token_email = (decoded.get("email") or "").strip().lower()
        email_verified = bool(decoded.get("email_verified"))

        result = await db.execute(select(User).where(User.User_FirebaseUID == firebase_uid))
        user = result.scalar_one_or_none()

        if user is None and token_email:
            email_result = await db.execute(select(User).where(func.lower(User.User_Email) == token_email))
            candidate = email_result.scalar_one_or_none()
            if candidate is not None and (
                email_verified or candidate.User_FirebaseUID.startswith(PLACEHOLDER_UID_PREFIXES)
            ):
                old_uid = candidate.User_FirebaseUID
                candidate.User_FirebaseUID = firebase_uid
                write_log(
                    db,
                    severity="info",
                    module="Account",
                    event="Firebase UID linked",
                    source=candidate.User_ID,
                    subject=candidate.User_ID,
                    detail=f"Linked {old_uid} -> {firebase_uid}",
                )
                user = candidate

        issued_token = token
    else:
        if settings.ENV == "production":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Firebase authentication is not configured.",
            )
        firebase_uid = (body.firebase_uid if body else None) or (credentials.credentials if credentials else None)
        if not firebase_uid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="firebase_uid is required.",
            )
        result = await db.execute(select(User).where(User.User_FirebaseUID == firebase_uid))
        user = result.scalar_one_or_none()
        issued_token = firebase_uid

    if not user:
        raise HTTPException(status_code=404, detail="Account not found. Please register first.")
    blocked = await check_or_expire_block(user, db)
    if blocked is not None:
        write_log(
            db,
            severity="warning",
            module="Security",
            event=f"Blocked login attempt — '{user.User_Email}'",
            subject=user.User_ID,
            ip=client_ip_from_request(request),
        )
        await db.commit()
        raise HTTPException(status_code=403, detail=blocked)

    if user.User_Type == "admin":
        await db.commit()
        return DevLoginResponse(
            requires_2fa=True,
            challenge_token=issue_challenge(user.User_ID),
            user=_user_to_response(user),
        )

    user.User_LastLogin = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(user)
    return DevLoginResponse(token=issued_token, requires_2fa=False, user=_user_to_response(user))


# ---- Dev Login (no Firebase required) ----
@router.post("/dev-login", response_model=DevLoginResponse)
async def dev_login(
    body: DevLoginBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Sign in without Firebase in local development.

    Non-admin accounts keep the original email-only path. The admin account
    requires the configured password and then a second step: the clock code
    derived from the current Asia/Manila time.
    """
    if settings.ENV == "production":
        raise HTTPException(
            status_code=404, detail="Not found."
        )
    result = await db.execute(select(User).where(func.lower(User.User_Email) == body.email.strip().lower()))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found. Please register first.")
    blocked = await check_or_expire_block(user, db)
    if blocked is not None:
        write_log(
            db,
            severity="warning",
            module="Security",
            event=f"Blocked login attempt — '{user.User_Email}'",
            subject=user.User_ID,
            ip=client_ip_from_request(request),
        )
        await db.commit()
        raise HTTPException(status_code=403, detail=blocked)

    if user.User_Type == "admin":
        ip = client_ip_from_request(request) or "unknown"
        email_key = user.User_Email.lower()
        auth_throttle.check("admin-login-ip", ip)
        auth_throttle.check("admin-login-email", email_key)
        stored_hash = parse_json(user.User_Preferences).get("admin_password_hash")
        if not password_matches(body.password, stored_hash):
            auth_throttle.record_failure("admin-login-ip", ip)
            auth_throttle.record_failure("admin-login-email", email_key)
            write_log(
                db,
                severity="warning",
                module="Security",
                event=f"Failed admin password — '{user.User_Email}'",
                subject=user.User_ID,
                detail="Auth: invalid administrator password",
                ip=client_ip_from_request(request),
            )
            await db.commit()
            raise HTTPException(status_code=401, detail="Incorrect email or password.")
        auth_throttle.record_success("admin-login-ip", ip)
        auth_throttle.record_success("admin-login-email", email_key)
        return DevLoginResponse(
            requires_2fa=True,
            challenge_token=issue_challenge(user.User_ID),
            user=_user_to_response(user),
        )

    # Update last login
    user.User_LastLogin = datetime.now(timezone.utc)
    await db.commit()

    return DevLoginResponse(token=user.User_FirebaseUID, user=_user_to_response(user))


@router.post("/2fa/verify", response_model=TokenResponse)
async def verify_time_code(
    body: TwoFAVerifyBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Second step for admin sign-in: validate the current clock code."""
    user_id = read_challenge(body.challenge_token)
    if user_id is None:
        raise HTTPException(
            status_code=401,
            detail="This sign-in attempt expired. Enter your password again.",
        )

    result = await db.execute(select(User).where(User.User_ID == user_id))
    user = result.scalar_one_or_none()
    if user is None or user.User_Status == "blocked" or user.User_Type != "admin":
        raise HTTPException(
            status_code=401,
            detail="This sign-in attempt expired. Enter your password again.",
        )

    ip = client_ip_from_request(request) or "unknown"
    auth_throttle.check("admin-2fa-ip", ip)
    auth_throttle.check("admin-2fa-user", str(user.User_ID))
    prefs = parse_json(user.User_Preferences)
    totp_secret = prefs.get("admin_totp_secret")
    code_valid = (
        verify_totp(totp_secret, body.code)
        if totp_secret
        else body.code.strip() in accepted_time_codes()
    )
    if not code_valid:
        auth_throttle.record_failure("admin-2fa-ip", ip)
        auth_throttle.record_failure("admin-2fa-user", str(user.User_ID))
        write_log(
            db,
            severity="warning",
            module="Security",
            event=f"Failed admin 2FA verification — '{user.User_Email}'",
            subject=user.User_ID,
            detail=f"Method: {'TOTP' if totp_secret else 'Clock fallback'}",
            ip=client_ip_from_request(request),
        )
        await db.commit()
        raise HTTPException(
            status_code=401,
            detail="That code is incorrect or has expired.",
        )

    auth_throttle.record_success("admin-2fa-ip", ip)
    auth_throttle.record_success("admin-2fa-user", str(user.User_ID))
    user.User_LastLogin = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(user)

    return TokenResponse(token=issue_session(user.User_ID), user=_user_to_response(user))


@router.get("/2fa/info")
async def two_factor_info(current_user: User = Depends(require_admin)):
    """Admin-only description of the clock-code derivation.

    Kept out of the public web bundle so the challenge screen reads as an
    ordinary one-time code to anyone without an administrator session.
    """
    return {
        "timezone": "Asia/Manila",
        "rule": "hour + minutes + day, 12-hour clock without AM/PM",
        "example": "3:56 on Nov 3 is 3563",
    }


class TwoFACodeBody(BaseModel):
    code: str


@router.get("/2fa/status")
async def two_factor_status(current_user: User = Depends(require_admin)):
    """Return whether RFC 6238 Authenticator TOTP is enrolled for System Admin."""
    prefs = parse_json(current_user.User_Preferences)
    enrolled = bool(prefs.get("admin_totp_secret"))
    return {
        "enabled": enrolled,
        "mode": "totp" if enrolled else "fallback",
        "enrolled_at": prefs.get("admin_totp_enrolled_at") if enrolled else None,
    }


@router.post("/2fa/setup")
async def setup_totp_2fa(
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Generate a pending TOTP secret & otpauth URI for QR enrollment."""
    secret = generate_totp_secret()
    prefs = dict(parse_json(current_user.User_Preferences))
    prefs["admin_totp_pending_secret"] = secret
    current_user.User_Preferences = prefs
    await db.commit()
    return {
        "secret": secret,
        "otpauth_uri": totp_provisioning_uri(secret, current_user.User_Email, issuer="VenFlo"),
    }


@router.post("/2fa/confirm")
async def confirm_totp_2fa(
    body: TwoFACodeBody,
    request: Request,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Verify the first 6-digit Authenticator code and enforce TOTP 2FA on admin sign-in."""
    prefs = dict(parse_json(current_user.User_Preferences))
    pending = prefs.get("admin_totp_pending_secret")
    if not pending:
        raise HTTPException(status_code=400, detail="Start authenticator setup first.")
    if not verify_totp(pending, body.code):
        raise HTTPException(
            status_code=400,
            detail="Invalid 6-digit authenticator code. Check your app and try again.",
        )

    enrolled_at = datetime.now(timezone.utc).isoformat()
    prefs["admin_totp_secret"] = pending
    prefs.pop("admin_totp_pending_secret", None)
    prefs["admin_totp_enrolled_at"] = enrolled_at
    current_user.User_Preferences = prefs
    current_user.User_2FAEnabled = True
    write_log(
        db,
        severity="warning",
        module="Security",
        event="Authenticator 2FA enabled for System Admin",
        source=current_user.User_ID,
        subject=current_user.User_ID,
        detail="Method: RFC 6238 Authenticator App (TOTP)",
        ip=client_ip_from_request(request),
    )
    await db.commit()
    return {"enabled": True, "mode": "totp", "enrolled_at": enrolled_at}


@router.post("/2fa/disable")
async def disable_totp_2fa(
    body: TwoFACodeBody,
    request: Request,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Reset enrolled Authenticator 2FA after confirming the current 6-digit code."""
    prefs = dict(parse_json(current_user.User_Preferences))
    secret = prefs.get("admin_totp_secret")
    if not secret:
        raise HTTPException(status_code=400, detail="Authenticator 2FA is not currently enrolled.")
    if not verify_totp(secret, body.code):
        raise HTTPException(status_code=401, detail="Invalid 6-digit authenticator code.")

    prefs.pop("admin_totp_secret", None)
    prefs.pop("admin_totp_pending_secret", None)
    prefs.pop("admin_totp_enrolled_at", None)
    current_user.User_Preferences = prefs
    write_log(
        db,
        severity="warning",
        module="Security",
        event="Authenticator 2FA reset for System Admin",
        source=current_user.User_ID,
        subject=current_user.User_ID,
        detail="Method: RFC 6238 Authenticator App (TOTP) · Reverted to fallback",
        ip=client_ip_from_request(request),
    )
    await db.commit()
    return {"enabled": False, "mode": "fallback", "enrolled_at": None}


class AdminPasswordChangeBody(BaseModel):
    current_password: str | None = None
    new_password: str | None = None
    firebase_updated: bool = False


@router.post("/admin/change-password")
async def change_admin_password(
    body: AdminPasswordChangeBody,
    request: Request,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Change the System Admin password (dev mode) or record audit log after Firebase update."""
    if is_firebase_configured() and body.firebase_updated:
        write_log(
            db,
            severity="warning",
            module="Security",
            event="System Admin password changed",
            source=current_user.User_ID,
            subject=current_user.User_ID,
            detail="Provider: Firebase Auth",
            ip=client_ip_from_request(request),
        )
        await db.commit()
        return {"status": "ok"}

    current_pw = body.current_password or ""
    new_pw = body.new_password or ""
    if not current_pw or not new_pw:
        raise HTTPException(status_code=422, detail="Current and new passwords are required.")
    if len(new_pw) < 8 or not any(c.isalpha() for c in new_pw) or not any(c.isdigit() for c in new_pw):
        raise HTTPException(
            status_code=422,
            detail="New password must be at least 8 characters and include a letter and a number.",
        )
    if new_pw == current_pw:
        raise HTTPException(status_code=422, detail="New password must be different from the current password.")

    prefs = dict(parse_json(current_user.User_Preferences))
    stored_hash = prefs.get("admin_password_hash")
    if not password_matches(current_pw, stored_hash):
        raise HTTPException(status_code=401, detail="Current password is incorrect.")

    prefs["admin_password_hash"] = hash_admin_password(new_pw)
    current_user.User_Preferences = prefs
    write_log(
        db,
        severity="warning",
        module="Security",
        event="System Admin password changed",
        source=current_user.User_ID,
        subject=current_user.User_ID,
        detail="Provider: Local dev PBKDF2",
        ip=client_ip_from_request(request),
    )
    await db.commit()
    return {"status": "ok"}


# ---- Profile ----
@router.get("/me", response_model=UserOut)
async def get_profile(current_user: User = Depends(get_current_user)):
    return _user_to_response(current_user)


@router.put("/me", response_model=UserOut)
async def update_profile(
    data: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    changed = []
    if 'User_Avatar' in data.model_fields_set and data.User_Avatar != current_user.User_Avatar:
        current_user.User_Avatar = data.User_Avatar
        changed.append('avatar')
    if data.User_FirstName is not None and data.User_FirstName != current_user.User_FirstName:
        current_user.User_FirstName = data.User_FirstName
        changed.append("first name")
    if data.User_LastName is not None and data.User_LastName != current_user.User_LastName:
        current_user.User_LastName = data.User_LastName
        changed.append("last name")
    if data.User_Email is not None and data.User_Email.strip().lower() != (current_user.User_Email or "").strip().lower():
        if is_firebase_configured() and current_user.User_Type != "admin":
            raise HTTPException(
                status_code=400,
                detail="Changing your email requires verification. Send a verification link to your new email address first.",
            )
        normalized_email = data.User_Email.strip()
        existing = await db.execute(
            select(User).where(
                func.lower(User.User_Email) == normalized_email.lower(),
                User.User_ID != current_user.User_ID,
            )
        )
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Email already in use")
        current_user.User_Email = normalized_email
        changed.append("email")
    if data.User_Company is not None and data.User_Company != current_user.User_Company:
        current_user.User_Company = data.User_Company
        changed.append("company")
    if changed:
        write_log(db, severity="info", module="Account", event="Profile updated",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"Fields: {', '.join(changed)}")
    await db.commit()
    await db.refresh(current_user)
    return _user_to_response(current_user)


# ---- Password (server-configured for the admin) ----
@router.put("/me/password")
async def change_password():
    """The admin password is configuration in this build, not database state."""
    raise HTTPException(
        status_code=501,
        detail="Planner passwords are managed via Firebase Auth; the admin password is set via ADMIN_PASSWORD.",
    )


# ---- Preferences ----
@router.get("/me/preferences")
async def get_preferences(current_user: User = Depends(get_current_user)):
    return parse_json(current_user.User_Preferences)


@router.put("/me/preferences")
async def update_preferences(
    data: PreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # dict(...) matters: parse_json hands back the ORM's own dict object for a
    # JSONB column, so mutating it and reassigning the same object leaves
    # SQLAlchemy seeing "no change" and silently skips the UPDATE. A copy gives
    # the attribute a new object to record.
    prefs = dict(parse_json(current_user.User_Preferences))
    for key, val in data.model_dump(exclude_unset=True).items():
        if val is not None:
            prefs[key] = val
    current_user.User_Preferences = prefs
    await db.commit()
    return prefs


# ---- Tier ----
@router.post("/me/upgrade-tier")
async def upgrade_tier(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upgrade the current user from free to premium.

    DEV-ONLY self-service. There is no payment or approval step, so in
    production this would let any free account defeat every `require_premium`
    gate and the free-tier project cap with a single POST. Real billing must
    land before this can be enabled outside development.
    """
    if settings.ENV == "production":
        raise HTTPException(
            status_code=501,
            detail="Self-service upgrade is not available. Billing integration pending.",
        )
    current_user.User_Tier = "premium"
    write_log(db, severity="info", module="Account", event="Upgraded to Premium",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail="Self-service upgrade (development mode; no billing)")
    await db.commit()
    return {"detail": "Upgraded to premium", "tier": "premium"}


# ---- Sessions (Firebase refresh token revocation) ----
@router.get("/me/sessions")
async def list_sessions(current_user: User = Depends(get_current_user)):
    raise HTTPException(
        status_code=501,
        detail="Per-device session listing is not supported; use Revoke All Sessions to sign out all devices.",
    )


@router.delete("/me/sessions")
async def revoke_sessions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    fb_auth = get_firebase_auth_module()
    if fb_auth is None:
        raise HTTPException(
            status_code=501,
            detail="Session revocation requires Firebase Auth to be configured.",
        )
    try:
        fb_auth.revoke_refresh_tokens(current_user.User_FirebaseUID)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Could not revoke Firebase sessions: {exc}",
        )
    write_log(
        db,
        severity="info",
        module="Account",
        event="Sessions revoked",
        source=current_user.User_ID,
        subject=current_user.User_ID,
        detail="Revoked all Firebase refresh tokens",
    )
    await db.commit()
    return {"detail": "All active sessions have been revoked."}


# ---- Helper ----
def parse_json(value, default=None):
    """Tolerate both JSONB (asyncpg returns dict) and TEXT (str) columns."""
    if value is None:
        return default if default is not None else {}
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default if default is not None else {}


def _public_preferences(raw) -> dict:
    prefs = dict(parse_json(raw))
    prefs.pop("admin_password_hash", None)
    prefs.pop("admin_totp_secret", None)
    prefs.pop("admin_totp_pending_secret", None)
    return prefs


def _user_to_response(user: User) -> dict:
    """Convert ORM User to dict matching mockData.js shape."""
    return {
        "User_ID": user.User_ID,
        "User_FirebaseUID": user.User_FirebaseUID,
        "User_FirstName": user.User_FirstName,
        "User_LastName": user.User_LastName,
        "User_Email": user.User_Email,
        "User_Type": user.User_Type,
        "User_Tier": user.User_Tier,
        "User_Company": user.User_Company,
        "User_Status": user.User_Status,
        "User_TermsVersion": getattr(user, "User_TermsVersion", None),
        "User_TermsAcceptedAt": (
            user.User_TermsAcceptedAt.isoformat()
            if getattr(user, "User_TermsAcceptedAt", None)
            else None
        ),
        "User_2FAEnabled": user.User_2FAEnabled,
        "User_Avatar": user.User_Avatar,
        "User_CreatedAt": user.User_CreatedAt.isoformat() if user.User_CreatedAt else None,
        "User_LastLogin": user.User_LastLogin.isoformat() if user.User_LastLogin else None,
        "User_Preferences": _public_preferences(user.User_Preferences),
    }
