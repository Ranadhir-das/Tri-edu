from __future__ import annotations

import json
from datetime import date, timedelta

import pyotp
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APIClient

from modules.common.context import rls_tenant_context
from modules.live_classes.livekit_adapter import sign_livekit_webhook_payload
from modules.live_classes.models import LiveRoom
from modules.tenants.models import InstituteMembership
from modules.tenants.services import sync_all_institutes_permissions
from tests.conftest import enable_mfa_and_verify, mobile_client_for

pytestmark = pytest.mark.django_db


def test_i02_complete_six_journey_commercial_uat(synthetic_world):
    """Gate I Commercial UAT: Executes all 6 end-to-end journeys across real PG18 RLS (`edtech_app`).

    J1: Platform Ops provisioning -> Owner invite -> MFA setup -> Branch creation
    J2: Admissions enquiry -> Student registration -> Guardian verify -> Academics/Timetable/Conflict/Attendance/QR
    J3: Manual INR Fee Plan -> Agreement -> Concession -> Partial Payment -> Receipt -> Reversal & Teacher 403
    J4: Private PDF Quarantine -> Approval -> Resource -> Timed Exam -> Publish Gate -> Guardian Check
    J5: LiveKit ONLINE Classroom -> Opaque JWT -> Signed Webhooks -> Draft Attendance Sync -> Guardian 403
    J6: Cross-Tenant Institute B Denial + Guardian Revocation + Audited Time-Limited SupportGrant Lifecycle
    """
    sync_all_institutes_permissions()
    pwd = synthetic_world["password"]
    ops_user = synthetic_world["platform_ops"]
    support_user = synthetic_world["platform_support"]
    owner_b_client, _ = mobile_client_for(synthetic_world["owner_b"].email, pwd)

    # ------------------------------------------------------------------
    # JOURNEY 1: Platform Provisioning -> Owner Invite -> MFA -> Branch
    # ------------------------------------------------------------------
    ops_client, ops_login = mobile_client_for(ops_user.email, pwd)
    enable_mfa_and_verify(ops_user, ops_login["session"])

    plan_id = str(synthetic_world["plans"][1].id)
    inst_res = ops_client.post(
        "/api/v1/platform/institutes",
        {
            "name": "UAT Commercial Coaching Academy",
            "slug": "uat-commercial-academy",
            "plan_id": plan_id,
            "initial_branch_name": "Central Campus",
            "initial_branch_code": "CENT",
            "initial_branch_city": "Pune",
            "owner_email": "uat.owner@test.edtech.local",
            "owner_full_name": "UAT Institute Owner",
        },
        format="json",
    )
    assert inst_res.status_code == 201, inst_res.content
    uat_inst_id = inst_res.json()["data"]["institute"]["id"]
    cent_branch_id = inst_res.json()["data"]["initial_branch"]["id"]
    owner_invite_token = inst_res.json()["data"]["owner_invite_link_token"]

    anon = APIClient()
    acc_res = anon.post(
        f"/api/v1/auth/invitations/{owner_invite_token}/accept",
        {"full_name": "UAT Institute Owner", "password": pwd},
        format="json",
    )
    assert acc_res.status_code == 200, acc_res.content

    owner_client, _ = mobile_client_for("uat.owner@test.edtech.local", pwd)
    mfa_setup = owner_client.post("/api/v1/auth/mfa/setup", {}, format="json")
    assert mfa_setup.status_code == 200
    totp_secret = mfa_setup.json()["data"]["secret"]
    mfa_confirm = owner_client.post(
        "/api/v1/auth/mfa/confirm", {"code": pyotp.TOTP(totp_secret).now()}, format="json"
    )
    assert mfa_confirm.status_code == 200

    west_br_res = owner_client.post(
        "/api/v1/institutes/current/branches",
        {"code": "WEST", "name": "West Campus", "city": "Pune"},
        format="json",
    )
    assert west_br_res.status_code == 201, west_br_res.content
    west_branch_id = west_br_res.json()["data"]["id"]

    roles = {
        r["code"]: r["id"]
        for r in owner_client.get("/api/v1/institutes/current/roles").json()["data"]
    }

    def _invite_and_login(email: str, name: str, role_code: str, all_br: bool, br_ids: list[str]):
        inv = owner_client.post(
            "/api/v1/institutes/current/invitations",
            {
                "email": email,
                "full_name": name,
                "role_id": roles[role_code],
                "all_branches_access": all_br,
                "branch_ids": br_ids,
            },
            format="json",
        )
        assert inv.status_code == 201, inv.content
        tok = inv.json()["data"]["invite_token"]
        acc = anon.post(
            f"/api/v1/auth/invitations/{tok}/accept",
            {"full_name": name, "password": pwd},
            format="json",
        )
        assert acc.status_code == 200, acc.content
        cli, _ = mobile_client_for(email, pwd)
        mem_id = cli.get("/api/v1/me").json()["data"]["active_membership"]["id"]
        return cli, mem_id

    teacher_client, teacher_mem_id = _invite_and_login(
        "uat.teacher@test.edtech.local", "UAT Physics Teacher", "TEACHER", False, [cent_branch_id]
    )
    accountant_client, _ = _invite_and_login(
        "uat.accountant@test.edtech.local", "UAT Accountant", "ACCOUNTANT", True, []
    )

    # ------------------------------------------------------------------
    # JOURNEY 2: Admissions -> Academics -> Timetable Conflict -> Attendance & QR
    # ------------------------------------------------------------------
    ay_id = owner_client.post(
        "/api/v1/institutes/current/academics/academic-years",
        {
            "code": "AY-UAT26",
            "name": "UAT 2026-27",
            "start_date": "2026-04-01",
            "end_date": "2027-03-31",
        },
        format="json",
    ).json()["data"]["id"]
    subj_id = owner_client.post(
        "/api/v1/institutes/current/academics/subjects",
        {"code": "PHY-UAT", "name": "Physics"},
        format="json",
    ).json()["data"]["id"]
    course_id = owner_client.post(
        "/api/v1/institutes/current/academics/courses",
        {"code": "JEE-UAT", "name": "JEE Commercial Track", "subject_ids": [subj_id]},
        format="json",
    ).json()["data"]["id"]
    classroom_id = owner_client.post(
        "/api/v1/institutes/current/academics/classrooms",
        {"branch_id": cent_branch_id, "code": "C-101", "name": "Central Hall 101", "capacity": 40},
        format="json",
    ).json()["data"]["id"]
    batch_id = owner_client.post(
        "/api/v1/institutes/current/academics/batches",
        {
            "branch_id": cent_branch_id,
            "academic_year_id": ay_id,
            "course_id": course_id,
            "code": "JEE-CENT-01",
            "name": "JEE Central Alpha",
            "capacity": 30,
            "start_date": "2026-04-01",
            "end_date": "2027-03-15",
        },
        format="json",
    ).json()["data"]["id"]

    assign_res = owner_client.post(
        "/api/v1/institutes/current/academics/teacher-assignments",
        {
            "teacher_membership_id": teacher_mem_id,
            "batch_id": batch_id,
            "subject_id": subj_id,
            "effective_from": "2026-04-01",
        },
        format="json",
    )
    assert assign_res.status_code == 201, assign_res.content

    enq_id = owner_client.post(
        "/api/v1/institutes/current/admissions/enquiries",
        {
            "interested_branch_id": cent_branch_id,
            "student_name": "UAT Student Kiran",
            "student_email": "uat.student@test.edtech.local",
            "student_phone": "+919800099111",
            "guardian_name": "UAT Guardian",
            "guardian_email": "uat.guardian@test.edtech.local",
            "source": "WALK_IN",
            "interested_course_name": "JEE Commercial Track",
        },
        format="json",
    ).json()["data"]["id"]
    conv_res = owner_client.post(
        f"/api/v1/institutes/current/admissions/enquiries/{enq_id}/convert",
        {"invite_guardian": True, "guardian_relationship": "FATHER"},
        format="json",
    )
    assert conv_res.status_code == 201, conv_res.content
    conv_data = conv_res.json()["data"]
    student_profile_id = conv_data["student"]["id"]
    student_mem_id = conv_data["student"]["membership_id"]
    g_link_id = conv_data["guardian_link"]["id"]

    for tok, name in [
        (conv_data["student_invite_token"], "UAT Student Kiran"),
        (conv_data["guardian_invite_token"], "UAT Guardian"),
    ]:
        assert anon.post(
            f"/api/v1/auth/invitations/{tok}/accept",
            {"full_name": name, "password": pwd},
            format="json",
        ).status_code == 200

    assert owner_client.post(
        f"/api/v1/institutes/current/admissions/guardians/{g_link_id}/verify",
        {"note": "Verified ID"},
        format="json",
    ).status_code == 200

    student_client, _ = mobile_client_for("uat.student@test.edtech.local", pwd)
    guardian_client, _ = mobile_client_for("uat.guardian@test.edtech.local", pwd)

    enr_res = owner_client.post(
        "/api/v1/institutes/current/academics/enrollments",
        {"student_profile_id": student_profile_id, "batch_id": batch_id},
        format="json",
    )
    assert enr_res.status_code == 201, enr_res.content
    enrollment_id = enr_res.json()["data"]["id"]

    # Physical session + conflict check + QR check-in + attendance finalize
    now = timezone.now()
    sess_res = owner_client.post(
        "/api/v1/institutes/current/academics/sessions",
        {
            "batch_id": batch_id,
            "subject_id": subj_id,
            "teacher_membership_id": teacher_mem_id,
            "classroom_id": classroom_id,
            "teaching_mode": "PHYSICAL",
            "scheduled_start_at": (now + timedelta(minutes=10)).isoformat(),
            "scheduled_end_at": (now + timedelta(minutes=70)).isoformat(),
            "topic": "UAT Mechanics Lecture",
        },
        format="json",
    )
    assert sess_res.status_code == 201, sess_res.content
    phys_sess_id = sess_res.json()["data"]["id"]

    conflict_res = owner_client.post(
        "/api/v1/institutes/current/academics/sessions",
        {
            "batch_id": batch_id,
            "subject_id": subj_id,
            "teacher_membership_id": teacher_mem_id,
            "classroom_id": classroom_id,
            "teaching_mode": "PHYSICAL",
            "scheduled_start_at": (now + timedelta(minutes=30)).isoformat(),
            "scheduled_end_at": (now + timedelta(minutes=90)).isoformat(),
        },
        format="json",
    )
    assert conflict_res.status_code == 409

    assert teacher_client.post(
        f"/api/v1/institutes/current/academics/sessions/{phys_sess_id}/start", {}, format="json"
    ).status_code == 200
    qr_tok = teacher_client.post(
        f"/api/v1/institutes/current/attendance/sessions/{phys_sess_id}/qr-token",
        {"ttl_seconds": 90},
        format="json",
    ).json()["data"]["token"]
    assert student_client.post(
        "/api/v1/institutes/current/attendance/qr-checkin", {"token": qr_tok}, format="json"
    ).status_code == 201
    assert teacher_client.put(
        f"/api/v1/institutes/current/attendance/sessions/{phys_sess_id}/register",
        {"entries": [{"enrollment_id": enrollment_id, "status": "PRESENT"}], "client_op_id": "uat-att-1"},
        format="json",
    ).status_code == 200
    assert teacher_client.post(
        f"/api/v1/institutes/current/attendance/sessions/{phys_sess_id}/register/finalize", {}, format="json"
    ).status_code == 200

    # ------------------------------------------------------------------
    # JOURNEY 3: Manual Fees -> Concession -> Payment -> Receipt -> Reversal
    # ------------------------------------------------------------------
    assert teacher_client.get("/api/v1/institutes/current/finance/overview").status_code == 403

    fee_plan_id = accountant_client.post(
        "/api/v1/institutes/current/finance/plans",
        {
            "code": "UAT-FEE-26",
            "name": "UAT Annual Tuition",
            "course_id": course_id,
            "academic_year_id": ay_id,
            "billing_cycle": "CUSTOM_INSTALLMENTS",
            "components": [{"component_type": "TUITION", "label": "Tuition", "amount": "50000.00"}],
        },
        format="json",
    ).json()["data"]["id"]
    agr_id = accountant_client.post(
        "/api/v1/institutes/current/finance/agreements",
        {
            "student_profile_id": student_profile_id,
            "fee_plan_id": fee_plan_id,
            "installments": [
                {"label": "Term 1", "due_date": str(date.today() + timedelta(days=10)), "amount_due": "50000.00"}
            ],
        },
        format="json",
    ).json()["data"]["id"]
    conc_res = accountant_client.post(
        "/api/v1/institutes/current/finance/concessions",
        {
            "agreement_id": agr_id,
            "concession_type": "FIXED",
            "requested_value": "5000.00",
            "reason": "Merit scholarship",
        },
        format="json",
    )
    assert conc_res.status_code == 201, conc_res.content
    conc_id = conc_res.json()["data"]["id"]
    assert owner_client.post(
        f"/api/v1/institutes/current/finance/concessions/{conc_id}/review",
        {"approve": True, "review_note": "Verified merit score"},
        format="json",
    ).status_code == 200
    pay_res = accountant_client.post(
        "/api/v1/institutes/current/finance/payments",
        {
            "agreement_id": agr_id,
            "amount": "20000.00",
            "payment_date": str(date.today()),
            "payment_method": "MANUAL_UPI_REF",
            "reference_number": "UAT-UPI-901",
            "idempotency_key": "uat-pay-001",
        },
        format="json",
    )
    assert pay_res.status_code == 201, pay_res.content
    payment_id = pay_res.json()["data"]["payment"]["id"]
    receipt_id = pay_res.json()["data"]["receipt"]["id"]
    assert accountant_client.get(f"/api/v1/institutes/current/finance/receipts/{receipt_id}").status_code == 200

    rev_res = owner_client.post(
        f"/api/v1/institutes/current/finance/payments/{payment_id}/reverse",
        {"reason": "Duplicate manual entry", "idempotency_key": "uat-rev-001"},
        format="json",
    )
    assert rev_res.status_code in {200, 201}, rev_res.content
    ledger = accountant_client.get(
        f"/api/v1/institutes/current/finance/students/{student_profile_id}/ledger"
    ).json()["data"]
    assert ledger["summary"]["outstanding_balance"] == "45000.00"

    # ------------------------------------------------------------------
    # JOURNEY 4: Private File Quarantine -> Resource -> Exam -> Results -> Guardian Check
    # ------------------------------------------------------------------
    pdf_bytes = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n% UAT Private Study Notes\n%%EOF"
    intent_res = teacher_client.post(
        "/api/v1/institutes/current/content/upload-intents",
        {
            "filename": "uat_notes.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(pdf_bytes),
            "purpose": "RESOURCE",
        },
        format="json",
    )
    assert intent_res.status_code == 201
    intent_id = intent_res.json()["data"]["intent"]["id"]
    upload_tok = intent_res.json()["data"]["upload_token"]
    up_res = teacher_client.post(
        f"/api/v1/institutes/current/content/upload-intents/{intent_id}/upload",
        {
            "upload_token": upload_tok,
            "file": SimpleUploadedFile("uat_notes.pdf", pdf_bytes, content_type="application/pdf"),
        },
        format="multipart",
    )
    assert up_res.status_code == 200, up_res.content
    file_asset_id = up_res.json()["data"]["id"]
    assert up_res.json()["data"]["scan_status"] == "QUARANTINED"

    assert teacher_client.get(f"/api/v1/institutes/current/content/files/{file_asset_id}/download").status_code == 403
    assert owner_client.post(
        f"/api/v1/institutes/current/content/files/{file_asset_id}/quarantine-review",
        {"approve": True, "reason": "Verified UAT PDF"},
        format="json",
    ).status_code == 200

    res_create = teacher_client.post(
        "/api/v1/institutes/current/content/resources",
        {
            "branch_id": cent_branch_id,
            "subject_id": subj_id,
            "course_id": course_id,
            "title": "UAT Physics Formula Sheet",
            "resource_type": "NOTE",
            "file_asset_id": file_asset_id,
            "audiences": [{"scope_type": "BATCH", "batch_id": batch_id}],
        },
        format="json",
    )
    assert res_create.status_code == 201, res_create.content
    resource_id = res_create.json()["data"]["id"]
    assert teacher_client.post(f"/api/v1/institutes/current/content/resources/{resource_id}/publish").status_code == 200
    assert student_client.get(f"/api/v1/institutes/current/content/files/{file_asset_id}/download").status_code == 200

    bank_id = teacher_client.post(
        "/api/v1/institutes/current/assessments/banks",
        {"subject_id": subj_id, "course_id": course_id, "name": "UAT Bank"},
        format="json",
    ).json()["data"]["id"]
    q_res = teacher_client.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": bank_id,
            "question_type": "SINGLE_CHOICE",
            "prompt_text": "SI unit of force?",
            "options": [{"id": "n", "text": "Newton"}, {"id": "j", "text": "Joule"}],
            "correct_answer": {"correct_option_ids": ["n"]},
            "default_marks": "5.00",
        },
        format="json",
    )
    assert q_res.status_code == 201
    qv_id = q_res.json()["data"]["latest_version"]["id"]

    exam_id = teacher_client.post(
        "/api/v1/institutes/current/assessments/exams",
        {
            "branch_id": cent_branch_id,
            "course_id": course_id,
            "subject_id": subj_id,
            "title": "UAT Timed Assessment",
            "opens_at": (now - timedelta(minutes=10)).isoformat(),
            "closes_at": (now + timedelta(hours=2)).isoformat(),
            "duration_minutes": 20,
            "passing_marks": "3.00",
            "batch_ids": [batch_id],
            "items": [{"question_version_id": qv_id, "display_order": 1, "marks": "5.00"}],
        },
        format="json",
    ).json()["data"]["id"]
    assert teacher_client.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/publish").status_code == 200

    att = student_client.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/start").json()["data"]
    att_id = att["id"]
    vi_id = att["questions"][0]["version_item_id"]
    assert "correct_answer" not in json.dumps(att)
    assert student_client.put(
        f"/api/v1/institutes/current/assessments/attempts/{att_id}/answers",
        {
            "expected_attempt_version": att["attempt_version"],
            "client_op_id": "uat-ex-1",
            "answers": [{"version_item_id": vi_id, "selected_option_ids": ["n"], "client_seq": 1}],
        },
        format="json",
    ).status_code == 200
    assert student_client.post(
        f"/api/v1/institutes/current/assessments/attempts/{att_id}/submit",
        {"idempotency_key": "uat-ex-sub-1"},
        format="json",
    ).status_code == 200

    assert teacher_client.post(
        f"/api/v1/institutes/current/assessments/exams/{exam_id}/publish-results", {}, format="json"
    ).status_code == 403
    assert owner_client.post(
        f"/api/v1/institutes/current/assessments/exams/{exam_id}/publish-results", {}, format="json"
    ).status_code == 200

    g_res = guardian_client.get(f"/api/v1/institutes/current/assessments/wards/{student_mem_id}/results")
    assert g_res.status_code == 200
    assert len(g_res.json()["data"]) == 1

    # ------------------------------------------------------------------
    # JOURNEY 5: LiveKit ONLINE Classroom -> Webhooks -> Draft Attendance Sync
    # ------------------------------------------------------------------
    online_sess_id = owner_client.post(
        "/api/v1/institutes/current/academics/sessions",
        {
            "batch_id": batch_id,
            "subject_id": subj_id,
            "teacher_membership_id": teacher_mem_id,
            "teaching_mode": "ONLINE",
            "scheduled_start_at": (now + timedelta(hours=3)).isoformat(),
            "scheduled_end_at": (now + timedelta(hours=4)).isoformat(),
            "topic": "UAT Live Online Class",
        },
        format="json",
    ).json()["data"]["id"]
    room_data = teacher_client.post(
        "/api/v1/institutes/current/live-classes/rooms",
        {"class_session_id": online_sess_id, "min_attendance_duration_pct": 60},
        format="json",
    ).json()["data"]
    room_id = room_data["id"]
    lk_name = room_data["livekit_room_name"]
    assert teacher_client.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/start").status_code == 200

    assert guardian_client.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token", {}, format="json"
    ).status_code == 403

    stu_grant = student_client.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/join-token", {}, format="json"
    ).json()["data"]
    assert stu_grant["participant_identity"].startswith("m_")
    assert stu_grant["grants"]["roomRecord"] is False

    start_ts = now - timedelta(minutes=60)
    with rls_tenant_context(uat_inst_id):
        LiveRoom.objects.filter(id=room_id).update(started_at=start_ts)
    for ev_id, ev_type, ts in [
        ("uat_wh_1", "participant_joined", start_ts + timedelta(minutes=5)),
        ("uat_wh_2", "participant_left", start_ts + timedelta(minutes=50)),
    ]:
        raw = json.dumps(
            {
                "id": ev_id,
                "event": ev_type,
                "createdAt": int(ts.timestamp()),
                "room": {"name": lk_name},
                "participant": {"identity": stu_grant["participant_identity"]},
            }
        ).encode("utf-8")
        assert (
            anon.post(
                "/api/v1/webhooks/livekit",
                data=raw,
                content_type="application/json",
                HTTP_AUTHORIZATION=f"Bearer {sign_livekit_webhook_payload(raw)}",
            ).status_code
            == 200
        )
    assert teacher_client.post(f"/api/v1/institutes/current/live-classes/rooms/{room_id}/end").status_code == 200
    reconcile_res = teacher_client.post(
        f"/api/v1/institutes/current/live-classes/rooms/{room_id}/attendance-reconcile",
        {"apply_to_draft": True},
        format="json",
    )
    assert reconcile_res.status_code == 200
    assert reconcile_res.json()["data"]["register_status"] == "DRAFT"
    assert reconcile_res.json()["data"]["recommendations"][0]["recommended_status"] == "PRESENT"

    # ------------------------------------------------------------------
    # JOURNEY 6: Cross-Tenant Denial, Guardian Revocation & SupportGrant
    # ------------------------------------------------------------------
    assert owner_b_client.get(f"/api/v1/institutes/current/live-classes/rooms/{room_id}").status_code == 404
    assert owner_b_client.get(f"/api/v1/institutes/current/assessments/exams/{exam_id}").status_code == 404
    assert owner_b_client.get(f"/api/v1/institutes/current/finance/receipts/{receipt_id}").status_code == 404
    assert owner_b_client.get(f"/api/v1/institutes/current/content/files/{file_asset_id}/download").status_code in {
        403,
        404,
    }
    assert owner_b_client.get(f"/api/v1/institutes/current/branches/{west_branch_id}").status_code == 404

    assert owner_client.post(
        f"/api/v1/institutes/current/admissions/guardians/{g_link_id}/revoke",
        {"reason": "UAT revocation check"},
        format="json",
    ).status_code == 200
    assert (
        guardian_client.get(f"/api/v1/institutes/current/assessments/wards/{student_mem_id}/results").status_code
        == 403
    )

    sg_res = ops_client.post(
        "/api/v1/platform/support-grants",
        {
            "institute_id": uat_inst_id,
            "support_user_id": str(support_user.id),
            "reason": "UAT branch audit",
            "ticket_reference": "UAT-INC-001",
            "duration_minutes": 30,
        },
        format="json",
    )
    assert sg_res.status_code == 201
    sg_id = sg_res.json()["data"]["id"]
    sup_client, _ = mobile_client_for(support_user.email, pwd)
    assert sup_client.get("/api/v1/institutes/current/branches", HTTP_X_SUPPORT_GRANT_ID=sg_id).status_code == 200
    assert (
        ops_client.post(
            f"/api/v1/platform/support-grants/{sg_id}/revoke",
            {"institute_id": uat_inst_id},
            format="json",
        ).status_code
        == 200
    )
    assert sup_client.get("/api/v1/institutes/current/branches", HTTP_X_SUPPORT_GRANT_ID=sg_id).status_code == 403
    assert InstituteMembership.objects.count() == 0
