from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from rest_framework.test import APIClient

from modules.identity.models import User


def _mobile_login(email: str, password: str) -> APIClient:
    c = APIClient()
    r = c.post(
        "/api/v1/auth/mobile/login",
        {"email": email, "password": password, "client_type": "MOBILE_ANDROID"},
        format="json",
    )
    assert r.status_code == 200, r.data
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['data']['access_token']}")
    return c


@pytest.mark.django_db
def test_gate_f_full_30_step_end_to_end_business_journey(synthetic_world):
    """Executes all integrated Gate F business journey milestones (Steps 1-28, 30) across 2 institutes."""
    pwd = synthetic_world["password"]
    ops = _mobile_login(synthetic_world["platform_ops"].email, pwd)

    # 1. Platform operator creates a fresh Institute F-1
    c_inst = ops.post(
        "/api/v1/platform/institutes",
        {
            "name": "Gate F Integrated Academy",
            "slug": "gate-f-integrated-academy",
            "initial_branch_code": "MAIN",
            "initial_branch_name": "Main Center",
            "owner_email": "owner.f1@test.edtech.local",
            "owner_full_name": "Owner F1",
        },
        format="json",
    )
    assert c_inst.status_code == 201, c_inst.data
    owner_tok = c_inst.data["data"]["owner_invite_link_token"]
    assert APIClient().post(
        f"/api/v1/auth/invitations/{owner_tok}/accept",
        {"full_name": "Owner F1", "password": pwd},
        format="json",
    ).status_code == 200

    owner = _mobile_login("owner.f1@test.edtech.local", pwd)

    # 2. Institute admin configures a second branch
    br_resp = owner.post(
        "/api/v1/institutes/current/branches",
        {"code": "EAST", "name": "East Campus", "city": "Pune"},
        format="json",
    )
    assert br_resp.status_code == 201
    branch_id = br_resp.data["data"]["id"]

    # 3-5. Academic year, subjects, course, classroom, batch
    ay_id = owner.post(
        "/api/v1/institutes/current/academics/academic-years",
        {"code": "AY26", "name": "2026-2027", "start_date": "2026-04-01", "end_date": "2027-03-31"},
        format="json",
    ).data["data"]["id"]
    subj_id = owner.post(
        "/api/v1/institutes/current/academics/subjects", {"code": "PHY", "name": "Physics"}, format="json"
    ).data["data"]["id"]
    course_id = owner.post(
        "/api/v1/institutes/current/academics/courses",
        {"code": "JEE", "name": "JEE 2026", "subject_ids": [subj_id]},
        format="json",
    ).data["data"]["id"]
    room_id = owner.post(
        "/api/v1/institutes/current/academics/classrooms",
        {"branch_id": branch_id, "code": "R1", "name": "Hall 1", "capacity": 35},
        format="json",
    ).data["data"]["id"]
    batch_id = owner.post(
        "/api/v1/institutes/current/academics/batches",
        {
            "branch_id": branch_id,
            "academic_year_id": ay_id,
            "course_id": course_id,
            "code": "JEE-E1",
            "name": "JEE East Batch 1",
            "capacity": 30,
            "start_date": "2026-04-01",
            "end_date": "2027-03-01",
        },
        format="json",
    ).data["data"]["id"]

    # 6-7. Invite Teacher, Receptionist, Accountant; assign Teacher
    roles = {r["code"]: r["id"] for r in owner.get("/api/v1/institutes/current/roles").data["data"]}
    for email, name, code in [
        ("teacher.f1@test.edtech.local", "Prof. Sen", "TEACHER"),
        ("rec.f1@test.edtech.local", "Priya Rec", "RECEPTIONIST"),
        ("acc.f1@test.edtech.local", "Kiran Acc", "ACCOUNTANT"),
    ]:
        inv = owner.post(
            "/api/v1/institutes/current/invitations",
            {"email": email, "full_name": name, "role_id": roles[code], "branch_ids": [branch_id]},
            format="json",
        )
        assert inv.status_code == 201, inv.data
        tok = inv.data["data"]["invite_token"]
        assert APIClient().post(
            f"/api/v1/auth/invitations/{tok}/accept", {"full_name": name, "password": pwd}, format="json"
        ).status_code == 200

    teacher = _mobile_login("teacher.f1@test.edtech.local", pwd)
    rec = _mobile_login("rec.f1@test.edtech.local", pwd)
    acc = _mobile_login("acc.f1@test.edtech.local", pwd)
    teacher_mem_id = teacher.get("/api/v1/me").data["data"]["active_membership"]["id"]

    assert (
        owner.post(
            "/api/v1/institutes/current/academics/teacher-assignments",
            {"teacher_membership_id": teacher_mem_id, "batch_id": batch_id, "subject_id": subj_id},
            format="json",
        ).status_code
        == 201
    )

    # 8-9. Receptionist creates enquiry & converts into admission
    enq_id = rec.post(
        "/api/v1/institutes/current/admissions/enquiries",
        {
            "interested_branch_id": branch_id,
            "student_name": "Arjun Verma",
            "student_email": "arjun.f1@test.edtech.local",
            "guardian_name": "Sunita Verma",
            "guardian_email": "sunita.f1@test.edtech.local",
            "source": "WALK_IN",
            "interested_course_name": "JEE 2026",
        },
        format="json",
    ).data["data"]["id"]
    conv = rec.post(
        f"/api/v1/institutes/current/admissions/enquiries/{enq_id}/convert",
        {"invite_guardian": True, "guardian_relationship": "MOTHER"},
        format="json",
    )
    assert conv.status_code == 201, conv.data
    stu_id = conv.data["data"]["student"]["id"]
    stu_mem_id = conv.data["data"]["student"]["membership_id"]
    g_rel_id = conv.data["data"]["guardian_link"]["id"]

    # Activate student & guardian accounts via their invitations
    for tok, name in [
        (conv.data["data"]["student_invite_token"], "Arjun Verma"),
        (conv.data["data"]["guardian_invite_token"], "Sunita Verma"),
    ]:
        assert APIClient().post(
            f"/api/v1/auth/invitations/{tok}/accept", {"full_name": name, "password": pwd}, format="json"
        ).status_code == 200

    # 10-11. Enroll student in batch & verify guardian
    enr_id = owner.post(
        "/api/v1/institutes/current/academics/enrollments",
        {"student_profile_id": stu_id, "batch_id": batch_id},
        format="json",
    ).data["data"]["id"]
    assert (
        rec.post(
            f"/api/v1/institutes/current/admissions/guardians/{g_rel_id}/verify",
            {"note": "ID checked"},
            format="json",
        ).status_code
        == 200
    )

    student = _mobile_login("arjun.f1@test.edtech.local", pwd)
    guardian = _mobile_login("sunita.f1@test.edtech.local", pwd)

    # 12-13. Timetable creation & conflict rejection
    assert (
        owner.post(
            "/api/v1/institutes/current/academics/timetable-slots",
            {
                "batch_id": batch_id,
                "subject_id": subj_id,
                "teacher_membership_id": teacher_mem_id,
                "classroom_id": room_id,
                "day_of_week": 1,
                "start_time": "09:00:00",
                "end_time": "10:30:00",
                "effective_from": "2026-04-01",
            },
            format="json",
        ).status_code
        == 201
    )
    assert (
        owner.post(
            "/api/v1/institutes/current/academics/timetable-slots",
            {
                "batch_id": batch_id,
                "subject_id": subj_id,
                "teacher_membership_id": teacher_mem_id,
                "classroom_id": room_id,
                "day_of_week": 1,
                "start_time": "10:00:00",
                "end_time": "11:00:00",
                "effective_from": "2026-04-01",
            },
            format="json",
        ).status_code
        == 409
    )

    # 14-18. Class session -> Teacher starts -> Student QR check-in -> Teacher verifies & finalizes
    t0 = datetime.now(UTC) + timedelta(minutes=10)
    sess_id = owner.post(
        "/api/v1/institutes/current/academics/sessions",
        {
            "batch_id": batch_id,
            "subject_id": subj_id,
            "teacher_membership_id": teacher_mem_id,
            "classroom_id": room_id,
            "scheduled_start_at": t0.isoformat(),
            "scheduled_end_at": (t0 + timedelta(minutes=90)).isoformat(),
        },
        format="json",
    ).data["data"]["id"]

    assert teacher.get("/api/v1/institutes/current/academics/sessions").data["pagination"]["total_count"] == 1
    st_r = teacher.post(f"/api/v1/institutes/current/academics/sessions/{sess_id}/start", {}, format="json")
    assert st_r.status_code == 200
    qr_tok = teacher.post(
        f"/api/v1/institutes/current/attendance/sessions/{sess_id}/qr-token", {"ttl_seconds": 90}, format="json"
    ).data["data"]["token"]
    ci_r = student.post("/api/v1/institutes/current/attendance/qr-checkin", {"token": qr_tok}, format="json")
    assert ci_r.status_code == 201
    assert (
        teacher.put(
            f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register",
            {"entries": [{"enrollment_id": enr_id, "status": "PRESENT"}]},
            format="json",
        ).status_code
        == 200
    )
    fin_r = teacher.post(f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register/finalize")
    assert fin_r.status_code == 200

    # 19-22. Accountant creates fee agreement, records partial payment, generates receipt & reconciles balance
    due_next = (date.today() + timedelta(days=60)).isoformat()
    agr_id = acc.post(
        "/api/v1/institutes/current/finance/agreements",
        {
            "student_profile_id": stu_id,
            "plan_name": "JEE East Fee",
            "installments": [
                {"label": "Inst 1", "due_date": date.today().isoformat(), "amount_due": "25000.00"},
                {"label": "Inst 2", "due_date": due_next, "amount_due": "25000.00"},
            ],
        },
        format="json",
    ).data["data"]["id"]
    pay_resp = acc.post(
        "/api/v1/institutes/current/finance/payments",
        {
            "agreement_id": agr_id,
            "amount": "15000.00",
            "payment_date": date.today().isoformat(),
            "payment_method": "CASH",
            "idempotency_key": "e2e-pay-1",
        },
        format="json",
    )
    assert pay_resp.status_code == 201
    pay_id = pay_resp.data["data"]["payment"]["id"]
    rcpt_id = pay_resp.data["data"]["receipt"]["id"]
    assert pay_resp.data["data"]["receipt"]["outstanding_after_payment"] == "35000.00"

    # 23-25. Notice -> Student & Verified Guardian view schedule, attendance, fees, receipt & notices
    notice_payload = {
        "title": "Welcome to Term 1",
        "body": "Classes begin today.",
        "audience_type": "BATCH",
        "target_batch_id": batch_id,
        "publish_now": True,
    }
    assert owner.post("/api/v1/institutes/current/notices", notice_payload, format="json").status_code == 201
    assert student.get("/api/v1/institutes/current/academics/sessions").data["pagination"]["total_count"] == 1
    my_att = student.get("/api/v1/institutes/current/attendance/my")
    assert my_att.data["data"]["summary"]["attendance_percentage"] == 100.0
    my_fee = student.get("/api/v1/institutes/current/finance/my")
    assert my_fee.data["data"]["summary"]["outstanding_balance"] == "35000.00"
    assert student.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 200
    assert student.get("/api/v1/institutes/current/notices/inbox").data["data"]["unread_count"] >= 1

    assert guardian.get(f"/api/v1/institutes/current/attendance/wards/{stu_mem_id}").status_code == 200
    assert guardian.get(f"/api/v1/institutes/current/finance/wards/{stu_mem_id}").status_code == 200
    assert guardian.get("/api/v1/institutes/current/notices/inbox").data["data"]["unread_count"] >= 1

    # 26-27. Reports + cross-institute denial
    enr_rep = owner.get("/api/v1/institutes/current/reports/enrollment")
    assert enr_rep.data["data"]["summary"]["active_students"] == 1
    att_rep = owner.get("/api/v1/institutes/current/reports/attendance")
    assert att_rep.data["data"]["student_attendance"]["overall_attendance_pct"] == 100.0
    fin_rep = acc.get("/api/v1/institutes/current/reports/finance")
    assert fin_rep.data["data"]["outstanding_dues"] == "35000.00"

    owner_b = _mobile_login(synthetic_world["owner_b"].email, pwd)
    assert owner_b.get(f"/api/v1/institutes/current/admissions/students/{stu_id}").status_code == 404
    assert owner_b.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 404

    # 28. Authorized payment reversal restores exact INR 50,000.00 balance
    rev = acc.post(
        f"/api/v1/institutes/current/finance/payments/{pay_id}/reverse",
        {"reason": "Incorrect cash entry", "idempotency_key": "e2e-rev-1"},
        format="json",
    )
    assert rev.status_code == 201
    ledger_r = acc.get(f"/api/v1/institutes/current/finance/students/{stu_id}/ledger")
    assert ledger_r.data["data"]["summary"]["outstanding_balance"] == "50000.00"
    assert User.objects.filter(email="arjun.f1@test.edtech.local").exists()
