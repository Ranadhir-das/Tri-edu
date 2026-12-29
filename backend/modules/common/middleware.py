from __future__ import annotations

import logging
from collections.abc import Callable

from django.http import HttpRequest, HttpResponse

from modules.common.context import reset_rls_session_vars, set_log_actor, set_request_id
from modules.common.models import generate_uuid7

logger = logging.getLogger("edtech.middleware")


class RequestIdMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        incoming = request.META.get("HTTP_X_REQUEST_ID", "").strip()
        req_id = incoming[:64] if incoming else str(generate_uuid7())
        request.request_id = req_id  # type: ignore[attr-defined]
        set_request_id(req_id)
        set_log_actor(None, None)
        response = self.get_response(request)
        response["X-Request-ID"] = req_id
        return response


class TenantRlsCleanupMiddleware:
    """Guarantees PostgreSQL RLS session variables are cleared after every request."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        try:
            return self.get_response(request)
        finally:
            try:
                reset_rls_session_vars()
            except Exception:  # noqa: BLE001
                logger.debug("Skipped RLS session var cleanup on closed connection")
            set_log_actor(None, None)
