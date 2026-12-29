from __future__ import annotations

import json
from datetime import timedelta

import jwt
import pytest
from django.conf import settings
from django.db import DatabaseError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from modules.academics.models import (
    AcademicYear,
    Batch,
    BatchEnrollment,
    ClassSession,
    Course,
    Subject,
    TeacherAssignment,
    TimetableSlot,
)
from modules.admissions.models import StudentProfile
from modules.common.context import rls_tenant_context
from modules.live_classes.livekit_adapter import (
    LocalSimulatedControlAdapter,
    sign_livekit_webhook_payload,
)
from modules.live_classes.models import (
    LiveJoinGrant,
    LiveModerationEvent,
    LiveParticipantSession,
    LiveRoom,
    LiveWebhookEvent,
)
from modules.tenants.models import InstituteMembership, TenantSetting
from modules.tenants.services import sync_all_institutes_permissions
from tests.conftest import mobile_client_for

pytestmark = pytest.mark.django_db


def _setup_live_fixture(synthetic_world):
    sync_all_institutes_permissions()
    pwd = synthetic_world["password"]
    inst_a = synthetic_world["inst_a"]
    inst_b = synthetic_world["inst_b"]
    a_b1 = synthetic_world["a_b1"]
    a_b2 = synthetic_world["a_b2"]
    owner_a = synthetic_world["owner_a"]
    teacher_a = synthetic_world["teacher_a"]
    teacher_a_mem = synthetic_world["teacher_a_mem"]
    student_a1 = synthetic_world["student_a1"]
    student_a1_mem = synthetic_world["student_a1_mem"]
    guardian_v = synthetic_world["guardian_verified"]
    owner_b = synthetic_world["owner_b"]

    now = timezone.now()
    with rls_tenant_context(inst_a.id):
        ay = AcademicYear.objects.create(
            institute=inst_a,
            code="AYH01",
            name="AY Live 2026",
            start_date=now.date() - timedelta(days=30),
            end_date=now.date() + timedelta(days=300),
        )
        course = Course.objects.create(institute=inst_a, code="LIVE-CRS", name="JEE Live")
        subj = Subject.objects.create(institute=inst_a, code="LIVE-PHY", name="Physics")
        batch_a1 = Batch.objects.create(
            institute=inst_a,
            branch=a_b1,
            academic_year=ay,
            course=course,
            code="LIVE-B1",
            name="Batch Live Alpha",
            capacity=40,
            start_date=ay.start_date,
            end_date=ay.end_date,
        )
        batch_a2 = Batch.objects.create(
            institute=inst_a,
            branch=a_b2,
            academic_year=ay,
            course=course,
            code="LIVE-B2",
            name="Batch Live Beta (South)",
            capacity=40,
            start_date=ay.start_date,
            end_date=ay.end_date,
        )
        TeacherAssignment.objects.create(
            institute=inst_a,
            teacher_membership=teacher_a_mem,
            batch=batch_a1,
            subject=subj,
            effective_from=ay.start_date,
            assigned_by=owner_a,
        )
        sp1 = StudentProfile.objects.create(
            institute=inst_a,
            membership=student_a1_mem,
            primary_branch=a_b1,
            admission_number="ADM-H01-001",
            full_name=student_a1.full_name,
            contact_email=student_a1.email,
            admission_date=ay.start_date,
            academic_year_label="2026-27",
            admitted_by=owner_a,
        )
        enr1 = BatchEnrollment.objects.create(
            institute=inst_a,
            student_profile=sp1,
            batch=batch_a1,
            enrolled_on=ay.start_date,
            effective_from=ay.start_date,
            enrolled_by=owner_a,
        )
        online_sess = ClassSession.objects.create(
            institute=inst_a,
            branch=a_b1,
            batch=batch_a1,
            subject=subj,
            teacher_membership=teacher_a_mem,
            teaching_mode=TimetableSlot.TeachingMode.ONLINE,
            scheduled_start_at=now - timedelta(minutes=5),
            scheduled_end_at=now + timedelta(minutes=55),
            status=ClassSession.Status.SCHEDULED,
            topic="Electrostatics Live",
            created_by=owner_a,
        )
        physical_sess = ClassSession.objects.create(
            institute=inst_a,
            branch=a_b1,
            batch=batch_a1,
            subject=subj,
            teacher_membership=teacher_a_mem,
            teaching_mode=TimetableSlot.TeachingMode.PHYSICAL,
            scheduled_start_at=now + timedelta(hours=2),
            scheduled_end_at=now + timedelta(hours=3),
            status=ClassSession.Status.SCHEDULED,
            topic="Physical Lab Only",
            created_by=owner_a,
        )
        south_sess = ClassSession.objects.create(
            institute=inst_a,
            branch=a_b2,
            batch=batch_a2,
            subject=subj,
            teacher_membership=teacher_a_mem,
            teaching_mode=TimetableSlot.TeachingMode.HYBRID,
            scheduled_start_at=now + timedelta(hours=4),
            scheduled_end_at=now + timedelta(hours=5),
            status=ClassSession.Status.SCHEDULED,
            topic="South Batch Hybrid",
            created_by=owner_a,
        )

    owner_a_client, _ = mobile_client_for(owner_a.email, pwd)
    teacher_a_client, _ = mobile_client_for(teacher_a.email, pwd)
    student_a_client, _ = mobile_client_for(student_a1.email, pwd)
    guardian_a_client, _ = mobile_client_for(guardian_v.email, pwd)
    owner_b_client, _ = mobile_client_for(owner_b.email, pwd)

    return {
        "inst_a": inst_a,
        "inst_b": inst_b,
        "a_b1": a_b1,
        "a_b2": a_b2,
        "batch_a1": batch_a1,
        "batch_a2": batch_a2,
        "sp1": sp1,
        "enr1": enr1,
        "online_sess": online_sess,
        "physical_sess": physical_sess,
        "south_sess": south_sess,
        "owner_a_client": owner_a_client,
        "teacher_a_client": teacher_a_client,
        "student_a_client": student_a_client,
        "guardian_a_client": guardian_a_client,
        "owner_b_client": owner_b_client,
        "student_a1": student_a1,
        "student_a_mem": student_a1_mem,
        "teacher_a_mem": teacher_a_mem,
    }


