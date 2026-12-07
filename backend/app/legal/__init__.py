"""Canonical legal documents (Terms & Conditions, Privacy Policy) and metadata."""

from app.legal.documents import (
    APPEAL_EMAIL,
    CURRENT_PRIVACY_VERSION,
    CURRENT_TERMS_VERSION,
    GRACE_PERIOD_DAYS,
    STRIKE_DECAY_DAYS,
    STRIKE_LADDER,
    get_legal_document,
    get_legal_documents_bundle,
)

__all__ = [
    "APPEAL_EMAIL",
    "CURRENT_PRIVACY_VERSION",
    "CURRENT_TERMS_VERSION",
    "GRACE_PERIOD_DAYS",
    "STRIKE_DECAY_DAYS",
    "STRIKE_LADDER",
    "get_legal_document",
    "get_legal_documents_bundle",
]
