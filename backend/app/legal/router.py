"""Public endpoints serving VenFlo's canonical Terms & Conditions and Privacy Policy."""

from fastapi import APIRouter

from app.legal.documents import get_legal_document, get_legal_documents_bundle

router = APIRouter(prefix="/legal", tags=["legal"])


@router.get("/terms")
async def get_terms():
    """Return the canonical versioned Terms & Conditions."""
    return get_legal_document("terms")


@router.get("/privacy")
async def get_privacy():
    """Return the canonical versioned Privacy Policy."""
    return get_legal_document("privacy")


@router.get("/documents")
async def get_documents():
    """Return both Terms & Conditions and Privacy Policy in one payload."""
    return get_legal_documents_bundle()
