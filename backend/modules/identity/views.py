from __future__ import annotations

from typing import Any, Literal, cast

from django.conf import settings
from django.middleware.csrf import get_token
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.common.context import get_request_id, rls_platform_context
from modules.common.exceptions import DomainError
from modules.identity.models import AuthSession, User
from modules.identity.serializers import (
    AuthSessionSerializer,
    InvitationAcceptSerializer,
    LoginRequestSerializer,
    MfaCodeSerializer,
    MobileLoginRequestSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RefreshTokenSerializer,
    SelectMembershipSerializer,
    UserSummarySerializer,
)
from modules.identity.services import (
    accept_account_invitation,
    complete_password_reset,
    confirm_mfa_for_user,
    create_password_reset_request,
    get_client_ip,
    inspect_invitation,
    login_user,
    logout_session,
    revoke_all_sessions,
    rotate_refresh_session,
    select_membership_for_session,
    setup_mfa_for_user,
    verify_mfa_challenge,
)
from modules.identity.throttling import LoginRateThrottle, SensitiveAuthThrottle
from modules.tenants.models import InstituteMembership


def _set_auth_cookies(response: Response, *, access_token: str, refresh_token: str | None = None) -> None:
    samesite = cast(Literal["Lax", "Strict", "None"], settings.AUTH_COOKIE_SAMESITE)
    response.set_cookie(
        key=settings.AUTH_ACCESS_COOKIE_NAME,
        value=access_token,
        max_age=int(settings.ACCESS_TOKEN_TTL.total_seconds()),
        httponly=settings.AUTH_COOKIE_HTTPONLY,
        secure=settings.AUTH_COOKIE_SECURE,
        samesite=samesite,
        path="/",
    )
    if refresh_token is not None:
        response.set_cookie(
            key=settings.AUTH_REFRESH_COOKIE_NAME,
            value=refresh_token,
            max_age=int(settings.REFRESH_TOKEN_TTL.total_seconds()),
            httponly=settings.AUTH_COOKIE_HTTPONLY,
            secure=settings.AUTH_COOKIE_SECURE,
            samesite=samesite,
            path="/api/v1/auth/",
        )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(settings.AUTH_ACCESS_COOKIE_NAME, path="/")
    response.delete_cookie(settings.AUTH_REFRESH_COOKIE_NAME, path="/api/v1/auth/")


def _serialize_membership(m: InstituteMembership) -> dict[str, Any]:
    permissions = sorted(m.role.grants.values_list("permission_id", flat=True))
    branch_ids = [str(bid) for bid in m.branch_scopes.values_list("branch_id", flat=True)]
    return {
        "id": str(m.id),
        "institute_id": str(m.institute_id),
        "institute_name": m.institute.name,
        "institute_slug": m.institute.slug,
        "institute_status": m.institute.status,
        "role_id": str(m.role_id),
        "role_code": m.role.code,
        "role_name": m.role.name,
        "role_category": m.role.role_category,
        "all_branches_access": m.all_branches_access,
        "branch_ids": branch_ids,
        "status": m.status,
        "permissions": permissions,
    }


def _build_me_payload(user: Any, session: AuthSession) -> dict[str, Any]:
    with rls_platform_context():
        memberships = list(
            InstituteMembership.objects.select_related("institute", "role")
            .prefetch_related("role__grants", "branch_scopes")
            .filter(user=user)
            .order_by("institute__name", "created_at")
        )
        serialized_memberships = [_serialize_membership(m) for m in memberships]
        active = next(
            (m for m in serialized_memberships if m["id"] == str(session.active_membership_id)),
            None,
        )
    return {
        "user": UserSummarySerializer(user).data,
        "session_id": str(session.id),
        "mfa_verified": session.mfa_verified_at is not None,
        "active_membership": active,
        "memberships": serialized_memberships,
    }


