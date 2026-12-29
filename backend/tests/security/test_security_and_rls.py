from __future__ import annotations

import logging
from datetime import timedelta

import pytest
from django.db import IntegrityError, ProgrammingError, connection, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from modules.audit.models import AuditEvent
from modules.common.context import RequestContext, reset_rls_session_vars, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.logging import JsonLogFormatter, SensitiveDataRedactionFilter
from modules.common.tasks import TenantTask
from modules.identity.models import AuthSession
from modules.identity.tokens import mint_access_token
from modules.tenants.models import Branch, BranchScope, Institute, Role
from modules.tenants.services import (
    create_support_grant,
    revoke_support_grant,
    set_institute_status,
    update_membership,
)
from tests.conftest import mobile_client_for


@pytest.mark.security
@pytest.mark.rls
@pytest.mark.django_db
def test_01_cross_tenant_institute_a_cannot_access_institute_b_data(synthetic_world):
    """Security Test #1: Institute A cannot read/mutate Institute B via API or raw ORM (PostgreSQL RLS)."""
    owner_a_client, _ = mobile_client_for(
        synthetic_world["owner_a"].email,
        synthetic_world["password"],
        synthetic_world["owner_a_mem"].id,
    )
    inst_b_branch_id = synthetic_world["b_b1"].id

    # API cross-tenant read & mutate attempts fail
    get_resp = owner_a_client.get(f"/api/v1/institutes/current/branches/{inst_b_branch_id}")
    assert get_resp.status_code == 404

    patch_resp = owner_a_client.patch(
        f"/api/v1/institutes/current/branches/{inst_b_branch_id}",
        {"name": "Tampered By Inst A"},
        format="json",
    )
    assert patch_resp.status_code == 404

    # Direct PostgreSQL RLS verification: even unscoped Branch.objects.all() under Inst A returns ZERO Inst B rows
    with rls_tenant_context(synthetic_world["inst_a"].id):
        visible_ids = set(Branch.objects.all().values_list("id", flat=True))
        assert synthetic_world["a_b1"].id in visible_ids
        assert synthetic_world["a_b2"].id in visible_ids
        assert synthetic_world["b_b1"].id not in visible_ids
        assert synthetic_world["b_b2"].id not in visible_ids

        # Direct RLS write into Institute B while bound to Institute A fails at PostgreSQL level!
        with pytest.raises((ProgrammingError, IntegrityError)):
            with transaction.atomic():
                Branch.objects.create(
                    institute=synthetic_world["inst_b"],
                    code="RLS-BREACH",
                    name="Should Be Blocked By PG RLS",
                )

    # Confirm runtime role truly has NOBYPASSRLS and is NOT superuser
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user"
        )
        rolname, is_super, bypass_rls = cursor.fetchone()
    assert rolname == "edtech_app"
    assert is_super is False
    assert bypass_rls is False


@pytest.mark.security
@pytest.mark.django_db
def test_02_branch_manager_cannot_access_unauthorized_branch(synthetic_world):
    """Security Test #2: Branch manager scoped to Branch A1 cannot view or edit Branch A2."""
    bm_client, _ = mobile_client_for(
        synthetic_world["bm_a1"].email,
        synthetic_world["password"],
        synthetic_world["bm_a1_mem"].id,
    )
    # List only returns Branch A1
    list_resp = bm_client.get("/api/v1/institutes/current/branches")
    assert list_resp.status_code == 200
    returned_ids = {item["id"] for item in list_resp.data["data"]}
    assert str(synthetic_world["a_b1"].id) in returned_ids
    assert str(synthetic_world["a_b2"].id) not in returned_ids

    # Direct detail & patch on Branch A2 denied 403
    detail_resp = bm_client.get(f"/api/v1/institutes/current/branches/{synthetic_world['a_b2'].id}")
    assert detail_resp.status_code == 403
    assert detail_resp.data["error"]["code"] == "branch_scope_denied"

    patch_resp = bm_client.patch(
        f"/api/v1/institutes/current/branches/{synthetic_world['a_b2'].id}",
        {"name": "Unauthorized Rename"},
        format="json",
    )
    assert patch_resp.status_code == 403

    # Branch manager cannot create new institute-wide branches
    create_resp = bm_client.post(
        "/api/v1/institutes/current/branches",
        {"code": "ROGUE", "name": "Rogue Branch"},
        format="json",
    )
    assert create_resp.status_code == 403


