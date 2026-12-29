from __future__ import annotations

from typing import Any

import jwt
from django.conf import settings
from django.utils import timezone
from rest_framework.authentication import BaseAuthentication, CSRFCheck
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.request import Request

from modules.common.context import set_log_actor
from modules.identity.models import AuthSession, User
from modules.identity.tokens import decode_access_token


def _enforce_csrf(request: Request) -> None:
    def _dummy_get_response(_req: Any) -> Any:
        return None

    check = CSRFCheck(_dummy_get_response)
    check.process_request(request._request)  # noqa: SLF001
    reason = check.process_view(request._request, _dummy_get_response, (), {})  # noqa: SLF001
    if reason:
        raise PermissionDenied(f"CSRF Failed: {reason}", code="csrf_failed")


class EdTechTokenAuthentication(BaseAuthentication):
    """Authenticates Web HttpOnly cookies (with CSRF enforcement) and Mobile Bearer JWTs.

    Always verifies live `AuthSession` revocation, expiry, `User.is_active`, and `token_version`.
    """

    def authenticate(self, request: Request) -> tuple[User, AuthSession] | None:
        raw_token: str | None = None
        is_cookie_auth = False

        auth_header = request.META.get("HTTP_AUTHORIZATION", "").strip()
        if auth_header.startswith("Bearer "):
            raw_token = auth_header[7:].strip()
        else:
            cookie_val = request.COOKIES.get(settings.AUTH_ACCESS_COOKIE_NAME)
            if cookie_val:
                raw_token = cookie_val
                is_cookie_auth = True

        if not raw_token:
            return None

        if is_cookie_auth:
            _enforce_csrf(request)

        try:
            payload = decode_access_token(raw_token)
        except jwt.ExpiredSignatureError as exc:
            raise AuthenticationFailed("Access token has expired.", code="token_expired") from exc
        except jwt.InvalidTokenError as exc:
            raise AuthenticationFailed("Invalid authentication token.", code="invalid_credentials") from exc

        if payload.get("typ") != "access":
            raise AuthenticationFailed("Invalid token type.", code="invalid_credentials")

        session_id = payload.get("sid")
        user_id = payload.get("sub")
        if not session_id or not user_id:
            raise AuthenticationFailed("Malformed authentication token.", code="invalid_credentials")

        session = (
            AuthSession.objects.select_related("user")
            .filter(id=session_id, user_id=user_id)
            .first()
        )
        if session is None or session.revoked_at is not None or session.rotated_at is not None:
            raise AuthenticationFailed("Session has been revoked.", code="session_revoked")

        if session.expires_at <= timezone.now():
            raise AuthenticationFailed("Session has expired.", code="token_expired")

        user = session.user
        if not user.is_active:
            raise AuthenticationFailed("User account is deactivated.", code="account_deactivated")

        if payload.get("tv") != user.token_version:
            raise AuthenticationFailed("Session invalidated after credential change.", code="session_revoked")

        set_log_actor(user.id, None)
        return (user, session)

    def authenticate_header(self, request: Request) -> str:
        return "Bearer"
