"""
Tests for share-link token and passcode handling.

These guard `/share/{token}/brief`, the only unauthenticated route in the
system, so they matter more than the usual unit test.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pydantic import ValidationError  # noqa: E402
import pytest  # noqa: E402

from app.share.router import ShareCreate, SharePasscodeUpdate  # noqa: E402
from app.share.security import (  # noqa: E402
    generate_token,
    generate_passcode,
    hash_passcode,
    verify_passcode,
)


def test_generated_passcodes_are_distinct_numeric_and_hashable():
    codes = {generate_passcode() for _ in range(100)}
    assert len(codes) == 100
    assert all(len(code) == 8 and set(code) <= set('0123456789') for code in codes)
    code = codes.pop()
    assert verify_passcode(code, hash_passcode(code))


def test_share_passcode_schemas_reject_letters_and_accept_digits():
    assert ShareCreate(passcode=None).passcode is None
    assert ShareCreate(passcode="1234").passcode == "1234"
    assert SharePasscodeUpdate(passcode="0987654321").passcode == "0987654321"
    for bad in ("abcd", "12ab", "ABCD2345", "12-34"):
        with pytest.raises(ValidationError):
            ShareCreate(passcode=bad)
        with pytest.raises(ValidationError):
            SharePasscodeUpdate(passcode=bad)


class TestTokens:
    def test_tokens_are_unique(self):
        tokens = {generate_token() for _ in range(500)}
        assert len(tokens) == 500

    def test_token_fits_the_column(self):
        # Shrlk_Token is VARCHAR(64).
        assert all(len(generate_token()) <= 64 for _ in range(50))

    def test_token_has_meaningful_entropy(self):
        # 32 random bytes base64url-encoded → 43 chars.
        assert len(generate_token()) >= 43

    def test_token_is_url_safe(self):
        allowed = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
        for _ in range(50):
            assert set(generate_token()) <= allowed


class TestPasscodeHashing:
    def test_correct_passcode_verifies(self):
        assert verify_passcode("1234", hash_passcode("1234"))

    def test_wrong_passcode_rejected(self):
        assert not verify_passcode("9999", hash_passcode("1234"))

    def test_passcode_is_not_stored_in_the_clear(self):
        stored = hash_passcode("secret99")
        assert "secret99" not in stored

    def test_same_passcode_hashes_differently_each_time(self):
        # Distinct salts, so identical passcodes must not collide — otherwise
        # equal hashes would reveal that two venues share a passcode.
        assert hash_passcode("1234") != hash_passcode("1234")

    def test_hash_format_is_self_describing(self):
        algo, iterations, salt, digest = hash_passcode("1234").split("$", 3)
        assert algo == "pbkdf2_sha256"
        assert int(iterations) >= 100_000
        assert len(salt) == 32
        assert len(digest) == 64

    def test_empty_stored_hash_denies(self):
        # A link with no passcode must never be unlocked *by* a passcode check;
        # the caller decides whether a passcode is required at all.
        assert not verify_passcode("anything", None)
        assert not verify_passcode("anything", "")

    def test_malformed_hash_denies_rather_than_raising(self):
        # A corrupted row must fail closed on a public route, not 500.
        for bad in ("garbage", "pbkdf2_sha256$notanint$salt$hash", "a$b$c", "$$$"):
            assert verify_passcode("1234", bad) is False

    def test_unknown_algorithm_denies(self):
        assert not verify_passcode("1234", "md5$1000$salt$deadbeef")

    def test_empty_passcode_against_real_hash_denies(self):
        assert not verify_passcode("", hash_passcode("1234"))
