from unittest.mock import AsyncMock, MagicMock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.admin.router import get_db, require_admin, router as admin_router


def test_put_rules_verification_not_shadowed_by_rule_id_route():
    """PUT /admin/rules/verification must resolve to update_rule_verification,
    not /admin/rules/{rule_id} (which previously threw 422 int_parsing)."""
    app = FastAPI()
    app.include_router(admin_router)

    mock_user = MagicMock(User_ID=1, User_Role="admin")
    mock_ver = MagicMock(
        FrcSrc_ID=1,
        FrcSrc_Edition="RA 9514 — 2019 RIRR",
        FrcSrc_Url="https://bfp.gov.ph",
        FrcSrc_LastVerifiedAt=None,
        FrcSrc_VerifiedBy=1,
        FrcSrc_ReviewIntervalDays=90,
        FrcSrc_Status="verified",
        FrcSrc_Note=None,
    )
    mock_res = MagicMock()
    mock_res.scalar_one_or_none.return_value = mock_ver
    mock_db = AsyncMock()
    mock_db.execute.return_value = mock_res
    mock_db.add = MagicMock()

    app.dependency_overrides[require_admin] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: mock_db

    client = TestClient(app)
    resp = client.put(
        "/admin/rules/verification",
        json={"status": "verified", "review_interval_days": 90},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "verified"
    assert data["reviewIntervalDays"] == 90
    assert data["lastVerifiedAt"] is not None
    # Verify that FireCodeArticle promotion was also executed globally.
    assert mock_db.execute.await_count >= 2


def test_effective_article_verification_degrades_on_review_due_and_outdated():
    """Confirmed articles degrade to 'partial' when reminder days expire and 'unverified' when outdated."""
    from app.kb.router import effective_article_verification

    assert effective_article_verification("confirmed", "verified") == "confirmed"
    assert effective_article_verification("confirmed", "review_due") == "partial"
    assert effective_article_verification("confirmed", "outdated") == "unverified"
    assert effective_article_verification("partial", "outdated") == "unverified"
    # Narrative reference articles remain 'reference' regardless of global timer.
    assert effective_article_verification("reference", "review_due") == "reference"
    assert effective_article_verification("reference", "outdated") == "reference"
