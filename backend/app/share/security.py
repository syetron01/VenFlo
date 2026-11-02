"""
Token and passcode handling for public share links.

These guard an endpoint that is reachable without authentication, so the
primitives matter more here than anywhere else in the codebase.

No new dependency: PBKDF2-HMAC-SHA256 from the standard library. bcrypt or
argon2 would be preferable for user passwords, but a share passcode is a
short-lived, low-entropy secret guarding a single read-only document, and
adding a native dependency for it is not worth the install friction.
"""

import hashlib
import hmac
import secrets

# Cost parameters. 200k iterations is ~100ms on the target hardware — slow
# enough to make offline guessing of a 6-digit passcode unattractive, fast
# enough that a reviewer opening a shared link does not wait.
_ITERATIONS = 200_000
_ALGO = "pbkdf2_sha256"


def generate_token() -> str:
    """URL-safe, cryptographically random share token.

    32 bytes → 43 characters, well inside the column's VARCHAR(64). Tokens are
    the only thing standing between the public internet and a venue's floor
    plan, so they must not be guessable or derived from the project ID.
    """
    return secrets.token_urlsafe(32)


def generate_passcode() -> str:
    """Eight phone-friendly characters, sampled with the OS random source."""
    return "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(8))


def hash_passcode(passcode: str) -> str:
    """Hash a passcode as `pbkdf2_sha256$<iterations>$<salt>$<hash>`."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", passcode.encode("utf-8"), salt.encode("utf-8"), _ITERATIONS
    ).hex()
    return f"{_ALGO}${_ITERATIONS}${salt}${digest}"


def verify_passcode(passcode: str, stored: str | None) -> bool:
    """Constant-time check of a passcode against a stored hash.

    Returns False for a malformed or unknown-format hash rather than raising,
    so a corrupted row denies access instead of 500-ing on a public route.
    """
    if not stored:
        return False
    try:
        algo, iterations, salt, expected = stored.split("$", 3)
    except ValueError:
        return False
    if algo != _ALGO:
        return False
    try:
        iterations = int(iterations)
    except ValueError:
        return False
    digest = hashlib.pbkdf2_hmac(
        "sha256", (passcode or "").encode("utf-8"), salt.encode("utf-8"), iterations
    ).hex()
    # compare_digest, not ==, so response time does not leak how much of the
    # hash matched.
    return hmac.compare_digest(digest, expected)
