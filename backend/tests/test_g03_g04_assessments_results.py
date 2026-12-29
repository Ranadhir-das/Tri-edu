from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, ProgrammingError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from modules.academics.models import (
    AcademicYear,
    Batch,
    BatchEnrollment,
    Course,
    Subject,
    TeacherAssignment,
)
from modules.admissions.models import StudentProfile
from modules.assessments.models import ExamAttempt, ExamResult, QuestionVersion
from modules.common.context import rls_tenant_context
from modules.identity.models import GuardianRelationship, User
from modules.tenants.models import Branch, BranchScope, Institute, InstituteMembership, Role
from modules.tenants.services import (
    create_institute_with_bootstrap,
    ensure_default_saas_plans,
    ensure_permission_catalog,
)
from tests.conftest import mobile_client_for


def _client_for(user: User, membership: InstituteMembership | None) -> APIClient:
    client, _ = mobile_client_for(
        user.email,
        "StrongPassword!123",
        membership_id=membership.id if membership else None,
    )
    return client


def _setup_two_institutes():
    ensure_permission_catalog()
    plans = ensure_default_saas_plans()
    ops = User.objects.create_user(
        email="ops.g03@test.local",
        password="StrongPassword!123",
        full_name="Ops G03",
        is_platform_superadmin=True,
        is_staff=True,
        is_email_verified=True,
    )
    from modules.common.context import RequestContext

    res_a = create_institute_with_bootstrap(
        ctx=RequestContext(user=ops, request_id="g03-a"),
        name="Inst A Assessments",
        slug="inst-a-g03",
        plan_id=plans[1].id,
        initial_branch_code="N1",
        initial_branch_name="North",
        initial_branch_city="Bengaluru",
    )
    res_b = create_institute_with_bootstrap(
        ctx=RequestContext(user=ops, request_id="g03-b"),
        name="Inst B Assessments",
        slug="inst-b-g03",
        plan_id=plans[0].id,
        initial_branch_code="E1",
        initial_branch_name="East",
        initial_branch_city="Pune",
    )
    inst_a: Institute = res_a["institute"]
    b_a: Branch = res_a["initial_branch"]
    inst_b: Institute = res_b["institute"]
    b_b: Branch = res_b["initial_branch"]

    def _mk(inst: Institute, email: str, role_code: str, all_b: bool, br: Branch | None):
        u = User.objects.create_user(
            email=email,
            password="StrongPassword!123",
            full_name=email.split("@")[0],
            is_email_verified=True,
        )
        with rls_tenant_context(inst.id):
            role = Role.objects.get(institute=inst, code=role_code)
            mem = InstituteMembership.objects.create(
                institute=inst,
                user=u,
                role=role,
                all_branches_access=all_b,
                status=InstituteMembership.Status.ACTIVE,
                joined_at=timezone.now(),
            )
            if not all_b and br:
                BranchScope.objects.create(institute=inst, membership=mem, branch=br)
        return u, mem

    owner_a, owner_a_mem = _mk(inst_a, "owner.a.g03@test.local", "INSTITUTE_OWNER", True, None)
    t_a, t_a_mem = _mk(inst_a, "teacher.a.g03@test.local", "TEACHER", False, b_a)
    s1_a, s1_a_mem = _mk(inst_a, "stu1.a.g03@test.local", "STUDENT", False, b_a)
    s2_a, s2_a_mem = _mk(inst_a, "stu2.a.g03@test.local", "STUDENT", False, b_a)
    g1_a, g1_a_mem = _mk(inst_a, "guard1.a.g03@test.local", "GUARDIAN", False, b_a)
    g_unver, g_unver_mem = _mk(inst_a, "guard.unver.g03@test.local", "GUARDIAN", False, b_a)
    owner_b, owner_b_mem = _mk(inst_b, "owner.b.g03@test.local", "INSTITUTE_OWNER", True, None)

    with rls_tenant_context(inst_a.id):
        ay = AcademicYear.objects.create(
            institute=inst_a,
            code="AY26",
            name="AY 2026",
            start_date=date(2026, 4, 1),
            end_date=date(2027, 3, 31),
        )
        subj = Subject.objects.create(institute=inst_a, code="PHY", name="Physics")
        crs = Course.objects.create(institute=inst_a, code="JEE", name="JEE")
        batch = Batch.objects.create(
            institute=inst_a,
            branch=b_a,
            academic_year=ay,
            course=crs,
            code="B1",
            name="Batch 1",
            capacity=30,
            start_date=date(2026, 4, 1),
            end_date=date(2027, 3, 31),
        )
        TeacherAssignment.objects.create(
            institute=inst_a,
            teacher_membership=t_a_mem,
            batch=batch,
            subject=subj,
            effective_from=date(2026, 4, 1),
            assigned_by=owner_a,
        )
        sp1 = StudentProfile.objects.create(
            institute=inst_a,
            membership=s1_a_mem,
            primary_branch=b_a,
            admission_number="G03-001",
            full_name="Student One",
            admission_date=date.today(),
            admitted_by=owner_a,
        )
        sp2 = StudentProfile.objects.create(
            institute=inst_a,
            membership=s2_a_mem,
            primary_branch=b_a,
            admission_number="G03-002",
            full_name="Student Two Unenrolled",
            admission_date=date.today(),
            admitted_by=owner_a,
        )
        BatchEnrollment.objects.create(
            institute=inst_a,
            student_profile=sp1,
            batch=batch,
            enrolled_on=date.today(),
            effective_from=date.today(),
            enrolled_by=owner_a,
        )
        g_rel = GuardianRelationship.objects.create(
            institute=inst_a,
            guardian_membership=g1_a_mem,
            student_membership=s1_a_mem,
            relationship_type=GuardianRelationship.RelationshipType.FATHER,
            status=GuardianRelationship.Status.VERIFIED,
            effective_from=date.today(),
            verified_by=owner_a,
            verified_at=timezone.now(),
        )
        GuardianRelationship.objects.create(
            institute=inst_a,
            guardian_membership=g_unver_mem,
            student_membership=s1_a_mem,
            relationship_type=GuardianRelationship.RelationshipType.MOTHER,
            status=GuardianRelationship.Status.PENDING_VERIFICATION,
            effective_from=date.today(),
        )

    return {
        "inst_a": inst_a,
        "b_a": b_a,
        "inst_b": inst_b,
        "b_b": b_b,
        "subj": subj,
        "crs": crs,
        "batch": batch,
        "sp1": sp1,
        "sp2": sp2,
        "g_rel": g_rel,
        "owner_a": (owner_a, owner_a_mem),
        "t_a": (t_a, t_a_mem),
        "s1_a": (s1_a, s1_a_mem),
        "s2_a": (s2_a, s2_a_mem),
        "g1_a": (g1_a, g1_a_mem),
        "g_unver": (g_unver, g_unver_mem),
        "owner_b": (owner_b, owner_b_mem),
    }


