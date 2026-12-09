"""Admin password and time-derived second factor.

This deployment has no per-user password column, so the admin password lives in
configuration (``ADMIN_PASSWORD``). The second factor is read off the clock in
Asia/Manila: the 12-hour hour (no leading zero), the two-digit minute, and the
day of the month, concatenated. 3:56 on 3 November is ``3563``.

Codes are accepted for the current minute and one minute either side, so a
slow typist is not punished by a minute boundary. Both the challenge token and
the issued session token are signed with ``JWT_SECRET``; nothing is stored in
the database.
"""

from datetime import datetime, timedelta, timezone
import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from jose import JWTError, jwt

from app.config import settings

# The Philippines has no daylight saving, so a fixed offset is exact and
# avoids depending on the host's tz database.
PH_TZ = timezone(timedelta(hours=8))

CHALLENGE_SCOPE = "admin_2fa"
SESSION_SCOPE = "session"


def _signing_key() -> str:
    """Prefer JWT_SECRET; fall back to the admin password.

    The shipped default JWT_SECRET is public. If a deployment never set it,
    signing with it would make challenge and session tokens forgeable. The
    admin password is at least a secret, and both are env-overridable.
    """
    if settings.JWT_SECRET and settings.JWT_SECRET != "change-me-in-production":
        return settings.JWT_SECRET
    return settings.ADMIN_PASSWORD


_PBKDF2_PREFIX = "pbkdf2_sha256"
_PBKDF2_ITERATIONS = 200_000


def hash_admin_password(password: str) -> str:
    """Hash an admin password with PBKDF2-HMAC-SHA256 for dev-mode storage."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), _PBKDF2_ITERATIONS
    ).hex()
    return f"{_PBKDF2_PREFIX}${_PBKDF2_ITERATIONS}${salt}${digest}"


def password_matches(candidate: str | None, stored_hash: str | None = None) -> bool:
    """Constant-time comparison against stored hash (if set) or configured ADMIN_PASSWORD."""
    if not candidate:
        return False
    if stored_hash and stored_hash.startswith(f"{_PBKDF2_PREFIX}$"):
        parts = stored_hash.split("$")
        if len(parts) == 4:
            try:
                iterations = int(parts[1])
                salt, expected = parts[2], parts[3]
                actual = hashlib.pbkdf2_hmac(
                    "sha256", candidate.encode("utf-8"), salt.encode("utf-8"), iterations
                ).hex()
                return hmac.compare_digest(actual, expected)
            except (ValueError, TypeError):
                return False
    return hmac.compare_digest(candidate, settings.ADMIN_PASSWORD)


def time_code(moment: datetime) -> str:
    """Hour + minutes + day, e.g. 3:56 on 3 November -> ``3563``."""
    local = moment.astimezone(PH_TZ)
    hour = local.hour % 12 or 12
    return f"{hour}{local.minute:02d}{local.day}"


def accepted_time_codes(now: datetime | None = None) -> set[str]:
    now = now or datetime.now(timezone.utc)
    return {time_code(now + timedelta(minutes=offset)) for offset in (-1, 0, 1)}


def generate_totp_secret() -> str:
    """Generate a 160-bit Base32 secret (unpadded) compatible with Google Authenticator / Authy."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def _decode_base32_secret(secret: str) -> bytes:
    normalized = secret.strip().replace(" ", "").upper()
    pad = "=" * ((8 - len(normalized) % 8) % 8)
    return base64.b32decode(normalized + pad, casefold=True)


def totp_code(secret: str, for_time: int | None = None, step: int = 30, digits: int = 6) -> str:
    """Compute an RFC 6238 HMAC-SHA1 TOTP code."""
    key = _decode_base32_secret(secret)
    counter = int((time.time() if for_time is None else for_time) // step)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10 ** digits)).zfill(digits)


def verify_totp(secret: str | None, candidate: str | None, *, window: int = 1, for_time: int | None = None) -> bool:
    """Verify a 6-digit TOTP code in constant time within +-window 30-second steps."""
    if not secret or not candidate:
        return False
    code = candidate.strip()
    if len(code) != 6 or not code.isdigit():
        return False
    now = int(time.time() if for_time is None else for_time)
    try:
        return any(
            hmac.compare_digest(code, totp_code(secret, for_time=now + offset * 30))
            for offset in range(-window, window + 1)
        )
    except Exception:
        return False


def totp_provisioning_uri(secret: str, email: str, issuer: str = "VenFlo") -> str:
    """Build an otpauth:// URI for QR code enrollment in Authenticator apps."""
    label = quote(f"{issuer}:{email}")
    iss = quote(issuer)
    return f"otpauth://totp/{label}?secret={secret}&issuer={iss}&algorithm=SHA1&digits=6&period=30"


def issue_challenge(user_id: int) -> str:
    expires = datetime.now(timezone.utc) + timedelta(minutes=settings.ADMIN_2FA_TTL_MINUTES)
    return jwt.encode(
        {"sub": str(user_id), "scope": CHALLENGE_SCOPE, "exp": expires},
        _signing_key(),
        algorithm=settings.JWT_ALGORITHM,
    )


def read_challenge(token: str) -> int | None:
    return _read_user_id(token, CHALLENGE_SCOPE)


def issue_session(user_id: int) -> str:
    expires = datetime.now(timezone.utc) + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    return jwt.encode(
        {"sub": str(user_id), "scope": SESSION_SCOPE, "exp": expires},
        _signing_key(),
        algorithm=settings.JWT_ALGORITHM,
    )


def read_session(token: str) -> int | None:
    return _read_user_id(token, SESSION_SCOPE)


def _read_user_id(token: str, scope: str) -> int | None:
    try:
        claims = jwt.decode(token, _signing_key(), algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None
    if claims.get("scope") != scope:
        return None
    try:
        return int(claims["sub"])
    except (KeyError, TypeError, ValueError):
        return None