@pytest.mark.security
@pytest.mark.django_db
def test_03_teacher_cannot_invoke_institute_admin_operations(synthetic_world):
    """Security Test #3: Teacher is denied institute-administrator operations."""
    teacher_client, _ = mobile_client_for(
        synthetic_world["teacher_a"].email,
        synthetic_world["password"],
        synthetic_world["teacher_a_mem"].id,
    )
    assert teacher_client.post(
        "/api/v1/institutes/current/branches", {"code": "T1", "name": "No"}, format="json"
    ).status_code == 403
    assert teacher_client.get("/api/v1/institutes/current/memberships").status_code == 403
    assert teacher_client.post(
        "/api/v1/institutes/current/roles",
        {"code": "HACK", "name": "Hack", "permissions": ["tenancy.branch.read"]},
        format="json",
    ).status_code == 403
    assert teacher_client.get("/api/v1/institutes/current/audit-events").status_code == 403
    assert teacher_client.get("/api/v1/platform/institutes").status_code == 403


@pytest.mark.security
@pytest.mark.django_db
def test_04_student_cannot_invoke_teacher_or_admin_operations(synthetic_world):
    """Security Test #4: Student cannot invoke teacher or admin endpoints."""
    student_client, _ = mobile_client_for(
        synthetic_world["student_a1"].email,
        synthetic_world["password"],
        synthetic_world["student_a1_mem"].id,
    )
    assert student_client.get("/api/v1/institutes/current/branches").status_code == 403
    assert student_client.get("/api/v1/institutes/current/memberships").status_code == 403
    assert student_client.get("/api/v1/institutes/current/roles").status_code == 403
    assert student_client.get("/api/v1/institutes/current/guardian-links/my-wards").status_code == 403


@pytest.mark.security
@pytest.mark.django_db
def test_05_guardian_cannot_access_unrelated_student(synthetic_world):
    """Security Test #5: Verified guardian for Student A1 cannot access unrelated Student A2."""
    g_client, _ = mobile_client_for(
        synthetic_world["guardian_verified"].email,
        synthetic_world["password"],
        synthetic_world["guardian_v_mem"].id,
    )
    wards_resp = g_client.get("/api/v1/institutes/current/guardian-links/my-wards")
    assert wards_resp.status_code == 200
    ward_ids = [w["student_membership_id"] for w in wards_resp.data["data"]]
    assert ward_ids == [str(synthetic_world["student_a1_mem"].id)]

    # Allowed on linked verified ward
    ok_resp = g_client.get(
        f"/api/v1/institutes/current/guardian-links/wards/{synthetic_world['student_a1_mem'].id}"
    )
    assert ok_resp.status_code == 200

    # Denied on unrelated Student A2
    denied_resp = g_client.get(
        f"/api/v1/institutes/current/guardian-links/wards/{synthetic_world['student_a2_mem'].id}"
    )
    assert denied_resp.status_code == 403
    assert denied_resp.data["error"]["code"] == "guardian_unverified"


@pytest.mark.security
@pytest.mark.django_db
def test_06_unverified_guardian_grants_no_academic_access(synthetic_world):
    """Security Test #6: PENDING_VERIFICATION guardian relationship grants zero access."""
    gp_client, _ = mobile_client_for(
        synthetic_world["guardian_pending"].email,
        synthetic_world["password"],
        synthetic_world["guardian_p_mem"].id,
    )
    wards_resp = gp_client.get("/api/v1/institutes/current/guardian-links/my-wards")
    assert wards_resp.status_code == 200
    assert wards_resp.data["data"] == []

    direct = gp_client.get(
        f"/api/v1/institutes/current/guardian-links/wards/{synthetic_world['student_a2_mem'].id}"
    )
    assert direct.status_code == 403
    assert direct.data["error"]["code"] == "guardian_unverified"


