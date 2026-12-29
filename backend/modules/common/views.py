from __future__ import annotations

from django.conf import settings
from django.db import connection
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView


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