def test_h01_live_room_lifecycle_jwt_claims_and_access_matrix(synthetic_world):
    """Verify scheduling, physical-mode rejection, short-lived opaque JWT, student/guardian/cross-tenant isolation."""
    LocalSimulatedControlAdapter.clear_recorded_calls()
    fx = _setup_live_fixture(synthetic_world)
    teacher = fx["teacher_a_client"]
    student = fx["student_a_client"]
    guardian = fx["guardian_a_client"]
    owner_b = fx["owner_b_client"]
    owner_a = fx["owner_a_client"]

    # 1. PHYSICAL-only session cannot spawn a live classroom
    bad_mode = teacher.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {"class_session_id": str(fx["physical_sess"].id)},
        format="json",
    )
    assert bad_mode.status_code == 400
    assert bad_mode.json()["error"]["code"] == "invalid_teaching_mode"

    # 2. Recording opt-in rejected while TenantSetting.allow_live_recordings=False
    rec_denied = teacher.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {"class_session_id": str(fx["online_sess"].id), "recording_opt_in": True},
        format="json",
    )
    assert rec_denied.status_code == 403
    assert rec_denied.json()["error"]["code"] == "recording_not_enabled"

    # 3. Schedule valid ONLINE live room
    create_res = teacher.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {
            "class_session_id": str(fx["online_sess"].id),
            "title": "Electrostatics Interactive Classroom",
            "min_attendance_duration_pct": 60,
        },
        format="json",
    )
    assert create_res.status_code == 201, create_res.content
    room = create_res.json()["data"]
    room_id = room["id"]
    assert room["status"] == "SCHEDULED"
    assert room["livekit_mode"] == "LOCAL_CONTRACT_SIMULATION"

    # 4. Student CANNOT join while SCHEDULED
    early_join = student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token",
        {"client_platform": "web"},
        format="json",
    )
    assert early_join.status_code == 403
    assert early_join.json()["error"]["code"] == "room_not_live"

    # 5. Guardian STRICTLY denied live room listing & join
    assert guardian.get("/api/v1/institutes/current/live-classes/rooms").status_code == 403
    g_join = guardian.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token", {}, format="json"
    )
    assert g_join.status_code == 403
    assert g_join.json()["error"]["code"] == "guardian_live_join_denied"

    # 6. Teacher starts live room -> ClassSession flips to STARTED
    start_res = teacher.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/start", {}, format="json"
    )
    assert start_res.status_code == 200
    assert start_res.json()["data"]["status"] == "LIVE"

    # 7. Teacher & enrolled Student receive short-lived LiveKit HS256 JWTs with opaque PII-free identity
    host_tok_res = teacher.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token",
        {"client_platform": "web"},
        format="json",
    )
    assert host_tok_res.status_code == 200
    host_claims = jwt.decode(
        host_tok_res.json()["data"]["token"],
        settings.LIVEKIT_API_SECRET,
        algorithms=["HS256"],
        issuer=settings.LIVEKIT_API_KEY,
    )
    assert host_claims["video"]["roomAdmin"] is True
    assert host_claims["video"]["roomRecord"] is False
    assert host_claims["sub"].startswith("m_")
    assert "@" not in host_claims["sub"]
    assert (host_claims["exp"] - host_claims["nbf"]) <= 300

    stu_tok_res = student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token",
        {"client_platform": "android"},
        format="json",
    )
    assert stu_tok_res.status_code == 200
    stu_claims = jwt.decode(
        stu_tok_res.json()["data"]["token"],
        settings.LIVEKIT_API_SECRET,
        algorithms=["HS256"],
        issuer=settings.LIVEKIT_API_KEY,
    )
    assert stu_claims["video"]["roomAdmin"] is False
    assert stu_claims["video"]["roomJoin"] is True
    assert stu_claims["video"]["roomRecord"] is False
    assert stu_claims["sub"] == f"m_{fx['student_a_mem'].id.hex}"
    assert fx["student_a1"].email not in json.dumps(stu_claims)

    # 8. Unenrolled student (South batch room) denied join even when LIVE
    south_room_res = owner_a.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {"class_session_id": str(fx["south_sess"].id)},
        format="json",
    )
    assert south_room_res.status_code == 201
    south_room_id = south_room_res.json()["data"]["id"]
    assert owner_a.post(f"/api/v1/institutes/current/live-classes/rooms/{south_room_id}/start").status_code == 200
    unenrolled_join = student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{south_room_id}/join-token", {}, format="json"
    )
    assert unenrolled_join.status_code == 403
    assert unenrolled_join.json()["error"]["code"] == "unenrolled_student"

    # 9. Cross-tenant (Institute B owner) gets 404 on Institute A live room
    assert owner_b.get(f"/api/v1/institutes/current/live-classes/rooms/{room_id}").status_code == 404
    assert owner_b.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token", {}, format="json"
    ).status_code == 404

    # 10. Recording egress gate: 403 when disabled, 501 (deferred T-H03) when opted in
    assert teacher.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/recording").status_code == 403
    with rls_tenant_context(fx["inst_a"].id):
        TenantSetting.objects.filter(institute=fx["inst_a"]).update(allow_live_recordings=True)
        LiveRoom.objects.filter(id=room_id).update(recording_opt_in=True)
    egress_res = teacher.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/recording")
    assert egress_res.status_code == 501
    assert egress_res.json()["error"]["code"] == "recording_egress_deferred_t_h03"


