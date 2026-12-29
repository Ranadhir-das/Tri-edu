from __future__ import annotations

from datetime import date, timedelta

import pytest
from django.db import connection
from rest_framework.test import APIClient

from modules.admissions.models import StudentProfile
from modules.common.context import rls_tenant_context
from modules.identity.models import GuardianRelationship, User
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


@pytest.mark.django_db
def test_f01_enquiry_lifecycle_reopen_and_conversion(synthetic_world):
    pwd = synthetic_world["password"]
    inst_a = synthetic_world["inst_a"]
    branch_a1 = synthetic_world["a_b1"]

    # Create a Receptionist scoped to Branch A1
    rec_user = User.objects.create_user(
        email="rec.a1@test.edtech.local", password=pwd, full_name="Receptionist A1", is_email_verified=True
    )
    with rls_tenant_context(inst_a.id):
        rec_role = Role.objects.get(institute=inst_a, code="RECEPTIONIST")
        rec_mem = InstituteMembership.objects.create(
            institute=inst_a,
            user=rec_user,
            role=rec_role,
            all_branches_access=False,
        )
        BranchScope.objects.create(institute=inst_a, membership=rec_mem, branch=branch_a1)

    rec_client = _auth_client(rec_user.email, pwd)

    # 1. Create enquiry in Branch A1
    enq_resp = rec_client.post(
        "/api/v1/institutes/current/admissions/enquiries",
        {
            "interested_branch_id": str(branch_a1.id),
            "student_name": "Kavya Nair",
            "student_email": "kavya.nair@test.edtech.local",
            "student_phone": "+919800112233",
            "guardian_name": "Suresh Nair",
            "guardian_email": "suresh.nair@test.edtech.local",
            "source": "WALK_IN",
            "interested_course_name": "JEE Foundation",
            "next_follow_up_date": (date.today() + timedelta(days=2)).isoformat(),
        },
        format="json",
    )
    assert enq_resp.status_code == 201, enq_resp.data
    enq_id = enq_resp.data["data"]["id"]

    # Receptionist cannot create enquiry in unauthorized sibling Branch A2
    unauth_branch = rec_client.post(
        "/api/v1/institutes/current/admissions/enquiries",
        {"interested_branch_id": str(synthetic_world["a_b2"].id), "student_name": "Blocked"},
        format="json",
    )
    assert unauth_branch.status_code == 403

    # 2. Close then reopen with reason
    close_resp = rec_client.patch(
        f"/api/v1/institutes/current/admissions/enquiries/{enq_id}",
        {"status": "CLOSED", "closed_reason": "Parent postponed joining"},
        format="json",
    )
    assert close_resp.status_code == 200
    assert close_resp.data["data"]["status"] == "CLOSED"

    # Cannot convert while closed
    bad_convert = rec_client.post(
        f"/api/v1/institutes/current/admissions/enquiries/{enq_id}/convert", {}, format="json"
    )
    assert bad_convert.status_code == 400

    reopen_resp = rec_client.post(
        f"/api/v1/institutes/current/admissions/enquiries/{enq_id}/reopen",
        {"reason": "Parent called back to confirm seat"},
        format="json",
    )
    assert reopen_resp.status_code == 200
    assert reopen_resp.data["data"]["status"] == "CONTACTED"
    assert reopen_resp.data["data"]["reopened_count"] == 1

    # 3. Convert enquiry to Student + pending Guardian link
    conv_resp = rec_client.post(
        f"/api/v1/institutes/current/admissions/enquiries/{enq_id}/convert",
        {"invite_guardian": True, "guardian_relationship": "FATHER"},
        format="json",
    )
    assert conv_resp.status_code == 201, conv_resp.data
    student_data = conv_resp.data["data"]["student"]
    assert student_data["admission_number"].startswith("ADM-")
    assert conv_resp.data["data"]["guardian_link"]["status"] == "PENDING_VERIFICATION"

    # Double conversion must fail
    dup_conv = rec_client.post(
        f"/api/v1/institutes/current/admissions/enquiries/{enq_id}/convert", {}, format="json"
    )
    assert dup_conv.status_code == 400

    # History preserved
    detail = rec_client.get(f"/api/v1/institutes/current/admissions/students/{student_data['id']}")
    assert detail.status_code == 200
    assert len(detail.data["data"]["history"]) >= 1
    assert detail.data["data"]["history"][0]["event_type"] == "ENQUIRY_CONVERTED"


