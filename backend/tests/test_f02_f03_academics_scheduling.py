from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from django.db import connection
from rest_framework.test import APIClient

from modules.common.context import rls_tenant_context
from modules.identity.models import User
from modules.tenants.models import BranchScope, InstituteMembership, Role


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


def _bootstrap_academic_fixture(owner_a: APIClient, branch_id: str, teacher_mem_id: str):
    ay = owner_a.post(
        "/api/v1/institutes/current/academics/academic-years",
        {"code": "AY2627", "name": "2026-2027", "start_date": "2026-04-01", "end_date": "2027-03-31"},
        format="json",
    )
    assert ay.status_code == 201, ay.data
    ay_id = ay.data["data"]["id"]

    s_phy = owner_a.post(
        "/api/v1/institutes/current/academics/subjects",
        {"code": "PHY", "name": "Physics"},
        format="json",
    )
    s_math = owner_a.post(
        "/api/v1/institutes/current/academics/subjects",
        {"code": "MATH", "name": "Mathematics"},
        format="json",
    )
    assert s_phy.status_code == 201 and s_math.status_code == 201
    phy_id = s_phy.data["data"]["id"]
    math_id = s_math.data["data"]["id"]

    course = owner_a.post(
        "/api/v1/institutes/current/academics/courses",
        {
            "code": "JEE26",
            "name": "JEE Main & Advanced",
            "academic_level": "Class 12",
            "subject_ids": [phy_id, math_id],
        },
        format="json",
    )
    assert course.status_code == 201, course.data
    course_id = course.data["data"]["id"]

    room1 = owner_a.post(
        "/api/v1/institutes/current/academics/classrooms",
        {"branch_id": branch_id, "code": "R101", "name": "Room 101", "capacity": 40},
        format="json",
    )
    room2 = owner_a.post(
        "/api/v1/institutes/current/academics/classrooms",
        {"branch_id": branch_id, "code": "R102", "name": "Room 102", "capacity": 40},
        format="json",
    )
    assert room1.status_code == 201 and room2.status_code == 201

    b1 = owner_a.post(
        "/api/v1/institutes/current/academics/batches",
        {
            "branch_id": branch_id,
            "academic_year_id": ay_id,
            "course_id": course_id,
            "code": "JEE-MORN",
            "name": "JEE Morning Batch",
            "capacity": 1,  # Tight capacity=1 to prove overflow rejection
            "start_date": "2026-04-01",
            "end_date": "2027-03-01",
        },
        format="json",
    )
    b2 = owner_a.post(
        "/api/v1/institutes/current/academics/batches",
        {
            "branch_id": branch_id,
            "academic_year_id": ay_id,
            "course_id": course_id,
            "code": "JEE-EVE",
            "name": "JEE Evening Batch",
            "capacity": 20,
            "start_date": "2026-04-01",
            "end_date": "2027-03-01",
        },
        format="json",
    )
    assert b1.status_code == 201 and b2.status_code == 201

    assign = owner_a.post(
        "/api/v1/institutes/current/academics/teacher-assignments",
        {
            "teacher_membership_id": teacher_mem_id,
            "batch_id": b1.data["data"]["id"],
            "subject_id": phy_id,
        },
        format="json",
    )
    assert assign.status_code == 201, assign.data

    return {
        "ay_id": ay_id,
        "phy_id": phy_id,
        "math_id": math_id,
        "course_id": course_id,
        "room1_id": room1.data["data"]["id"],
        "room2_id": room2.data["data"]["id"],
        "b1_id": b1.data["data"]["id"],
        "b2_id": b2.data["data"]["id"],
    }