def test_h01_moderation_chat_hands_and_kicked_rejoin_block(synthetic_world):
    """Verify chat moderation, raise-hand queue, host kick calling RemoveParticipant, and kicked rejoin denial."""
    LocalSimulatedControlAdapter.clear_recorded_calls()
    fx = _setup_live_fixture(synthetic_world)
    teacher = fx["teacher_a_client"]
    student = fx["student_a_client"]

    room_id = teacher.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {"class_session_id": str(fx["online_sess"].id)},
        format="json",
    ).json()["data"]["id"]
    assert teacher.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/start").status_code == 200
    assert student.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token").status_code == 200
    assert student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/presence",
        {"event_type": "JOINED"},
        format="json",
    ).status_code == 200

    # Student posts chat & raises hand
    msg_res = student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/chat",
        {"body": "Could you clarify Gauss Law symmetry?"},
        format="json",
    )
    assert msg_res.status_code == 201
    msg_id = msg_res.json()["data"]["id"]

    hand_res = student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/hands",
        {"raise_hand": True, "note": "Question on spherical shell"},
        format="json",
    )
    assert hand_res.status_code == 200
    hand_id = hand_res.json()["data"]["id"]

    # Student CANNOT moderate controls or delete messages
    assert student.patch(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/controls",
        {"chat_enabled": False},
        format="json",
    ).status_code == 403
    assert student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/chat/{msg_id}/delete",
        {},
        format="json",
    ).status_code == 403

    # Host calls on hand, deletes message, pauses chat
    assert teacher.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/hands/{hand_id}/resolve",
        {"action": "CALL_ON"},
        format="json",
    ).status_code == 200
    del_res = teacher.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/chat/{msg_id}/delete",
        {"reason": "Off-topic"},
        format="json",
    )
    assert del_res.status_code == 200
    assert del_res.json()["data"]["body"] == "[Message removed by host]"

    assert teacher.patch(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/controls",
        {"chat_enabled": False},
        format="json",
    ).status_code == 200
    paused_chat = student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/chat",
        {"body": "Trying while paused"},
        format="json",
    )
    assert paused_chat.status_code == 403
    assert paused_chat.json()["error"]["code"] == "chat_disabled"

    # Host kicks student -> RemoveParticipant invoked & re-join token strictly denied!
    kick_res = teacher.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/participants/{fx['student_a_mem'].id}/moderate",
        {"action": "KICK_PARTICIPANT", "reason": "Disruptive audio"},
        format="json",
    )
    assert kick_res.status_code == 200
    assert kick_res.json()["data"]["was_kicked"] is True
    calls = LocalSimulatedControlAdapter.get_recorded_calls()
    assert any(
        c["action"] == "remove_participant"
        and c["participant_identity"] == f"m_{fx['student_a_mem'].id.hex}"
        for c in calls
    )

    rejoin_res = student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token", {}, format="json"
    )
    assert rejoin_res.status_code == 403
    assert rejoin_res.json()["error"]["code"] == "participant_kicked"