@pytest.mark.security
@pytest.mark.django_db
def test_07_suspended_institute_denied_protected_functionality(synthetic_world):
    """Security Test #7: Suspending an institute immediately denies protected access."""
    owner_client, _ = mobile_client_for(
        synthetic_world["owner_a"].email,
        synthetic_world["password"],
        synthetic_world["owner_a_mem"].id,
    )
    assert owner_client.get("/api/v1/institutes/current/").status_code == 200

    ops_ctx = RequestContext(user=synthetic_world["platform_ops"], request_id="suspend-test")
    set_institute_status(
        ctx=ops_ctx,
        institute=synthetic_world["inst_a"],
        new_status=Institute.Status.SUSPENDED,
        reason="Compliance review",
    )

    # Previously valid session is revoked immediately (401)
    assert owner_client.get("/api/v1/institutes/current/").status_code in {401, 403}

    # Even a fresh login cannot select the suspended institute membership
    fresh_client, _ = mobile_client_for(
        synthetic_world["owner_a"].email, synthetic_world["password"]
    )
    sel = fresh_client.post(
        "/api/v1/auth/select-membership",
        {"membership_id": str(synthetic_world["owner_a_mem"].id)},
        format="json",
    )
    assert sel.status_code == 403
    assert sel.data["error"]["code"] == "institute_suspended"


@pytest.mark.security
@pytest.mark.django_db
def test_08_revoked_membership_cannot_access_protected_endpoints(synthetic_world):
    """Security Test #8: Deactivating/revoking a membership blocks access immediately."""
    t_client, _ = mobile_client_for(
        synthetic_world["teacher_a"].email,
        synthetic_world["password"],
        synthetic_world["teacher_a_mem"].id,
    )
    assert t_client.get("/api/v1/institutes/current/").status_code == 200

    owner_ctx = RequestContext(
        user=synthetic_world["owner_a"],
        request_id="revoke-test",
        institute=synthetic_world["inst_a"],
        membership=synthetic_world["owner_a_mem"],
        permissions=frozenset({"tenancy.membership.manage", "tenancy.owner.manage"}),
        all_branches_access=True,
    )
    update_membership(
        ctx=owner_ctx,
        membership_id=synthetic_world["teacher_a_mem"].id,
        status_val="DEACTIVATED",
    )

    assert t_client.get("/api/v1/institutes/current/").status_code in {401, 403}


@pytest.mark.security
@pytest.mark.django_db
def test_09_custom_roles_cannot_escalate_privileges(synthetic_world):
    """Security Test #9: Custom roles cannot include platform/non-delegatable or unpossessed permissions."""
    admin_client, _ = mobile_client_for(
        synthetic_world["admin_a"].email,
        synthetic_world["password"],
        synthetic_world["admin_a_mem"].id,
    )
    # 1) Cannot grant platform-only permission
    r1 = admin_client.post(
        "/api/v1/institutes/current/roles",
        {"code": "ESC1", "name": "Esc 1", "permissions": ["platform.institute.manage"]},
        format="json",
    )
    assert r1.status_code == 403

    # 2) Cannot grant non-delegatable owner permission
    r2 = admin_client.post(
        "/api/v1/institutes/current/roles",
        {"code": "ESC2", "name": "Esc 2", "permissions": ["tenancy.owner.manage"]},
        format="json",
    )
    assert r2.status_code == 403

    # 3) Institute Admin cannot invite an Institute Owner (lacks tenancy.owner.manage)
    with rls_tenant_context(synthetic_world["inst_a"].id):
        owner_role = Role.objects.get(institute=synthetic_world["inst_a"], code="INSTITUTE_OWNER")
    r3 = admin_client.post(
        "/api/v1/institutes/current/invitations",
        {
            "email": "sneaky@test.edtech.local",
            "full_name": "Sneaky",
            "role_id": str(owner_role.id),
            "all_branches_access": True,
        },
        format="json",
    )
    assert r3.status_code == 403

    # 4) Valid least-privilege custom role succeeds
    ok = admin_client.post(
        "/api/v1/institutes/current/roles",
        {"code": "FRONT_DESK", "name": "Front Desk", "permissions": ["tenancy.institute.read", "admissions.manage"]},
        format="json",
    )
    assert ok.status_code == 201


