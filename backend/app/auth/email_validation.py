"""Strict email validation shared across account creation endpoints."""

import re

_LOCAL_PART_RE = re.compile(r"^[A-Za-z0-9._+-]+$")
_DOMAIN_LABEL_RE = re.compile(r"^[A-Za-z0-9-]+$")
_TLD_RE = re.compile(r"^[A-Za-z]{2,}$")


def validate_strict_email(raw: str) -> str:
    """Validate email syntax and return the normalized (trimmed) email, or raise ValueError."""
    email = str(raw).strip()
    if not email or len(email) > 254 or any(ch.isspace() for ch in email):
        raise ValueError("Invalid email address.")

    parts = email.split("@")
    if len(parts) != 2:
        raise ValueError("Invalid email address.")

    local, domain = parts
    if (
        not local
        or len(local) > 64
        or not _LOCAL_PART_RE.match(local)
        or local.startswith(".")
        or local.endswith(".")
        or ".." in local
    ):
        raise ValueError("Invalid email address.")

    if not domain or len(domain) > 253 or "." not in domain:
        raise ValueError("Invalid email address.")

    labels = domain.split(".")
    for label in labels:
        if (
            not label
            or len(label) > 63
            or not _DOMAIN_LABEL_RE.match(label)
            or label.startswith("-")
            or label.endswith("-")
        ):
            raise ValueError("Invalid email address.")

    if not _TLD_RE.match(labels[-1]):
        raise ValueError("Invalid email address.")

    return email
