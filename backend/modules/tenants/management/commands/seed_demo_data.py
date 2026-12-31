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


def _build_valid_physics_notes_pdf() -> bytes:
    """Build a standards-compliant 2-page PDF 1.4 document readable by Android PdfRenderer and all viewers."""

    def esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    def build_stream(lines: list[tuple[str, int, int, int, str]]) -> bytes:
        cmds: list[str] = ["0 0 0 rg"]
        for font, size, x, y, text in lines:
            cmds.append(f"BT /{font} {size} Tf 1 0 0 1 {x} {y} Tm ({esc(text)}) Tj ET")
        return "\n".join(cmds).encode("latin-1")

    page1 = build_stream(
        [
            ("F2", 18, 54, 765, "Tri - Edu | Rotational Dynamics Revision Notes"),
            ("F1", 10, 54, 745, "Course: JEE Main & Advanced  |  Subject: Physics  |  Chapter 7: Rotational Motion"),
            ("F2", 13, 54, 705, "1. Kinematics of Rotational Motion"),
            ("F1", 11, 64, 684, "Angular velocity: w = d(theta)/dt   |   Angular acceleration: alpha = dw/dt"),
            ("F1", 11, 64, 666, "Constant alpha equations:  w = w0 + alpha*t"),
            ("F1", 11, 64, 648, "theta = w0*t + (1/2)*alpha*t^2   |   w^2 = w0^2 + 2*alpha*theta"),
            ("F1", 11, 64, 630, "Linear-angular relation: v = w*r,  a_t = alpha*r,  a_c = w^2*r"),
            ("F2", 13, 54, 592, "2. Moment of Inertia (I = sum m_i * r_i^2)"),
            ("F1", 11, 64, 571, "- Thin uniform rod (center, perp): I = (1/12) M L^2"),
            ("F1", 11, 64, 553, "- Thin circular ring (center, perp): I = M R^2"),
            ("F1", 11, 64, 535, "- Uniform solid disc / cylinder (axis): I = (1/2) M R^2"),
            ("F1", 11, 64, 517, "- Solid sphere (diameter): I = (2/5) M R^2"),
            ("F1", 11, 64, 499, "- Hollow spherical shell (diameter): I = (2/3) M R^2"),
            ("F2", 13, 54, 461, "3. Parallel & Perpendicular Axis Theorems"),
            ("F1", 11, 64, 440, "Parallel Axis Theorem:  I = I_cm + M * d^2"),
            ("F1", 11, 64, 422, "Perpendicular Axis Theorem (planar lamina):  I_z = I_x + I_y"),
            ("F2", 13, 54, 384, "4. Torque & Rotational Dynamics"),
            ("F1", 11, 64, 363, "Torque: tau = r x F = I * alpha   |   Rotational KE: K = (1/2) I w^2"),
            ("F1", 11, 64, 345, "Work done by torque: W = integral(tau d(theta))   |   Power: P = tau * w"),
            ("F1", 9, 54, 56, "Tri - Edu Study Material  |  Page 1 of 2"),
        ]
    )
    page2 = build_stream(
        [
            ("F2", 16, 54, 765, "Rotational Dynamics - Conservation & Rolling Motion"),
            ("F2", 13, 54, 725, "5. Angular Momentum & Conservation"),
            ("F1", 11, 64, 704, "Angular momentum of a rigid body: L = I * w   |   dL/dt = tau_ext"),
            ("F1", 11, 64, 686, "If net external torque tau_ext = 0, then L = I1 * w1 = I2 * w2 = constant."),
            ("F2", 13, 54, 648, "6. Pure Rolling on an Inclined Plane (angle theta)"),
            ("F1", 11, 64, 627, "No-slip condition: v_cm = w * R   and   a_cm = alpha * R"),
            ("F1", 11, 64, 609, "Total kinetic energy: K = (1/2) M v_cm^2 * (1 + k^2 / R^2)"),
            ("F1", 11, 64, 591, "Acceleration down incline: a = (g * sin(theta)) / (1 + k^2 / R^2)"),
            ("F1", 11, 64, 573, "Minimum friction coeff for pure rolling: mu_min = tan(theta) / (1 + R^2/k^2)"),
            ("F2", 13, 54, 535, "7. Worked JEE Practice Example"),
            ("F1", 11, 64, 514, "Problem: A solid sphere (M = 2 kg, R = 0.2 m) rolls without slipping"),
            ("F1", 11, 64, 496, "at v_cm = 5 m/s. Find its total kinetic energy."),
            ("F1", 11, 64, 472, "Solution:"),
            ("F1", 11, 64, 454, "For a solid sphere, I = (2/5) M R^2  =>  k^2 / R^2 = 2/5 = 0.4"),
            ("F1", 11, 64, 436, "K_total = (1/2) * 2 * (5^2) * (1 + 0.4) = 25 * 1.4 = 35 Joules."),
            ("F1", 9, 54, 56, "Tri - Edu Study Material  |  Page 2 of 2"),
        ]
    )

    objs: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 7 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 8 0 R >>\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
        f"7 0 obj\n<< /Length {len(page1)} >>\nstream\n".encode("ascii") + page1 + b"\nendstream\nendobj\n",
        f"8 0 obj\n<< /Length {len(page2)} >>\nstream\n".encode("ascii") + page2 + b"\nendstream\nendobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return bytes(out)


