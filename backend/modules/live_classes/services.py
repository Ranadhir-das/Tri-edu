from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status

from modules.academics.models import BatchEnrollment, ClassSession, TimetableSlot
from modules.admissions.models import StudentProfile
from modules.attendance.models import StudentAttendanceRecord, StudentAttendanceRegister
from modules.attendance.services import get_or_open_session_register
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_platform_context, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.live_classes.livekit_adapter import (
    MintedLiveKitToken,
    build_opaque_participant_identity,
    build_opaque_room_name,
    get_livekit_control_adapter,
    get_livekit_runtime_mode,
    mint_livekit_access_token,
    verify_livekit_webhook_signature,
)
from modules.live_classes.models import (
    LiveChatMessage,
    LiveHandRaise,
    LiveJoinGrant,
    LiveModerationEvent,
    LiveParticipantSession,
    LiveRoom,
    LiveWebhookEvent,
)
from modules.notifications.events import emit_live_class_event
from modules.tenants.models import TenantSetting
from modules.tenants.policies import (
    is_guardian_context,
    is_staff_context,
    is_student_context,
    require_branch_access,
    require_staff_permission,
)


def _is_room_host_or_admin(ctx: RequestContext, room: LiveRoom) -> bool:
    if not is_staff_context(ctx) or ctx.membership is None:
        return False
    if ctx.has_permission("live.session.host"):
        if room.host_teacher_membership_id == ctx.membership.id:
            return True
        if ctx.has_permission("academics.manage") and ctx.can_access_branch(room.branch_id):
            return True
    return False


