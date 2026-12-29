from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from modules.admissions.models import StudentProfile
from modules.attendance.models import AttendanceQrToken
from modules.common.context import rls_tenant_context


def _auth_client(email: str, password: str) -> APIClient:
    client = APIClient()
    resp = client.post(
        "/api/v1/auth/mobile/login",
        {"email": email, "password": password, "client_type": "MOBILE_ANDROID"},
        format="json",
    )
    assert resp.status_code == 200, resp.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['data']['access_token']}")
    return client


@pytest.mark.django_db
def test_f04_staff_attendance_qr_evidence_finalization_corrections_and_guardian_scope(synthetic_world):
    pwd = synthetic_world["password"]
    inst_a = synthetic_world["inst_a"]
    branch_id = str(synthetic_world["a_b1"].id)
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    teacher_a = _auth_client(synthetic_world["teacher_a"].email, pwd)
    student_a1 = _auth_client(synthetic_world["student_a1"].email, pwd)
    student_a2 = _auth_client(synthetic_world["student_a2"].email, pwd)
    guardian_v = _auth_client(synthetic_world["guardian_verified"].email, pwd)
    guardian_p = _auth_client(synthetic_world["guardian_pending"].email, pwd)

    # 1. Teacher work attendance check-in, duplicate prevention, and check-out
    ci = teacher_a.post(
        "/api/v1/institutes/current/attendance/staff/check-in",
        {"branch_id": branch_id, "notes": "Morning shift"},
        format="json",
    )
    assert ci.status_code == 201, ci.data
    work_id = ci.data["data"]["id"]

    # Duplicate check-in same day rejected (409)
    assert (
        teacher_a.post(
            "/api/v1/institutes/current/attendance/staff/check-in",
            {"branch_id": branch_id},
            format="json",
        ).status_code
        == 409
    )

    co = teacher_a.post(
        f"/api/v1/institutes/current/attendance/staff/{work_id}/check-out", {}, format="json"
    )
    assert co.status_code == 200
    assert co.data["data"]["check_out_at"] is not None

    # 2. Setup batch, enroll student_a1 (create StudentProfile for existing student_a1_mem)
    with rls_tenant_context(inst_a.id):
        sp1 = StudentProfile.objects.create(
            institute=inst_a,
            membership=synthetic_world["student_a1_mem"],
            primary_branch=synthetic_world["a_b1"],
            admission_number="ADM-F04-0001",
            full_name=synthetic_world["student_a1"].full_name,
            contact_email=synthetic_world["student_a1"].email,
            admission_date=timezone.now().date(),
        )
        StudentProfile.objects.create(
            institute=inst_a,
            membership=synthetic_world["student_a2_mem"],
            primary_branch=synthetic_world["a_b2"],
            admission_number="ADM-F04-0002",
            full_name=synthetic_world["student_a2"].full_name,
            contact_email=synthetic_world["student_a2"].email,
            admission_date=timezone.now().date(),
        )

    ay_id = owner_a.post(
        "/api/v1/institutes/current/academics/academic-years",
        {"code": "AYF04", "name": "2026-27", "start_date": "2026-04-01", "end_date": "2027-03-31"},
        format="json",
    ).data["data"]["id"]
    subj_id = owner_a.post(
        "/api/v1/institutes/current/academics/subjects", {"code": "CHEM", "name": "Chemistry"}, format="json"
    ).data["data"]["id"]
    course_id = owner_a.post(
        "/api/v1/institutes/current/academics/courses",
        {"code": "NEET26", "name": "NEET UG", "subject_ids": [subj_id]},
        format="json",
    ).data["data"]["id"]
    room_id = owner_a.post(
        "/api/v1/institutes/current/academics/classrooms",
        {"branch_id": branch_id, "code": "C201", "name": "Chem Room", "capacity": 30},
        format="json",
    ).data["data"]["id"]
    batch_id = owner_a.post(
        "/api/v1/institutes/current/academics/batches",
        {
            "branch_id": branch_id,
            "academic_year_id": ay_id,
            "course_id": course_id,
            "code": "NEET-A",
            "name": "NEET Morning",
            "capacity": 30,
            "start_date": "2026-04-01",
            "end_date": "2027-03-01",
        },
        format="json",
    ).data["data"]["id"]
    enr_id = owner_a.post(
        "/api/v1/institutes/current/academics/enrollments",
        {"student_profile_id": str(sp1.id), "batch_id": batch_id},
        format="json",
    ).data["data"]["id"]

    start_at = datetime.now(UTC) + timedelta(minutes=5)
    sess_id = owner_a.post(
        "/api/v1/institutes/current/academics/sessions",
        {
            "batch_id": batch_id,
            "subject_id": subj_id,
            "teacher_membership_id": str(synthetic_world["teacher_a_mem"].id),
            "classroom_id": room_id,
            "scheduled_start_at": start_at.isoformat(),
            "scheduled_end_at": (start_at + timedelta(minutes=60)).isoformat(),
        },
        format="json",
    ).data["data"]["id"]

    # QR cannot be generated before session is STARTED
    assert (
        teacher_a.post(
            f"/api/v1/institutes/current/attendance/sessions/{sess_id}/qr-token", {}, format="json"
        ).status_code
        == 400
    )

    # Start session & open register -> students MUST default to UNMARKED
    start_resp = teacher_a.post(
        f"/api/v1/institutes/current/academics/sessions/{sess_id}/start", {}, format="json"
    )
    assert start_resp.status_code == 200
    reg_open = teacher_a.get(f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register")
    assert reg_open.status_code == 200
    assert reg_open.data["data"]["records"][0]["status"] == "UNMARKED"

    # Cannot finalize while UNMARKED students remain
    assert (
        teacher_a.post(
            f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register/finalize"
        ).status_code
        == 400
    )

    # 3. Generate rotating QR token
    qr1 = teacher_a.post(
        f"/api/v1/institutes/current/attendance/sessions/{sess_id}/qr-token", {"ttl_seconds": 60}, format="json"
    )
    assert qr1.status_code == 201
    old_tok = qr1.data["data"]["token"]

    # Rotate QR token -> old token becomes invalid immediately
    qr2 = teacher_a.post(
        f"/api/v1/institutes/current/attendance/sessions/{sess_id}/qr-token", {"ttl_seconds": 60}, format="json"
    )
    assert qr2.status_code == 201
    cur_tok = qr2.data["data"]["token"]

    assert student_a1.post(
        "/api/v1/institutes/current/attendance/qr-checkin", {"token": old_tok}, format="json"
    ).status_code == 400

    # Unenrolled student_a2 denied (403)
    assert student_a2.post(
        "/api/v1/institutes/current/attendance/qr-checkin", {"token": cur_tok}, format="json"
    ).status_code == 403

    # Enrolled student_a1 checks in -> evidence only (register status remains UNMARKED!)
    ci_ok = student_a1.post(
        "/api/v1/institutes/current/attendance/qr-checkin", {"token": cur_tok}, format="json"
    )
    assert ci_ok.status_code == 201
    assert ci_ok.data["data"]["verified_by_teacher"] is False

    # Replay check-in rejected (409)
    assert student_a1.post(
        "/api/v1/institutes/current/attendance/qr-checkin", {"token": cur_tok}, format="json"
    ).status_code == 409

    # Verify register shows qr_checked_in=True AND status still UNMARKED until teacher marks
    reg_mid = teacher_a.get(f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register")
    rec_row = reg_mid.data["data"]["records"][0]
    assert rec_row["qr_checked_in"] is True
    assert rec_row["status"] == "UNMARKED"

    # Expire token directly and verify rejection
    with rls_tenant_context(inst_a.id):
        AttendanceQrToken.objects.filter(session_id=sess_id).update(
            expires_at=timezone.now() - timedelta(seconds=10)
        )
    assert student_a1.post(
        "/api/v1/institutes/current/attendance/qr-checkin", {"token": cur_tok}, format="json"
    ).status_code == 400

    # 4. Teacher marks student ABSENT in draft and finalizes register
    save_draft = teacher_a.put(
        f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register",
        {
            "entries": [{"enrollment_id": enr_id, "status": "ABSENT", "note": "Left before roll call"}],
            "expected_version": reg_mid.data["data"]["register"]["version"],
            "client_op_id": "offline-op-1",
        },
        format="json",
    )
    assert save_draft.status_code == 200
    rec_id = save_draft.data["data"]["records"][0]["id"]

    fin = teacher_a.post(f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register/finalize")
    assert fin.status_code == 200
    assert fin.data["data"]["register"]["status"] == "FINALIZED"

    # Silent overwrite after finalization is strictly rejected (400)
    assert (
        teacher_a.put(
            f"/api/v1/institutes/current/attendance/sessions/{sess_id}/register",
            {"entries": [{"enrollment_id": enr_id, "status": "PRESENT"}]},
            format="json",
        ).status_code
        == 400
    )

    # 5. Teacher requests correction -> teacher CANNOT approve own correction -> Owner approves
    corr = teacher_a.post(
        "/api/v1/institutes/current/attendance/corrections",
        {"record_id": rec_id, "proposed_status": "PRESENT", "reason": "Verified returned with lab pass"},
        format="json",
    )
    assert corr.status_code == 201
    corr_id = corr.data["data"]["id"]

    assert (
        teacher_a.post(
            f"/api/v1/institutes/current/attendance/corrections/{corr_id}/review",
            {"approve": True},
            format="json",
        ).status_code
        == 403
    )

    approved = owner_a.post(
        f"/api/v1/institutes/current/attendance/corrections/{corr_id}/review",
        {"approve": True, "review_note": "Approved after lab pass check"},
        format="json",
    )
    assert approved.status_code == 200
    assert approved.data["data"]["final_status"] == "PRESENT"

    # 6. Student views own attendance (100%); Verified guardian views linked child; Pending guardian denied!
    my_att = student_a1.get("/api/v1/institutes/current/attendance/my")
    assert my_att.status_code == 200
    assert my_att.data["data"]["summary"]["attendance_percentage"] == 100.0

    stu_a1_mem_id = str(synthetic_world["student_a1_mem"].id)
    stu_a2_mem_id = str(synthetic_world["student_a2_mem"].id)
    assert guardian_v.get(f"/api/v1/institutes/current/attendance/wards/{stu_a1_mem_id}").status_code == 200
    assert guardian_v.get(f"/api/v1/institutes/current/attendance/wards/{stu_a2_mem_id}").status_code == 403
    assert guardian_p.get(f"/api/v1/institutes/current/attendance/wards/{stu_a1_mem_id}").status_code == 403

    # Direct PG18 RLS verification on attendance_student_record
    with connection.cursor() as cur:
        cur.execute("SELECT count(*) FROM attendance_student_record;")
        assert cur.fetchone()[0] == 0