@pytest.mark.django_db
def test_f02_academics_capacity_transfers_and_teacher_scope(synthetic_world):
    pwd = synthetic_world["password"]
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    teacher_a = _auth_client(synthetic_world["teacher_a"].email, pwd)
    branch_id = str(synthetic_world["a_b1"].id)
    teacher_mem_id = str(synthetic_world["teacher_a_mem"].id)

    cfg = _bootstrap_academic_fixture(owner_a, branch_id, teacher_mem_id)

    # Teacher CANNOT self-assign to another batch
    assert (
        teacher_a.post(
            "/api/v1/institutes/current/academics/teacher-assignments",
            {
                "teacher_membership_id": teacher_mem_id,
                "batch_id": cfg["b2_id"],
                "subject_id": cfg["math_id"],
            },
            format="json",
        ).status_code
        == 403
    )

    # Register two students
    s1 = owner_a.post(
        "/api/v1/institutes/current/admissions/students",
        {"primary_branch_id": branch_id, "full_name": "Student One", "email": "s1.aca@test.edtech.local"},
        format="json",
    ).data["data"]["student"]
    s2 = owner_a.post(
        "/api/v1/institutes/current/admissions/students",
        {"primary_branch_id": branch_id, "full_name": "Student Two", "email": "s2.aca@test.edtech.local"},
        format="json",
    ).data["data"]["student"]

    # Enroll s1 into b1 (capacity=1) -> succeeds
    enr1 = owner_a.post(
        "/api/v1/institutes/current/academics/enrollments",
        {"student_profile_id": s1["id"], "batch_id": cfg["b1_id"]},
        format="json",
    )
    assert enr1.status_code == 201
    enr1_id = enr1.data["data"]["id"]

    # Duplicate active enrollment rejected
    assert (
        owner_a.post(
            "/api/v1/institutes/current/academics/enrollments",
            {"student_profile_id": s1["id"], "batch_id": cfg["b1_id"]},
            format="json",
        ).status_code
        == 400
    )

    # Enrolling s2 into full b1 rejected with 409 batch_capacity_exceeded
    overflow = owner_a.post(
        "/api/v1/institutes/current/academics/enrollments",
        {"student_profile_id": s2["id"], "batch_id": cfg["b1_id"]},
        format="json",
    )
    assert overflow.status_code == 409
    assert overflow.data["error"]["code"] == "batch_capacity_exceeded"

    # Teacher CAN view assigned b1 roster, CANNOT view unassigned b2 roster
    assert teacher_a.get(f"/api/v1/institutes/current/academics/batches/{cfg['b1_id']}/roster").status_code == 200
    assert teacher_a.get(f"/api/v1/institutes/current/academics/batches/{cfg['b2_id']}/roster").status_code == 403

    # Transfer s1 from b1 -> b2 preserves historical TRANSFERRED_OUT record & frees b1 seat
    xfer = owner_a.post(
        f"/api/v1/institutes/current/academics/enrollments/{enr1_id}/transfer",
        {"target_batch_id": cfg["b2_id"], "reason": "Student requested evening batch"},
        format="json",
    )
    assert xfer.status_code == 201
    assert xfer.data["data"]["previous_enrollment"]["status"] == "TRANSFERRED_OUT"
    assert xfer.data["data"]["new_enrollment"]["status"] == "ACTIVE"
    assert str(xfer.data["data"]["new_enrollment"]["transferred_from"]) == str(enr1_id)

    # Now s2 fits into b1!
    enr2 = owner_a.post(
        "/api/v1/institutes/current/academics/enrollments",
        {"student_profile_id": s2["id"], "batch_id": cfg["b1_id"]},
        format="json",
    )
    assert enr2.status_code == 201

    # Direct PG18 RLS verification on academics_batch
    with connection.cursor() as cur:
        cur.execute("SELECT count(*) FROM academics_batch;")
        assert cur.fetchone()[0] == 0