@pytest.mark.django_db
def test_g03_g04_exam_version_freeze_zero_answer_key_leak_grading_publish_amend_and_reports():
    env = _setup_two_institutes()
    c_owner = _client_for(*env["owner_a"])
    c_teacher = _client_for(*env["t_a"])
    c_s1 = _client_for(*env["s1_a"])
    c_s2 = _client_for(*env["s2_a"])
    c_g1 = _client_for(*env["g1_a"])
    c_gunver = _client_for(*env["g_unver"])
    c_owner_b = _client_for(*env["owner_b"])

    # 1. Create Question Bank & 4 question types (Single, Multi-select partial, Numeric tol, Descriptive)
    r_bank = c_teacher.post(
        "/api/v1/institutes/current/assessments/banks",
        {"subject_id": str(env["subj"].id), "course_id": str(env["crs"].id), "name": "Physics Core Bank"},
        format="json",
    )
    assert r_bank.status_code == 201
    bank_id = r_bank.json()["data"]["id"]

    # Student cannot read question bank (answer keys live there!)
    assert c_s1.get("/api/v1/institutes/current/assessments/questions").status_code == 403

    r_q1 = c_teacher.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": bank_id,
            "question_type": "SINGLE_CHOICE",
            "prompt_text": "SI unit of force?",
            "options": [
                {"id": "o-n", "text": "Newton"},
                {"id": "o-j", "text": "Joule"},
            ],
            "correct_answer": {"correct_option_ids": ["o-n"]},
            "explanation": "SECRET_EXPLANATION_FORCE",
            "default_marks": "4.00",
            "negative_marks": "1.00",
        },
        format="json",
    )
    assert r_q1.status_code == 201
    q1_id = r_q1.json()["data"]["id"]
    qv1_id = r_q1.json()["data"]["latest_version"]["id"]

    r_q2 = c_teacher.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": bank_id,
            "question_type": "MULTI_SELECT",
            "prompt_text": "Select vector quantities:",
            "options": [
                {"id": "v1", "text": "Velocity"},
                {"id": "v2", "text": "Force"},
                {"id": "v3", "text": "Mass"},
            ],
            "correct_answer": {"correct_option_ids": ["v1", "v2"]},
            "multi_select_rule": "PARTIAL_PROPORTIONAL",
            "default_marks": "4.00",
        },
        format="json",
    )
    assert r_q2.status_code == 201
    qv2_id = r_q2.json()["data"]["latest_version"]["id"]

    r_q3 = c_teacher.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": bank_id,
            "question_type": "NUMERIC",
            "prompt_text": "Acceleration due to gravity (m/s^2)?",
            "correct_answer": {"numeric_value": "9.81"},
            "numeric_tolerance": "0.0500",
            "default_marks": "4.00",
        },
        format="json",
    )
    assert r_q3.status_code == 201
    qv3_id = r_q3.json()["data"]["latest_version"]["id"]

    r_q4 = c_teacher.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": bank_id,
            "question_type": "LONG_DESCRIPTIVE",
            "prompt_text": "Explain Newton's Second Law.",
            "correct_answer": {"reference_answer": "SECRET_RUBRIC_F_EQ_MA"},
            "grading_rubric": "SECRET_GRADING_RUBRIC",
            "default_marks": "8.00",
        },
        format="json",
    )
    assert r_q4.status_code == 201
    qv4_id = r_q4.json()["data"]["latest_version"]["id"]

    # 2. Create & Publish Exam (freezes QuestionVersion v1 snapshot)
    now = timezone.now()
    r_exam = c_teacher.post(
        "/api/v1/institutes/current/assessments/exams",
        {
            "branch_id": str(env["b_a"].id),
            "course_id": str(env["crs"].id),
            "subject_id": str(env["subj"].id),
            "title": "Physics Mid-Term",
            "exam_type": "UNIT_TEST",
            "opens_at": (now - timedelta(minutes=5)).isoformat(),
            "closes_at": (now + timedelta(hours=2)).isoformat(),
            "duration_minutes": 30,
            "passing_marks": "10.00",
            "max_attempts": 1,
            "negative_marking_enabled": True,
            "release_answer_key_after_publish": False,
            "batch_ids": [str(env["batch"].id)],
            "items": [
                {"question_version_id": qv1_id, "display_order": 1, "marks": "4.00", "negative_marks": "1.00"},
                {"question_version_id": qv2_id, "display_order": 2, "marks": "4.00"},
                {"question_version_id": qv3_id, "display_order": 3, "marks": "4.00"},
                {"question_version_id": qv4_id, "display_order": 4, "marks": "8.00"},
            ],
        },
        format="json",
    )
    assert r_exam.status_code == 201
    exam_id = r_exam.json()["data"]["id"]

    r_pub = c_teacher.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/publish")
    assert r_pub.status_code == 200

    # Grant +15 min accommodation to Student 1
    r_acc = c_teacher.post(
        f"/api/v1/institutes/current/assessments/exams/{exam_id}/accommodations",
        {"student_profile_id": str(env["sp1"].id), "extra_minutes": 15, "reason": "Verified reading accommodation"},
        format="json",
    )
    assert r_acc.status_code == 201

    # Edit Q1 -> creates QuestionVersion v2 (MUST NOT mutate published ExamVersion!)
    r_qv2 = c_teacher.post(
        f"/api/v1/institutes/current/assessments/questions/{q1_id}/versions",
        {
            "prompt_text": "MODIFIED PROMPT V2 SHOULD NOT APPEAR IN FROZEN EXAM",
            "options": [{"id": "o-n", "text": "Newton"}, {"id": "o-j", "text": "Joule"}],
            "correct_answer": {"correct_option_ids": ["o-j"]},
        },
        format="json",
    )
    assert r_qv2.status_code == 201
    assert r_qv2.json()["data"]["version_number"] == 2

    # Unenrolled student & Guardian are denied starting exam
    assert c_s2.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/start").status_code == 403
    assert c_g1.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/start").status_code == 403

    # 3. Eligible Student 1 starts attempt -> verifies accommodation, frozen v1 prompt & ZERO answer-key leakage
    r_start = c_s1.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/start")
    assert r_start.status_code == 200
    att_data = r_start.json()["data"]
    attempt_id = att_data["id"]
    assert att_data["effective_duration_minutes"] == 45  # 30 + 15 accommodation
    assert att_data["accommodation_extra_minutes"] == 15

    raw_start_text = r_start.content.decode("utf-8")
    assert "correct_answer" not in raw_start_text
    assert "SECRET_EXPLANATION_FORCE" not in raw_start_text
    assert "SECRET_RUBRIC_F_EQ_MA" not in raw_start_text
    assert "SECRET_GRADING_RUBRIC" not in raw_start_text
    assert "MODIFIED PROMPT V2" not in raw_start_text

    # Reconnect resumes exact same attempt & stable frozen question order!
    r_resume = c_s1.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/start")
    assert r_resume.status_code == 200
    assert r_resume.json()["data"]["id"] == attempt_id
    assert [q["version_item_id"] for q in r_resume.json()["data"]["questions"]] == [
        q["version_item_id"] for q in att_data["questions"]
    ]

    # Map questions by type
    q_by_type = {q["question_type"]: q for q in att_data["questions"]}

    # 4. Incremental autosave: Q1 correct (4.00), Q2 1/2 partial credit (2.00), Q3 within tol 9.80 (4.00), Q4 desc
    r_save = c_s1.put(
        f"/api/v1/institutes/current/assessments/attempts/{attempt_id}/answers",
        {
            "expected_attempt_version": att_data["attempt_version"],
            "client_op_id": "op-save-1",
            "answers": [
                {
                    "version_item_id": q_by_type["SINGLE_CHOICE"]["version_item_id"],
                    "selected_option_ids": ["o-n"],
                    "client_seq": 5,
                },
                {
                    "version_item_id": q_by_type["MULTI_SELECT"]["version_item_id"],
                    "selected_option_ids": ["v1"],  # 1 of 2 -> 2.00 proportional partial credit!
                    "client_seq": 5,
                },
                {
                    "version_item_id": q_by_type["NUMERIC"]["version_item_id"],
                    "numeric_answer_text": "9.80",  # within 0.05 of 9.81 -> 4.00
                    "client_seq": 5,
                },
                {
                    "version_item_id": q_by_type["LONG_DESCRIPTIVE"]["version_item_id"],
                    "descriptive_answer_text": "Rate of change of momentum equals applied net force (F = ma).",
                    "marked_for_review": True,
                    "client_seq": 5,
                },
            ],
        },
        format="json",
    )
    assert r_save.status_code == 200
    v_after_save = r_save.json()["data"]["attempt_version"]
    assert v_after_save == 2

    # Stale attempt_version -> 409 Conflict!
    r_stale = c_s1.put(
        f"/api/v1/institutes/current/assessments/attempts/{attempt_id}/answers",
        {
            "expected_attempt_version": 1,
            "answers": [
                {
                    "version_item_id": q_by_type["SINGLE_CHOICE"]["version_item_id"],
                    "selected_option_ids": ["o-j"],
                    "client_seq": 1,
                }
            ],
        },
        format="json",
    )
    assert r_stale.status_code == 409

    # Out-of-order lower client_seq (seq=2 < seq=5) must NOT overwrite newer saved answer
    r_ooo = c_s1.put(
        f"/api/v1/institutes/current/assessments/attempts/{attempt_id}/answers",
        {
            "expected_attempt_version": v_after_save,
            "answers": [
                {
                    "version_item_id": q_by_type["SINGLE_CHOICE"]["version_item_id"],
                    "selected_option_ids": ["o-j"],
                    "client_seq": 2,
                }
            ],
        },
        format="json",
    )
    assert r_ooo.status_code == 200

    # Disclosed focus-loss event is logged purely as informational (no sanction!)
    r_ev = c_s1.post(
        f"/api/v1/institutes/current/assessments/attempts/{attempt_id}/events",
        {"event_type": "FOCUS_LOST_DISCLOSED", "metadata": {"duration_sec": 3}},
        format="json",
    )
    assert r_ev.status_code == 201

    # 5. Idempotent Final Submission (calling twice returns same receipt without duplicate results)
    r_sub1 = c_s1.post(
        f"/api/v1/institutes/current/assessments/attempts/{attempt_id}/submit",
        {"idempotency_key": "submit-g03-idem-1"},
        format="json",
    )
    assert r_sub1.status_code == 200
    assert r_sub1.json()["data"]["status"] == "PENDING_MANUAL_GRADING"
    r_sub2 = c_s1.post(
        f"/api/v1/institutes/current/assessments/attempts/{attempt_id}/submit",
        {"idempotency_key": "submit-g03-idem-1"},
        format="json",
    )
    assert r_sub2.status_code == 200
    assert r_sub2.json()["data"]["receipt_reference"] == r_sub1.json()["data"]["receipt_reference"]

    # Post-submission writes are locked (409) and second attempt blocked (max_attempts=1 -> 403)
    assert (
        c_s1.put(
            f"/api/v1/institutes/current/assessments/attempts/{attempt_id}/answers",
            {"answers": [{"version_item_id": q_by_type["SINGLE_CHOICE"]["version_item_id"]}]},
            format="json",
        ).status_code
        == 409
    )
    assert c_s1.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/start").status_code == 403

    # 6. Teacher views grading queue & grades descriptive answer (6.00 / 8.00) -> total = 4 + 2 + 4 + 6 = 16.00 / 20.00!
    r_queue = c_teacher.get(f"/api/v1/institutes/current/assessments/exams/{exam_id}/attempts")
    assert r_queue.status_code == 200
    q_att = r_queue.json()["data"][0]
    assert Decimal(q_att["objective_marks"]) == Decimal("10.00")
    desc_ans = next(a for a in q_att["answers"] if a["question_type"] == "LONG_DESCRIPTIVE")

    # Exceeding max marks (8.00) rejected
    assert (
        c_teacher.post(
            f"/api/v1/institutes/current/assessments/attempt-answers/{desc_ans['id']}/grade",
            {"marks_awarded": "9.00"},
            format="json",
        ).status_code
        == 400
    )

    r_grade = c_teacher.post(
        f"/api/v1/institutes/current/assessments/attempt-answers/{desc_ans['id']}/grade",
        {
            "marks_awarded": "6.00",
            "feedback": "Good explanation of momentum rate.",
            "private_examiner_notes": "PRIVATE_EXAMINER_ONLY_NOTE",
        },
        format="json",
    )
    assert r_grade.status_code == 200
    assert Decimal(r_grade.json()["data"]["total_marks_obtained"]) == Decimal("16.00")

    # 7. Before publication: Student & Guardian MUST NOT see draft result (empty list & 403 on direct ID!)
    with rls_tenant_context(env["inst_a"].id):
        draft_res = ExamResult.objects.get(institute=env["inst_a"], exam_id=exam_id, student_profile=env["sp1"])
    assert c_s1.get("/api/v1/institutes/current/assessments/my/results").json()["data"] == []
    assert c_s1.get(f"/api/v1/institutes/current/assessments/my/results/{draft_res.id}").status_code == 403
    assert (
        c_g1.get(
            f"/api/v1/institutes/current/assessments/wards/{env['s1_a'][1].id}/results/{draft_res.id}"
        ).status_code
        == 403
    )

    # Teacher CANNOT publish results (lacks assessments.result.publish -> 403!)
    assert (
        c_teacher.post(
            f"/api/v1/institutes/current/assessments/exams/{exam_id}/publish-results",
            {"notes": "Unauthorized teacher publish"},
            format="json",
        ).status_code
        == 403
    )

    # Institute Owner publishes results (200!)
    r_res_pub = c_owner.post(
        f"/api/v1/institutes/current/assessments/exams/{exam_id}/publish-results",
        {"notes": "Authorized Mid-Term publication"},
        format="json",
    )
    assert r_res_pub.status_code == 200
    assert r_res_pub.json()["data"]["published_count"] == 1

    # 8. After publication: Student & Verified Guardian see published result (no private notes/keys!)
    r_my = c_s1.get(f"/api/v1/institutes/current/assessments/my/results/{draft_res.id}")
    assert r_my.status_code == 200
    assert Decimal(r_my.json()["data"]["obtained_marks"]) == Decimal("16.00")
    assert Decimal(r_my.json()["data"]["percentage"]) == Decimal("80.00")
    assert r_my.json()["data"]["outcome"] == "PASSED"
    assert "PRIVATE_EXAMINER_ONLY_NOTE" not in r_my.content.decode("utf-8")
    assert "correct_answer" not in r_my.content.decode("utf-8")  # release_answer_key_after_publish=False

    r_ward = c_g1.get(f"/api/v1/institutes/current/assessments/wards/{env['s1_a'][1].id}/results")
    assert r_ward.status_code == 200
    assert len(r_ward.json()["data"]) == 1
    assert "PRIVATE_EXAMINER_ONLY_NOTE" not in r_ward.content.decode("utf-8")

    # Unverified guardian & cross-tenant owner denied!
    assert (
        c_gunver.get(f"/api/v1/institutes/current/assessments/wards/{env['s1_a'][1].id}/results").status_code
        == 403
    )
    assert c_owner_b.get(f"/api/v1/institutes/current/assessments/exams/{exam_id}").status_code == 404

    # 9. Audited Result Amendment preserves ResultRevision history!
    r_amend = c_owner.post(
        f"/api/v1/institutes/current/assessments/results/{draft_res.id}/amend",
        {"revised_marks": "17.50", "reason": "Re-checking awarded +1.50 on descriptive proof."},
        format="json",
    )
    assert r_amend.status_code == 200
    assert Decimal(r_amend.json()["data"]["result"]["obtained_marks"]) == Decimal("17.50")
    assert len(r_amend.json()["data"]["result"]["revisions"]) == 1
    assert r_amend.json()["data"]["revision"]["previous_marks"] == "16.00"

    # 10. Academic Report & Formula-Safe Audited CSV Export reflect real published marks!
    r_rep = c_owner.get("/api/v1/institutes/current/reports/academics")
    assert r_rep.status_code == 200
    rep_data = r_rep.json()["data"]
    assert rep_data["published_results"]["passed"] == 1
    assert rep_data["published_results"]["average_percentage"] == "87.50"

    r_csv = c_owner.get("/api/v1/institutes/current/reports/exports/academics")
    assert r_csv.status_code == 200
    csv_body = r_csv.content.decode("utf-8")
    assert "Physics Mid-Term" in csv_body
    assert "17.50" in csv_body

    # 11. Revoking Guardian immediately blocks ward results & progress access!
    with rls_tenant_context(env["inst_a"].id):
        env["g_rel"].status = GuardianRelationship.Status.REVOKED
        env["g_rel"].save(update_fields=["status"])
    assert c_g1.get(f"/api/v1/institutes/current/assessments/wards/{env['s1_a'][1].id}/results").status_code == 403
    assert c_g1.get(f"/api/v1/institutes/current/assessments/wards/{env['s1_a'][1].id}/progress").status_code == 403