@pytest.mark.security
@pytest.mark.django_db
def test_10_changing_resource_uuids_cannot_bypass_object_permissions(synthetic_world):
    """Security Test #10: Swapping UUIDs in path/body or DB composite FK fails closed."""
    owner_a_client, _ = mobile_client_for(
        synthetic_world["owner_a"].email,
        synthetic_world["password"],
        synthetic_world["owner_a_mem"].id,
    )
    # Attempting to edit Institute B membership using Institute A session fails
    resp = owner_a_client.patch(
        f"/api/v1/institutes/current/memberships/{synthetic_world['owner_b_mem'].id}",
        {"status": "DEACTIVATED"},
        format="json",
    )
    assert resp.status_code == 404

    # Attempting to invite into Institute A referencing an Institute B branch fails
    with rls_tenant_context(synthetic_world["inst_a"].id):
        teacher_role = Role.objects.get(institute=synthetic_world["inst_a"], code="TEACHER")
    bad_branch_invite = owner_a_client.post(
        "/api/v1/institutes/current/invitations",
        {
            "email": "cross@test.edtech.local",
            "full_name": "Cross",
            "role_id": str(teacher_role.id),
            "all_branches_access": False,
            "branch_ids": [str(synthetic_world["b_b1"].id)],
        },
        format="json",
    )
    assert bad_branch_invite.status_code == 400

    # Direct PostgreSQL composite FK check: linking Inst A membership to Inst B branch raises IntegrityError
    with pytest.raises((IntegrityError, ProgrammingError)):
        with rls_tenant_context(synthetic_world["inst_a"].id):
            BranchScope.objects.create(
                institute=synthetic_world["inst_a"],
                membership=synthetic_world["teacher_a_mem"],
                branch=synthetic_world["b_b1"],
            )


@pytest.mark.security
@pytest.mark.django_db
def test_11_client_supplied_tenant_header_cannot_override_verified_context(synthetic_world):
    """Security Test #11: Spoofed X-Institute-ID / X-Tenant-ID headers are rejected 403."""
    owner_a_client, _ = mobile_client_for(
        synthetic_world["owner_a"].email,
        synthetic_world["password"],
        synthetic_world["owner_a_mem"].id,
    )
    spoofed = owner_a_client.get(
        "/api/v1/institutes/current/branches",
        HTTP_X_INSTITUTE_ID=str(synthetic_world["inst_b"].id),
    )
    assert spoofed.status_code == 403
    assert spoofed.data["error"]["code"] == "tenant_access_denied"


@pytest.mark.security
@pytest.mark.django_db
def test_12_expired_or_revoked_tokens_are_denied(synthetic_world):
    """Security Test #12: Expired and revoked tokens are denied 401."""
    client, res = mobile_client_for(
        synthetic_world["teacher_a"].email,
        synthetic_world["password"],
        synthetic_world["teacher_a_mem"].id,
    )
    # Logout revokes session
    assert client.post("/api/v1/auth/logout", {}, format="json").status_code == 200
    denied = client.get("/api/v1/me/")
    assert denied.status_code == 401
    assert denied.data["error"]["code"] == "session_revoked"

    # Manually expired session token rejected
    sess = AuthSession.objects.get(id=res["session"].id)
    sess.revoked_at = None
    sess.expires_at = timezone.now() - timedelta(minutes=5)
    sess.save()
    fresh_jwt = mint_access_token(
        user_id=synthetic_world["teacher_a"].id,
        session_id=sess.id,
        token_version=synthetic_world["teacher_a"].token_version,
        mfa_verified=True,
    )
    c2 = APIClient()
    c2.credentials(HTTP_AUTHORIZATION=f"Bearer {fresh_jwt}")
    exp_resp = c2.get("/api/v1/me/")
    assert exp_resp.status_code == 401
    assert exp_resp.data["error"]["code"] == "token_expired"


@pytest.mark.security
@pytest.mark.django_db
def test_13_refresh_token_reuse_revokes_entire_family(synthetic_world):
    """Security Test #13: Replaying a rotated refresh token immediately revokes the whole family."""
    client, res = mobile_client_for(
        synthetic_world["owner_a"].email,
        synthetic_world["password"],
        synthetic_world["owner_a_mem"].id,
    )
    old_refresh = res["refresh_token"]

    # Legitimate refresh rotation succeeds
    r1 = APIClient().post("/api/v1/auth/refresh", {"refresh_token": old_refresh}, format="json")
    assert r1.status_code == 200
    new_access = r1.data["data"]["access_token"]
    new_refresh = r1.data["data"]["refresh_token"]

    # Attacker replays the already-rotated old_refresh token -> triggers family revocation!
    replay = APIClient().post("/api/v1/auth/refresh", {"refresh_token": old_refresh}, format="json")
    assert replay.status_code == 401
    assert replay.data["error"]["code"] == "session_revoked"

    # Both the legitimate new access token and new refresh token are now revoked!
    c_new = APIClient()
    c_new.credentials(HTTP_AUTHORIZATION=f"Bearer {new_access}")
    assert c_new.get("/api/v1/me/").status_code == 401
    assert (
        APIClient().post("/api/v1/auth/refresh", {"refresh_token": new_refresh}, format="json").status_code
        == 401
    )


