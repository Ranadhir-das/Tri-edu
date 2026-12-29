from __future__ import annotations

import math
from typing import Any

from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from modules.common.context import get_request_id


class StandardPageNumberPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 100

    def get_paginated_response(self, data: Any) -> Response:
        total_count = self.page.paginator.count if self.page else 0
        page_size = (self.get_page_size(self.request) if self.request else None) or self.page_size
        total_pages = math.ceil(total_count / page_size) if total_count > 0 else 1
        return Response(
            {
                "data": data,
                "pagination": {
                    "page": self.page.number if self.page else 1,
                    "page_size": page_size,
                    "total_count": total_count,
                    "total_pages": total_pages,
                },
                "meta": {"request_id": get_request_id()},
            }
        )

    def get_paginated_response_schema(self, schema: dict[str, Any]) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "data": schema,
                "pagination": {
                    "type": "object",
                    "properties": {
                        "page": {"type": "integer"},
                        "page_size": {"type": "integer"},
                        "total_count": {"type": "integer"},
                        "total_pages": {"type": "integer"},
                    },
                    "required": ["page", "page_size", "total_count", "total_pages"],
                },
                "meta": {
                    "type": "object",
                    "properties": {"request_id": {"type": "string"}},
                    "required": ["request_id"],
                },
            },
            "required": ["data", "pagination", "meta"],
        }
