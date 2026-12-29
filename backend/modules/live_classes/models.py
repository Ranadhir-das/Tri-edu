from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from modules.common.models import TimestampedModel


class LiveRoom(TimestampedModel):
    """Backend source of truth for an ONLINE or HYBRID live classroom bound 1:1 to a ClassSession."""

    class Status(models.TextChoices):
        SCHEDULED = "SCHEDULED", "Scheduled"
        LIVE = "LIVE", "Live"
        ENDED = "ENDED", "Ended"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="live_rooms"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="live_rooms"
    )
    class_session = models.OneToOneField(
        "academics.ClassSession", on_delete=models.PROTECT, related_name="live_room"
    )
    batch = models.ForeignKey(
        "academics.Batch", on_delete=models.PROTECT, related_name="live_rooms"
    )
    subject = models.ForeignKey(
        "academics.Subject", on_delete=models.PROTECT, related_name="live_rooms"
    )
    host_teacher_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="hosted_live_rooms",
    )
    # Opaque tenant-isolated LiveKit room identifier (contains ZERO PII)
    livekit_room_name = models.CharField(max_length=120, unique=True)
    title = models.CharField(max_length=200)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.SCHEDULED, db_index=True
    )
    scheduled_start_at = models.DateTimeField(db_index=True)
    scheduled_end_at = models.DateTimeField()
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    started_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="started_live_rooms",
    )
    ended_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="ended_live_rooms",
    )
    # Host moderation controls
    chat_enabled = models.BooleanField(default=True)
    student_mic_allowed = models.BooleanField(default=False)
    student_camera_allowed = models.BooleanField(default=False)
    screen_share_allowed = models.BooleanField(default=True)
    # Honest online participation threshold (% of live duration required for PRESENT recommendation)
    min_attendance_duration_pct = models.PositiveSmallIntegerField(default=60)
    # Recording opt-in metadata (actual recording egress deferred to Gate H2 / T-H03)
    recording_opt_in = models.BooleanField(default=False)
    recording_retention_days = models.PositiveSmallIntegerField(default=30)
    max_participants = models.PositiveIntegerField(default=120)
    attendance_reconciled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "live_classes_room"
        ordering = ["-scheduled_start_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_live_room_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "class_session"], name="uq_live_room_inst_sess"
            ),
            models.CheckConstraint(
                condition=Q(scheduled_end_at__gt=F("scheduled_start_at")),
                name="chk_live_room_sched_times",
            ),
            models.CheckConstraint(
                condition=Q(min_attendance_duration_pct__gte=1)
                & Q(min_attendance_duration_pct__lte=100),
                name="chk_live_room_att_pct",
            ),
            models.CheckConstraint(
                condition=Q(recording_retention_days__gte=1)
                & Q(recording_retention_days__lte=365),
                name="chk_live_room_rec_ret",
            ),
            models.CheckConstraint(
                condition=Q(max_participants__gte=2) & Q(max_participants__lte=500),
                name="chk_live_room_max_part",
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "branch", "status"], name="idx_lroom_inst_br_st"),
            models.Index(fields=["institute", "batch", "status"], name="idx_lroom_inst_batch_st"),
            models.Index(
                fields=["institute", "host_teacher_membership", "status"],
                name="idx_lroom_inst_host_st",
            ),
        ]

    def __str__(self) -> str:
        return f"LiveRoom({self.title[:40]} [{self.status}])"


class LiveJoinGrant(TimestampedModel):
    """Append-only immutable audit ledger of every issued short-lived LiveKit access token."""

    class ParticipantRole(models.TextChoices):
        HOST = "HOST", "Host Teacher"
        CO_HOST = "CO_HOST", "Authorized Co-Host"
        STUDENT = "STUDENT", "Enrolled Student"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="live_join_grants"
    )
    room = models.ForeignKey(LiveRoom, on_delete=models.PROTECT, related_name="join_grants")
    membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="live_join_grants",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="live_join_grants"
    )
    token_jti = models.CharField(max_length=80, unique=True)
    # Strictly opaque identity: m_<membership_uuid_hex> (ZERO student email/phone/PII)
    participant_identity = models.CharField(max_length=80, db_index=True)
    participant_role = models.CharField(max_length=16, choices=ParticipantRole.choices)
    issued_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    grants_snapshot = models.JSONField(default=dict, blank=True)
    client_platform = models.CharField(max_length=32, blank=True, default="web")
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        db_table = "live_classes_join_grant"
        ordering = ["-issued_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_live_grant_inst_id"),
            models.CheckConstraint(
                condition=Q(expires_at__gt=F("issued_at")),
                name="chk_live_grant_exp_after_iss",
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "room", "membership"], name="idx_lgrant_room_mem"),
        ]

    def __str__(self) -> str:
        return f"JoinGrant({self.participant_identity} -> {self.room_id})"


