from __future__ import annotations

from typing import Any

from rest_framework import status
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    NotAuthenticated,
    NotFound,
    PermissionDenied,
    Throttled,
    ValidationError,
)
from rest_framework.response import Response
from rest_framework.views import exception_handler

from modules.common.context import get_request_id


class DomainError(APIException):
    status_code: int = status.HTTP_400_BAD_REQUEST
    default_code = "validation_error"
    default_detail = "The request could not be processed."

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        status_code: int | None = None,
        field_errors: dict[str, list[str]] | None = None,
    ) -> None:
        if status_code is not None:
            self.status_code = status_code
        self.error_code = code or self.default_code
        self.message = message or str(self.default_detail)
        self.field_errors = field_errors or {}
        super().__init__(detail=self.message, code=self.error_code)


def _normalize_field_errors(detail: Any) -> tuple[str, dict[str, list[str]]]:
    if isinstance(detail, dict):
        field_errors: dict[str, list[str]] = {}
        for k, v in detail.items():
            if isinstance(v, list):
                field_errors[str(k)] = [str(item) for item in v]
            else:
                field_errors[str(k)] = [str(v)]
        return "One or more fields failed validation.", field_errors
    if isinstance(detail, list):
        return "; ".join(str(x) for x in detail), {}
    return str(detail), {}


def api_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    response = exception_handler(exc, context)
    if response is None:
        return None

    request_id = get_request_id()
    if isinstance(exc, DomainError):
        code = exc.error_code
        message = exc.message
        field_errors = exc.field_errors
    elif isinstance(exc, ValidationError):
        code = "validation_error"
        message, field_errors = _normalize_field_errors(exc.detail)
    elif isinstance(exc, NotAuthenticated):
        code = "authentication_required"
        message = "Authentication credentials were not provided."
        field_errors = {}
    elif isinstance(exc, AuthenticationFailed):
        detail_code = getattr(exc.detail, "code", None)
        code = str(detail_code) if detail_code and detail_code != "authentication_failed" else "invalid_credentials"
        message = str(exc.detail)
        field_errors = {}
    elif isinstance(exc, PermissionDenied):
        detail_code = getattr(exc.detail, "code", None)
        code = str(detail_code) if detail_code and detail_code != "permission_denied" else "permission_denied"
        message = str(exc.detail)
        field_errors = {}
    elif isinstance(exc, NotFound):
        code = "resource_not_found"
        message = str(exc.detail)
        field_errors = {}
    elif isinstance(exc, Throttled):
        code = "rate_limit_exceeded"
        message = "Too many requests. Please try again later."
        field_errors = {}
    else:
        code = str(getattr(exc, "default_code", "api_error"))
        message = str(getattr(exc, "detail", "An error occurred."))
        field_errors = {}

    response.data = {
        "error": {
            "code": code,
            "message": message,
            "status": response.status_code,
            "request_id": request_id,
            "field_errors": field_errors,
        }
    }
    return response