@pytest.mark.django_db
def test_f01_duplicate_safe_identity_and_cross_tenant_isolation(synthetic_world):
    pwd = synthetic_world["password"]
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    owner_b = _auth_client(synthetic_world["owner_b"].email, pwd)

    shared_email = "shared.global.student@test.edtech.local"
    r1 = owner_a.post(
        "/api/v1/institutes/current/admissions/students",
        {
            "primary_branch_id": str(synthetic_world["a_b1"].id),
            "full_name": "Student In Institute A",
            "email": shared_email,
            "notes": "Private Institute A Notes",
        },
        format="json",
    )
    assert r1.status_code == 201, r1.data
    stu_a_id = r1.data["data"]["student"]["id"]

    # Duplicate email within SAME institute is rejected
    dup_a = owner_a.post(
        "/api/v1/institutes/current/admissions/students",
        {
            "primary_branch_id": str(synthetic_world["a_b1"].id),
            "full_name": "Duplicate In A",
            "email": shared_email,
        },
        format="json",
    )
    assert dup_a.status_code == 400

    # Same global email registering in Institute B works cleanly WITHOUT exposing Institute A records
    r_b = owner_b.post(
        "/api/v1/institutes/current/admissions/students",
        {
            "primary_branch_id": str(synthetic_world["b_b1"].id),
            "full_name": "Student In Institute B",
            "email": shared_email,
        },
        format="json",
    )
    assert r_b.status_code == 201, r_b.data
    assert r_b.data["data"]["student"]["notes"] == ""

    # Cross-tenant access to Institute A student from Institute B is strictly 404 (PG RLS + queryset)
    assert owner_b.get(f"/api/v1/institutes/current/admissions/students/{stu_a_id}").status_code == 404

    # Teacher cannot view finance_summary on student detail
    teacher_a = _auth_client(synthetic_world["teacher_a"].email, pwd)
    t_detail = teacher_a.get(f"/api/v1/institutes/current/admissions/students/{stu_a_id}")
    assert t_detail.status_code == 200
    assert t_detail.data["data"]["finance_summary"] is None

    # Owner HAS finance_summary permission
    o_detail = owner_a.get(f"/api/v1/institutes/current/admissions/students/{stu_a_id}")
    assert o_detail.status_code == 200
    assert o_detail.data["data"]["finance_summary"] is not None

    # Direct PG18 RLS verification on admissions_student_profile without tenant context
    with connection.cursor() as cur:
        cur.execute("SELECT count(*) FROM admissions_student_profile;")
        assert cur.fetchone()[0] == 0


@pytest.mark.django_db
def test_f01_bulk_import_validation_formula_injection_and_idempotency(synthetic_world):
    pwd = synthetic_world["password"]
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    b_code = synthetic_world["a_b1"].code

    csv_payload = (
        "full_name,email,branch_code,phone,date_of_birth\n"
        f"Rohan Valid,rohan.imp@test.edtech.local,{b_code},+919900000001,2009-03-11\n"
        f"=HYPERLINK(\"http://evil.example\"),bad-email,{b_code},+919900000002,not-a-date\n"
        f"Dup Student,rohan.imp@test.edtech.local,{b_code},+919900000003,2009-04-01\n"
        "Wrong Branch,wrong.br@test.edtech.local,NONEXISTENT,+919900000004,2009-04-01\n"
    )

    # Dry-run preview
    dry = owner_a.post(
        "/api/v1/institutes/current/admissions/imports",
        {"filename": "batch1.csv", "csv_content": csv_payload, "idempotency_key": "imp-key-001"},
        format="json",
    )
    assert dry.status_code == 201, dry.data
    job = dry.data["data"]["job"]
    assert job["total_rows"] == 4
    assert job["valid_rows"] == 1
    assert job["invalid_rows"] == 3
    job_id = job["id"]

    # Error report must neutralize formula injection (=HYPERLINK prefixed with ')
    err_csv = owner_a.get(f"/api/v1/institutes/current/admissions/imports/{job_id}/error-report")
    assert err_csv.status_code == 200
    body = err_csv.content.decode("utf-8")
    assert "'=HYPERLINK" in body
    assert "\n=HYPERLINK" not in body

    # Commit valid rows
    commit1 = owner_a.post(f"/api/v1/institutes/current/admissions/imports/{job_id}/commit")
    assert commit1.status_code == 200
    assert commit1.data["data"]["job"]["status"] == "COMMITTED"
    assert commit1.data["data"]["job"]["committed_rows"] == 1

    # Replay commit is idempotent — zero duplicate students created
    commit2 = owner_a.post(f"/api/v1/institutes/current/admissions/imports/{job_id}/commit")
    assert commit2.status_code == 200
    assert commit2.data["data"]["job"]["committed_rows"] == 1

    with rls_tenant_context(synthetic_world["inst_a"].id):
        assert StudentProfile.objects.filter(contact_email="rohan.imp@test.edtech.local").count() == 1


