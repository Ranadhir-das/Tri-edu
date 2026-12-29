from __future__ import annotations

from rest_framework import serializers

from modules.notifications.models import (
    Notice,
    NotificationOutboxEvent,
    NotificationPreference,
    UserNotification,
)


class NoticeSerializer(serializers.ModelSerializer):
    created_by_email = serializers.EmailField(source="created_by.email", read_only=True)
    target_branch_code = serializers.SerializerMethodField()
    target_batch_name = serializers.SerializerMethodField()

    class Meta:
        model = Notice
        fields = [
            "id",
            "title",
            "body",
            "category",
            "audience_type",
            "target_branch",
            "target_branch_code",
            "target_batch",
            "target_batch_name",
            "status",
            "scheduled_for",
            "published_at",
            "created_by_email",
            "created_at",
        ]
        read_only_fields = fields

    def get_target_branch_code(self, obj: Notice) -> str | None:
        return obj.target_branch.code if obj.target_branch else None

    def get_target_batch_name(self, obj: Notice) -> str | None:
        return obj.target_batch.name if obj.target_batch else None


class NoticeCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=180)
    body = serializers.CharField()
    category = serializers.ChoiceField(choices=Notice.Category.choices, default=Notice.Category.GENERAL)
    audience_type = serializers.ChoiceField(
        choices=Notice.AudienceType.choices, default=Notice.AudienceType.INSTITUTE_ALL
    )
    target_branch_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    target_batch_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    publish_now = serializers.BooleanField(default=True)
    scheduled_for = serializers.DateTimeField(required=False, allow_null=True, default=None)


class UserNotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserNotification
        fields = [
            "id",
            "notice",
            "category",
            "title",
            "body",
            "push_safe_preview",
            "deep_link_path",
            "is_read",
            "read_at",
            "created_at",
        ]
        read_only_fields = fields


class NotificationOutboxSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationOutboxEvent
        fields = [
            "id",
            "event_type",
            "idempotency_key",
            "category",
            "in_app_title",
            "push_safe_title",
            "push_safe_body",
            "status",
            "attempt_count",
            "max_attempts",
            "next_retry_at",
            "last_error",
            "processed_at",
            "created_at",
        ]
        read_only_fields = fields


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreference
        fields = ["in_app_enabled", "push_enabled", "muted_categories"]