class Command(BaseCommand):
    help = "Seed strictly fictional synthetic development data (LOCAL DEVELOPMENT ONLY)."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--password",
            type=str,
            default=os.environ.get("DEV_SEED_PASSWORD", ""),
            help="Password for local synthetic demo accounts (or set DEV_SEED_PASSWORD env var).",
        )
        parser.add_argument(
            "--allow-staging-pilot",
            action="store_true",
            default=False,
            help="Explicit operator opt-in to seed clearly labeled [DEMO] fixtures on a staging/pilot deployment.",
        )

    def handle(self, *args, **options) -> None:
        allow_staging = bool(options.get("allow_staging_pilot", False))
        is_dev_or_test = getattr(settings, "DJANGO_ENV", "") in {"development", "test"}
        if not is_dev_or_test and not allow_staging:
            raise CommandError("Refusing to seed synthetic fixtures outside local development/test.")

        raw_password = str(options["password"]).strip()
        min_len = 10 if is_dev_or_test else 12
        if len(raw_password) < min_len:
            raise CommandError(
                f"Provide a password of at least {min_len} characters via --password or DEV_SEED_PASSWORD."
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
        # Seed rich idempotent Gate G fictional LMS + Assessments data for Institute A
        self._seed_gate_g_lms(
            inst=inst_a,
            b1=a_b1,
            owner=owner_a,
            owner_mem=owner_a_mem,
            teacher_user=teacher_a,
            teacher_mem=teacher_a_mem,
            s1_user=student_a1,
            s1_mem=s_a1_mem,
        )
        # Seed rich idempotent Gate H fictional LiveKit Interactive Classrooms data for Institute A
        self._seed_gate_h_live_classes(
            inst=inst_a,
            b1=a_b1,
            owner=owner_a,
            teacher_user=teacher_a,
            teacher_mem=teacher_a_mem,
            s1_user=student_a1,
            s1_mem=s_a1_mem,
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
                "Seeded synthetic Gate E + Gate F + Gate G + Gate H demo fixtures across Institute A & Institute B."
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

    def _seed_gate_g_lms(
        self,
        *,
        inst: Institute,
        b1: Branch,
        owner: User,
        owner_mem: InstituteMembership,
        teacher_user: User,
        teacher_mem: InstituteMembership,
        s1_user: User,
        s1_mem: InstituteMembership,
    ) -> None:
        from datetime import timedelta
        from decimal import Decimal

        from modules.academics.models import Batch, Course, Subject
        from modules.admissions.models import StudentProfile
        from modules.assessments.models import Exam, Question, QuestionBank, QuestionVersion
        from modules.assessments.services import (
            amend_published_result,
            autosave_attempt_answers,
            create_exam,
            create_question,
            create_question_bank,
            grade_descriptive_answer,
            grant_exam_accommodation,
            publish_exam,
            publish_exam_results,
            start_or_resume_exam_attempt,
            submit_exam_attempt,
        )
        from modules.assignments.models import Assignment
        from modules.assignments.services import (
            create_assignment,
            grade_submission,
            submit_student_assignment,
        )
        from modules.content.models import FileAsset, Resource
        from modules.content.services import (
            complete_upload_intent,
            create_dev_fixture_clean_file,
            create_resource,
            create_upload_intent,
        )

        owner_ctx = RequestContext(
            user=owner,
            request_id="seed-g-owner",
            institute=inst,
            membership=owner_mem,
            permissions=frozenset(
                {
                    "lms.content.manage",
                    "lms.content.read",
                    "lms.file.approve_quarantine",
                    "assessments.manage",
                    "assessments.result.publish",
                    "assessments.result.read",
                    "academics.manage",
                    "reports.read",
                    "reports.export",
                }
            ),
            all_branches_access=True,
        )
        teacher_ctx = RequestContext(
            user=teacher_user,
            request_id="seed-g-teacher",
            institute=inst,
            membership=teacher_mem,
            permissions=frozenset(
                {
                    "lms.content.manage",
                    "lms.content.read",
                    "assessments.manage",
                    "assessments.result.read",
                }
            ),
            all_branches_access=False,
            allowed_branch_ids=frozenset({b1.id}),
        )
        student_ctx = RequestContext(
            user=s1_user,
            request_id="seed-g-student",
            institute=inst,
            membership=s1_mem,
            permissions=frozenset(
                {"lms.content.read", "assessments.attempt.take", "assessments.result.read"}
            ),
            all_branches_access=False,
            allowed_branch_ids=frozenset({b1.id}),
        )

        with rls_tenant_context(inst.id):
            phy = Subject.objects.get(institute=inst, code="PHY")
            jee = Course.objects.get(institute=inst, code="JEE26")
            batch1 = Batch.objects.get(institute=inst, code="JEE-N-MORN")
            sp1 = StudentProfile.objects.get(institute=inst, membership=s1_mem)
            has_resource = Resource.objects.filter(
                institute=inst, title="Rotational Dynamics — Revision Notes (PDF)"
            ).exists()

        # 1. Clean Dev-Fixture Learning Resource + Pending Quarantine Upload Example
        if not has_resource:
            sample_pdf = _build_valid_physics_notes_pdf()
            if getattr(settings, "DJANGO_ENV", "") in {"development", "test"}:
                clean_file = create_dev_fixture_clean_file(
                    ctx=teacher_ctx,
                    filename="Rotational_Dynamics_Notes.pdf",
                    content_type="application/pdf",
                    raw_bytes=sample_pdf,
                )
            else:
                # Production/staging pilot: use the real S3 + ClamAV scanning pipeline
                c_intent, c_token = create_upload_intent(
                    ctx=teacher_ctx,
                    filename="Rotational_Dynamics_Notes.pdf",
                    content_type="application/pdf",
                    size_bytes=len(sample_pdf),
                    purpose=FileAsset.Purpose.RESOURCE,
                )
                clean_file = complete_upload_intent(
                    ctx=teacher_ctx,
                    intent_id=c_intent.id,
                    upload_token=c_token,
                    raw_bytes=sample_pdf,
                )
            create_resource(
                ctx=teacher_ctx,
                branch_id=b1.id,
                subject_id=phy.id,
                course_id=jee.id,
                title="Rotational Dynamics — Revision Notes (PDF)",
                description="Comprehensive formula sheet and solved examples for JEE Morning Alpha.",
                chapter="Chapter 7: Rotational Motion",
                resource_type=Resource.ResourceType.NOTE,
                file_asset_id=clean_file.id,
                audiences=[{"scope_type": "BATCH", "batch_id": batch1.id}],
                allow_offline_download=True,
                publish_now=True,
            )

            # Second upload intentionally remains QUARANTINED to demonstrate fail-closed security!
            q_intent, q_token = create_upload_intent(
                ctx=teacher_ctx,
                filename="Electromagnetism_Draft_Upload.pdf",
                content_type="application/pdf",
                size_bytes=len(sample_pdf),
                purpose=FileAsset.Purpose.RESOURCE,
            )
            complete_upload_intent(
                ctx=teacher_ctx,
                intent_id=q_intent.id,
                upload_token=q_token,
                raw_bytes=sample_pdf,
            )

        # 2. Homework Assignments (one graded + one open for live submission)
        with rls_tenant_context(inst.id):
            has_hw1 = Assignment.objects.filter(
                institute=inst, title="HW-01: Rotational Inertia Problem Set"
            ).exists()
        if not has_hw1:
            now = timezone.now()
            hw1 = create_assignment(
                ctx=teacher_ctx,
                batch_id=batch1.id,
                subject_id=phy.id,
                title="HW-01: Rotational Inertia Problem Set",
                description="Solve questions 1-10 from the parallel axis theorem worksheet.",
                chapter="Chapter 7: Rotational Motion",
                instructions="Show step-by-step derivations and SI units for every answer.",
                due_at=now + timedelta(days=3),
                max_marks=Decimal("20.00"),
                submission_format=Assignment.SubmissionFormat.BOTH,
                late_policy=Assignment.LatePolicy.ALLOW_FLAGGED,
                allow_resubmission=True,
                publish_now=True,
            )
            sub1, _ = submit_student_assignment(
                ctx=student_ctx,
                assignment_id=hw1.id,
                idempotency_key="seed-hw1-aarav-v1",
                answer_text=(
                    "1. Using parallel axis theorem I = I_cm + Md^2, for a solid disc about a tangent "
                    "in its plane I = 5/4 MR^2. All ten problems completed and verified."
                ),
            )
            grade_submission(
                ctx=teacher_ctx,
                submission_id=sub1.id,
                marks_obtained=Decimal("18.50"),
                student_feedback="Clear derivations and accurate SI units. Minor rounding slip in Q8.",
                private_grader_notes="Internal faculty note: monitor Q8 calculus shortcut in class.",
                publish_feedback=True,
            )

            create_assignment(
                ctx=teacher_ctx,
                batch_id=batch1.id,
                subject_id=phy.id,
                title="HW-02: Angular Momentum Conservation",
                description="Submit derivations for two-body rotational collision scenarios.",
                chapter="Chapter 7: Rotational Motion",
                instructions="Explain external torque conditions clearly.",
                due_at=now + timedelta(days=5),
                max_marks=Decimal("15.00"),
                submission_format=Assignment.SubmissionFormat.BOTH,
                late_policy=Assignment.LatePolicy.ALLOW_FLAGGED,
                allow_resubmission=True,
                publish_now=True,
            )

        # 3. Question Bank & Two Examinations (one PUBLISHED RESULT w/ Revision + one LIVE OPEN)
        with rls_tenant_context(inst.id):
            bank = QuestionBank.objects.filter(
                institute=inst, name="Physics — Mechanics & Rotational Dynamics"
            ).first()
        now = timezone.now()
        if bank is None:
            bank = create_question_bank(
                ctx=teacher_ctx,
                subject_id=phy.id,
                course_id=jee.id,
                name="Physics — Mechanics & Rotational Dynamics",
                description="Curated JEE Main & Advanced chapter assessment bank.",
            )
            _, qv1 = create_question(
                ctx=teacher_ctx,
                bank_id=bank.id,
                question_type=Question.QuestionType.SINGLE_CHOICE,
                prompt_text=(
                    "What is the moment of inertia of a uniform solid sphere "
                    "of mass M and radius R about its diameter?"
                ),
                options=[
                    {"id": "opt-a", "text": "(2/5) M R^2"},
                    {"id": "opt-b", "text": "(2/3) M R^2"},
                    {"id": "opt-c", "text": "(1/2) M R^2"},
                    {"id": "opt-d", "text": "M R^2"},
                ],
                correct_answer={"correct_option_ids": ["opt-a"]},
                chapter="Rotational Motion",
                explanation="Standard integration over spherical shells gives I = (2/5)MR^2.",
                default_marks=Decimal("4.00"),
                negative_marks=Decimal("1.00"),
            )
            _, qv2 = create_question(
                ctx=teacher_ctx,
                bank_id=bank.id,
                question_type=Question.QuestionType.MULTI_SELECT,
                prompt_text="Which quantities are conserved for an isolated rigid body with zero net external torque?",
                options=[
                    {"id": "ms-1", "text": "Total angular momentum"},
                    {"id": "ms-2", "text": "Linear momentum (with zero net external force)"},
                    {"id": "ms-3", "text": "Angular acceleration is non-zero"},
                ],
                correct_answer={"correct_option_ids": ["ms-1", "ms-2"]},
                multi_select_rule=QuestionVersion.MultiSelectRule.PARTIAL_PROPORTIONAL,
                chapter="Rotational Motion",
                explanation="Zero net external torque conserves angular momentum.",
                default_marks=Decimal("4.00"),
            )
            _, qv3 = create_question(
                ctx=teacher_ctx,
                bank_id=bank.id,
                question_type=Question.QuestionType.TRUE_FALSE,
                prompt_text="Torque is the rotational analogue of linear force.",
                options=[{"id": "tf-t", "text": "True"}, {"id": "tf-f", "text": "False"}],
                correct_answer={"correct_option_ids": ["tf-t"]},
                chapter="Rotational Motion",
                default_marks=Decimal("2.00"),
            )
            _, qv4 = create_question(
                ctx=teacher_ctx,
                bank_id=bank.id,
                question_type=Question.QuestionType.NUMERIC,
                prompt_text="Calculate torque (in N·m) when a 5 N force acts perpendicularly at 2.5 m from the pivot.",
                options=[],
                correct_answer={"numeric_value": "12.5"},
                numeric_tolerance=Decimal("0.0500"),
                chapter="Rotational Motion",
                default_marks=Decimal("4.00"),
            )
            _, qv5 = create_question(
                ctx=teacher_ctx,
                bank_id=bank.id,
                question_type=Question.QuestionType.LONG_DESCRIPTIVE,
                prompt_text="State and prove the Parallel Axis Theorem for a planar lamina.",
                options=[],
                correct_answer={"reference_answer": "I = I_cm + Md^2 via coordinate shift from center of mass."},
                grading_rubric="2 marks for statement, 4 marks for integral proof and cross-term vanishing.",
                chapter="Rotational Motion",
                default_marks=Decimal("6.00"),
            )
        else:
            with rls_tenant_context(inst.id):
                qvs_by_type = {
                    qv.question.question_type: qv
                    for qv in QuestionVersion.objects.select_related("question").filter(
                        institute=inst, question__bank=bank, version_number=1
                    )
                }
                qv1 = qvs_by_type[Question.QuestionType.SINGLE_CHOICE]
                qv2 = qvs_by_type[Question.QuestionType.MULTI_SELECT]
                qv3 = qvs_by_type[Question.QuestionType.TRUE_FALSE]
                qv4 = qvs_by_type[Question.QuestionType.NUMERIC]
                qv5 = qvs_by_type[Question.QuestionType.LONG_DESCRIPTIVE]

        # Exam 1: Graded & Published Result (with 1 audited amendment)
        with rls_tenant_context(inst.id):
            exam1 = Exam.objects.filter(
                institute=inst, title="Physics Unit Test 1 — Kinematics & Dynamics"
            ).first()
        if exam1 is None:
            exam1 = create_exam(
                ctx=teacher_ctx,
                branch_id=b1.id,
                course_id=jee.id,
                subject_id=phy.id,
                title="Physics Unit Test 1 — Kinematics & Dynamics",
                exam_type=Exam.ExamType.UNIT_TEST,
                instructions="Conventional timed test. Server clock is authoritative.",
                opens_at=now - timedelta(hours=2),
                closes_at=now + timedelta(hours=2),
                duration_minutes=30,
                passing_marks=Decimal("7.00"),
                batch_ids=[batch1.id],
                items=[
                    {"question_version_id": qv1.id, "display_order": 1, "marks": Decimal("4.00")},
                    {"question_version_id": qv3.id, "display_order": 2, "marks": Decimal("2.00")},
                    {"question_version_id": qv4.id, "display_order": 3, "marks": Decimal("4.00")},
                    {"question_version_id": qv5.id, "display_order": 4, "marks": Decimal("6.00")},
                ],
                shuffle_questions=False,
                shuffle_options=False,
                release_answer_key_after_publish=True,
            )
            _, ver1 = publish_exam(ctx=teacher_ctx, exam_id=exam1.id)
        else:
            with rls_tenant_context(inst.id):
                ver1_opt = exam1.versions.order_by("-version_number").first()
                assert ver1_opt is not None
                ver1 = ver1_opt

        with rls_tenant_context(inst.id):
            has_ex1_att = exam1.attempts.exists()
        if not has_ex1_att:
            att1 = start_or_resume_exam_attempt(ctx=student_ctx, exam_id=exam1.id)
            with rls_tenant_context(inst.id):
                vitems1 = list(ver1.items.select_related("question_version__question").order_by("display_order"))
            autosave_attempt_answers(
                ctx=student_ctx,
                attempt_id=att1.id,
                expected_attempt_version=att1.attempt_version,
                client_op_id="seed-att1-save",
                answers=[
                    {"version_item_id": vitems1[0].id, "selected_option_ids": ["opt-a"], "client_seq": 1},
                    {"version_item_id": vitems1[1].id, "selected_option_ids": ["tf-t"], "client_seq": 2},
                    {"version_item_id": vitems1[2].id, "numeric_answer_text": "12.50", "client_seq": 3},
                    {
                        "version_item_id": vitems1[3].id,
                        "descriptive_answer_text": (
                            "By shifting origin to COM, integral of 2*d*x dm = 0 leaving I = I_cm + Md^2."
                        ),
                        "client_seq": 4,
                    },
                ],
            )
            submit_exam_attempt(ctx=student_ctx, attempt_id=att1.id, idempotency_key="seed-att1-submit")
            with rls_tenant_context(inst.id):
                desc_ans = att1.answers.get(version_item=vitems1[3])
            grade_descriptive_answer(
                ctx=teacher_ctx,
                attempt_answer_id=desc_ans.id,
                marks_awarded=Decimal("5.00"),
                feedback="Strong proof; clearly explained why the cross-term vanishes.",
                private_examiner_notes="Internal examiner check: full conceptual grasp.",
            )
            publish_exam_results(ctx=owner_ctx, exam_id=exam1.id, notes="Initial Unit Test 1 publication")
            with rls_tenant_context(inst.id):
                res1 = exam1.results.get(student_profile=sp1)
            amend_published_result(
                ctx=owner_ctx,
                result_id=res1.id,
                revised_marks=Decimal("15.50"),
                reason="Re-evaluation granted +0.50 step mark on Parallel Axis diagram.",
                approved_feedback="Strong proof and clear diagram (+0.50 awarded on re-evaluation).",
            )

        # Exam 2: OPEN live examination ready for browser student to take & Teacher to grade!
        with rls_tenant_context(inst.id):
            has_ex2 = Exam.objects.filter(
                institute=inst, title="Physics Chapter Test — Rotational Dynamics"
            ).exists()
        if not has_ex2:
            exam2 = create_exam(
                ctx=teacher_ctx,
                branch_id=b1.id,
                course_id=jee.id,
                subject_id=phy.id,
                title="Physics Chapter Test — Rotational Dynamics",
                exam_type=Exam.ExamType.CHAPTER_TEST,
                instructions=(
                    "Answer all 4 questions within 30 minutes. Answers autosave automatically. "
                    "No invasive camera/microphone proctoring is active."
                ),
                opens_at=now - timedelta(hours=1),
                closes_at=now + timedelta(days=7),
                duration_minutes=30,
                passing_marks=Decimal("8.00"),
                max_attempts=2,
                batch_ids=[batch1.id],
                items=[
                    {"question_version_id": qv1.id, "display_order": 1, "marks": Decimal("4.00")},
                    {"question_version_id": qv2.id, "display_order": 2, "marks": Decimal("4.00")},
                    {"question_version_id": qv4.id, "display_order": 3, "marks": Decimal("4.00")},
                    {"question_version_id": qv5.id, "display_order": 4, "marks": Decimal("6.00")},
                ],
                negative_marking_enabled=True,
                release_answer_key_after_publish=False,
            )
            publish_exam(ctx=teacher_ctx, exam_id=exam2.id)
            grant_exam_accommodation(
                ctx=teacher_ctx,
                exam_id=exam2.id,
                student_profile_id=sp1.id,
                extra_minutes=10,
                reason="Approved reading-time accessibility accommodation.",
            )

    def _seed_gate_h_live_classes(
        self,
        *,
        inst: Institute,
        b1: Branch,
        owner: User,
        teacher_user: User,
        teacher_mem: InstituteMembership,
        s1_user: User,
        s1_mem: InstituteMembership,
    ) -> None:
        from datetime import timedelta

        from modules.academics.models import Batch, ClassSession, Subject, TimetableSlot
        from modules.live_classes.livekit_adapter import build_opaque_participant_identity
        from modules.live_classes.models import LiveParticipantSession, LiveRoom
        from modules.live_classes.services import (
            issue_live_join_token,
            post_chat_message,
            record_participant_presence,
            schedule_live_room,
            start_live_room,
        )

        teacher_ctx = RequestContext(
            user=teacher_user,
            request_id="seed-h-teacher",
            institute=inst,
            membership=teacher_mem,
            permissions=frozenset(
                {"live.session.host", "academics.read", "attendance.manage"}
            ),
            all_branches_access=False,
            allowed_branch_ids=frozenset({b1.id}),
        )

        now = timezone.now()
        with rls_tenant_context(inst.id):
            phy = Subject.objects.get(institute=inst, code="PHY")
            batch1 = Batch.objects.get(institute=inst, code="JEE-N-MORN")
            has_live_room = LiveRoom.objects.filter(
                institute=inst, title="Physics Live Doubt & Rotational Dynamics"
            ).exists()

        # 1. Active ONLINE Live Classroom (LIVE right now for teacher/student demos & E2E)
        if not has_live_room:
            with rls_tenant_context(inst.id):
                online_sess = ClassSession.objects.create(
                    institute=inst,
                    branch=b1,
                    batch=batch1,
                    subject=phy,
                    teacher_membership=teacher_mem,
                    teaching_mode=TimetableSlot.TeachingMode.ONLINE,
                    scheduled_start_at=now - timedelta(minutes=15),
                    scheduled_end_at=now + timedelta(minutes=75),
                    status=ClassSession.Status.SCHEDULED,
                    topic="Physics Live Doubt & Rotational Dynamics",
                    created_by=owner,
                )
            room1 = schedule_live_room(
                ctx=teacher_ctx,
                class_session_id=online_sess.id,
                title="Physics Live Doubt & Rotational Dynamics",
                chat_enabled=True,
                student_mic_allowed=False,
                student_camera_allowed=False,
                min_attendance_duration_pct=60,
            )
            if getattr(settings, "LIVEKIT_ENABLED", False):
                start_live_room(ctx=teacher_ctx, room_id=room1.id)
                issue_live_join_token(ctx=teacher_ctx, room_id=room1.id, client_platform="web")
                record_participant_presence(ctx=teacher_ctx, room_id=room1.id, event_type="JOINED")
                post_chat_message(
                    ctx=teacher_ctx,
                    room_id=room1.id,
                    body=(
                        "Welcome to Rotational Dynamics Live Doubt Session. "
                        "Raise your hand or post questions in chat."
                    ),
                )

        # 2. Completed HYBRID Live Classroom with realistic multi-interval reconnect telemetry for reconciliation
        with rls_tenant_context(inst.id):
            has_ended_room = LiveRoom.objects.filter(
                institute=inst, title="Physics Hybrid Problem Workshop — Completed"
            ).exists()
        if not has_ended_room:
            past_start = now - timedelta(hours=3)
            past_end = past_start + timedelta(minutes=60)
            with rls_tenant_context(inst.id):
                hybrid_sess = ClassSession.objects.create(
                    institute=inst,
                    branch=b1,
                    batch=batch1,
                    subject=phy,
                    teacher_membership=teacher_mem,
                    teaching_mode=TimetableSlot.TeachingMode.HYBRID,
                    scheduled_start_at=past_start,
                    scheduled_end_at=past_end,
                    actual_start_at=past_start,
                    actual_end_at=past_end,
                    status=ClassSession.Status.COMPLETED,
                    topic="Physics Hybrid Problem Workshop — Completed",
                    created_by=owner,
                )
            room2 = schedule_live_room(
                ctx=teacher_ctx,
                class_session_id=hybrid_sess.id,
                title="Physics Hybrid Problem Workshop — Completed",
                min_attendance_duration_pct=60,
            )
            with rls_tenant_context(inst.id):
                room2.status = LiveRoom.Status.ENDED
                room2.started_at = past_start
                room2.ended_at = past_end
                room2.started_by = teacher_user
                room2.ended_by = teacher_user
                room2.save(
                    update_fields=[
                        "status",
                        "started_at",
                        "ended_at",
                        "started_by",
                        "ended_by",
                        "updated_at",
                    ]
                )
                # Student A1 joined for two non-overlapping intervals (25m + 22m = 47m / 60m = 78.33%)
                LiveParticipantSession.objects.create(
                    institute=inst,
                    room=room2,
                    membership=s1_mem,
                    user=s1_user,
                    participant_identity=build_opaque_participant_identity(s1_mem.id),
                    display_name=s1_user.full_name,
                    participant_role="STUDENT",
                    first_joined_at=past_start + timedelta(minutes=2),
                    last_joined_at=past_start + timedelta(minutes=34),
                    last_left_at=past_start + timedelta(minutes=56),
                    is_connected=False,
                    join_count=2,
                    reconnect_count=1,
                    intervals_json=[
                        {
                            "joined_at": (past_start + timedelta(minutes=2)).isoformat(),
                            "left_at": (past_start + timedelta(minutes=27)).isoformat(),
                            "source": "webhook",
                        },
                        {
                            "joined_at": (past_start + timedelta(minutes=34)).isoformat(),
                            "left_at": (past_start + timedelta(minutes=56)).isoformat(),
                            "source": "webhook",
                        },
                    ],
                    total_duration_seconds=2820,
                )