def test_h01_webhook_signature_dedupe_and_honest_attendance_reconciliation(synthetic_world):
    """Verify forged/tampered webhook rejection, idempotent dedupe, honest duration math & FINALIZED guard."""
    fx = _setup_live_fixture(synthetic_world)
    teacher = fx["teacher_a_client"]
    student = fx["student_a_client"]
    anon = APIClient()

    room_data = teacher.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {
            "class_session_id": str(fx["online_sess"].id),
            "min_attendance_duration_pct": 60,
        },
        format="json",
    ).json()["data"]
    room_id = room_data["id"]
    lk_room_name = room_data["livekit_room_name"]
    assert teacher.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/start").status_code == 200
    tok = student.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token").json()["data"]
    stu_identity = tok["participant_identity"]

    # Backdate room.started_at by 60 minutes so we test realistic 60-min class durations cleanly
    start_ts = timezone.now() - timedelta(minutes=60)
    with rls_tenant_context(fx["inst_a"].id):
        LiveRoom.objects.filter(id=room_id).update(started_at=start_ts)

    # 1. Missing/forged/tampered webhook signatures MUST fail closed with 401
    join_payload = json.dumps(
        {
            "id": "ev_h01_brief_join",
            "event": "participant_joined",
            "createdAt": int((start_ts + timedelta(minutes=5)).timestamp()),
            "room": {"name": lk_room_name},
            "participant": {"identity": stu_identity},
        }
    ).encode("utf-8")
    assert anon.post("/api/v1/webhooks/livekit", data=join_payload, content_type="application/json").status_code == 401

    bad_sig = sign_livekit_webhook_payload(join_payload, api_secret="wrong_secret_forged_key_32bytes_min")
    assert (
        anon.post(
            "/api/v1/webhooks/livekit",
            data=join_payload,
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {bad_sig}",
        ).status_code
        == 401
    )

    good_sig_for_other_body = sign_livekit_webhook_payload(b'{"tampered": true}')
    assert (
        anon.post(
            "/api/v1/webhooks/livekit",
            data=join_payload,
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {good_sig_for_other_body}",
        ).status_code
        == 401
    )

    # 2. Valid signed webhook + duplicate replay idempotency
    valid_sig = sign_livekit_webhook_payload(join_payload)
    wh1 = anon.post(
        "/api/v1/webhooks/livekit",
        data=join_payload,
        content_type="application/json",
        HTTP_AUTHORIZATION=f"Bearer {valid_sig}",
    )
    assert wh1.status_code == 200
    assert wh1.json()["data"]["processed"] is True
    assert wh1.json()["data"]["duplicate"] is False

    wh1_dup = anon.post(
        "/api/v1/webhooks/livekit",
        data=join_payload,
        content_type="application/json",
        HTTP_AUTHORIZATION=f"Bearer {valid_sig}",
    )
    assert wh1_dup.status_code == 200
    assert wh1_dup.json()["data"]["duplicate"] is True

    # 3. Brief 10-second entry -> MUST NOT recommend PRESENT!
    leave_brief = json.dumps(
        {
            "id": "ev_h01_brief_leave",
            "event": "participant_left",
            "createdAt": int((start_ts + timedelta(minutes=5, seconds=10)).timestamp()),
            "room": {"name": lk_room_name},
            "participant": {"identity": stu_identity},
        }
    ).encode("utf-8")
    assert (
        anon.post(
            "/api/v1/webhooks/livekit",
            data=leave_brief,
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {sign_livekit_webhook_payload(leave_brief)}",
        ).status_code
        == 200
    )

    brief_preview = teacher.get(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/attendance-reconcile"
    ).json()["data"]
    assert brief_preview["recommendations"][0]["attended_seconds"] == 10
    assert brief_preview["recommendations"][0]["recommended_status"] == "ABSENT"

    # 4. Student reconnects and attends 42 more minutes (total 42m10s / 60m = ~70.3% >= 60%) -> PRESENT!
    rejoin_payload = json.dumps(
        {
            "id": "ev_h01_rejoin",
            "event": "participant_joined",
            "createdAt": int((start_ts + timedelta(minutes=12)).timestamp()),
            "room": {"name": lk_room_name},
            "participant": {"identity": stu_identity},
        }
    ).encode("utf-8")
    re_leave_payload = json.dumps(
        {
            "id": "ev_h01_releave",
            "event": "participant_left",
            "createdAt": int((start_ts + timedelta(minutes=54)).timestamp()),
            "room": {"name": lk_room_name},
            "participant": {"identity": stu_identity},
        }
    ).encode("utf-8")
    for p in (rejoin_payload, re_leave_payload):
        assert (
            anon.post(
                "/api/v1/webhooks/livekit",
                data=p,
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {sign_livekit_webhook_payload(p)}",
            ).status_code
            == 200
        )

    assert teacher.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/end").status_code == 200

    # Apply reconciliation -> writes DRAFT register ONLY (teacher finalization still required!)
    apply_res = teacher.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/attendance-reconcile",
        {"apply_to_draft": True},
        format="json",
    )
    assert apply_res.status_code == 200, apply_res.content
    rec_data = apply_res.json()["data"]
    assert rec_data["applied_to_draft"] is True
    assert rec_data["register_status"] == "DRAFT"
    assert rec_data["teacher_finalization_required"] is True
    assert rec_data["recommendations"][0]["reconnect_count"] == 1
    assert rec_data["recommendations"][0]["recommended_status"] == "PRESENT"

    # Teacher finalizes register -> subsequent online reconciliation MUST return 409 Conflict!
    fin_res = teacher.post(
        f"/api/v1/institutes/current/attendance/sessions/{fx['online_sess'].id}/register/finalize",
        {},
        format="json",
    )
    assert fin_res.status_code == 200, fin_res.content

    overwrite_res = teacher.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/attendance-reconcile",
        {"apply_to_draft": True},
        format="json",
    )
    assert overwrite_res.status_code == 409
    assert overwrite_res.json()["error"]["code"] == "register_finalized"


