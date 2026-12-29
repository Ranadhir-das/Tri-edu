from __future__ import annotations

import os
from datetime import date

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from modules.common.context import RequestContext, rls_tenant_context
from modules.identity.models import GuardianRelationship, User
from modules.tenants.models import Branch, BranchScope, Institute, InstituteMembership, Role
from modules.tenants.services import (
    create_institute_with_bootstrap,
    ensure_default_saas_plans,
    ensure_permission_catalog,
)


class Command(BaseCommand):
    help = "Seed strictly fictional synthetic development data (LOCAL DEVELOPMENT ONLY)."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--password",
            type=str,
            default=os.environ.get("DEV_SEED_PASSWORD", ""),
            help="Password for local synthetic demo accounts (or set DEV_SEED_PASSWORD env var).",
        )

    def handle(self, *args, **options) -> None:
        if getattr(settings, "DJANGO_ENV", "") not in {"development", "test"}:
            raise CommandError("Refusing to seed synthetic fixtures outside local development/test.")

        raw_password = str(options["password"]).strip()
        if len(raw_password) < 10:
            raise CommandError(
                "Provide a local dev password of at least 10 characters via --password or DEV_SEED_PASSWORD."
            )

        ensure_permission_catalog()
        plans = ensure_default_saas_plans()

        platform_ops, _ = User.objects.get_or_create(
            email="platform.ops@demo.edtech.local",
            defaults={
                "full_name": "[DEMO] Platform Super Admin",
                "is_platform_superadmin": True,
                "is_staff": True,
                "is_email_verified": True,
                "is_active": True,
            },
        )
        platform_ops.set_password(raw_password)
        platform_ops.is_platform_superadmin = True
        platform_ops.save()

        ctx = RequestContext(user=platform_ops, request_id="seed-demo-data")

        def _ensure_user(email: str, full_name: str) -> User:
            u, _ = User.objects.get_or_create(
                email=email,
                defaults={"full_name": full_name, "is_email_verified": True, "is_active": True},
            )
            u.set_password(raw_password)
            u.save()
            return u

        def _ensure_institute(slug: str, name: str, b1_code: str, b1_name: str, b2_code: str, b2_name: str, plan):
            inst = Institute.objects.filter(slug=slug).first()
            if inst is None:
                res = create_institute_with_bootstrap(
                    ctx=ctx,
                    name=name,
                    slug=slug,
                    plan_id=plan.id,
                    initial_branch_code=b1_code,
                    initial_branch_name=b1_name,
                    initial_branch_city="Bengaluru",
                )
                inst = res["institute"]
            with rls_tenant_context(inst.id):
                b1 = Branch.objects.get(institute=inst, code=b1_code)
                b2, _ = Branch.objects.get_or_create(
                    institute=inst,
                    code=b2_code,
                    defaults={"name": b2_name, "city": "Bengaluru", "status": Branch.Status.ACTIVE},
                )
            return inst, b1, b2

        def _attach(inst: Institute, user: User, role_code: str, all_branches: bool, branches: list[Branch]):
            with rls_tenant_context(inst.id):
                role = Role.objects.get(institute=inst, code=role_code)
                mem, _ = InstituteMembership.objects.update_or_create(
                    institute=inst,
                    user=user,
                    role=role,
                    defaults={
                        "all_branches_access": all_branches,
                        "status": InstituteMembership.Status.ACTIVE,
                        "joined_at": timezone.now(),
                    },
                )
                BranchScope.objects.filter(institute=inst, membership=mem).delete()
                if not all_branches:
                    for b in branches:
                        BranchScope.objects.get_or_create(institute=inst, membership=mem, branch=b)
                return mem

        inst_a, a_b1, a_b2 = _ensure_institute(
            "apex-academy-demo",
            "[DEMO] Apex Science Academy",
            "NORTH",
            "North Campus",
            "SOUTH",
            "South Campus",
            plans[1],
        )
        inst_b, b_b1, b_b2 = _ensure_institute(
            "meridian-prep-demo",
            "[DEMO] Meridian Coaching Institute",
            "EAST",
            "East Center",
            "WEST",
            "West Center",
            plans[0],
        )

        # Institute A actors
        owner_a = _ensure_user("owner.a@demo.edtech.local", "[DEMO] Ananya Rao (Owner A)")
        bm_a1 = _ensure_user("branch.a1@demo.edtech.local", "[DEMO] Vikram Sen (Branch Mgr A-North)")
        teacher_a = _ensure_user("teacher.a@demo.edtech.local", "[DEMO] Meera Iyer (Teacher A)")
        student_a1 = _ensure_user("student.a1@demo.edtech.local", "[DEMO] Aarav Das (Student A1)")
        student_a2 = _ensure_user("student.a2@demo.edtech.local", "[DEMO] Diya Verma (Student A2)")
        guardian_a1 = _ensure_user("guardian.a1@demo.edtech.local", "[DEMO] Rajesh Das (Guardian A1)")

        _attach(inst_a, owner_a, "INSTITUTE_OWNER", True, [])
        _attach(inst_a, bm_a1, "BRANCH_MANAGER", False, [a_b1])
        _attach(inst_a, teacher_a, "TEACHER", False, [a_b1])
        s_a1_mem = _attach(inst_a, student_a1, "STUDENT", False, [a_b1])
        _attach(inst_a, student_a2, "STUDENT", False, [a_b2])
        g_a1_mem = _attach(inst_a, guardian_a1, "GUARDIAN", False, [a_b1])

        with rls_tenant_context(inst_a.id):
            GuardianRelationship.objects.update_or_create(
                institute=inst_a,
                guardian_membership=g_a1_mem,
                student_membership=s_a1_mem,
                defaults={
                    "relationship_type": GuardianRelationship.RelationshipType.FATHER,
                    "status": GuardianRelationship.Status.VERIFIED,
                    "is_restricted": False,
                    "effective_from": date.today(),
                    "verified_by": owner_a,
                    "verified_at": timezone.now(),
                },
            )
            # Keep student_a2 strictly UNVERIFIED/unrelated to guardian_a1 for security verification

        # Institute B actors
        owner_b = _ensure_user("owner.b@demo.edtech.local", "[DEMO] Kabir Mehta (Owner B)")
        teacher_b = _ensure_user("teacher.b@demo.edtech.local", "[DEMO] Priya Nair (Teacher B)")
        _attach(inst_b, owner_b, "INSTITUTE_OWNER", True, [])
        _attach(inst_b, teacher_b, "TEACHER", False, [b_b1])

        # Multi-institute user: Teacher at Institute A AND Guardian at Institute B
        multi_user = _ensure_user("multi.role@demo.edtech.local", "[DEMO] Rohan Kulkarni (Multi-Institute)")
        _attach(inst_a, multi_user, "TEACHER", False, [a_b2])
        _attach(inst_b, multi_user, "GUARDIAN", False, [b_b1])

        self.stdout.write(
            self.style.SUCCESS(
                "Seeded synthetic demo fixtures: Institute A (apex-academy-demo, 2 branches), "
                "Institute B (meridian-prep-demo, 2 branches), Platform Ops, Owners, Branch Mgr, "
                "Teachers, Students, Guardians, and Multi-Institute user."
            )
        )
