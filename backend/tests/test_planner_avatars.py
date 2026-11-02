import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError
from app.schemas import UserUpdate
from app.auth import router as auth


def user():
    return SimpleNamespace(User_ID=7, User_FirebaseUID='test', User_FirstName='Alex',
        User_LastName='Reyes', User_Email='alex@example.com', User_Type='planner',
        User_Tier='free', User_Company='', User_Status='active', User_2FAEnabled=False,
        User_Avatar='planner-director', User_CreatedAt=None, User_LastLogin=None, User_Preferences={})


def test_all_bundled_avatars_are_supported_and_match_on_both_clients(monkeypatch):
    root = Path(__file__).resolve().parents[2]
    web = json.loads((root / 'venflo-web/src/data/plannerAvatars.json').read_text())
    mobile = json.loads((root / 'venflo-mobile/src/data/plannerAvatars.json').read_text())
    assert web == mobile
    assert len(web) == len({a['id'] for a in web}) == 12
    monkeypatch.setattr(auth, 'write_log', lambda *args, **kwargs: None)
    account, db = user(), SimpleNamespace(commit=AsyncMock(), refresh=AsyncMock())
    for avatar in web:
        result = asyncio.run(auth.update_profile(UserUpdate(User_Avatar=avatar['id']), account, db))
        assert result['User_Avatar'] == account.User_Avatar == avatar['id']
    assert db.commit.await_count == 12


@pytest.mark.parametrize('value', ['https://example.com/photo.png', 'data:image/svg+xml,evil', 'planner-unknown', ''])
def test_profile_rejects_photos_and_unknown_avatars(value):
    with pytest.raises(ValidationError): UserUpdate(User_Avatar=value)


def test_profile_update_omission_preserves_avatar_and_null_resets_it(monkeypatch):
    monkeypatch.setattr(auth, 'write_log', lambda *args, **kwargs: None)
    account, db = user(), SimpleNamespace(commit=AsyncMock(), refresh=AsyncMock())
    asyncio.run(auth.update_profile(UserUpdate(User_Company='Events'), account, db))
    assert account.User_Avatar == 'planner-director'
    asyncio.run(auth.update_profile(UserUpdate(User_Avatar=None), account, db))
    assert account.User_Avatar is None
