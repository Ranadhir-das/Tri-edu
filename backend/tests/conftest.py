from __future__ import annotations

from datetime import date

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from modules.common.context import RequestContext, reset_rls_session_vars, rls_tenant_context
from modules.identity.models import GuardianRelationship, MfaDevice, User
from modules.identity.services import confirm_mfa_for_user, login_user, setup_mfa_for_user
from modules.tenants.models import Branch, BranchScope, Institute, InstituteMembership, Role
from modules.tenants.services import (
    create_institute_with_bootstrap,
    ensure_default_saas_plans,
    ensure_permission_catalog,
)


@pytest.fixture(autouse=True)
def _clean_rls_vars(request):
    """Ensure every DB test starts and ends with clean PostgreSQL RLS session vars."""
    uses_db = (
        "django_db" in request.keywords
        or "db" in request.fixturenames
        or "synthetic_world" in request.fixturenames
    )
    if uses_db:
        reset_rls_session_vars()
    yield
    if uses_db:
        reset_rls_session_vars()


@pytest.fixture
def django_db_setup():
    """Use pre-migrated real PostgreSQL 18 `edtech_platform_test` under non-owner `edtech_app`.

    Never creates/drops DB under `edtech_app` (which intentionally lacks CREATEDB/SUPERUSER).
    """
    return


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def synthetic_world(db):
    """Build two isolated fictional institutes (A & B), 2 branches each, and all role actors."""
    ensure_permission_catalog()
    plans = ensure_default_saas_plans()
    pwd = "TestPassword!2026#Safe"

    platform_ops = User.objects.create_superuser(
        email="ops@test.edtech.local",
        password=pwd,
        full_name="Test Platform Ops",
    )
    platform_support = User.objects.create_user(
        email="support@test.edtech.local",
        password=pwd,
        full_name="Test Platform Support",
        is_platform_support=True,
        is_email_verified=True,
    )

    ops_ctx = RequestContext(user=platform_ops, request_id="test-fixture")
    res_a = create_institute_with_bootstrap(
        ctx=ops_ctx,
        name="Synthetic Institute A",
        slug="synthetic-inst-a",
        plan_id=plans[1].id,
        initial_branch_code="A-NORTH",
        initial_branch_name="Institute A North",
    )
    res_b = create_institute_with_bootstrap(
        ctx=ops_ctx,
        name="Synthetic Institute B",
        slug="synthetic-inst-b",
        plan_id=plans[1].id,
        initial_branch_code="B-EAST",
        initial_branch_name="Institute B East",
    )
    inst_a: Institute = res_a["institute"]
    inst_b: Institute = res_b["institute"]

    with rls_tenant_context(inst_a.id):
        a_b1 = Branch.objects.get(institute=inst_a, code="A-NORTH")
        a_b2 = Branch.objects.create(institute=inst_a, code="A-SOUTH", name="Institute A South")
    with rls_tenant_context(inst_b.id):
        b_b1 = Branch.objects.get(institute=inst_b, code="B-EAST")
        b_b2 = Branch.objects.create(institute=inst_b, code="B-WEST", name="Institute B West")

    def _mk_user(email: str, name: str) -> User:
        return User.objects.create_user(email=email, password=pwd, full_name=name, is_email_verified=True)

    def _join(inst: Institute, user: User, role_code: str, all_branches: bool, branches: list[Branch]):
        with rls_tenant_context(inst.id):
            role = Role.objects.get(institute=inst, code=role_code)
            mem = InstituteMembership.objects.create(
                institute=inst,
                user=user,
                role=role,
                all_branches_access=all_branches,
                status=InstituteMembership.Status.ACTIVE,
                joined_at=timezone.now(),
            )
            for br in branches:
                BranchScope.objects.create(institute=inst, membership=mem, branch=br)
            return mem

    owner_a = _mk_user("owner.a@test.edtech.local", "Owner A")
    admin_a = _mk_user("admin.a@test.edtech.local", "Admin A")
    bm_a1 = _mk_user("bm.a1@test.edtech.local", "Branch Manager A1")
    teacher_a = _mk_user("teacher.a@test.edtech.local", "Teacher A")
    student_a1 = _mk_user("student.a1@test.edtech.local", "Student A1")
    student_a2 = _mk_user("student.a2@test.edtech.local", "Student A2")
    guardian_verified = _mk_user("guardian.v@test.edtech.local", "Verified Guardian A1")
    guardian_pending = _mk_user("guardian.p@test.edtech.local", "Pending Guardian A2")

    owner_a_mem = _join(inst_a, owner_a, "INSTITUTE_OWNER", True, [])
    admin_a_mem = _join(inst_a, admin_a, "INSTITUTE_ADMIN", True, [])
    bm_a1_mem = _join(inst_a, bm_a1, "BRANCH_MANAGER", False, [a_b1])
    teacher_a_mem = _join(inst_a, teacher_a, "TEACHER", False, [a_b1])
    student_a1_mem = _join(inst_a, student_a1, "STUDENT", False, [a_b1])
    student_a2_mem = _join(inst_a, student_a2, "STUDENT", False, [a_b2])
    guardian_v_mem = _join(inst_a, guardian_verified, "GUARDIAN", False, [a_b1])
    guardian_p_mem = _join(inst_a, guardian_pending, "GUARDIAN", False, [a_b2])

    with rls_tenant_context(inst_a.id):
        GuardianRelationship.objects.create(
            institute=inst_a,
            guardian_membership=guardian_v_mem,
            student_membership=student_a1_mem,
            relationship_type=GuardianRelationship.RelationshipType.MOTHER,
            status=GuardianRelationship.Status.VERIFIED,
            is_restricted=False,
            effective_from=date.today(),
            verified_by=owner_a,
            verified_at=timezone.now(),
        )
        GuardianRelationship.objects.create(
            institute=inst_a,
            guardian_membership=guardian_p_mem,
            student_membership=student_a2_mem,
            relationship_type=GuardianRelationship.RelationshipType.FATHER,
            status=GuardianRelationship.Status.PENDING_VERIFICATION,
            is_restricted=False,
        )

    owner_b = _mk_user("owner.b@test.edtech.local", "Owner B")
    owner_b_mem = _join(inst_b, owner_b, "INSTITUTE_OWNER", True, [])

    multi = _mk_user("multi@test.edtech.local", "Multi Institute User")
    multi_a_mem = _join(inst_a, multi, "TEACHER", False, [a_b1])
    multi_b_mem = _join(inst_b, multi, "INSTITUTE_OWNER", True, [])

    return {
        "password": pwd,
        "plans": plans,
        "platform_ops": platform_ops,
        "platform_support": platform_support,
        "inst_a": inst_a,
        "inst_b": inst_b,
        "a_b1": a_b1,
        "a_b2": a_b2,
        "b_b1": b_b1,
        "b_b2": b_b2,
        "owner_a": owner_a,
        "owner_a_mem": owner_a_mem,
        "admin_a": admin_a,
        "admin_a_mem": admin_a_mem,
        "bm_a1": bm_a1,
        "bm_a1_mem": bm_a1_mem,
        "teacher_a": teacher_a,
        "teacher_a_mem": teacher_a_mem,
        "student_a1": student_a1,
        "student_a1_mem": student_a1_mem,
        "student_a2": student_a2,
        "student_a2_mem": student_a2_mem,
        "guardian_verified": guardian_verified,
        "guardian_v_mem": guardian_v_mem,
        "guardian_pending": guardian_pending,
        "guardian_p_mem": guardian_p_mem,
        "owner_b": owner_b,
        "owner_b_mem": owner_b_mem,
        "multi": multi,
        "multi_a_mem": multi_a_mem,
        "multi_b_mem": multi_b_mem,
    }


def mobile_client_for(email: str, password: str, membership_id=None) -> tuple[APIClient, dict]:
    res = login_user(email=email, password=password, client_type="MOBILE_ANDROID", device_name="Pytest")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {res['access_token']}")
    if membership_id is not None:
        resp = client.post("/api/v1/auth/select-membership", {"membership_id": str(membership_id)}, format="json")
        assert resp.status_code == 200, resp.data
        res["access_token"] = resp.data["data"]["access_token"]
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res['access_token']}")
    return client, res


def enable_mfa_and_verify(user: User, session) -> tuple[str, list[str]]:
    setup = setup_mfa_for_user(user=user)
    totp_code = pyotp.TOTP(setup["secret"]).now()
    confirm_mfa_for_user(user=user, session=session, code=totp_code)
    device = MfaDevice.objects.get(user=user)
    return device.totp_secret, setup["recovery_codes"]