class LiveParticipantSession(TimestampedModel):
    """Per-participant presence intervals, reconnects, and moderation status in a LiveRoom."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="live_participant_sessions"
    )
    room = models.ForeignKey(
        LiveRoom, on_delete=models.PROTECT, related_name="participant_sessions"
    )
    membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="live_participant_sessions",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="live_participant_sessions",
    )
    participant_identity = models.CharField(max_length=80, db_index=True)
    display_name = models.CharField(max_length=150)
    participant_role = models.CharField(
        max_length=16, choices=LiveJoinGrant.ParticipantRole.choices
    )
    first_joined_at = models.DateTimeField(null=True, blank=True)
    last_joined_at = models.DateTimeField(null=True, blank=True)
    last_left_at = models.DateTimeField(null=True, blank=True)
    is_connected = models.BooleanField(default=False, db_index=True)
    join_count = models.PositiveIntegerField(default=0)
    reconnect_count = models.PositiveIntegerField(default=0)
    # Non-overlapping join/leave intervals: [{"joined_at": iso, "left_at": iso|null, "source": str}]
    intervals_json = models.JSONField(default=list, blank=True)
    total_duration_seconds = models.PositiveIntegerField(default=0)
    is_audio_muted_by_host = models.BooleanField(default=False)
    is_video_muted_by_host = models.BooleanField(default=False)
    was_kicked = models.BooleanField(default=False, db_index=True)
    kicked_at = models.DateTimeField(null=True, blank=True)
    kicked_reason = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "live_classes_participant_session"
        ordering = ["-is_connected", "display_name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_live_psess_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "room", "membership"],
                name="uq_live_psess_inst_room_mem",
            ),
        ]
        indexes = [
            models.Index(
                fields=["institute", "room", "is_connected"], name="idx_lpsess_room_conn"
            ),
            models.Index(
                fields=["institute", "membership", "is_connected"], name="idx_lpsess_mem_conn"
            ),
        ]

    def __str__(self) -> str:
        return f"LiveParticipant({self.participant_identity} @ {self.room_id}: {self.total_duration_seconds}s)"


class LiveChatMessage(TimestampedModel):
    """Moderated classroom chat message scoped strictly to a LiveRoom."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="live_chat_messages"
    )
    room = models.ForeignKey(LiveRoom, on_delete=models.PROTECT, related_name="chat_messages")
    sender_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="live_chat_messages",
    )
    sender_display_name = models.CharField(max_length=150)
    sender_role = models.CharField(max_length=16, choices=LiveJoinGrant.ParticipantRole.choices)
    body = models.TextField(max_length=1000)
    is_deleted = models.BooleanField(default=False)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="deleted_live_chat_messages",
    )
    deleted_at = models.DateTimeField(null=True, blank=True)
    deletion_reason = models.CharField(max_length=200, blank=True, default="")

    class Meta:
        db_table = "live_classes_chat_message"
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_live_chat_inst_id"),
        ]
        indexes = [
            models.Index(fields=["institute", "room", "created_at"], name="idx_lchat_room_ts"),
        ]

    def __str__(self) -> str:
        return f"LiveChat({self.room_id}: {self.sender_display_name})"