@pytest.mark.django_db
def test_f03_timetable_conflicts_holidays_substitutes_and_session_lifecycle(synthetic_world):
    pwd = synthetic_world["password"]
    inst_a = synthetic_world["inst_a"]
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    teacher_a = _auth_client(synthetic_world["teacher_a"].email, pwd)
    branch_id = str(synthetic_world["a_b1"].id)
    teacher_mem_id = str(synthetic_world["teacher_a_mem"].id)

    # Create a second teacher for substitute & conflict tests
    t2_user = User.objects.create_user(
        email="teacher2.a@test.edtech.local", password=pwd, full_name="Teacher Two", is_email_verified=True
    )
    with rls_tenant_context(inst_a.id):
        t_role = Role.objects.get(institute=inst_a, code="TEACHER")
        t2_mem = InstituteMembership.objects.create(
            institute=inst_a, user=t2_user, role=t_role, all_branches_access=False
        )
        BranchScope.objects.create(institute=inst_a, membership=t2_mem, branch=synthetic_world["a_b1"])
    t2_client = _auth_client(t2_user.email, pwd)

    cfg = _bootstrap_academic_fixture(owner_a, branch_id, teacher_mem_id)

    # 1. Valid Monday 09:00-10:30 slot for b1 / teacher_a / room1
    slot1 = owner_a.post(
        "/api/v1/institutes/current/academics/timetable-slots",
        {
            "batch_id": cfg["b1_id"],
            "subject_id": cfg["phy_id"],
            "teacher_membership_id": teacher_mem_id,
            "classroom_id": cfg["room1_id"],
            "day_of_week": 0,
            "start_time": "09:00:00",
            "end_time": "10:30:00",
            "effective_from": "2026-04-01",
            "teaching_mode": "PHYSICAL",
        },
        format="json",
    )
    assert slot1.status_code == 201, slot1.data

    # 2. Teacher overlap rejected (409)
    t_conflict = owner_a.post(
        "/api/v1/institutes/current/academics/timetable-slots",
        {
            "batch_id": cfg["b2_id"],
            "subject_id": cfg["math_id"],
            "teacher_membership_id": teacher_mem_id,
            "classroom_id": cfg["room2_id"],
            "day_of_week": 0,
            "start_time": "10:00:00",
            "end_time": "11:00:00",
            "effective_from": "2026-04-01",
        },
        format="json",
    )
    assert t_conflict.status_code == 409

    # 3. Classroom overlap rejected (409)
    r_conflict = owner_a.post(
        "/api/v1/institutes/current/academics/timetable-slots",
        {
            "batch_id": cfg["b2_id"],
            "subject_id": cfg["math_id"],
            "teacher_membership_id": str(t2_mem.id),
            "classroom_id": cfg["room1_id"],
            "day_of_week": 0,
            "start_time": "09:30:00",
            "end_time": "10:30:00",
            "effective_from": "2026-04-01",
        },
        format="json",
    )
    assert r_conflict.status_code == 409

    # 4. Batch overlap rejected (409)
    b_conflict = owner_a.post(
        "/api/v1/institutes/current/academics/timetable-slots",
        {
            "batch_id": cfg["b1_id"],
            "subject_id": cfg["math_id"],
            "teacher_membership_id": str(t2_mem.id),
            "classroom_id": cfg["room2_id"],
            "day_of_week": 0,
            "start_time": "09:15:00",
            "end_time": "10:00:00",
            "effective_from": "2026-04-01",
        },
        format="json",
    )
    assert b_conflict.status_code == 409

    # 5. Holiday exception skips session generation on that Monday
    monday1 = date(2026, 4, 6)  # Monday
    monday2 = date(2026, 4, 13)  # Next Monday
    exc_resp = owner_a.post(
        "/api/v1/institutes/current/academics/timetable-exceptions",
        {
            "branch_id": branch_id,
            "exception_date": monday1.isoformat(),
            "exception_type": "HOLIDAY",
            "reason": "Institute Foundation Holiday",
        },
        format="json",
    )
    assert exc_resp.status_code == 201

    gen = owner_a.post(
        "/api/v1/institutes/current/academics/timetable-slots/generate-sessions",
        {"start_date": monday1.isoformat(), "end_date": monday2.isoformat()},
        format="json",
    )
    assert gen.status_code == 201
    assert gen.data["data"]["created_count"] == 1  # Only monday2 created; monday1 skipped!
    sess_id = gen.data["data"]["sessions"][0]["id"]

    # 6. Reschedule session & verify history preserved
    new_start = datetime(2026, 4, 14, 4, 0, tzinfo=UTC)
    new_end = new_start + timedelta(minutes=90)
    resched = owner_a.post(
        f"/api/v1/institutes/current/academics/sessions/{sess_id}/reschedule",
        {"new_start_at": new_start.isoformat(), "new_end_at": new_end.isoformat(), "reason": "Lab calibration"},
        format="json",
    )
    assert resched.status_code == 200
    assert resched.data["data"]["reschedule_count"] == 1

    # 7. Unassigned teacher2 CANNOT start session before substitution
    base_sess_url = f"/api/v1/institutes/current/academics/sessions/{sess_id}"
    assert t2_client.post(f"{base_sess_url}/start", {}, format="json").status_code == 403

    # Assign teacher2 as substitute -> now teacher2 CAN start & complete, while original teacher cannot
    sub = owner_a.post(
        f"{base_sess_url}/substitute",
        {"substitute_teacher_membership_id": str(t2_mem.id), "reason": "Primary teacher on leave"},
        format="json",
    )
    assert sub.status_code == 200
    assert teacher_a.post(f"{base_sess_url}/start", {}, format="json").status_code == 403

    # Invalid transition: cannot complete before starting
    assert t2_client.post(f"{base_sess_url}/complete", {}, format="json").status_code == 400

    assert t2_client.post(f"{base_sess_url}/start", {"notes": "Started"}, format="json").status_code == 200
    assert t2_client.post(f"{base_sess_url}/complete", {"notes": "Done Ch1"}, format="json").status_code == 200

    # Cannot cancel or start completed session
    assert owner_a.post(f"{base_sess_url}/cancel", {"reason": "Too late"}, format="json").status_code == 400
    detail = owner_a.get(f"/api/v1/institutes/current/academics/sessions/{sess_id}")
    assert detail.status_code == 200
    events = [h["event_type"] for h in detail.data["data"]["history"]]
    assert {"CREATED", "RESCHEDULED", "SUBSTITUTE_ASSIGNED", "STARTED", "COMPLETED"}.issubset(set(events))
