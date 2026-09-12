from datetime import datetime, timedelta, timezone

import jwt
from jwt.exceptions import InvalidTokenError
from pwdlib import PasswordHash

from app.core.config import settings
from app.core.enums import UserRole

JWT_ALGORITHM = "HS256"

password_hash = PasswordHash.recommended()
DUMMY_PASSWORD_HASH = password_hash.hash("eduvault-dummy-password")


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    if not hashed_password:
        password_hash.verify(password, DUMMY_PASSWORD_HASH)
        return False
    return password_hash.verify(password, hashed_password)


def create_access_token(
    user_id: int,
    role: UserRole,
    expires_delta: timedelta | None = None,
    *,
    session_id: str | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    expires_at = now + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload = {
        "sub": str(user_id),
        "role": role.value,
        "iat": now,
        "exp": expires_at,
        "sid": session_id,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> tuple[int, UserRole, str]:
    payload = jwt.decode(
        token,
        settings.secret_key,
        algorithms=[JWT_ALGORITHM],
        options={"require": ["sub", "role", "exp", "sid"]},
    )
    subject = payload.get("sub")
    role_value = payload.get("role")
    if not isinstance(subject, str) or not subject.isdigit() or not isinstance(role_value, str):
        raise InvalidTokenError("Invalid identity claims")

    try:
        role = UserRole(role_value)
    except ValueError as exc:
        raise InvalidTokenError("Invalid role claim") from exc
    from uuid import UUID
    sid = payload.get("sid")
    try:
        if not isinstance(sid, str) or str(UUID(sid)) != sid:
            raise ValueError
    except ValueError as exc:
        raise InvalidTokenError("Invalid session claim") from exc
    return int(subject), role, sid
