from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import jwt
from django.conf import settings


def generate_opaque_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_recovery_codes(count: int = 8) -> tuple[list[str], list[str]]:
    raw_codes: list[str] = []
    hashed_codes: list[str] = []
    for _ in range(count):
        part_a = secrets.token_hex(2).upper()
        part_b = secrets.token_hex(2).upper()
        code = f"{part_a}-{part_b}"
        raw_codes.append(code)
        hashed_codes.append(hash_token(code))
    return raw_codes, hashed_codes


def mint_access_token(
    *,
    user_id: UUID,
    session_id: UUID,
    token_version: int,
    mfa_verified: bool,
    active_membership_id: UUID | None = None,
) -> str:
    now = datetime.now(UTC)
    exp = now + settings.ACCESS_TOKEN_TTL
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "sid": str(session_id),
        "tv": token_version,
        "mfa": mfa_verified,
        "mid": str(active_membership_id) if active_membership_id else None,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "typ": "access",
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