def _assert_room_host_or_admin(ctx: RequestContext, room: LiveRoom) -> None:
    if not _is_room_host_or_admin(ctx, room):
        raise DomainError(
            "You do not have host or moderation authority for this live classroom.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )


def _assert_can_view_room(ctx: RequestContext, room: LiveRoom) -> None:
    """Verify read visibility (Guardians may NEVER join, and may only inspect schedules via academics)."""
    assert ctx.institute is not None
    if is_guardian_context(ctx):
        raise DomainError(
            "Guardians cannot enter or interact with live classrooms; view class schedules and attendance instead.",
            code="guardian_live_join_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    if _is_room_host_or_admin(ctx, room):
        return
    if is_staff_context(ctx) and ctx.has_permission("academics.read") and ctx.can_access_branch(room.branch_id):
        if ctx.has_permission("academics.manage"):
            return
    if is_student_context(ctx) and ctx.membership is not None:
        enrolled = BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile__membership=ctx.membership,
            batch_id=room.batch_id,
            status=BatchEnrollment.Status.ACTIVE,
        ).exists()
        if enrolled:
            return
    raise DomainError(
        "You are not authorized to access this live classroom.",
        code="permission_denied",
        status_code=status.HTTP_403_FORBIDDEN,
    )


def compute_merged_duration_seconds(
    intervals: list[dict[str, Any]],
    *,
    window_start: datetime | None,
    window_end: datetime,
) -> int:
    """Merge overlapping/reconnect intervals and clamp cleanly to the live room window."""
    parsed: list[tuple[datetime, datetime]] = []
    for item in intervals or []:
        raw_start = item.get("joined_at")
        if not raw_start:
            continue
        try:
            start_dt = datetime.fromisoformat(str(raw_start))
        except ValueError:
            continue
        if start_dt.tzinfo is None:
            start_dt = start_dt.replace(tzinfo=UTC)

        raw_end = item.get("left_at")
        if raw_end:
            try:
                end_dt = datetime.fromisoformat(str(raw_end))
            except ValueError:
                end_dt = window_end
            if end_dt.tzinfo is None:
                end_dt = end_dt.replace(tzinfo=UTC)
        else:
            end_dt = window_end

        if window_start is not None and start_dt < window_start:
            start_dt = window_start
        if end_dt > window_end:
            end_dt = window_end
        if end_dt > start_dt:
            parsed.append((start_dt, end_dt))

    if not parsed:
        return 0

    parsed.sort(key=lambda pair: pair[0])
    merged: list[tuple[datetime, datetime]] = [parsed[0]]
    for cur_start, cur_end in parsed[1:]:
        prev_start, prev_end = merged[-1]
        if cur_start <= prev_end:
            merged[-1] = (prev_start, max(prev_end, cur_end))
        else:
            merged.append((cur_start, cur_end))

    total = sum(int((e - s).total_seconds()) for s, e in merged)
    return max(0, total)


def _close_open_intervals(
    psess: LiveParticipantSession, *, closed_at: datetime, source: str, room_started_at: datetime | None
) -> None:
    intervals = list(psess.intervals_json or [])
    changed = False
    for entry in intervals:
        if entry.get("left_at") is None:
            entry["left_at"] = closed_at.isoformat()
            entry["closed_by"] = source
            changed = True
    if changed or psess.is_connected:
        psess.intervals_json = intervals
        psess.is_connected = False
        psess.last_left_at = closed_at
        psess.total_duration_seconds = compute_merged_duration_seconds(
            intervals, window_start=room_started_at, window_end=closed_at
        )
        psess.save(
            update_fields=[
                "intervals_json",
                "is_connected",
                "last_left_at",
                "total_duration_seconds",
                "updated_at",
            ]
        )


def list_authorized_live_rooms(*, ctx: RequestContext, status_filter: str | None = None) -> list[LiveRoom]:
    assert ctx.institute is not None
    if is_guardian_context(ctx):
        raise DomainError(
            "Guardians cannot join or manage live classroom rooms.",
            code="guardian_live_join_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    with rls_tenant_context(ctx.institute.id):
        qs = LiveRoom.objects.select_related(
            "branch",
            "batch",
            "subject",
            "class_session",
            "host_teacher_membership__user",
        ).filter(institute=ctx.institute)
        if status_filter:
            qs = qs.filter(status=status_filter)

        if is_student_context(ctx) and ctx.membership is not None:
            batch_ids = list(
                BatchEnrollment.objects.filter(
                    institute=ctx.institute,
                    student_profile__membership=ctx.membership,
                    status=BatchEnrollment.Status.ACTIVE,
                ).values_list("batch_id", flat=True)
            )
            qs = qs.filter(batch_id__in=batch_ids)
        elif is_staff_context(ctx) and ctx.membership is not None:
            if ctx.has_permission("academics.manage"):
                if not ctx.all_branches_access:
                    qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
            elif ctx.has_permission("live.session.host"):
                qs = qs.filter(host_teacher_membership=ctx.membership)
            else:
                raise DomainError(
                    "You do not have permission to view live classrooms.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
        else:
            raise DomainError("Unauthorized context.", code="permission_denied", status_code=403)
        return list(qs)


@transaction.atomic
def schedule_live_room(
    *,
    ctx: RequestContext,
    class_session_id: UUID,
    title: str = "",
    chat_enabled: bool = True,
    student_mic_allowed: bool = False,
    student_camera_allowed: bool = False,
    screen_share_allowed: bool = True,
    min_attendance_duration_pct: int = 60,
    recording_opt_in: bool = False,
    recording_retention_days: int = 30,
    max_participants: int = 120,
) -> LiveRoom:
    assert ctx.institute is not None and ctx.membership is not None
    if not is_staff_context(ctx) or not (
        ctx.has_permission("live.session.host") or ctx.has_permission("academics.manage")
    ):
        raise DomainError(
            "Scheduling live classrooms requires live.session.host or academics.manage permission.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    with rls_tenant_context(ctx.institute.id):
        sess = (
            ClassSession.objects.select_related("branch", "batch", "subject")
            .filter(institute=ctx.institute, id=class_session_id)
            .first()
        )
        if sess is None:
            raise DomainError("Class session not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, sess.branch_id)

        if not ctx.has_permission("academics.manage"):
            if sess.effective_teacher_membership_id != ctx.membership.id:
                raise DomainError(
                    "Teachers may only schedule live rooms for their own assigned class sessions.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        if sess.teaching_mode not in {
            TimetableSlot.TeachingMode.ONLINE,
            TimetableSlot.TeachingMode.HYBRID,
        }:
            raise DomainError(
                "Live classrooms can only be created for ONLINE or HYBRID class sessions.",
                code="invalid_teaching_mode",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if sess.status == ClassSession.Status.CANCELLED:
            raise DomainError(
                "Cannot create a live classroom for a cancelled session.",
                code="invalid_state_transition",
            )
        if LiveRoom.objects.filter(institute=ctx.institute, class_session=sess).exists():
            raise DomainError(
                "A live classroom is already scheduled for this class session.",
                code="duplicate_live_room",
                status_code=status.HTTP_409_CONFLICT,
            )

        if recording_opt_in:
            t_setting = TenantSetting.objects.filter(institute=ctx.institute).first()
            if t_setting is None or not t_setting.allow_live_recordings:
                raise DomainError(
                    "Institute settings have live classroom recordings disabled (allow_live_recordings=false).",
                    code="recording_not_enabled",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        room = LiveRoom(
            institute=ctx.institute,
            branch=sess.branch,
            class_session=sess,
            batch=sess.batch,
            subject=sess.subject,
            host_teacher_membership_id=sess.effective_teacher_membership_id,
            title=title.strip() or sess.topic or f"{sess.subject.name} — {sess.batch.name}",
            status=LiveRoom.Status.SCHEDULED,
            scheduled_start_at=sess.scheduled_start_at,
            scheduled_end_at=sess.scheduled_end_at,
            chat_enabled=chat_enabled,
            student_mic_allowed=student_mic_allowed,
            student_camera_allowed=student_camera_allowed,
            screen_share_allowed=screen_share_allowed,
            min_attendance_duration_pct=min_attendance_duration_pct,
            recording_opt_in=recording_opt_in,
            recording_retention_days=recording_retention_days,
            max_participants=max_participants,
        )
        room.livekit_room_name = build_opaque_room_name(ctx.institute.id, room.id)
        room.save()

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="live_classes.room.scheduled",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="LiveRoom",
        target_id=room.id,
        metadata={
            "class_session_id": str(sess.id),
            "batch_code": sess.batch.code,
            "teaching_mode": sess.teaching_mode,
            "recording_opt_in": room.recording_opt_in,
        },
        ip_address=ctx.ip_address,
    )
    return room


@transaction.atomic
def start_live_room(*, ctx: RequestContext, room_id: UUID) -> LiveRoom:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = (
            LiveRoom.objects.select_for_update(of=("self",))
            .select_related("class_session", "batch", "subject", "branch")
            .filter(institute=ctx.institute, id=room_id)
            .first()
        )
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        if room.status != LiveRoom.Status.SCHEDULED:
            raise DomainError(
                f"Cannot start live classroom from status '{room.status}'.",
                code="invalid_state_transition",
            )

        if not getattr(settings, "LIVEKIT_ENABLED", True):
            raise DomainError(
                "LiveKit SFU media transport is not enabled on this deployment yet.",
                code="livekit_disabled",
                status_code=503,
            )

        now = timezone.now()
        adapter = get_livekit_control_adapter()
        adapter.create_room(room_name=room.livekit_room_name, max_participants=room.max_participants)

        room.status = LiveRoom.Status.LIVE
        room.started_at = now
        room.started_by = ctx.user
        room.save(update_fields=["status", "started_at", "started_by", "updated_at"])

        if room.class_session.status == ClassSession.Status.SCHEDULED:
            room.class_session.status = ClassSession.Status.STARTED
            room.class_session.actual_start_at = now
            room.class_session.save(update_fields=["status", "actual_start_at", "updated_at"])

        LiveModerationEvent.objects.create(
            institute=ctx.institute,
            room=room,
            actor=ctx.user,
            action_type=LiveModerationEvent.ActionType.ROOM_STARTED,
            metadata={"livekit_mode": adapter.mode},
        )
        emit_live_class_event(
            institute_id=ctx.institute.id,
            batch_id=room.batch_id,
            room_id=room.id,
            room_title=room.title,
            started=True,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="live_classes.room.started",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="LiveRoom",
        target_id=room.id,
        metadata={"livekit_mode": get_livekit_runtime_mode()},
        ip_address=ctx.ip_address,
    )
    return room


@transaction.atomic
def end_live_room(*, ctx: RequestContext, room_id: UUID) -> LiveRoom:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = (
            LiveRoom.objects.select_for_update(of=("self",))
            .select_related("class_session", "batch", "subject", "branch")
            .filter(institute=ctx.institute, id=room_id)
            .first()
        )
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        if room.status != LiveRoom.Status.LIVE:
            raise DomainError(
                f"Cannot end live classroom from status '{room.status}'.",
                code="invalid_state_transition",
            )

        now = timezone.now()
        adapter = get_livekit_control_adapter()
        adapter.delete_room(room_name=room.livekit_room_name)

        room.status = LiveRoom.Status.ENDED
        room.ended_at = now
        room.ended_by = ctx.user
        room.save(update_fields=["status", "ended_at", "ended_by", "updated_at"])

        for psess in LiveParticipantSession.objects.select_for_update().filter(
            institute=ctx.institute, room=room
        ):
            _close_open_intervals(
                psess, closed_at=now, source="room_end", room_started_at=room.started_at
            )

        LiveHandRaise.objects.filter(
            institute=ctx.institute, room=room, status=LiveHandRaise.Status.RAISED
        ).update(status=LiveHandRaise.Status.DISMISSED, resolved_at=now, resolved_by=ctx.user)

        if room.class_session.status == ClassSession.Status.STARTED:
            room.class_session.status = ClassSession.Status.COMPLETED
            room.class_session.actual_end_at = now
            room.class_session.save(update_fields=["status", "actual_end_at", "updated_at"])

        LiveModerationEvent.objects.create(
            institute=ctx.institute,
            room=room,
            actor=ctx.user,
            action_type=LiveModerationEvent.ActionType.ROOM_ENDED,
            metadata={"livekit_mode": adapter.mode},
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="live_classes.room.ended",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="LiveRoom",
        target_id=room.id,
        ip_address=ctx.ip_address,
    )
    return room


@transaction.atomic
def cancel_live_room(*, ctx: RequestContext, room_id: UUID, reason: str = "") -> LiveRoom:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = (
            LiveRoom.objects.select_for_update(of=("self",))
            .filter(institute=ctx.institute, id=room_id)
            .first()
        )
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        if room.status != LiveRoom.Status.SCHEDULED:
            raise DomainError(
                "Only SCHEDULED live classrooms can be cancelled.",
                code="invalid_state_transition",
            )
        room.status = LiveRoom.Status.CANCELLED
        room.cancellation_reason = reason.strip()
        room.save(update_fields=["status", "cancellation_reason", "updated_at"])

        LiveModerationEvent.objects.create(
            institute=ctx.institute,
            room=room,
            actor=ctx.user,
            action_type=LiveModerationEvent.ActionType.ROOM_CANCELLED,
            reason=room.cancellation_reason,
        )
        emit_live_class_event(
            institute_id=ctx.institute.id,
            batch_id=room.batch_id,
            room_id=room.id,
            room_title=room.title,
            started=False,
            reason=room.cancellation_reason,
        )
    return room


@transaction.atomic
def issue_live_join_token(
    *,
    ctx: RequestContext,
    room_id: UUID,
    client_platform: str = "web",
) -> tuple[MintedLiveKitToken, LiveRoom, LiveParticipantSession]:
    """Validate every tenancy, enrollment, role, lifecycle & kick constraint before issuing a LiveKit JWT."""
    assert ctx.institute is not None and ctx.membership is not None
    if is_guardian_context(ctx):
        raise DomainError(
            "Guardians are not authorized to join live classrooms.",
            code="guardian_live_join_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    with rls_tenant_context(ctx.institute.id):
        room = (
            LiveRoom.objects.select_for_update(of=("self",))
            .select_related("branch", "batch", "subject", "class_session")
            .filter(institute=ctx.institute, id=room_id)
            .first()
        )
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)

        is_host = _is_room_host_or_admin(ctx, room)
        if is_host:
            if room.status not in {LiveRoom.Status.SCHEDULED, LiveRoom.Status.LIVE}:
                raise DomainError(
                    f"Cannot join a classroom in '{room.status}' state.",
                    code="room_not_joinable",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            p_role = (
                LiveJoinGrant.ParticipantRole.HOST
                if room.host_teacher_membership_id == ctx.membership.id
                else LiveJoinGrant.ParticipantRole.CO_HOST
            )
            can_publish = True
            can_publish_data = True
        elif is_student_context(ctx):
            if not ctx.has_permission("live.session.join"):
                raise DomainError(
                    "Missing live.session.join permission.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            if room.status != LiveRoom.Status.LIVE:
                raise DomainError(
                    "Students may only join once the teacher has started the live classroom.",
                    code="room_not_live",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            enrolled = BatchEnrollment.objects.filter(
                institute=ctx.institute,
                student_profile__membership=ctx.membership,
                batch_id=room.batch_id,
                status=BatchEnrollment.Status.ACTIVE,
            ).exists()
            if not enrolled:
                raise DomainError(
                    "You are not actively enrolled in the batch for this live classroom.",
                    code="unenrolled_student",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            p_role = LiveJoinGrant.ParticipantRole.STUDENT
            can_publish = bool(room.student_mic_allowed or room.student_camera_allowed)
            can_publish_data = bool(room.chat_enabled)
        else:
            raise DomainError(
                "You are not authorized to join this live classroom.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        existing_psess = LiveParticipantSession.objects.filter(
            institute=ctx.institute, room=room, membership=ctx.membership
        ).first()
        if existing_psess is not None and existing_psess.was_kicked:
            raise DomainError(
                "You were removed from this live classroom and cannot rejoin.",
                code="participant_kicked",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        active_count = LiveParticipantSession.objects.filter(
            institute=ctx.institute, room=room, is_connected=True
        ).count()
        if (existing_psess is None or not existing_psess.is_connected) and active_count >= room.max_participants:
            raise DomainError(
                f"Live classroom has reached its participant limit ({room.max_participants}).",
                code="room_capacity_reached",
                status_code=status.HTTP_409_CONFLICT,
            )

        identity = build_opaque_participant_identity(ctx.membership.id)
        psess, _ = LiveParticipantSession.objects.get_or_create(
            institute=ctx.institute,
            room=room,
            membership=ctx.membership,
            defaults={
                "user": ctx.user,
                "participant_identity": identity,
                "display_name": ctx.user.full_name,
                "participant_role": p_role,
            },
        )
        if psess.display_name != ctx.user.full_name:
            psess.display_name = ctx.user.full_name
            psess.save(update_fields=["display_name", "updated_at"])

        minted = mint_livekit_access_token(
            room_name=room.livekit_room_name,
            participant_identity=identity,
            display_name=ctx.user.full_name,
            participant_role=p_role,
            can_publish=can_publish and not psess.is_audio_muted_by_host,
            can_publish_data=can_publish_data,
            is_host=is_host,
        )

        # Append-only issuance ledger
        LiveJoinGrant.objects.create(
            institute=ctx.institute,
            room=room,
            membership=ctx.membership,
            user=ctx.user,
            token_jti=minted.token_jti,
            participant_identity=identity,
            participant_role=p_role,
            issued_at=minted.issued_at,
            expires_at=minted.expires_at,
            grants_snapshot=minted.grants,
            client_platform=client_platform[:32],
            ip_address=ctx.ip_address,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="live_classes.token.issued",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="LiveRoom",
        target_id=room.id,
        metadata={
            "participant_role": p_role,
            "token_jti": minted.token_jti,
            "expires_at": minted.expires_at.isoformat(),
            "livekit_mode": minted.livekit_mode,
        },
        ip_address=ctx.ip_address,
    )
    return minted, room, psess


@transaction.atomic
def record_participant_presence(
    *,
    ctx: RequestContext,
    room_id: UUID,
    event_type: str,
) -> LiveParticipantSession:
    """Record client JOINED/RECONNECTED/HEARTBEAT/LEFT presence transitions cleanly."""
    assert ctx.institute is not None and ctx.membership is not None
    if is_guardian_context(ctx):
        raise DomainError(
            "Guardians cannot participate in live rooms.",
            code="guardian_live_join_denied",
            status_code=403,
        )

    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        room = LiveRoom.objects.filter(institute=ctx.institute, id=room_id).first()
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        psess = (
            LiveParticipantSession.objects.select_for_update()
            .filter(institute=ctx.institute, room=room, membership=ctx.membership)
            .first()
        )
        if psess is None:
            raise DomainError(
                "Request a join token before reporting classroom presence.",
                code="join_token_required",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if psess.was_kicked:
            raise DomainError(
                "Participant access has been revoked from this live classroom.",
                code="participant_kicked",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if event_type in {"JOINED", "RECONNECTED"}:
            if room.status != LiveRoom.Status.LIVE:
                raise DomainError("Classroom is not currently LIVE.", code="room_not_live", status_code=403)
            intervals = list(psess.intervals_json or [])
            has_open = any(i.get("left_at") is None for i in intervals)
            if not has_open:
                intervals.append({"joined_at": now.isoformat(), "left_at": None, "source": "client_presence"})
                psess.join_count += 1
                if psess.join_count > 1 or event_type == "RECONNECTED":
                    psess.reconnect_count += 1
            if psess.first_joined_at is None:
                psess.first_joined_at = now
            psess.last_joined_at = now
            psess.is_connected = True
            psess.intervals_json = intervals
            psess.total_duration_seconds = compute_merged_duration_seconds(
                intervals, window_start=room.started_at, window_end=now
            )
            psess.save()
        elif event_type == "HEARTBEAT":
            if psess.is_connected:
                psess.total_duration_seconds = compute_merged_duration_seconds(
                    list(psess.intervals_json or []), window_start=room.started_at, window_end=now
                )
                psess.save(update_fields=["total_duration_seconds", "updated_at"])
        elif event_type == "LEFT":
            _close_open_intervals(
                psess, closed_at=now, source="client_left", room_started_at=room.started_at
            )
        else:
            raise DomainError("Unsupported presence event_type.", code="validation_error")
        return psess


@transaction.atomic
def update_room_controls(
    *,
    ctx: RequestContext,
    room_id: UUID,
    chat_enabled: bool | None = None,
    student_mic_allowed: bool | None = None,
    student_camera_allowed: bool | None = None,
    screen_share_allowed: bool | None = None,
) -> LiveRoom:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = (
            LiveRoom.objects.select_for_update()
            .filter(institute=ctx.institute, id=room_id)
            .first()
        )
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        if room.status in {LiveRoom.Status.ENDED, LiveRoom.Status.CANCELLED}:
            raise DomainError("Cannot modify controls on a closed room.", code="invalid_state_transition")

        events: list[tuple[str, dict[str, Any]]] = []
        if chat_enabled is not None and chat_enabled != room.chat_enabled:
            room.chat_enabled = chat_enabled
            events.append((LiveModerationEvent.ActionType.TOGGLE_CHAT, {"chat_enabled": chat_enabled}))
        if student_mic_allowed is not None and student_mic_allowed != room.student_mic_allowed:
            room.student_mic_allowed = student_mic_allowed
            events.append(
                (LiveModerationEvent.ActionType.TOGGLE_STUDENT_MIC, {"student_mic_allowed": student_mic_allowed})
            )
        if student_camera_allowed is not None and student_camera_allowed != room.student_camera_allowed:
            room.student_camera_allowed = student_camera_allowed
            events.append(
                (LiveModerationEvent.ActionType.TOGGLE_STUDENT_CAM, {"student_camera_allowed": student_camera_allowed})
            )
        if screen_share_allowed is not None:
            room.screen_share_allowed = screen_share_allowed

        room.save(
            update_fields=[
                "chat_enabled",
                "student_mic_allowed",
                "student_camera_allowed",
                "screen_share_allowed",
                "updated_at",
            ]
        )
        for act, meta in events:
            LiveModerationEvent.objects.create(
                institute=ctx.institute, room=room, actor=ctx.user, action_type=act, metadata=meta
            )
        return room


@transaction.atomic
def moderate_participant(
    *,
    ctx: RequestContext,
    room_id: UUID,
    target_membership_id: UUID,
    action: str,
    reason: str = "",
) -> LiveParticipantSession:
    assert ctx.institute is not None
    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        room = LiveRoom.objects.filter(institute=ctx.institute, id=room_id).first()
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        if room.status != LiveRoom.Status.LIVE:
            raise DomainError("Moderation actions require a LIVE room.", code="invalid_state_transition")

        psess = (
            LiveParticipantSession.objects.select_for_update()
            .filter(institute=ctx.institute, room=room, membership_id=target_membership_id)
            .first()
        )
        if psess is None:
            raise DomainError("Participant session not found in this room.", code="resource_not_found", status_code=404)
        if psess.membership_id == room.host_teacher_membership_id and action == "KICK_PARTICIPANT":
            raise DomainError("Cannot kick the assigned host teacher.", code="invalid_state_transition")

        adapter = get_livekit_control_adapter()
        if action == "MUTE_AUDIO":
            psess.is_audio_muted_by_host = True
            psess.save(update_fields=["is_audio_muted_by_host", "updated_at"])
            adapter.mute_published_track(
                room_name=room.livekit_room_name,
                participant_identity=psess.participant_identity,
                muted=True,
                track_type="AUDIO",
            )
            mod_type = LiveModerationEvent.ActionType.MUTE_AUDIO
        elif action == "UNMUTE_AUDIO":
            psess.is_audio_muted_by_host = False
            psess.save(update_fields=["is_audio_muted_by_host", "updated_at"])
            mod_type = LiveModerationEvent.ActionType.UNMUTE_AUDIO
        elif action == "MUTE_VIDEO":
            psess.is_video_muted_by_host = True
            psess.save(update_fields=["is_video_muted_by_host", "updated_at"])
            adapter.mute_published_track(
                room_name=room.livekit_room_name,
                participant_identity=psess.participant_identity,
                muted=True,
                track_type="VIDEO",
            )
            mod_type = LiveModerationEvent.ActionType.MUTE_VIDEO
        elif action == "KICK_PARTICIPANT":
            _close_open_intervals(
                psess, closed_at=now, source="host_kick", room_started_at=room.started_at
            )
            psess.was_kicked = True
            psess.kicked_at = now
            psess.kicked_reason = reason.strip() or "Removed by classroom host"
            psess.save(update_fields=["was_kicked", "kicked_at", "kicked_reason", "updated_at"])
            adapter.remove_participant(
                room_name=room.livekit_room_name,
                participant_identity=psess.participant_identity,
            )
            mod_type = LiveModerationEvent.ActionType.KICK_PARTICIPANT
        else:
            raise DomainError("Unsupported moderation action.", code="validation_error")

        LiveModerationEvent.objects.create(
            institute=ctx.institute,
            room=room,
            actor=ctx.user,
            target_membership_id=target_membership_id,
            action_type=mod_type,
            reason=reason.strip(),
            metadata={"participant_identity": psess.participant_identity},
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action=f"live_classes.moderation.{action.lower()}",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="LiveParticipantSession",
        target_id=psess.id,
        reason=reason.strip(),
        ip_address=ctx.ip_address,
    )
    return psess


@transaction.atomic
def post_chat_message(*, ctx: RequestContext, room_id: UUID, body: str) -> LiveChatMessage:
    assert ctx.institute is not None and ctx.membership is not None
    clean_body = body.strip()
    if not clean_body or len(clean_body) > 1000:
        raise DomainError("Chat message must be between 1 and 1000 characters.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        room = LiveRoom.objects.filter(institute=ctx.institute, id=room_id).first()
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_can_view_room(ctx, room)
        if room.status != LiveRoom.Status.LIVE:
            raise DomainError("Chat is only open while the classroom is LIVE.", code="room_not_live")

        is_host = _is_room_host_or_admin(ctx, room)
        if not is_host:
            if not room.chat_enabled:
                raise DomainError(
                    "Classroom chat is currently paused by the host.",
                    code="chat_disabled",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            psess = LiveParticipantSession.objects.filter(
                institute=ctx.institute, room=room, membership=ctx.membership
            ).first()
            if psess is not None and psess.was_kicked:
                raise DomainError(
                    "Removed participants cannot post chat messages.",
                    code="participant_kicked",
                    status_code=403,
                )
            sender_role = LiveJoinGrant.ParticipantRole.STUDENT
        else:
            sender_role = (
                LiveJoinGrant.ParticipantRole.HOST
                if room.host_teacher_membership_id == ctx.membership.id
                else LiveJoinGrant.ParticipantRole.CO_HOST
            )

        return LiveChatMessage.objects.create(
            institute=ctx.institute,
            room=room,
            sender_membership=ctx.membership,
            sender_display_name=ctx.user.full_name,
            sender_role=sender_role,
            body=clean_body,
        )


@transaction.atomic
def delete_chat_message(
    *, ctx: RequestContext, room_id: UUID, message_id: UUID, reason: str = ""
) -> LiveChatMessage:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = LiveRoom.objects.filter(institute=ctx.institute, id=room_id).first()
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        msg = (
            LiveChatMessage.objects.select_for_update()
            .filter(institute=ctx.institute, room=room, id=message_id)
            .first()
        )
        if msg is None:
            raise DomainError("Chat message not found.", code="resource_not_found", status_code=404)
        msg.is_deleted = True
        msg.deleted_by = ctx.user
        msg.deleted_at = timezone.now()
        msg.deletion_reason = reason.strip() or "Removed by moderator"
        msg.save(update_fields=["is_deleted", "deleted_by", "deleted_at", "deletion_reason", "updated_at"])
        LiveModerationEvent.objects.create(
            institute=ctx.institute,
            room=room,
            actor=ctx.user,
            target_membership_id=msg.sender_membership_id,
            action_type=LiveModerationEvent.ActionType.DELETE_CHAT_MESSAGE,
            reason=msg.deletion_reason,
            metadata={"message_id": str(msg.id)},
        )
        return msg


@transaction.atomic
def raise_or_lower_hand(
    *, ctx: RequestContext, room_id: UUID, raise_hand: bool, note: str = ""
) -> LiveHandRaise | None:
    assert ctx.institute is not None and ctx.membership is not None
    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        room = LiveRoom.objects.filter(institute=ctx.institute, id=room_id).first()
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_can_view_room(ctx, room)
        if room.status != LiveRoom.Status.LIVE:
            raise DomainError("Raise-hand is only available while the classroom is LIVE.", code="room_not_live")

        psess = LiveParticipantSession.objects.filter(
            institute=ctx.institute, room=room, membership=ctx.membership
        ).first()
        if psess is not None and psess.was_kicked:
            raise DomainError("Removed participants cannot raise hands.", code="participant_kicked", status_code=403)

        active = LiveHandRaise.objects.filter(
            institute=ctx.institute,
            room=room,
            participant_membership=ctx.membership,
            status=LiveHandRaise.Status.RAISED,
        ).first()

        if raise_hand:
            if active is not None:
                return active
            return LiveHandRaise.objects.create(
                institute=ctx.institute,
                room=room,
                participant_membership=ctx.membership,
                participant_display_name=ctx.user.full_name,
                status=LiveHandRaise.Status.RAISED,
                note=note.strip()[:200],
                raised_at=now,
            )

        if active is not None:
            active.status = LiveHandRaise.Status.LOWERED
            active.resolved_at = now
            active.resolved_by = ctx.user
            active.save(update_fields=["status", "resolved_at", "resolved_by", "updated_at"])
            return active
        return None


@transaction.atomic
def resolve_hand_raise(
    *, ctx: RequestContext, room_id: UUID, hand_id: UUID, action: str
) -> LiveHandRaise:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = LiveRoom.objects.filter(institute=ctx.institute, id=room_id).first()
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        hand = (
            LiveHandRaise.objects.select_for_update()
            .filter(institute=ctx.institute, room=room, id=hand_id)
            .first()
        )
        if hand is None:
            raise DomainError("Hand-raise entry not found.", code="resource_not_found", status_code=404)
        if hand.status != LiveHandRaise.Status.RAISED:
            raise DomainError("Hand-raise entry is already resolved.", code="invalid_state_transition")

        if action == "CALL_ON":
            hand.status = LiveHandRaise.Status.CALLED_ON
            mod_act = LiveModerationEvent.ActionType.CALL_ON_HAND
        elif action == "DISMISS":
            hand.status = LiveHandRaise.Status.DISMISSED
            mod_act = LiveModerationEvent.ActionType.DISMISS_HAND
        else:
            raise DomainError("Invalid hand action; use CALL_ON or DISMISS.", code="validation_error")

        hand.resolved_at = timezone.now()
        hand.resolved_by = ctx.user
        hand.save(update_fields=["status", "resolved_at", "resolved_by", "updated_at"])
        LiveModerationEvent.objects.create(
            institute=ctx.institute,
            room=room,
            actor=ctx.user,
            target_membership_id=hand.participant_membership_id,
            action_type=mod_act,
            metadata={"hand_id": str(hand.id)},
        )
        return hand


@transaction.atomic
def request_recording_egress(*, ctx: RequestContext, room_id: UUID) -> None:
    """Explicit opt-in gate for recordings (actual LiveKit Egress deferred to Gate H2 / T-H03)."""
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = LiveRoom.objects.filter(institute=ctx.institute, id=room_id).first()
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_room_host_or_admin(ctx, room)
        t_setting = TenantSetting.objects.filter(institute=ctx.institute).first()
        tenant_allows = bool(t_setting and t_setting.allow_live_recordings)

        reason_txt = (
            "Recording egress deferred to Gate H2 (T-H03)"
            if (tenant_allows and room.recording_opt_in)
            else "Recording opt-in disabled"
        )
        LiveModerationEvent.objects.create(
            institute=ctx.institute,
            room=room,
            actor=ctx.user,
            action_type=LiveModerationEvent.ActionType.RECORDING_EGRESS_DENIED,
            reason=reason_txt,
        )

    if not tenant_allows or not room.recording_opt_in:
        raise DomainError(
            "Classroom recording is disabled by institute policy or room opt-in settings.",
            code="recording_not_enabled",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    raise DomainError(
        "Live classroom recording egress & private S3 playback are explicitly deferred to Gate H2 (T-H03).",
        code="recording_egress_deferred_t_h03",
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
    )


@transaction.atomic
def reconcile_room_attendance(
    *, ctx: RequestContext, room_id: UUID, apply_to_draft: bool = False
) -> dict[str, Any]:
    """Compute honest multi-interval online presence duration and optionally populate DRAFT register ONLY.

    - NEVER treats brief room entry (e.g. 10 seconds) as PRESENT.
    - NEVER overwrites a FINALIZED StudentAttendanceRegister (returns 409 Conflict).
    - Leaves register status in DRAFT so mandatory teacher verification & finalization remain enforced.
    """
    assert ctx.institute is not None
    require_staff_permission(ctx, "attendance.manage")

    with rls_tenant_context(ctx.institute.id):
        room = (
            LiveRoom.objects.select_related("class_session", "batch", "branch", "subject")
            .filter(institute=ctx.institute, id=room_id)
            .first()
        )
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        is_branch_mgr = ctx.has_permission("academics.manage") and ctx.can_access_branch(
            room.branch_id
        )
        if not (_is_room_host_or_admin(ctx, room) or is_branch_mgr):
            raise DomainError(
                "Not authorized to reconcile attendance for this room.",
                code="permission_denied",
                status_code=403,
            )
        if room.started_at is None:
            raise DomainError(
                "Classroom has not started yet; no participation telemetry exists to reconcile.",
                code="invalid_state_transition",
            )

        effective_end = room.ended_at or timezone.now()
        room_duration_seconds = max(1, int((effective_end - room.started_at).total_seconds()))
        threshold_pct = room.min_attendance_duration_pct
        partial_floor_pct = max(20, threshold_pct // 2)

        enrollments = list(
            BatchEnrollment.objects.select_related("student_profile__membership")
            .filter(
                institute=ctx.institute,
                batch_id=room.batch_id,
                status=BatchEnrollment.Status.ACTIVE,
            )
            .order_by("student_profile__full_name")
        )
        psess_by_mem = {
            p.membership_id: p
            for p in LiveParticipantSession.objects.filter(institute=ctx.institute, room=room)
        }

        recommendations: list[dict[str, Any]] = []
        for enr in enrollments:
            stu: StudentProfile = enr.student_profile
            psess = psess_by_mem.get(stu.membership_id)
            if psess is not None:
                attended_secs = compute_merged_duration_seconds(
                    list(psess.intervals_json or []),
                    window_start=room.started_at,
                    window_end=effective_end,
                )
                reconnects = psess.reconnect_count
                was_kicked = psess.was_kicked
                join_count = psess.join_count
            else:
                attended_secs = 0
                reconnects = 0
                was_kicked = False
                join_count = 0

            presence_pct = min(100.0, round((attended_secs / room_duration_seconds) * 100.0, 2))
            if was_kicked:
                rec_status = StudentAttendanceRecord.Status.ABSENT
                rationale = f"Removed from classroom ({attended_secs}s / {presence_pct}% presence)"
            elif presence_pct >= threshold_pct:
                rec_status = StudentAttendanceRecord.Status.PRESENT
                rationale = f"Online presence {attended_secs}s ({presence_pct}% >= {threshold_pct}% threshold)"
            elif presence_pct >= partial_floor_pct:
                rec_status = StudentAttendanceRecord.Status.LATE
                rationale = (
                    f"Partial online presence {attended_secs}s "
                    f"({presence_pct}% < {threshold_pct}% threshold; review required)"
                )
            else:
                rec_status = StudentAttendanceRecord.Status.ABSENT
                rationale = (
                    "No join telemetry (0s)"
                    if join_count == 0
                    else (
                        f"Insufficient online presence {attended_secs}s "
                        f"({presence_pct}% < {threshold_pct}% threshold)"
                    )
                )

            recommendations.append(
                {
                    "enrollment_id": str(enr.id),
                    "student_profile_id": str(stu.id),
                    "student_name": stu.full_name,
                    "admission_number": stu.admission_number,
                    "join_count": join_count,
                    "reconnect_count": reconnects,
                    "attended_seconds": attended_secs,
                    "presence_pct": presence_pct,
                    "was_kicked": was_kicked,
                    "recommended_status": rec_status,
                    "rationale": rationale,
                }
            )

        register_id: str | None = None
        register_status: str | None = None
        applied = False

        if apply_to_draft:
            reg = get_or_open_session_register(ctx=ctx, session_id=room.class_session_id)
            locked_reg = StudentAttendanceRegister.objects.select_for_update().get(id=reg.id)
            if locked_reg.status == StudentAttendanceRegister.Status.FINALIZED:
                raise DomainError(
                    "Attendance register is already FINALIZED. Online reconciliation cannot "
                    "overwrite finalized attendance; file an audited correction instead.",
                    code="register_finalized",
                    status_code=status.HTTP_409_CONFLICT,
                )

            now = timezone.now()
            rec_map = {
                str(r.enrollment_id): r
                for r in StudentAttendanceRecord.objects.select_for_update().filter(
                    institute=ctx.institute, register=locked_reg
                )
            }
            for item in recommendations:
                row = rec_map.get(item["enrollment_id"])
                if row is not None:
                    row.status = item["recommended_status"]
                    row.note = item["rationale"][:255]
                    row.marked_by = ctx.user
                    row.marked_at = now
                    row.save(update_fields=["status", "note", "marked_by", "marked_at", "updated_at"])

            locked_reg.version += 1
            locked_reg.save(update_fields=["version", "updated_at"])
            room.attendance_reconciled_at = now
            room.save(update_fields=["attendance_reconciled_at", "updated_at"])

            LiveModerationEvent.objects.create(
                institute=ctx.institute,
                room=room,
                actor=ctx.user,
                action_type=LiveModerationEvent.ActionType.ATTENDANCE_RECONCILED,
                metadata={
                    "register_id": str(locked_reg.id),
                    "student_count": len(recommendations),
                    "threshold_pct": threshold_pct,
                },
            )
            register_id = str(locked_reg.id)
            register_status = locked_reg.status
            applied = True

            record_audit_event(
                scope=AuditEvent.Scope.TENANT,
                institute_id=ctx.institute.id,
                action="live_classes.attendance.reconciled_to_draft",
                actor_user_id=ctx.user.id,
                actor_email=ctx.user.email,
                target_type="StudentAttendanceRegister",
                target_id=locked_reg.id,
                metadata={
                    "room_id": str(room.id),
                    "student_count": len(recommendations),
                    "threshold_pct": threshold_pct,
                },
                ip_address=ctx.ip_address,
            )
        else:
            existing_reg = StudentAttendanceRegister.objects.filter(
                institute=ctx.institute, session=room.class_session
            ).first()
            if existing_reg is not None:
                register_id = str(existing_reg.id)
                register_status = existing_reg.status

        return {
            "room_id": str(room.id),
            "class_session_id": str(room.class_session_id),
            "room_status": room.status,
            "room_duration_seconds": room_duration_seconds,
            "min_attendance_duration_pct": threshold_pct,
            "applied_to_draft": applied,
            "register_id": register_id,
            "register_status": register_status,
            "teacher_finalization_required": True,
            "recommendations": recommendations,
        }


@transaction.atomic
def process_livekit_webhook(*, auth_header: str, raw_body: bytes) -> dict[str, Any]:
    """Authenticate, deduplicate, and apply signed LiveKit webhook events cleanly."""
    verify_livekit_webhook_signature(auth_header, raw_body)

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise DomainError("Malformed JSON webhook body.", code="validation_error") from exc

    if not isinstance(payload, dict):
        raise DomainError("Webhook payload must be a JSON object.", code="validation_error")

    event_id = str(payload.get("id") or "").strip()
    event_type = str(payload.get("event") or "").strip()
    room_obj = payload.get("room") or {}
    part_obj = payload.get("participant") or {}
    room_name = str(room_obj.get("name") or "").strip()
    part_identity = str(part_obj.get("identity") or "").strip()

    if not event_id or not event_type or not room_name:
        raise DomainError(
            "LiveKit webhook requires 'id', 'event', and 'room.name'.",
            code="validation_error",
        )

    raw_ts = payload.get("createdAt")
    if isinstance(raw_ts, (int, float)) and raw_ts > 0:
        event_ts = datetime.fromtimestamp(float(raw_ts), tz=UTC)
    else:
        event_ts = timezone.now()

    payload_hash = hashlib.sha256(raw_body).hexdigest()

    # Global idempotent deduplication BEFORE processing
    if LiveWebhookEvent.objects.filter(event_id=event_id).exists():
        return {"processed": False, "duplicate": True, "event_id": event_id}

    # Resolve tenant strictly from server-side room_name (never from unverified headers)
    with rls_platform_context():
        room_meta = (
            LiveRoom.objects.filter(livekit_room_name=room_name)
            .values("id", "institute_id", "started_at")
            .first()
        )

    inst_id: UUID | None = room_meta["institute_id"] if room_meta else None

    try:
        LiveWebhookEvent.objects.create(
            event_id=event_id,
            event_type=event_type,
            livekit_room_name=room_name,
            institute_id_resolved=inst_id,
            participant_identity=part_identity[:80],
            payload_sha256=payload_hash,
            event_timestamp=event_ts,
            processed_status="PROCESSED" if inst_id else "UNKNOWN_ROOM",
        )
    except IntegrityError:
        return {"processed": False, "duplicate": True, "event_id": event_id}

    if inst_id is None or room_meta is None:
        return {"processed": False, "duplicate": False, "event_id": event_id, "status": "UNKNOWN_ROOM"}

    with rls_tenant_context(inst_id):
        room = LiveRoom.objects.select_for_update().get(id=room_meta["id"], institute_id=inst_id)
        if event_type == "participant_joined" and part_identity:
            psess = (
                LiveParticipantSession.objects.select_for_update()
                .filter(institute_id=inst_id, room=room, participant_identity=part_identity)
                .first()
            )
            if psess is not None:
                if psess.was_kicked:
                    get_livekit_control_adapter().remove_participant(
                        room_name=room.livekit_room_name, participant_identity=part_identity
                    )
                else:
                    intervals = list(psess.intervals_json or [])
                    has_open = any(i.get("left_at") is None for i in intervals)
                    if not has_open:
                        intervals.append(
                            {"joined_at": event_ts.isoformat(), "left_at": None, "source": "webhook"}
                        )
                        psess.join_count += 1
                        if psess.join_count > 1:
                            psess.reconnect_count += 1
                    if psess.first_joined_at is None:
                        psess.first_joined_at = event_ts
                    psess.last_joined_at = event_ts
                    psess.is_connected = True
                    psess.intervals_json = intervals
                    psess.total_duration_seconds = compute_merged_duration_seconds(
                        intervals, window_start=room.started_at, window_end=event_ts
                    )
                    psess.save()
        elif event_type == "participant_left" and part_identity:
            psess = (
                LiveParticipantSession.objects.select_for_update()
                .filter(institute_id=inst_id, room=room, participant_identity=part_identity)
                .first()
            )
            if psess is not None:
                _close_open_intervals(
                    psess, closed_at=event_ts, source="webhook_left", room_started_at=room.started_at
                )
        elif event_type == "room_finished":
            if room.status == LiveRoom.Status.LIVE:
                room.status = LiveRoom.Status.ENDED
                room.ended_at = event_ts
                room.save(update_fields=["status", "ended_at", "updated_at"])
                for psess in LiveParticipantSession.objects.select_for_update().filter(
                    institute_id=inst_id, room=room
                ):
                    _close_open_intervals(
                        psess, closed_at=event_ts, source="webhook_room_finished", room_started_at=room.started_at
                    )

    return {"processed": True, "duplicate": False, "event_id": event_id, "event_type": event_type}


def revoke_live_access_for_membership(
    *, institute_id: UUID, membership_id: UUID, actor_user: Any, reason: str
) -> int:
    """Immediately kick a deactivated/suspended member from all active LIVE classrooms."""
    now = timezone.now()
    kicked = 0
    adapter = get_livekit_control_adapter()
    with rls_tenant_context(institute_id):
        active_sessions = list(
            LiveParticipantSession.objects.select_for_update(of=("self",))
            .select_related("room")
            .filter(
                institute_id=institute_id,
                membership_id=membership_id,
                room__status=LiveRoom.Status.LIVE,
            )
        )
        for psess in active_sessions:
            _close_open_intervals(
                psess, closed_at=now, source="membership_revoked", room_started_at=psess.room.started_at
            )
            psess.was_kicked = True
            psess.kicked_at = now
            psess.kicked_reason = reason or "Membership revoked"
            psess.save(update_fields=["was_kicked", "kicked_at", "kicked_reason", "updated_at"])
            adapter.remove_participant(
                room_name=psess.room.livekit_room_name,
                participant_identity=psess.participant_identity,
            )
            LiveModerationEvent.objects.create(
                institute_id=institute_id,
                room=psess.room,
                actor=actor_user,
                target_membership_id=membership_id,
                action_type=LiveModerationEvent.ActionType.REVOKE_MEMBERSHIP_ACCESS,
                reason=psess.kicked_reason,
                metadata={"participant_identity": psess.participant_identity},
            )
            kicked += 1
    return kicked


def revoke_live_access_for_institute(
    *, institute_id: UUID, actor_user: Any, reason: str
) -> int:
    """Immediately terminate active LIVE classrooms when an institute is suspended."""
    now = timezone.now()
    ended_count = 0
    adapter = get_livekit_control_adapter()
    with rls_tenant_context(institute_id):
        live_rooms = list(
            LiveRoom.objects.select_for_update().filter(
                institute_id=institute_id, status=LiveRoom.Status.LIVE
            )
        )
        for room in live_rooms:
            adapter.delete_room(room_name=room.livekit_room_name)
            room.status = LiveRoom.Status.ENDED
            room.ended_at = now
            room.ended_by = actor_user
            room.save(update_fields=["status", "ended_at", "ended_by", "updated_at"])
            for psess in LiveParticipantSession.objects.select_for_update().filter(
                institute_id=institute_id, room=room
            ):
                _close_open_intervals(
                    psess, closed_at=now, source="institute_suspended", room_started_at=room.started_at
                )
                psess.was_kicked = True
                psess.kicked_at = now
                psess.kicked_reason = reason or "Institute suspended"
                psess.save(update_fields=["was_kicked", "kicked_at", "kicked_reason", "updated_at"])
                adapter.remove_participant(
                    room_name=room.livekit_room_name,
                    participant_identity=psess.participant_identity,
                )
            LiveModerationEvent.objects.create(
                institute_id=institute_id,
                room=room,
                actor=actor_user,
                action_type=LiveModerationEvent.ActionType.REVOKE_MEMBERSHIP_ACCESS,
                reason=reason or "Institute suspended",
                metadata={"scope": "institute_suspension"},
            )
            ended_count += 1
    return ended_count


def get_room_state_bundle(*, ctx: RequestContext, room_id: UUID) -> dict[str, Any]:
    """Return full authorized LiveRoom detail including participants, chat, raised hands & moderation log."""
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        room = (
            LiveRoom.objects.select_related(
                "branch", "batch", "subject", "class_session", "host_teacher_membership__user"
            )
            .filter(institute=ctx.institute, id=room_id)
            .first()
        )
        if room is None:
            raise DomainError("Live classroom not found.", code="resource_not_found", status_code=404)
        _assert_can_view_room(ctx, room)
        is_host = _is_room_host_or_admin(ctx, room)
        participants = list(
            LiveParticipantSession.objects.filter(institute=ctx.institute, room=room).order_by(
                "-is_connected", "display_name"
            )
        )
        chat_messages = list(
            LiveChatMessage.objects.filter(institute=ctx.institute, room=room).order_by("created_at")[:150]
        )
        hand_raises = list(
            LiveHandRaise.objects.filter(institute=ctx.institute, room=room).order_by("raised_at")[:100]
        )
        moderation_events = (
            list(
                LiveModerationEvent.objects.select_related("actor")
                .filter(institute=ctx.institute, room=room)
                .order_by("-created_at")[:50]
            )
            if is_host
            else []
        )
        return {
            "room": room,
            "is_host": is_host,
            "livekit_mode": get_livekit_runtime_mode(),
            "participants": participants,
            "chat_messages": chat_messages,
            "hand_raises": hand_raises,
            "moderation_events": moderation_events,
        }