def test_h01_membership_deactivation_kicks_active_live_session_and_triggers_immutability(synthetic_world):
    """Verify revoking a student's membership immediately kicks them from LIVE rooms and append-only triggers hold."""
    LocalSimulatedControlAdapter.clear_recorded_calls()
    fx = _setup_live_fixture(synthetic_world)
    owner_a = fx["owner_a_client"]
    teacher = fx["teacher_a_client"]
    student = fx["student_a_client"]

    room_id = teacher.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {"class_session_id": str(fx["online_sess"].id)},
        format="json",
    ).json()["data"]["id"]
    assert teacher.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/start").status_code == 200
    assert student.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token").status_code == 200
    assert student.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/presence",
        {"event_type": "JOINED"},
        format="json",
    ).status_code == 200

    # Owner deactivates student membership -> hook kicks student out of LIVE room immediately
    deact = owner_a.patch(
        f"/api/v1/institutes/current/memberships/{fx['student_a_mem'].id}",
        {"status": InstituteMembership.Status.DEACTIVATED},
        format="json",
    )
    assert deact.status_code == 200

    calls = LocalSimulatedControlAdapter.get_recorded_calls()
    assert any(
        c["action"] == "remove_participant"
        and c["participant_identity"] == f"m_{fx['student_a_mem'].id.hex}"
        for c in calls
    )
    with rls_tenant_context(fx["inst_a"].id):
        psess = LiveParticipantSession.objects.get(room_id=room_id, membership=fx["student_a_mem"])
        assert psess.was_kicked is True
        assert psess.is_connected is False
        assert LiveModerationEvent.objects.filter(
            room_id=room_id, action_type=LiveModerationEvent.ActionType.REVOKE_MEMBERSHIP_ACCESS
        ).exists()

        # Verify PG18 append-only triggers block UPDATE/DELETE on LiveJoinGrant & LiveModerationEvent
        grant = LiveJoinGrant.objects.filter(room_id=room_id).first()
        assert grant is not None
        with pytest.raises(DatabaseError):
            with transaction.atomic():
                LiveJoinGrant.objects.filter(id=grant.id).update(client_platform="tampered")

        mod_ev = LiveModerationEvent.objects.filter(room_id=room_id).first()
        assert mod_ev is not None
        with pytest.raises(DatabaseError):
            with transaction.atomic():
                LiveModerationEvent.objects.filter(id=mod_ev.id).delete()

    # Verify fail-closed RLS: outside rls_tenant_context, edtech_app sees 0 LiveRoom rows
    assert LiveRoom.objects.count() == 0
    # Verify append-only trigger on global LiveWebhookEvent too
    ev = LiveWebhookEvent.objects.create(
        event_id="ev_trigger_test_h01",
        event_type="room_started",
        livekit_room_name="lk_test_trigger",
        payload_sha256="a" * 64,
    )
    with pytest.raises(DatabaseError):
        with transaction.atomic():
            LiveWebhookEvent.objects.filter(id=ev.id).update(processed_status="TAMPERED")