@pytest.mark.security
@pytest.mark.django_db
def test_14_web_csrf_protection_and_httponly_cookie_attributes(synthetic_world):
    """Security Test #14: Web login sets HttpOnly/SameSite cookies and enforces CSRF on unsafe requests."""
    csrf_client = APIClient(enforce_csrf_checks=True)
    login_resp = csrf_client.post(
        "/api/v1/auth/login",
        {"email": synthetic_world["owner_a"].email, "password": synthetic_world["password"]},
        format="json",
    )
    assert login_resp.status_code == 200
    access_cookie = login_resp.cookies["edtech_access"]
    refresh_cookie = login_resp.cookies["edtech_refresh"]
    assert access_cookie["httponly"] is True
    assert refresh_cookie["httponly"] is True
    assert access_cookie["samesite"] == "Lax"
    assert "access_token" not in login_resp.data["data"]

    # Unsafe POST without CSRF header fails with 403!
    no_csrf = csrf_client.post(
        "/api/v1/institutes/current/branches",
        {"code": "CSRF1", "name": "No CSRF"},
        format="json",
    )
    assert no_csrf.status_code == 403

    # Unsafe POST WITH valid CSRF token succeeds!
    csrf_token = login_resp.data["data"]["csrf_token"]
    with_csrf = csrf_client.post(
        "/api/v1/institutes/current/branches",
        {"code": "CSRF2", "name": "Valid CSRF Branch"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert with_csrf.status_code == 201


@pytest.mark.security
@pytest.mark.django_db
def test_15_platform_support_access_scoped_audited_time_limited(synthetic_world):
    """Security Test #15: SupportGrant is read-only, <=4h, scoped, audited, and revocable."""
    support_client, _ = mobile_client_for(
        synthetic_world["platform_support"].email, synthetic_world["password"]
    )
    # Without grant: denied
    assert support_client.get("/api/v1/institutes/current/").status_code == 403

    ops_ctx = RequestContext(user=synthetic_world["platform_ops"], request_id="grant-test")
    # Exceeding 4h (241 min) rejected
    with pytest.raises(DomainError):
        create_support_grant(
            ctx=ops_ctx,
            institute=synthetic_world["inst_a"],
            support_user_id=synthetic_world["platform_support"].id,
            reason="Too long window",
            ticket_reference="SUP-999",
            duration_minutes=241,
        )

    grant = create_support_grant(
        ctx=ops_ctx,
        institute=synthetic_world["inst_a"],
        support_user_id=synthetic_world["platform_support"].id,
        reason="Investigate onboarding ticket",
        ticket_reference="SUP-101",
        duration_minutes=30,
    )

    # Read-only access with grant succeeds and writes AuditEvent tagged with support_grant_id
    ok_read = support_client.get(
        "/api/v1/institutes/current/", HTTP_X_SUPPORT_GRANT_ID=str(grant.id)
    )
    assert ok_read.status_code == 200
    assert AuditEvent.objects.filter(
        support_grant_id=grant.id, action="tenancy.support.institute_viewed"
    ).exists()

    # Write attempt using read-only support grant is strictly DENIED
    denied_write = support_client.post(
        "/api/v1/institutes/current/branches",
        {"code": "SUPW", "name": "Forbidden Write"},
        format="json",
        HTTP_X_SUPPORT_GRANT_ID=str(grant.id),
    )
    assert denied_write.status_code == 403

    # Revoking grant immediately blocks further reads
    revoke_support_grant(ctx=ops_ctx, grant_id=grant.id, institute_id=synthetic_world["inst_a"].id)
    after_revoke = support_client.get(
        "/api/v1/institutes/current/", HTTP_X_SUPPORT_GRANT_ID=str(grant.id)
    )
    assert after_revoke.status_code == 403


@pytest.mark.security
@pytest.mark.rls
@pytest.mark.django_db
def test_16_tenant_context_does_not_leak_across_requests_or_background_tasks(synthetic_world):
    """Security Test #16: Fail-closed when RLS unset; no leak across sequential requests or TenantTask."""
    # Fail-closed when no tenant context is active
    reset_rls_session_vars()
    assert Branch.objects.count() == 0

    # Sequential requests on Tenant A then Tenant B then unset never leak
    with rls_tenant_context(synthetic_world["inst_a"].id):
        assert Branch.objects.count() == 2
        assert all(b.institute_id == synthetic_world["inst_a"].id for b in Branch.objects.all())

    assert Branch.objects.count() == 0

    with rls_tenant_context(synthetic_world["inst_b"].id):
        assert Branch.objects.count() == 2
        assert all(b.institute_id == synthetic_world["inst_b"].id for b in Branch.objects.all())

    assert Branch.objects.count() == 0

    # Background worker TenantTask enforces explicit institute isolation
    worker = TenantTask()
    codes_a = worker.execute_in_tenant(
        str(synthetic_world["inst_a"].id),
        lambda inst: sorted(Branch.objects.values_list("code", flat=True)),
    )
    assert codes_a == ["A-NORTH", "A-SOUTH"]
    assert Branch.objects.count() == 0


@pytest.mark.security
def test_17_sensitive_values_redacted_from_application_logs():
    """Security Test #17: Passwords, Bearer tokens, TOTP secrets & recovery codes are redacted."""
    filt = SensitiveDataRedactionFilter()
    formatter = JsonLogFormatter()
    record = logging.LogRecord(
        name="edtech.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Auth header Bearer eyJhbGciOiJIUzI1NiJ9.secretpayload password=MySecret123 totp_secret=JBSWY3DPEHPK3PXP",
        args=(),
        exc_info=None,
    )
    record.extra_data = {
        "password": "PlaintextPassword!99",
        "refresh_token": "tok_sensitive_12345",
        "recovery_code": "ABCD-1234",
        "safe_field": "visible_value",
    }
    assert filt.filter(record) is True
    rendered = formatter.format(record)
    assert "eyJhbGciOiJIUzI1NiJ9" not in rendered
    assert "MySecret123" not in rendered
    assert "JBSWY3DPEHPK3PXP" not in rendered
    assert "PlaintextPassword!99" not in rendered
    assert "tok_sensitive_12345" not in rendered
    assert "ABCD-1234" not in rendered
    assert "visible_value" in rendered
    assert "[REDACTED]" in rendered


@pytest.mark.security
@pytest.mark.django_db
def test_18_unauthorized_users_denied_protected_exports_and_immutable_audit_log(synthetic_world):
    """Security Test #18: Unauthorized users denied protected audit export; audit_event is immutable in PG."""
    teacher_client, _ = mobile_client_for(
        synthetic_world["teacher_a"].email,
        synthetic_world["password"],
        synthetic_world["teacher_a_mem"].id,
    )
    bm_client, _ = mobile_client_for(
        synthetic_world["bm_a1"].email,
        synthetic_world["password"],
        synthetic_world["bm_a1_mem"].id,
    )
    owner_client, _ = mobile_client_for(
        synthetic_world["owner_a"].email,
        synthetic_world["password"],
        synthetic_world["owner_a_mem"].id,
    )

    assert teacher_client.get("/api/v1/institutes/current/exports/audit").status_code == 403
    assert bm_client.get("/api/v1/institutes/current/exports/audit").status_code == 403

    ok_export = owner_client.get("/api/v1/institutes/current/exports/audit")
    assert ok_export.status_code == 200
    assert ok_export["Content-Type"].startswith("text/csv")

    # Verify PostgreSQL blocks UPDATE and DELETE on audit_event for edtech_app
    ev = AuditEvent.objects.first()
    assert ev is not None
    with pytest.raises(ProgrammingError):
        with transaction.atomic():
            AuditEvent.objects.filter(id=ev.id).update(action="tampered")
    with pytest.raises(ProgrammingError):
        with transaction.atomic():
            AuditEvent.objects.filter(id=ev.id).delete()
