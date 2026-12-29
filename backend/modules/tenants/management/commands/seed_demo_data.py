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
                return InstituteMembership.objects.select_related("role", "user").get(id=mem.id)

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

        # Institute A actors (all Gate E & Gate F roles)
        owner_a = _ensure_user("owner.a@demo.edtech.local", "[DEMO] Ananya Rao (Owner A)")
        bm_a1 = _ensure_user("branch.a1@demo.edtech.local", "[DEMO] Vikram Sen (Branch Mgr A-North)")
        rec_a1 = _ensure_user("receptionist.a@demo.edtech.local", "[DEMO] Neha Joshi (Receptionist A)")
        acc_a = _ensure_user("accountant.a@demo.edtech.local", "[DEMO] Suresh Menon (Accountant A)")
        coord_a = _ensure_user("coordinator.a@demo.edtech.local", "[DEMO] Kavita Nair (Academic Coord A)")
        teacher_a = _ensure_user("teacher.a@demo.edtech.local", "[DEMO] Meera Iyer (Teacher A)")
        student_a1 = _ensure_user("student.a1@demo.edtech.local", "[DEMO] Aarav Das (Student A1)")
        student_a2 = _ensure_user("student.a2@demo.edtech.local", "[DEMO] Diya Verma (Student A2)")
        guardian_a1 = _ensure_user("guardian.a1@demo.edtech.local", "[DEMO] Rajesh Das (Guardian A1)")
        guardian_a2_pend = _ensure_user(
            "guardian.a2.pending@demo.edtech.local", "[DEMO] Sunita Verma (Pending Guardian A2)"
        )

        from modules.tenants.services import sync_all_institutes_permissions

        sync_all_institutes_permissions()

        owner_a_mem = _attach(inst_a, owner_a, "INSTITUTE_OWNER", True, [])
        _attach(inst_a, bm_a1, "BRANCH_MANAGER", False, [a_b1])
        rec_a1_mem = _attach(inst_a, rec_a1, "RECEPTIONIST", False, [a_b1])
        acc_a_mem = _attach(inst_a, acc_a, "ACCOUNTANT", True, [])
        _attach(inst_a, coord_a, "ACADEMIC_COORDINATOR", True, [])
        teacher_a_mem = _attach(inst_a, teacher_a, "TEACHER", False, [a_b1])
        s_a1_mem = _attach(inst_a, student_a1, "STUDENT", False, [a_b1])
        s_a2_mem = _attach(inst_a, student_a2, "STUDENT", False, [a_b2])
        g_a1_mem = _attach(inst_a, guardian_a1, "GUARDIAN", False, [a_b1])
        g_a2_mem = _attach(inst_a, guardian_a2_pend, "GUARDIAN", False, [a_b2])

        with rls_tenant_context(inst_a.id):
            GuardianRelationship.objects.update_or_create(
                institute=inst_a,
                guardian_membership=g_a1_mem,
                student_membership=s_a1_mem,
                defaults={
                    "relationship_type": GuardianRelationship.RelationshipType.FATHER,
                    "status": GuardianRelationship.Status.VERIFIED,
                    "is_primary": True,
                    "is_restricted": False,
                    "effective_from": date.today(),
                    "verified_by": owner_a,
                    "verified_at": timezone.now(),
                },
            )
            GuardianRelationship.objects.update_or_create(
                institute=inst_a,
                guardian_membership=g_a2_mem,
                student_membership=s_a2_mem,
                defaults={
                    "relationship_type": GuardianRelationship.RelationshipType.MOTHER,
                    "status": GuardianRelationship.Status.PENDING_VERIFICATION,
                    "is_primary": True,
                    "is_restricted": False,
                    "effective_from": date.today(),
                },
            )

        # Seed rich idempotent Gate F fictional ERP records for Institute A
        self._seed_gate_f_erp(
            inst=inst_a,
            b1=a_b1,
            b2=a_b2,
            owner=owner_a,
            owner_mem=owner_a_mem,
            rec_mem=rec_a1_mem,
            acc_user=acc_a,
            acc_mem=acc_a_mem,
            teacher_user=teacher_a,
            teacher_mem=teacher_a_mem,
            s1_mem=s_a1_mem,
            s2_mem=s_a2_mem,
        )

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
                "Seeded synthetic Gate E + Gate F demo fixtures across Institute A & Institute B."
            )
        )

    def _seed_gate_f_erp(
        self,
        *,
        inst: Institute,
        b1: Branch,
        b2: Branch,
        owner: User,
        owner_mem: InstituteMembership,
        rec_mem: InstituteMembership,
        acc_user: User,
        acc_mem: InstituteMembership,
        teacher_user: User,
        teacher_mem: InstituteMembership,
        s1_mem: InstituteMembership,
        s2_mem: InstituteMembership,
    ) -> None:
        from datetime import UTC, datetime, time, timedelta
        from decimal import Decimal

        from modules.academics.models import (
            AcademicYear,
            Batch,
            BatchEnrollment,
            Classroom,
            ClassSession,
            Course,
            CourseSubject,
            Subject,
            TeacherAssignment,
            TeacherProfile,
            TimetableSlot,
        )
        from modules.admissions.models import Enquiry, EnquiryActivity, StudentProfile
        from modules.attendance.models import (
            StudentAttendanceRecord,
            StudentAttendanceRegister,
            TeacherWorkAttendance,
        )
        from modules.billing.models import FeePlan, ManualPayment, StudentFeeAgreement
        from modules.billing.services import (
            create_fee_plan,
            create_student_fee_agreement,
            record_manual_payment,
        )
        from modules.notifications.models import Notice
        from modules.notifications.services import create_notice

        with rls_tenant_context(inst.id):
            ay, _ = AcademicYear.objects.get_or_create(
                institute=inst,
                code="AY2627",
                defaults={
                    "name": "Academic Year 2026-2027",
                    "start_date": date(2026, 4, 1),
                    "end_date": date(2027, 3, 31),
                    "status": AcademicYear.Status.ACTIVE,
                },
            )
            phy, _ = Subject.objects.get_or_create(
                institute=inst, code="PHY", defaults={"name": "Physics"}
            )
            chem, _ = Subject.objects.get_or_create(
                institute=inst, code="CHEM", defaults={"name": "Chemistry"}
            )
            math, _ = Subject.objects.get_or_create(
                institute=inst, code="MATH", defaults={"name": "Mathematics"}
            )
            jee, _ = Course.objects.get_or_create(
                institute=inst,
                code="JEE26",
                defaults={
                    "name": "JEE Main & Advanced",
                    "academic_level": "Class 11-12",
                    "status": Course.Status.ACTIVE,
                },
            )
            neet, _ = Course.objects.get_or_create(
                institute=inst,
                code="NEET26",
                defaults={
                    "name": "NEET UG Medical",
                    "academic_level": "Class 11-12",
                    "status": Course.Status.ACTIVE,
                },
            )
            for idx, subj in enumerate([phy, chem, math], start=1):
                CourseSubject.objects.get_or_create(
                    institute=inst, course=jee, subject=subj, defaults={"display_order": idx}
                )
            for idx, subj in enumerate([phy, chem], start=1):
                CourseSubject.objects.get_or_create(
                    institute=inst, course=neet, subject=subj, defaults={"display_order": idx}
                )

            room1, _ = Classroom.objects.get_or_create(
                institute=inst,
                branch=b1,
                code="N-101",
                defaults={"name": "North Hall 101", "capacity": 40, "room_type": Classroom.RoomType.PHYSICAL},
            )
            Classroom.objects.get_or_create(
                institute=inst,
                branch=b2,
                code="S-201",
                defaults={"name": "South Lab 201", "capacity": 30, "room_type": Classroom.RoomType.LAB},
            )

            batch1, _ = Batch.objects.get_or_create(
                institute=inst,
                code="JEE-N-MORN",
                defaults={
                    "branch": b1,
                    "academic_year": ay,
                    "course": jee,
                    "name": "JEE Morning Alpha (North)",
                    "capacity": 35,
                    "start_date": date(2026, 4, 1),
                    "end_date": date(2027, 3, 15),
                },
            )
            batch2, _ = Batch.objects.get_or_create(
                institute=inst,
                code="NEET-S-EVE",
                defaults={
                    "branch": b2,
                    "academic_year": ay,
                    "course": neet,
                    "name": "NEET Evening Prime (South)",
                    "capacity": 30,
                    "start_date": date(2026, 4, 1),
                    "end_date": date(2027, 3, 15),
                },
            )

            TeacherProfile.objects.get_or_create(
                institute=inst,
                membership=teacher_mem,
                defaults={
                    "employee_code": "FAC-001",
                    "qualification": "M.Sc. Physics (IISc)",
                    "specialization": "Mechanics & Electrodynamics",
                },
            )
            TeacherAssignment.objects.get_or_create(
                institute=inst,
                teacher_membership=teacher_mem,
                batch=batch1,
                subject=phy,
                status=TeacherAssignment.Status.ACTIVE,
                defaults={"effective_from": date(2026, 4, 1), "assigned_by": owner},
            )

            sp1, _ = StudentProfile.objects.get_or_create(
                institute=inst,
                membership=s1_mem,
                defaults={
                    "primary_branch": b1,
                    "admission_number": "ADM-2026-0001",
                    "full_name": "[DEMO] Aarav Das",
                    "contact_email": s1_mem.user.email,
                    "contact_phone": "+919800001101",
                    "admission_date": date(2026, 4, 5),
                    "academic_year_label": "2026-2027",
                    "academic_year_id": ay.id,
                    "primary_course_id": jee.id,
                    "admitted_by": owner,
                },
            )
            sp2, _ = StudentProfile.objects.get_or_create(
                institute=inst,
                membership=s2_mem,
                defaults={
                    "primary_branch": b2,
                    "admission_number": "ADM-2026-0002",
                    "full_name": "[DEMO] Diya Verma",
                    "contact_email": s2_mem.user.email,
                    "contact_phone": "+919800001102",
                    "admission_date": date(2026, 4, 8),
                    "academic_year_label": "2026-2027",
                    "academic_year_id": ay.id,
                    "primary_course_id": neet.id,
                    "admitted_by": owner,
                },
            )

            enr1, _ = BatchEnrollment.objects.get_or_create(
                institute=inst,
                student_profile=sp1,
                batch=batch1,
                status=BatchEnrollment.Status.ACTIVE,
                defaults={"enrolled_on": date(2026, 4, 5), "effective_from": date(2026, 4, 5), "enrolled_by": owner},
            )
            BatchEnrollment.objects.get_or_create(
                institute=inst,
                student_profile=sp2,
                batch=batch2,
                status=BatchEnrollment.Status.ACTIVE,
                defaults={"enrolled_on": date(2026, 4, 8), "effective_from": date(2026, 4, 8), "enrolled_by": owner},
            )

            if not Enquiry.objects.filter(institute=inst).exists():
                e1 = Enquiry.objects.create(
                    institute=inst,
                    interested_branch=b1,
                    assigned_to=rec_mem,
                    student_name="[DEMO] Siddharth Rao",
                    student_email="siddharth.enq@demo.edtech.local",
                    student_phone="+919800002201",
                    guardian_name="Prakash Rao",
                    guardian_email="prakash.enq@demo.edtech.local",
                    source=Enquiry.Source.WALK_IN,
                    interested_course_name="JEE Main & Advanced",
                    interested_course_id=jee.id,
                    status=Enquiry.Status.INTERESTED,
                    next_follow_up_date=date.today() + timedelta(days=2),
                    notes="Attended demo lecture; interested in morning batch.",
                    created_by=owner,
                )
                EnquiryActivity.objects.create(
                    institute=inst, enquiry=e1, actor=owner, event_type=EnquiryActivity.EventType.CREATED,
                    new_status=e1.status, note="Walk-in counselling completed.",
                )

            slot, _ = TimetableSlot.objects.get_or_create(
                institute=inst,
                batch=batch1,
                subject=phy,
                day_of_week=date.today().weekday(),
                start_time=time(9, 0),
                end_time=time(10, 30),
                defaults={
                    "branch": b1,
                    "teacher_membership": teacher_mem,
                    "classroom": room1,
                    "effective_from": date(2026, 4, 1),
                    "teaching_mode": TimetableSlot.TeachingMode.PHYSICAL,
                },
            )

            today_start = datetime.combine(date.today(), time(3, 30), tzinfo=UTC)
            sess, _ = ClassSession.objects.get_or_create(
                institute=inst,
                batch=batch1,
                subject=phy,
                scheduled_start_at=today_start,
                defaults={
                    "branch": b1,
                    "timetable_slot": slot,
                    "teacher_membership": teacher_mem,
                    "classroom": room1,
                    "teaching_mode": TimetableSlot.TeachingMode.PHYSICAL,
                    "scheduled_end_at": today_start + timedelta(minutes=90),
                    "actual_start_at": today_start,
                    "status": ClassSession.Status.STARTED,
                    "topic": "Rotational Dynamics — Moment of Inertia",
                    "created_by": owner,
                },
            )

            TeacherWorkAttendance.objects.get_or_create(
                institute=inst,
                staff_membership=teacher_mem,
                work_date=date.today(),
                defaults={
                    "branch": b1,
                    "check_in_at": today_start - timedelta(minutes=15),
                    "status": TeacherWorkAttendance.Status.PRESENT,
                    "notes": "Morning faculty shift",
                },
            )

            reg, _ = StudentAttendanceRegister.objects.get_or_create(
                institute=inst,
                session=sess,
                defaults={
                    "branch": b1,
                    "responsible_teacher": teacher_mem,
                    "status": StudentAttendanceRegister.Status.DRAFT,
                },
            )
            StudentAttendanceRecord.objects.get_or_create(
                institute=inst,
                session=sess,
                enrollment=enr1,
                defaults={
                    "register": reg,
                    "student_profile": sp1,
                    "status": StudentAttendanceRecord.Status.PRESENT,
                    "qr_checked_in": True,
                    "qr_checked_in_at": today_start,
                    "marked_by": teacher_user,
                    "marked_at": today_start + timedelta(minutes=5),
                },
            )

        # Finance & Notices via domain services (idempotent)
        acc_ctx = RequestContext(
            user=acc_user,
            request_id="seed-f05",
            institute=inst,
            membership=acc_mem,
            permissions=frozenset(
                {"finance.manage", "finance.read", "finance.concession.approve", "finance.payment.reverse"}
            ),
            all_branches_access=True,
        )
        owner_ctx = RequestContext(
            user=owner,
            request_id="seed-f06",
            institute=inst,
            membership=owner_mem,
            permissions=frozenset({"notifications.manage", "notifications.read"}),
            all_branches_access=True,
        )
        with rls_tenant_context(inst.id):
            plan = FeePlan.objects.filter(institute=inst, code="JEE-ANNUAL-26").first()
        if plan is None:
            plan = create_fee_plan(
                ctx=acc_ctx,
                code="JEE-ANNUAL-26",
                name="JEE Annual Comprehensive Fee",
                course_id=jee.id,
                academic_year_id=ay.id,
                billing_cycle=FeePlan.BillingCycle.CUSTOM_INSTALLMENTS,
                components=[
                    {"component_type": "ADMISSION", "label": "Registration & Admission", "amount": Decimal("10000.00")},
                    {"component_type": "TUITION", "label": "Annual Tuition", "amount": Decimal("50000.00")},
                ],
            )
        with rls_tenant_context(inst.id):
            agr = StudentFeeAgreement.objects.filter(institute=inst, student_profile=sp1).first()
        if agr is None:
            agr = create_student_fee_agreement(
                ctx=acc_ctx,
                student_profile_id=sp1.id,
                fee_plan_id=plan.id,
                installments=[
                    {
                        "label": "Installment 1 (Admission + Term 1)",
                        "due_date": date.today() - timedelta(days=5),
                        "amount_due": Decimal("30000.00"),
                    },
                    {
                        "label": "Installment 2 (Term 2)",
                        "due_date": date.today() + timedelta(days=60),
                        "amount_due": Decimal("30000.00"),
                    },
                ],
            )
        with rls_tenant_context(inst.id):
            has_pay = ManualPayment.objects.filter(institute=inst, idempotency_key="seed-demo-pay-001").exists()
        if not has_pay:
            record_manual_payment(
                ctx=acc_ctx,
                agreement_id=agr.id,
                amount=Decimal("20000.00"),
                payment_date=date.today(),
                payment_method=ManualPayment.PaymentMethod.MANUAL_UPI_REF,
                reference_number="UPI-DEMO-774120",
                idempotency_key="seed-demo-pay-001",
                notes="Initial partial payment at North desk",
            )
        with rls_tenant_context(inst.id):
            notice_title = "Term 1 Orientation & Timetable Published"
            has_notice = Notice.objects.filter(institute=inst, title=notice_title).exists()
        if not has_notice:
            create_notice(
                ctx=owner_ctx,
                title=notice_title,
                body=(
                    "Weekly timetables for JEE Morning Alpha and NEET Evening Prime are now active. "
                    "Please carry student IDs for physical sessions."
                ),
                category=Notice.Category.ACADEMIC,
                audience_type=Notice.AudienceType.INSTITUTE_ALL,
                publish_now=True,
            )
