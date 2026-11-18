
import time

import jwt

from app.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


TEST_SECRET = "test-secret-key-for-unit-tests-2026"
WRONG_SECRET = "different-test-secret-key-for-unit-tests-2026"
CORRECT_SECRET = "correct-test-secret-key-for-unit-tests-2026"


def test_password_is_hashed_and_can_be_verified() -> None:
    password = "Example-Password-123!"
    password_hash = hash_password(password)

    assert password_hash != password
    assert verify_password(password, password_hash)
    assert not verify_password("Wrong-Password-123!", password_hash)


def test_access_token_contains_user_id() -> None:
    token = create_access_token(
        subject="test-user-123",
        secret_key=TEST_SECRET,
    )

    claims = decode_access_token(
        token,
        secret_key=TEST_SECRET,
    )

    assert claims is not None
    assert claims["sub"] == "test-user-123"


def test_access_token_rejects_wrong_secret() -> None:
    token = create_access_token(
        subject="test-user-123",
        secret_key=CORRECT_SECRET,
    )

    claims = decode_access_token(
        token,
        secret_key=WRONG_SECRET,
    )

    assert claims is None


def test_access_token_expires() -> None:
    token = create_access_token(
        subject="test-user-123",
        secret_key=TEST_SECRET,
        expires_minutes=1,
    )

    expired_token = jwt.encode(
        {
            "sub": "test-user-123",
            "iat": int(time.time()) - 120,
            "exp": int(time.time()) - 60,
        },
        TEST_SECRET,
        algorithm="HS256",
    )

    assert decode_access_token(
        expired_token,
        secret_key=TEST_SECRET,
    ) is None

    assert decode_access_token(
        token,
        secret_key=TEST_SECRET,
    ) is not None
