from __future__ import annotations

from uuid import UUID

from django.utils import timezone
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.common.responses import api_response
from modules.notifications.models import (
    Notice,
    NotificationOutboxEvent,
    NotificationPreference,
    UserNotification,
)
from modules.notifications.serializers import (
    NoticeCreateSerializer,
    NoticeSerializer,
    NotificationOutboxSerializer,
    NotificationPreferenceSerializer,
    UserNotificationSerializer,
)
from modules.notifications.services import (
    create_notice,
    process_outbox_events_for_institute,
    publish_or_archive_notice,
)
from modules.tenants.policies import (
    require_permission,
    require_staff_permission,
    resolve_tenant_context,
)


class NoticeListCreateView(APIView):
    @extend_schema(operation_id="notifications_notices_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "notifications.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = Notice.objects.select_related(
                "created_by", "target_branch", "target_batch"
            ).filter(institute=ctx.institute)
            if not ctx.all_branches_access:
                qs = qs.filter(target_branch_id__in=ctx.allowed_branch_ids)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(NoticeSerializer(page, many=True).data)

    @extend_schema(
        operation_id="notifications_notices_create",
        request=NoticeCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = NoticeCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        notice = create_notice(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(NoticeSerializer(notice).data, status_code=status.HTTP_201_CREATED)


class NoticePublishView(APIView):
    @extend_schema(
        operation_id="notifications_notice_publish",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, notice_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        notice = publish_or_archive_notice(ctx=ctx, notice_id=notice_id, action="publish")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(NoticeSerializer(notice).data)


class NoticeArchiveView(APIView):
    @extend_schema(
        operation_id="notifications_notice_archive",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, notice_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        notice = publish_or_archive_notice(ctx=ctx, notice_id=notice_id, action="archive")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(NoticeSerializer(notice).data)


class UserInboxListView(APIView):
    @extend_schema(operation_id="notifications_inbox_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "notifications.read")
        assert ctx.institute is not None and ctx.membership is not None
        with rls_tenant_context(ctx.institute.id):
            qs = UserNotification.objects.filter(
                institute=ctx.institute, recipient_membership=ctx.membership
            )
            unread_count = qs.filter(is_read=False).count()
            rows = list(qs[:50])
            return api_response(
                {
                    "unread_count": unread_count,
                    "notifications": UserNotificationSerializer(rows, many=True).data,
                }
            )


class UserInboxMarkReadView(APIView):
    @extend_schema(
        operation_id="notifications_inbox_mark_read",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, notification_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "notifications.read")
        assert ctx.institute is not None and ctx.membership is not None
        with rls_tenant_context(ctx.institute.id):
            item = UserNotification.objects.filter(
                institute=ctx.institute,
                id=notification_id,
                recipient_membership=ctx.membership,
            ).first()
            if item is None:
                raise DomainError("Notification not found.", code="resource_not_found", status_code=404)
            if not item.is_read:
                item.is_read = True
                item.read_at = timezone.now()
                item.save(update_fields=["is_read", "read_at", "updated_at"])
            return api_response(UserNotificationSerializer(item).data)


class NotificationPreferenceView(APIView):
    @extend_schema(operation_id="notifications_preferences_get", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "notifications.read")
        assert ctx.institute is not None and ctx.membership is not None
        with rls_tenant_context(ctx.institute.id):
            pref, _ = NotificationPreference.objects.get_or_create(
                institute=ctx.institute, membership=ctx.membership
            )
            return api_response(NotificationPreferenceSerializer(pref).data)

    @extend_schema(
        operation_id="notifications_preferences_update",
        request=NotificationPreferenceSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "notifications.read")
        assert ctx.institute is not None and ctx.membership is not None
        with rls_tenant_context(ctx.institute.id):
            pref, _ = NotificationPreference.objects.get_or_create(
                institute=ctx.institute, membership=ctx.membership
            )
            ser = NotificationPreferenceSerializer(pref, data=request.data, partial=True)
            ser.is_valid(raise_exception=True)
            ser.save()
            return api_response(ser.data)


class OutboxStatusAndProcessView(APIView):
    """Inspect and locally process transactional outbox events for this tenant."""

    @extend_schema(operation_id="notifications_outbox_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "notifications.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            events = NotificationOutboxEvent.objects.filter(institute=ctx.institute)[:50]
            return api_response(NotificationOutboxSerializer(events, many=True).data)

    @extend_schema(
        operation_id="notifications_outbox_process",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "notifications.manage")
        assert ctx.institute is not None
        summary = process_outbox_events_for_institute(institute_id=ctx.institute.id)
        return api_response(summary)
