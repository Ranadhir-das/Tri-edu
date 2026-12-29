from __future__ import annotations

import pyotp
import pytest
from rest_framework.test import APIClient

from modules.identity.models import User
from modules.tenants.services import ensure_default_saas_plans, ensure_permission_catalog


@pytest.mark.e2e
@pytest.mark.django_db
def test_full_18_step_gate_e_functional_journey():
    """Executes all 18 steps of Gate E5 end-to-end journey against PostgreSQL 18."""
    ensure_permission_catalog()
    plans = ensure_default_saas_plans()
    pwd_ops = "PlatformOps!2026#Safe"
    pwd_owner = "InstituteOwner!2026#Safe"
    pwd_teacher = "TeacherSecure!2026#Safe"

    User.objects.create_superuser(
        email="e2e.ops@test.edtech.local", password=pwd_ops, full_name="E2E Platform Operator"
    )

    # 1. Platform operator logs in
    ops_client = APIClient()
    r_login = ops_client.post(
        "/api/v1/auth/mobile/login",
        {"email": "e2e.ops@test.edtech.local", "password": pwd_ops},
        format="json",
    )
    assert r_login.status_code == 200
    ops_client.credentials(HTTP_AUTHORIZATION=f"Bearer {r_login.data['data']['access_token']}")

    # 2–5. Platform operator creates Institute A, assigns SaaS plan, initial branch, and invites Owner A
    r_inst_a = ops_client.post(
        "/api/v1/platform/institutes",
        {
            "name": "E2E Coaching Institute A",
            "slug": "e2e-institute-a",
            "plan_id": str(plans[1].id),
            "max_branches": 5,
            "max_students": 1500,
            "max_staff": 80,
            "initial_branch_code": "HQ",
            "initial_branch_name": "Headquarters Campus",
            "owner_email": "e2e.owner.a@test.edtech.local",
            "owner_full_name": "E2E Owner A",
        },
        format="json",
    )
    assert r_inst_a.status_code == 201
    owner_invite_token = r_inst_a.data["data"]["owner_invite_link_token"]
    assert owner_invite_token

    # 6. Institute Owner accepts invitation & completes account setup
    anon = APIClient()
    inv_info = anon.get(f"/api/v1/auth/invitations/{owner_invite_token}")
    assert inv_info.status_code == 200
    assert inv_info.data["data"]["institute_name"] == "E2E Coaching Institute A"

    acc_owner = anon.post(
        f"/api/v1/auth/invitations/{owner_invite_token}/accept",
        {"full_name": "E2E Owner A", "password": pwd_owner},
        format="json",
    )
    assert acc_owner.status_code == 200

    # 7–8. Institute Owner logs in and completes MFA setup + verification
    owner_client = APIClient()
    l_owner = owner_client.post(
        "/api/v1/auth/mobile/login",
        {"email": "e2e.owner.a@test.edtech.local", "password": pwd_owner},
        format="json",
    )
    assert l_owner.status_code == 200
    owner_client.credentials(HTTP_AUTHORIZATION=f"Bearer {l_owner.data['data']['access_token']}")
    mfa_setup = owner_client.post("/api/v1/auth/mfa/setup", {}, format="json")
    assert mfa_setup.status_code == 200
    totp_secret = mfa_setup.data["data"]["secret"]
    mfa_confirm = owner_client.post(
        "/api/v1/auth/mfa/confirm", {"code": pyotp.TOTP(totp_secret).now()}, format="json"
    )
    assert mfa_confirm.status_code == 200
    owner_client.credentials(HTTP_AUTHORIZATION=f"Bearer {mfa_confirm.data['data']['access_token']}")

    # 9. Institute Owner creates a second branch
    r_branch2 = owner_client.post(
        "/api/v1/institutes/current/branches",
        {"code": "NORTH", "name": "North Wing", "city": "Pune"},
        format="json",
    )
    assert r_branch2.status_code == 201
    branch2_id = r_branch2.data["data"]["id"]

    # 10. Institute Owner invites a Teacher scoped to Branch 2
    roles_resp = owner_client.get("/api/v1/institutes/current/roles")
    assert roles_resp.status_code == 200
    teacher_role = next(r for r in roles_resp.data["data"] if r["code"] == "TEACHER")

    r_inv_teacher = owner_client.post(
        "/api/v1/institutes/current/invitations",
        {
            "email": "e2e.teacher.a@test.edtech.local",
            "full_name": "E2E Teacher A",
            "role_id": teacher_role["id"],
            "all_branches_access": False,
            "branch_ids": [branch2_id],
        },
        format="json",
    )
    assert r_inv_teacher.status_code == 201
    teacher_token = r_inv_teacher.data["data"]["invite_token"]

    # 11. Teacher accepts invitation
    acc_teacher = anon.post(
        f"/api/v1/auth/invitations/{teacher_token}/accept",
        {"full_name": "E2E Teacher A", "password": pwd_teacher},
        format="json",
    )
    assert acc_teacher.status_code == 200

    # 12–14. Teacher logs in, sees only authorized institute & branch, and is denied admin operations
    teacher_client = APIClient()
    l_teacher = teacher_client.post(
        "/api/v1/auth/mobile/login",
        {"email": "e2e.teacher.a@test.edtech.local", "password": pwd_teacher},
        format="json",
    )
    assert l_teacher.status_code == 200
    teacher_client.credentials(HTTP_AUTHORIZATION=f"Bearer {l_teacher.data['data']['access_token']}")

    me_teacher = teacher_client.get("/api/v1/me/")
    assert me_teacher.status_code == 200
    assert me_teacher.data["data"]["active_membership"]["role_code"] == "TEACHER"

    t_branches = teacher_client.get("/api/v1/institutes/current/branches")
    assert t_branches.status_code == 200
    assert [b["code"] for b in t_branches.data["data"]] == ["NORTH"]

    # Admin ops denied
    assert teacher_client.post(
        "/api/v1/institutes/current/branches", {"code": "X", "name": "No"}, format="json"
    ).status_code == 403
    assert teacher_client.get("/api/v1/institutes/current/memberships").status_code == 403

    # 15–16. Platform operator creates Institute B -> cross-institute attempts denied
    r_inst_b = ops_client.post(
        "/api/v1/platform/institutes",
        {
            "name": "E2E Coaching Institute B",
            "slug": "e2e-institute-b",
            "plan_id": str(plans[0].id),
            "initial_branch_code": "B1",
            "initial_branch_name": "B Primary",
        },
        format="json",
    )
    assert r_inst_b.status_code == 201
    inst_b_id = r_inst_b.data["data"]["institute"]["id"]
    inst_b_branch_id = r_inst_b.data["data"]["initial_branch"]["id"]

    assert owner_client.get(f"/api/v1/institutes/current/branches/{inst_b_branch_id}").status_code == 404
    assert owner_client.get(
        "/api/v1/institutes/current/branches", HTTP_X_INSTITUTE_ID=inst_b_id
    ).status_code == 403

    # 17–18. Logout & session revocation work; state persists in PostgreSQL
    assert teacher_client.post("/api/v1/auth/logout", {}, format="json").status_code == 200
    assert teacher_client.get("/api/v1/me/").status_code == 401
    assert owner_client.get("/api/v1/institutes/current/branches").data["pagination"]["total_count"] == 2