class CsrfTokenView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]

    @extend_schema(tags=["Auth"], responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        token = get_token(request)
        return Response({"data": {"csrf_token": token}, "meta": {"request_id": get_request_id()}})


class WebLoginView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginRateThrottle]

    @extend_schema(tags=["Auth"], request=LoginRequestSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = LoginRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = login_user(
            email=serializer.validated_data["email"],
            password=serializer.validated_data["password"],
            client_type=AuthSession.ClientType.WEB,
            device_name=serializer.validated_data.get("device_name", "Web Browser"),
            ip_address=get_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
        )
        csrf_token = get_token(request)
        payload = _build_me_payload(result["user"], result["session"])
        payload["mfa_required"] = result["mfa_required"]
        payload["csrf_token"] = csrf_token
        response = Response({"data": payload, "meta": {"request_id": get_request_id()}})
        _set_auth_cookies(
            response,
            access_token=result["access_token"],
            refresh_token=result["refresh_token"],
        )
        return response


class MobileLoginView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]
    throttle_classes = [LoginRateThrottle]

    @extend_schema(tags=["Auth"], request=MobileLoginRequestSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = MobileLoginRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = login_user(
            email=serializer.validated_data["email"],
            password=serializer.validated_data["password"],
            client_type=serializer.validated_data["client_type"],
            device_name=serializer.validated_data.get("device_name", "Mobile Device"),
            ip_address=get_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
        )
        payload = _build_me_payload(result["user"], result["session"])
        payload["mfa_required"] = result["mfa_required"]
        payload["access_token"] = result["access_token"]
        payload["refresh_token"] = result["refresh_token"]
        return Response({"data": payload, "meta": {"request_id": get_request_id()}})


class MfaSetupView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [SensitiveAuthThrottle]

    @extend_schema(tags=["Auth"], request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        user = cast(User, request.user)
        data = setup_mfa_for_user(user=user, ip_address=get_client_ip(request))
        return Response({"data": data, "meta": {"request_id": get_request_id()}})


class MfaConfirmView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [SensitiveAuthThrottle]

    @extend_schema(tags=["Auth"], request=MfaCodeSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = MfaCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = cast(User, request.user)
        session = cast(AuthSession, request.auth)
        result = confirm_mfa_for_user(
            user=user,
            session=session,
            code=serializer.validated_data["code"],
            ip_address=get_client_ip(request),
        )
        data = {"mfa_enabled": True, "mfa_verified": True}
        if session.client_type != AuthSession.ClientType.WEB:
            data["access_token"] = result["access_token"]
        response = Response({"data": data, "meta": {"request_id": get_request_id()}})
        if session.client_type == AuthSession.ClientType.WEB:
            _set_auth_cookies(response, access_token=result["access_token"])
        return response


class MfaVerifyView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [SensitiveAuthThrottle]

    @extend_schema(tags=["Auth"], request=MfaCodeSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = MfaCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = cast(User, request.user)
        session = cast(AuthSession, request.auth)
        result = verify_mfa_challenge(
            user=user,
            session=session,
            code=serializer.validated_data["code"],
            ip_address=get_client_ip(request),
        )
        data: dict[str, Any] = {
            "mfa_verified": True,
            "used_recovery_code": result["used_recovery_code"],
            "remaining_recovery_codes": result["remaining_recovery_codes"],
        }
        if session.client_type != AuthSession.ClientType.WEB:
            data["access_token"] = result["access_token"]
        response = Response({"data": data, "meta": {"request_id": get_request_id()}})
        if session.client_type == AuthSession.ClientType.WEB:
            _set_auth_cookies(response, access_token=result["access_token"])
        return response


class RefreshTokenView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]
    throttle_classes = [SensitiveAuthThrottle]

    @extend_schema(tags=["Auth"], request=RefreshTokenSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = RefreshTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        cookie_refresh = request.COOKIES.get(settings.AUTH_REFRESH_COOKIE_NAME)
        body_refresh = serializer.validated_data.get("refresh_token")
        raw_refresh = body_refresh or cookie_refresh
        if not raw_refresh:
            raise DomainError(
                "Refresh token is required.",
                code="authentication_required",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )
        result = rotate_refresh_session(
            raw_refresh_token=raw_refresh,
            ip_address=get_client_ip(request),
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
        )
        is_web = result["session"].client_type == AuthSession.ClientType.WEB
        data: dict[str, Any] = _build_me_payload(result["user"], result["session"])
        if not is_web:
            data["access_token"] = result["access_token"]
            data["refresh_token"] = result["refresh_token"]
        response = Response({"data": data, "meta": {"request_id": get_request_id()}})
        if is_web:
            _set_auth_cookies(
                response,
                access_token=result["access_token"],
                refresh_token=result["refresh_token"],
            )
        return response


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Auth"], request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        session = cast(AuthSession, request.auth)
        logout_session(session=session, ip_address=get_client_ip(request))
        response = Response({"data": {"logged_out": True}, "meta": {"request_id": get_request_id()}})
        _clear_auth_cookies(response)
        return response


class LogoutAllView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Auth"], request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        user = cast(User, request.user)
        count = revoke_all_sessions(user=user, ip_address=get_client_ip(request))
        response = Response(
            {"data": {"revoked_sessions": count}, "meta": {"request_id": get_request_id()}}
        )
        _clear_auth_cookies(response)
        return response


class SelectMembershipView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Auth"], request=SelectMembershipSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = SelectMembershipSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = cast(User, request.user)
        session = cast(AuthSession, request.auth)
        result = select_membership_for_session(
            user=user,
            session=session,
            membership_id=serializer.validated_data["membership_id"],
            ip_address=get_client_ip(request),
        )
        payload = _build_me_payload(request.user, session)
        if session.client_type != AuthSession.ClientType.WEB:
            payload["access_token"] = result["access_token"]
        response = Response({"data": payload, "meta": {"request_id": get_request_id()}})
        if session.client_type == AuthSession.ClientType.WEB:
            _set_auth_cookies(response, access_token=result["access_token"])
        return response


class PasswordResetRequestView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]
    throttle_classes = [SensitiveAuthThrottle]

    @extend_schema(tags=["Auth"], request=PasswordResetRequestSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        create_password_reset_request(
            email=serializer.validated_data["email"],
            ip_address=get_client_ip(request),
        )
        # Non-enumerating response: always returns generic success
        return Response(
            {
                "data": {
                    "message": "If an active account matches that email, password reset instructions have been issued."
                },
                "meta": {"request_id": get_request_id()},
            }
        )


class PasswordResetConfirmView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]
    throttle_classes = [SensitiveAuthThrottle]

    @extend_schema(tags=["Auth"], request=PasswordResetConfirmSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request) -> Response:
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        complete_password_reset(
            raw_token=serializer.validated_data["token"],
            new_password=serializer.validated_data["new_password"],
            ip_address=get_client_ip(request),
        )
        return Response(
            {"data": {"password_reset": True}, "meta": {"request_id": get_request_id()}}
        )


class InvitationDetailView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]

    @extend_schema(tags=["Auth"], responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, token: str) -> Response:
        invite = inspect_invitation(raw_token=token)
        return Response(
            {
                "data": {
                    "email": invite.email,
                    "full_name": invite.full_name,
                    "institute_name": invite.institute.name if invite.institute else None,
                    "role_name": invite.role.name if invite.role else None,
                    "expires_at": invite.expires_at.isoformat(),
                },
                "meta": {"request_id": get_request_id()},
            }
        )


class InvitationAcceptView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]
    throttle_classes = [SensitiveAuthThrottle]

    @extend_schema(tags=["Auth"], request=InvitationAcceptSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, token: str) -> Response:
        serializer = InvitationAcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = accept_account_invitation(
            raw_token=token,
            full_name=serializer.validated_data.get("full_name", ""),
            password=serializer.validated_data["password"],
            ip_address=get_client_ip(request),
        )
        return Response(
            {
                "data": {
                    "accepted": True,
                    "user": UserSummarySerializer(result["user"]).data,
                    "membership_id": str(result["membership"].id) if result["membership"] else None,
                },
                "meta": {"request_id": get_request_id()},
            },
            status=status.HTTP_200_OK,
        )


class MeProfileView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Me"], responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        session = cast(AuthSession, request.auth)
        return Response(
            {"data": _build_me_payload(request.user, session), "meta": {"request_id": get_request_id()}}
        )


class MeMembershipsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Me"], responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        session = cast(AuthSession, request.auth)
        payload = _build_me_payload(request.user, session)
        return Response(
            {"data": payload["memberships"], "meta": {"request_id": get_request_id()}}
        )


class MeSessionsView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Me"], responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        user = cast(User, request.user)
        session = cast(AuthSession, request.auth)
        active_sessions = AuthSession.objects.filter(
            user=user,
            revoked_at__isnull=True,
            rotated_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).order_by("-created_at")
        data = AuthSessionSerializer(
            active_sessions, many=True, context={"current_session_id": session.id}
        ).data
        return Response({"data": data, "meta": {"request_id": get_request_id()}})


class MeSessionRevokeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(tags=["Me"], responses={200: OpenApiTypes.OBJECT})
    def delete(self, request: Request, session_id: str) -> Response:
        user = cast(User, request.user)
        target = AuthSession.objects.filter(id=session_id, user=user).first()
        if target is None:
            raise DomainError(
                "Session not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        logout_session(session=target, reason="revoked_by_user", ip_address=get_client_ip(request))
        return Response({"data": {"revoked": True}, "meta": {"request_id": get_request_id()}})