@pytest.mark.django_db
def test_f01_guardian_verification_revocation_and_unauthorized_attempts(synthetic_world):
    pwd = synthetic_world["password"]
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    student_a1 = _auth_client(synthetic_world["student_a1"].email, pwd)

    # Register a new student
    stu_resp = owner_a.post(
        "/api/v1/institutes/current/admissions/students",
        {
            "primary_branch_id": str(synthetic_world["a_b1"].id),
            "full_name": "Meera Student",
            "email": "meera.stu@test.edtech.local",
        },
        format="json",
    )
    assert stu_resp.status_code == 201
    stu_id = stu_resp.data["data"]["student"]["id"]
    stu_mem_id = stu_resp.data["data"]["student"]["membership_id"]

    # Student CANNOT create or approve guardian links
    assert (
        student_a1.post(
            "/api/v1/institutes/current/admissions/guardians",
            {
                "student_profile_id": stu_id,
                "guardian_email": "fake.g@test.edtech.local",
                "guardian_full_name": "Fake Guardian",
                "verify_immediately": True,
            },
            format="json",
        ).status_code
        == 403
    )

    # Staff creates PENDING_VERIFICATION link for existing guardian_a1_pending
    link_resp = owner_a.post(
        "/api/v1/institutes/current/admissions/guardians",
        {
            "student_profile_id": stu_id,
            "guardian_email": synthetic_world["guardian_pending"].email,
            "guardian_full_name": "Pending Guardian",
            "relationship_type": "MOTHER",
            "verify_immediately": False,
        },
        format="json",
    )
    assert link_resp.status_code == 201
    rel_id = link_resp.data["data"]["relationship"]["id"]
    assert link_resp.data["data"]["relationship"]["status"] == "PENDING_VERIFICATION"

    # Unverified guardian CANNOT access ward
    g_client = _auth_client(synthetic_world["guardian_pending"].email, pwd)
    assert g_client.get(f"/api/v1/institutes/current/guardian-links/wards/{stu_mem_id}").status_code == 403

    # Student CANNOT verify the guardian link
    assert (
        student_a1.post(
            f"/api/v1/institutes/current/admissions/guardians/{rel_id}/verify", {}, format="json"
        ).status_code
        == 403
    )
    # Guardian CANNOT self-verify
    assert (
        g_client.post(
            f"/api/v1/institutes/current/admissions/guardians/{rel_id}/verify", {}, format="json"
        ).status_code
        == 403
    )

    # Owner verifies -> guardian immediately gains scoped ward access
    ver_resp = owner_a.post(
        f"/api/v1/institutes/current/admissions/guardians/{rel_id}/verify",
        {"note": "Verified in-person at front desk"},
        format="json",
    )
    assert ver_resp.status_code == 200
    assert ver_resp.data["data"]["status"] == "VERIFIED"
    assert g_client.get(f"/api/v1/institutes/current/guardian-links/wards/{stu_mem_id}").status_code == 200

    # Owner revokes -> guardian immediately loses online API access
    rev_resp = owner_a.post(
        f"/api/v1/institutes/current/admissions/guardians/{rel_id}/revoke",
        {"reason": "Custody update documented by parent"},
        format="json",
    )
    assert rev_resp.status_code == 200
    assert rev_resp.data["data"]["status"] == "REVOKED"
    assert g_client.get(f"/api/v1/institutes/current/guardian-links/wards/{stu_mem_id}").status_code == 403

    # Verification history preserves LINKED -> VERIFIED -> REVOKED
    hist = owner_a.get(f"/api/v1/institutes/current/admissions/guardians/{rel_id}/history")
    assert hist.status_code == 200
    actions = [ev["action"] for ev in hist.data["data"]]
    assert set(actions) == {"LINKED", "VERIFIED", "REVOKED"}
    assert GuardianRelationship.Status.REVOKED == "REVOKED"