class LiveHandRaise(TimestampedModel):
    """Participant raise-hand queue entry for orderly live classroom interaction."""

    class Status(models.TextChoices):
        RAISED = "RAISED", "Raised"
        CALLED_ON = "CALLED_ON", "Called On"
        LOWERED = "LOWERED", "Lowered"
        DISMISSED = "DISMISSED", "Dismissed"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="live_hand_raises"
    )
    room = models.ForeignKey(LiveRoom, on_delete=models.PROTECT, related_name="hand_raises")
    participant_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="live_hand_raises",
    )
    participant_display_name = models.CharField(max_length=150)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.RAISED, db_index=True
    )
    note = models.CharField(max_length=200, blank=True, default="")
    raised_at = models.DateTimeField()
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resolved_live_hands",
    )

    class Meta:
        db_table = "live_classes_hand_raise"
        ordering = ["raised_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_live_hand_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "room", "participant_membership"],
                condition=Q(status="RAISED"),
                name="uq_live_hand_one_active_raised",
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "room", "status"], name="idx_lhand_room_st"),
        ]

    def __str__(self) -> str:
        return f"HandRaise({self.participant_display_name} [{self.status}])"


class LiveModerationEvent(TimestampedModel):
    """Append-only immutable log of classroom lifecycle and moderation actions."""

    class ActionType(models.TextChoices):
        ROOM_STARTED = "ROOM_STARTED", "Room Started"
        ROOM_ENDED = "ROOM_ENDED", "Room Ended"
        ROOM_CANCELLED = "ROOM_CANCELLED", "Room Cancelled"
        MUTE_AUDIO = "MUTE_AUDIO", "Mute Participant Audio"
        UNMUTE_AUDIO = "UNMUTE_AUDIO", "Allow Participant Audio"
        MUTE_VIDEO = "MUTE_VIDEO", "Mute Participant Video"
        KICK_PARTICIPANT = "KICK_PARTICIPANT", "Kick Participant"
        REVOKE_MEMBERSHIP_ACCESS = "REVOKE_MEMBERSHIP_ACCESS", "Revoke Live Access on Suspension"
        TOGGLE_CHAT = "TOGGLE_CHAT", "Toggle Classroom Chat"
        TOGGLE_STUDENT_MIC = "TOGGLE_STUDENT_MIC", "Toggle Student Mic Policy"
        TOGGLE_STUDENT_CAM = "TOGGLE_STUDENT_CAM", "Toggle Student Camera Policy"
        DELETE_CHAT_MESSAGE = "DELETE_CHAT_MESSAGE", "Delete Chat Message"
        CALL_ON_HAND = "CALL_ON_HAND", "Call On Raised Hand"
        DISMISS_HAND = "DISMISS_HAND", "Dismiss Raised Hand"
        ATTENDANCE_RECONCILED = "ATTENDANCE_RECONCILED", "Online Attendance Reconciled to Draft"
        RECORDING_EGRESS_DENIED = "RECORDING_EGRESS_DENIED", "Recording Egress Denied / Deferred"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="live_moderation_events"
    )
    room = models.ForeignKey(
        LiveRoom, on_delete=models.PROTECT, related_name="moderation_events"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="live_moderation_actions",
    )
    target_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="targeted_live_moderation_events",
    )
    action_type = models.CharField(max_length=32, choices=ActionType.choices, db_index=True)
    reason = models.CharField(max_length=255, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "live_classes_moderation_event"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_live_mod_inst_id"),
        ]
        indexes = [
            models.Index(fields=["institute", "room", "created_at"], name="idx_lmod_room_ts"),
        ]

    def __str__(self) -> str:
        return f"ModEvent({self.action_type} @ {self.room_id})"


class LiveWebhookEvent(TimestampedModel):
    """Global append-only deduplication ledger for signed LiveKit webhooks."""

    event_id = models.CharField(max_length=128, unique=True)
    event_type = models.CharField(max_length=64, db_index=True)
    livekit_room_name = models.CharField(max_length=120, db_index=True)
    institute_id_resolved = models.UUIDField(null=True, blank=True, db_index=True)
    participant_identity = models.CharField(max_length=80, blank=True, default="")
    payload_sha256 = models.CharField(max_length=64)
    event_timestamp = models.DateTimeField(null=True, blank=True)
    processed_status = models.CharField(max_length=24, default="PROCESSED")

    class Meta:
        db_table = "live_classes_webhook_event"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["livekit_room_name", "event_type"], name="idx_lwh_room_ev"),
        ]

    def __str__(self) -> str:
        return f"WebhookEvent({self.event_id}: {self.event_type})"