@pytest.mark.django_db
def test_g03_expired_attempt_auto_finalizes_and_append_only_triggers_hold():
    env = _setup_two_institutes()
    c_teacher = _client_for(*env["t_a"])
    c_s1 = _client_for(*env["s1_a"])

    r_bank = c_teacher.post(
        "/api/v1/institutes/current/assessments/banks",
        {"subject_id": str(env["subj"].id), "name": "Expiry Bank"},
        format="json",
    )
    r_q = c_teacher.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": r_bank.json()["data"]["id"],
            "question_type": "TRUE_FALSE",
            "prompt_text": "Light travels faster than sound.",
            "options": [{"id": "t", "text": "True"}, {"id": "f", "text": "False"}],
            "correct_answer": {"correct_option_ids": ["t"]},
            "default_marks": "2.00",
        },
        format="json",
    )
    qv_id = r_q.json()["data"]["latest_version"]["id"]
    now = timezone.now()
    r_ex = c_teacher.post(
        "/api/v1/institutes/current/assessments/exams",
        {
            "branch_id": str(env["b_a"].id),
            "course_id": str(env["crs"].id),
            "subject_id": str(env["subj"].id),
            "title": "Quick Quiz",
            "opens_at": (now - timedelta(minutes=1)).isoformat(),
            "closes_at": (now + timedelta(hours=1)).isoformat(),
            "duration_minutes": 10,
            "passing_marks": "1.00",
            "batch_ids": [str(env["batch"].id)],
            "items": [{"question_version_id": qv_id, "display_order": 1, "marks": "2.00"}],
        },
        format="json",
    )
    exam_id = r_ex.json()["data"]["id"]
    assert c_teacher.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/publish").status_code == 200

    r_st = c_s1.post(f"/api/v1/institutes/current/assessments/exams/{exam_id}/start")
    att_id = r_st.json()["data"]["id"]
    vi_id = r_st.json()["data"]["questions"][0]["version_item_id"]

    # Save correct answer before expiry
    assert (
        c_s1.put(
            f"/api/v1/institutes/current/assessments/attempts/{att_id}/answers",
            {"answers": [{"version_item_id": vi_id, "selected_option_ids": ["t"], "client_seq": 1}]},
            format="json",
        ).status_code
        == 200
    )

    # Simulate server deadline expiry in DB and verify autosave/GET auto-finalizes with acknowledged answers preserved!
    with rls_tenant_context(env["inst_a"].id):
        ExamAttempt.objects.filter(id=att_id).update(server_deadline_at=now - timedelta(seconds=5))

    r_late_save = c_s1.put(
        f"/api/v1/institutes/current/assessments/attempts/{att_id}/answers",
        {"answers": [{"version_item_id": vi_id, "selected_option_ids": ["f"], "client_seq": 2}]},
        format="json",
    )
    assert r_late_save.status_code == 200
    assert r_late_save.json()["data"]["expired_finalized"] is True
    assert r_late_save.json()["data"]["status"] == "EXPIRED_FINALIZED"

    with rls_tenant_context(env["inst_a"].id):
        att = ExamAttempt.objects.get(id=att_id)
        assert att.total_marks_obtained == Decimal("2.00")  # Pre-expiry acknowledged answer scored, late edit rejected!

        # Verify PostgreSQL REVOKE UPDATE + append-only trigger blocks UPDATE on QuestionVersion
        with pytest.raises((IntegrityError, ProgrammingError)), transaction.atomic():
            QuestionVersion.objects.filter(id=qv_id).update(prompt_text="TAMPERED")
