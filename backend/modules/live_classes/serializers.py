from __future__ import annotations

from rest_framework import serializers

from modules.live_classes.livekit_adapter import get_livekit_runtime_mode
from modules.live_classes.models import (
    LiveChatMessage,
    LiveHandRaise,
    LiveModerationEvent,
    LiveParticipantSession,
    LiveRoom,
)


class LiveRoomSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    teaching_mode = serializers.CharField(source="class_session.teaching_mode", read_only=True)
    host_teacher_name = serializers.CharField(
        source="host_teacher_membership.user.full_name", read_only=True
    )
    livekit_mode = serializers.SerializerMethodField()

    class Meta:
        model = LiveRoom
        fields = [
            "id",
            "class_session_id",
            "branch_id",
            "branch_name",
            "batch_id",
            "batch_name",
            "batch_code",
            "subject_id",
            "subject_name",
            "teaching_mode",
            "host_teacher_membership_id",
            "host_teacher_name",
            "livekit_room_name",
            "title",
            "status",
            "scheduled_start_at",
            "scheduled_end_at",
            "started_at",
            "ended_at",
            "chat_enabled",
            "student_mic_allowed",
            "student_camera_allowed",
            "screen_share_allowed",
            "min_attendance_duration_pct",
            "recording_opt_in",
            "recording_retention_days",
            "max_participants",
            "attendance_reconciled_at",
            "cancellation_reason",
            "livekit_mode",
            "created_at",
        ]

    def get_livekit_mode(self, _obj: LiveRoom) -> str:
        return get_livekit_runtime_mode()


class LiveRoomCreateSerializer(serializers.Serializer):
    class_session_id = serializers.UUIDField()
    title = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    chat_enabled = serializers.BooleanField(required=False, default=True)
    student_mic_allowed = serializers.BooleanField(required=False, default=False)
    student_camera_allowed = serializers.BooleanField(required=False, default=False)
    screen_share_allowed = serializers.BooleanField(required=False, default=True)
    min_attendance_duration_pct = serializers.IntegerField(min_value=1, max_value=100, required=False, default=60)
    recording_opt_in = serializers.BooleanField(required=False, default=False)
    recording_retention_days = serializers.IntegerField(min_value=1, max_value=365, required=False, default=30)
    max_participants = serializers.IntegerField(min_value=2, max_value=500, required=False, default=120)


class LiveRoomCancelSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class LiveRoomControlsUpdateSerializer(serializers.Serializer):
    chat_enabled = serializers.BooleanField(required=False)
    student_mic_allowed = serializers.BooleanField(required=False)
    student_camera_allowed = serializers.BooleanField(required=False)
    screen_share_allowed = serializers.BooleanField(required=False)


class LiveJoinTokenRequestSerializer(serializers.Serializer):
    client_platform = serializers.ChoiceField(
        choices=["web", "android", "ios"], required=False, default="web"
    )


class LiveJoinTokenResponseSerializer(serializers.Serializer):
    room_id = serializers.UUIDField()
    livekit_room_name = serializers.CharField()
    ws_url = serializers.CharField()
    livekit_mode = serializers.CharField()
    token = serializers.CharField()
    token_jti = serializers.CharField()
    participant_identity = serializers.CharField()
    participant_role = serializers.CharField()
    issued_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField()
    grants = serializers.DictField()


class LivePresenceEventSerializer(serializers.Serializer):
    event_type = serializers.ChoiceField(choices=["JOINED", "RECONNECTED", "HEARTBEAT", "LEFT"])


class LiveParticipantSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = LiveParticipantSession
        fields = [
            "id",
            "membership_id",
            "participant_identity",
            "display_name",
            "participant_role",
            "first_joined_at",
            "last_joined_at",
            "last_left_at",
            "is_connected",
            "join_count",
            "reconnect_count",
            "total_duration_seconds",
            "is_audio_muted_by_host",
            "is_video_muted_by_host",
            "was_kicked",
            "kicked_at",
            "kicked_reason",
        ]


class LiveParticipantModerateSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=["MUTE_AUDIO", "UNMUTE_AUDIO", "MUTE_VIDEO", "KICK_PARTICIPANT"]
    )
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class LiveChatMessageSerializer(serializers.ModelSerializer):
    body = serializers.SerializerMethodField()

    class Meta:
        model = LiveChatMessage
        fields = [
            "id",
            "sender_membership_id",
            "sender_display_name",
            "sender_role",
            "body",
            "is_deleted",
            "deletion_reason",
            "created_at",
        ]

    def get_body(self, obj: LiveChatMessage) -> str:
        return "[Message removed by host]" if obj.is_deleted else obj.body


class LiveChatCreateSerializer(serializers.Serializer):
    body = serializers.CharField(min_length=1, max_length=1000)


class LiveChatDeleteSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")


class LiveHandRaiseSerializer(serializers.ModelSerializer):
    class Meta:
        model = LiveHandRaise
        fields = [
            "id",
            "participant_membership_id",
            "participant_display_name",
            "status",
            "note",
            "raised_at",
            "resolved_at",
        ]


class LiveHandRaiseCreateSerializer(serializers.Serializer):
    raise_hand = serializers.BooleanField(default=True)
    note = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")


class LiveHandResolveSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["CALL_ON", "DISMISS"])


class LiveModerationEventSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = LiveModerationEvent
        fields = [
            "id",
            "actor_name",
            "target_membership_id",
            "action_type",
            "reason",
            "metadata",
            "created_at",
        ]

    def get_actor_name(self, obj: LiveModerationEvent) -> str:
        return obj.actor.full_name if obj.actor else "System"


class LiveRoomDetailBundleSerializer(serializers.Serializer):
    room = LiveRoomSerializer()
    is_host = serializers.BooleanField()
    livekit_mode = serializers.CharField()
    participants = LiveParticipantSessionSerializer(many=True)
    chat_messages = LiveChatMessageSerializer(many=True)
    hand_raises = LiveHandRaiseSerializer(many=True)
    moderation_events = LiveModerationEventSerializer(many=True)


class LiveAttendanceReconcileRequestSerializer(serializers.Serializer):
    apply_to_draft = serializers.BooleanField(required=False, default=False)


class LiveAttendanceRecommendationSerializer(serializers.Serializer):
    enrollment_id = serializers.UUIDField()
    student_profile_id = serializers.UUIDField()
    student_name = serializers.CharField()
    admission_number = serializers.CharField()
    join_count = serializers.IntegerField()
    reconnect_count = serializers.IntegerField()
    attended_seconds = serializers.IntegerField()
    presence_pct = serializers.FloatField()
    was_kicked = serializers.BooleanField()
    recommended_status = serializers.CharField()
    rationale = serializers.CharField()


class LiveAttendanceReconcileResponseSerializer(serializers.Serializer):
    room_id = serializers.UUIDField()
    class_session_id = serializers.UUIDField()
    room_status = serializers.CharField()
    room_duration_seconds = serializers.IntegerField()
    min_attendance_duration_pct = serializers.IntegerField()
    applied_to_draft = serializers.BooleanField()
    register_id = serializers.UUIDField(allow_null=True)
    register_status = serializers.CharField(allow_null=True)
    teacher_finalization_required = serializers.BooleanField()
    recommendations = LiveAttendanceRecommendationSerializer(many=True)
