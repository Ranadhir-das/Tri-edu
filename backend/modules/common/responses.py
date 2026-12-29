from __future__ import annotations

from typing import Any

from rest_framework import status
from rest_framework.response import Response

from modules.common.context import get_request_id


def api_response(data: Any, *, status_code: int = status.HTTP_200_OK) -> Response:
    return Response(
        {"data": data, "meta": {"request_id": get_request_id()}},
        status=status_code,
    )
