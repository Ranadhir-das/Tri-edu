from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from django.conf import settings
from django.db import connection
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.common.responses import api_response


class HealthStatusSerializer(serializers.Serializer):
    status = serializers.CharField()
    database = serializers.CharField(required=False)
    rls_role_safe = serializers.BooleanField(required=False)
    subsystems = serializers.DictField(required=False)


class HealthLiveView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]

    @extend_schema(responses={200: HealthStatusSerializer}, tags=["Health"])
    def get(self, request: Request) -> Response:
        return Response({"status": "ok"}, status=status.HTTP_200_OK)


class HealthReadyView(APIView):
    """Deep readiness probe checking PostgreSQL connectivity and NOBYPASSRLS runtime posture."""

    authentication_classes: list[type] = []
    permission_classes = [AllowAny]

    @extend_schema(responses={200: HealthStatusSerializer, 503: HealthStatusSerializer}, tags=["Health"])
    def get(self, request: Request) -> Response:
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT current_user, r.rolsuper, r.rolbypassrls "
                    "FROM pg_roles r WHERE r.rolname = current_user"
                )
                row = cursor.fetchone()
            if not row:
                raise RuntimeError("Could not resolve PostgreSQL runtime role.")
            is_super = bool(row[1])
            has_bypass = bool(row[2])
            rls_role_safe = (not is_super) and (not has_bypass)

            # In production, fail readiness immediately if API runs under a BYPASSRLS / superuser DB role!
            if getattr(settings, "DJANGO_ENV", "development") == "production" and not rls_role_safe:
                return Response(
                    {
                        "status": "unavailable",
                        "database": "unsafe_role_posture",
                        "rls_role_safe": False,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            subsystems = {
                "cache": "valkey" if getattr(settings, "VALKEY_URL", "") else "local_memory_dev_only",
                "storage": str(getattr(settings, "PRIVATE_STORAGE_BACKEND", "local")),
                "scanner": str(getattr(settings, "FILE_SCANNER_BACKEND", "strict_quarantine")),
                "livekit": str(getattr(settings, "LIVEKIT_MODE", "local_simulation")),
            }
            return Response(
                {
                    "status": "ready",
                    "database": "connected",
                    "rls_role_safe": rls_role_safe,
                    "subsystems": subsystems,
                },
                status=status.HTTP_200_OK,
            )
        except Exception:  # noqa: BLE001
            return Response(
                {"status": "unavailable", "database": "error", "rls_role_safe": False},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )


_DEFAULT_MOBILE_RELEASES: dict[str, dict[str, Any]] = {
    "student": {
        "variant": "student",
        "app_name": "Tri - Edu",
        "package_id": "com.triedu.student",
        "latest_version": "1.1.0",
        "latest_version_code": 7,
        "min_supported_version_code": 5,
        "force_update": False,
        "apk_url": "https://tri-edu.teachermitra.com/downloads/tri-edu-student-v1.1.0.apk",
        "sha256": "",
        "size_bytes": 0,
        "release_notes": [
            "Simplified, calmer layout across Home, Classes, Study, and Results",
            "Interactive report cards, notice sheets, and quick class check-in",
            "Built-in secure in-app update installer",
        ],
    },
    "parent": {
        "variant": "parent",
        "app_name": "Tri - Edu Parent",
        "package_id": "com.triedu.parent",
        "latest_version": "1.1.0",
        "latest_version_code": 7,
        "min_supported_version_code": 6,
        "force_update": False,
        "apk_url": "https://tri-edu.teachermitra.com/downloads/tri-edu-parent-v1.1.0.apk",
        "sha256": "",
        "size_bytes": 0,
        "release_notes": [
            "Simplified, calmer parent workspace with Forest Teal palette",
            "Interactive report cards, payment receipt viewer, and notice reader",
            "Built-in secure in-app update installer",
        ],
    },
}


class MobileAppReleaseView(APIView):
    """Public unauthenticated release manifest for Tri - Edu Student & Parent in-app updates."""

    authentication_classes: list[type] = []
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="mobile_app_release_retrieve",
        responses={200: OpenApiTypes.OBJECT},
        tags=["Mobile"],
    )
    def get(self, request: Request) -> Response:
        variant = (request.query_params.get("variant") or "student").strip().lower()
        if variant not in ("student", "parent"):
            variant = "student"

        manifest_candidates = [
            Path(os.environ.get("MOBILE_RELEASE_MANIFEST_PATH", "/app/downloads/releases.json")),
            Path(settings.BASE_DIR).parent / "downloads" / "releases.json",
        ]
        release_info: dict[str, Any] = dict(_DEFAULT_MOBILE_RELEASES[variant])
        for candidate in manifest_candidates:
            try:
                if candidate.is_file():
                    raw = json.loads(candidate.read_text(encoding="utf-8"))
                    if isinstance(raw, dict) and isinstance(raw.get(variant), dict):
                        release_info.update(raw[variant])
                        break
            except Exception:  # noqa: BLE001
                continue

        resp = api_response(release_info)
        resp["Cache-Control"] = "no-store, no-cache, must-revalidate"
        return resp
