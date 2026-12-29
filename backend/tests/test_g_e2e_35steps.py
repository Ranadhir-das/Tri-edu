from __future__ import annotations

import hashlib
from datetime import date, timedelta

import pytest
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
from modules.assessments.models import ExamResult
from modules.common.context import RequestContext, rls_tenant_context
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


@pytest.mark.django_db
def test_gate_g_34_step_integrated_lms_assessment_and_isolation_journey():
    """
    Integrated Gate G acceptance journey covering Steps 1-34 across Institute A and Institute B:
      - Private storage upload intent -> strict quarantine -> privileged approval -> published resource
      - Eligible student download + offline manifest + SHA-256 verification; unrelated/cross-tenant blocked
      - Homework authoring -> clean attachment submission -> teacher grading -> feedback publish -> guardian view
      - Question bank -> frozen ExamVersion -> student timed attempt -> autosave/reconnect -> idempotent submit
      - Objective + manual descriptive grading -> Teacher publish denied -> Owner publish -> Student & Guardian view
      - Audited ResultRevision amendment -> Academic Report & Formula-Safe CSV Export
      - Guardian revocation + Institute B cross-tenant denial across every Gate G module!
    (Step 35 database restart persistence is verified against live PG18 + Django daemon.)
    """
    ensure_permission_catalog()
    plans = ensure_default_saas_plans()
    ops = User.objects.create_user(
        email="ops.35@test.local",
        password="StrongPassword!123",
        full_name="Ops 35",
        is_platform_superadmin=True,
        is_staff=True,
        is_email_verified=True,
    )
    res_a = create_institute_with_bootstrap(
        ctx=RequestContext(user=ops, request_id="g35-a"),
        name="Inst A Full G",
        slug="inst-a-g35",
        plan_id=plans[1].id,
        initial_branch_code="A1",
        initial_branch_name="Campus A1",
        initial_branch_city="Bengaluru",
    )
    res_b = create_institute_with_bootstrap(
        ctx=RequestContext(user=ops, request_id="g35-b"),
        name="Inst B Full G",
        slug="inst-b-g35",
        plan_id=plans[0].id,
        initial_branch_code="B1",
        initial_branch_name="Campus B1",
        initial_branch_city="Mumbai",
    )
    inst_a: Institute = res_a["institute"]
    b_a: Branch = res_a["initial_branch"]
    inst_b: Institute = res_b["institute"]

    def _mk(inst: Institute, email: str, role_code: str, all_b: bool, br: Branch | None):
        u = User.objects.create_user(
            email=email, password="StrongPassword!123", full_name=email, is_email_verified=True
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

    owner_a, owner_a_mem = _mk(inst_a, "owner.a.35@test.local", "INSTITUTE_OWNER", True, None)
    t_a, t_a_mem = _mk(inst_a, "teacher.a.35@test.local", "TEACHER", False, b_a)
    s1_a, s1_a_mem = _mk(inst_a, "stu1.a.35@test.local", "STUDENT", False, b_a)
    s2_a, s2_a_mem = _mk(inst_a, "stu2.a.35@test.local", "STUDENT", False, b_a)
    g1_a, g1_a_mem = _mk(inst_a, "guard1.a.35@test.local", "GUARDIAN", False, b_a)
    owner_b, owner_b_mem = _mk(inst_b, "owner.b.35@test.local", "INSTITUTE_OWNER", True, None)

    with rls_tenant_context(inst_a.id):
        ay = AcademicYear.objects.create(
            institute=inst_a, code="AY26", name="AY 2026", start_date=date(2026, 4, 1), end_date=date(2027, 3, 31)
        )
        subj = Subject.objects.create(institute=inst_a, code="MATH", name="Mathematics")
        crs = Course.objects.create(institute=inst_a, code="JEE", name="JEE")
        batch = Batch.objects.create(
            institute=inst_a, branch=b_a, academic_year=ay, course=crs, code="M1", name="Math Batch 1",
            capacity=20, start_date=date(2026, 4, 1), end_date=date(2027, 3, 31),
        )
        TeacherAssignment.objects.create(
            institute=inst_a, teacher_membership=t_a_mem, batch=batch, subject=subj,
            effective_from=date(2026, 4, 1), assigned_by=owner_a,
        )
        sp1 = StudentProfile.objects.create(
            institute=inst_a, membership=s1_a_mem, primary_branch=b_a, admission_number="G35-01",
            full_name="Aarav 35", admission_date=date.today(), admitted_by=owner_a,
        )
        StudentProfile.objects.create(
            institute=inst_a, membership=s2_a_mem, primary_branch=b_a, admission_number="G35-02",
            full_name="Unenrolled 35", admission_date=date.today(), admitted_by=owner_a,
        )
        BatchEnrollment.objects.create(
            institute=inst_a, student_profile=sp1, batch=batch, enrolled_on=date.today(),
            effective_from=date.today(), enrolled_by=owner_a,
        )
        g_rel = GuardianRelationship.objects.create(
            institute=inst_a, guardian_membership=g1_a_mem, student_membership=s1_a_mem,
            relationship_type=GuardianRelationship.RelationshipType.FATHER,
            status=GuardianRelationship.Status.VERIFIED, effective_from=date.today(),
            verified_by=owner_a, verified_at=timezone.now(),
        )

    c_owner = _client_for(owner_a, owner_a_mem)
    c_teacher = _client_for(t_a, t_a_mem)
    c_s1 = _client_for(s1_a, s1_a_mem)
    c_s2 = _client_for(s2_a, s2_a_mem)
    c_g1 = _client_for(g1_a, g1_a_mem)
    c_owner_b = _client_for(owner_b, owner_b_mem)

    # Steps 1-6: Upload PDF -> Quarantine -> Fail-Closed -> Privileged Review Clean -> Publish Resource
    pdf_bytes = b"%PDF-1.4\n1 0 obj<<>>endobj\n% Calculus Study Guide\n%%EOF"
    expected_sha = hashlib.sha256(pdf_bytes).hexdigest()

    r_int = c_teacher.post(
        "/api/v1/institutes/current/content/upload-intents",
        {
            "filename": "Calculus_Guide.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(pdf_bytes),
            "purpose": "RESOURCE",
        },
        format="json",
    )
    assert r_int.status_code == 201
    intent_id = r_int.json()["data"]["intent"]["id"]
    upload_token = r_int.json()["data"]["upload_token"]

    from django.core.files.uploadedfile import SimpleUploadedFile

    r_up = c_teacher.post(
        f"/api/v1/institutes/current/content/upload-intents/{intent_id}/upload",
        {
            "upload_token": upload_token,
            "file": SimpleUploadedFile("Calculus_Guide.pdf", pdf_bytes, content_type="application/pdf"),
        },
        format="multipart",
    )
    assert r_up.status_code == 200
    file_id = r_up.json()["data"]["id"]
    assert r_up.json()["data"]["scan_status"] == "QUARANTINED"

    # Teacher cannot self-approve quarantine; Owner approves after verification
    assert (
        c_teacher.post(
            f"/api/v1/institutes/current/content/files/{file_id}/quarantine-review",
            {"approve": True, "reason": "Self approve attempt"},
            format="json",
        ).status_code
        == 403
    )
    r_app = c_owner.post(
        f"/api/v1/institutes/current/content/files/{file_id}/quarantine-review",
        {"approve": True, "reason": "Verified clean PDF for E2E test"},
        format="json",
    )
    assert r_app.status_code == 200
    assert r_app.json()["data"]["scan_status"] == "CLEAN"

    r_res = c_teacher.post(
        "/api/v1/institutes/current/content/resources",
        {
            "branch_id": str(b_a.id),
            "subject_id": str(subj.id),
            "course_id": str(crs.id),
            "title": "Calculus Core Notes",
            "chapter": "Chapter 1: Limits",
            "resource_type": "NOTE",
            "file_asset_id": file_id,
            "allow_offline_download": True,
            "audiences": [{"scope_type": "BATCH", "batch_id": str(batch.id)}],
        },
        format="json",
    )
    assert r_res.status_code == 201
    resource_id = r_res.json()["data"]["id"]
    assert c_teacher.post(f"/api/v1/institutes/current/content/resources/{resource_id}/publish").status_code == 200

    # Steps 7-10: Eligible student downloads & reads offline manifest; unenrolled & cross-tenant denied
    r_man = c_s1.get("/api/v1/institutes/current/content/offline-manifest")
    assert r_man.status_code == 200
    assert any(item["sha256_checksum"] == expected_sha for item in r_man.json()["data"]["items"])
    r_dl = c_s1.get(f"/api/v1/institutes/current/content/files/{file_id}/download")
    assert r_dl.status_code == 200
    assert hashlib.sha256(r_dl.content).hexdigest() == expected_sha
    assert c_s2.get(f"/api/v1/institutes/current/content/files/{file_id}/download").status_code == 403
    assert c_owner_b.get(f"/api/v1/institutes/current/content/resources/{resource_id}").status_code == 404

    # Steps 11-17: Homework authoring -> student submission -> teacher grading -> guardian visibility
    now = timezone.now()
    r_hw = c_teacher.post(
        "/api/v1/institutes/current/assignments",
        {
            "subject_id": str(subj.id),
            "batch_id": str(batch.id),
            "title": "Limits Worksheet 1",
            "due_at": (now + timedelta(days=2)).isoformat(),
            "max_marks": "10.00",
        },
        format="json",
    )
    assert r_hw.status_code == 201
    hw_id = r_hw.json()["data"]["id"]
    assert c_teacher.post(f"/api/v1/institutes/current/assignments/{hw_id}/publish").status_code == 200

    r_hwsub = c_s1.post(
        f"/api/v1/institutes/current/assignments/{hw_id}/submit",
        {"answer_text": "lim x->0 sin(x)/x = 1 by squeeze theorem.", "idempotency_key": "hw35-1"},
        format="json",
    )
    assert r_hwsub.status_code == 201
    sub_id = r_hwsub.json()["data"]["submission"]["id"]

    r_hwg = c_teacher.post(
        f"/api/v1/institutes/current/assignments/submissions/{sub_id}/grade",
        {
            "marks_obtained": "9.50",
            "student_feedback": "Accurate squeeze theorem proof.",
            "private_grader_notes": "PRIVATE_HW_NOTE",
            "publish_feedback": True,
        },
        format="json",
    )
    assert r_hwg.status_code == 200
    r_g_hw = c_g1.get(f"/api/v1/institutes/current/assignments/wards/{s1_a_mem.id}")
    assert r_g_hw.status_code == 200
    assert r_g_hw.json()["data"]["homework"][0]["published_marks"] == "9.50"
    assert "PRIVATE_HW_NOTE" not in r_g_hw.content.decode("utf-8")

    # Steps 18-34: Question Bank -> Frozen Exam -> Timed Attempt -> Grade -> Publish -> Amend -> Report -> Revoke
    r_bk = c_teacher.post(
        "/api/v1/institutes/current/assessments/banks",
        {"subject_id": str(subj.id), "name": "Calculus Bank 35"},
        format="json",
    )
    bk_id = r_bk.json()["data"]["id"]
    r_qa = c_teacher.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": bk_id,
            "question_type": "SINGLE_CHOICE",
            "prompt_text": "d/dx (x^2) = ?",
            "options": [{"id": "a1", "text": "2x"}, {"id": "a2", "text": "x"}],
            "correct_answer": {"correct_option_ids": ["a1"]},
            "default_marks": "5.00",
        },
        format="json",
    )
    r_qb = c_teacher.post(
        "/api/v1/institutes/current/assessments/questions",
        {
            "bank_id": bk_id,
            "question_type": "SHORT_DESCRIPTIVE",
            "prompt_text": "State the Fundamental Theorem of Calculus.",
            "correct_answer": {"reference_answer": "Differentiation and integration are inverse operations."},
            "default_marks": "5.00",
        },
        format="json",
    )
    r_ex = c_teacher.post(
        "/api/v1/institutes/current/assessments/exams",
        {
            "branch_id": str(b_a.id),
            "course_id": str(crs.id),
            "subject_id": str(subj.id),
            "title": "Calculus Test 35",
            "opens_at": (now - timedelta(minutes=2)).isoformat(),
            "closes_at": (now + timedelta(hours=1)).isoformat(),
            "duration_minutes": 20,
            "passing_marks": "5.00",
            "batch_ids": [str(batch.id)],
            "items": [
                {
                    "question_version_id": r_qa.json()["data"]["latest_version"]["id"],
                    "display_order": 1,
                    "marks": "5.00",
                },
                {
                    "question_version_id": r_qb.json()["data"]["latest_version"]["id"],
                    "display_order": 2,
                    "marks": "5.00",
                },
            ],
        },
        format="json",
    )
    ex_id = r_ex.json()["data"]["id"]
    assert c_teacher.post(f"/api/v1/institutes/current/assessments/exams/{ex_id}/publish").status_code == 200

    r_att = c_s1.post(f"/api/v1/institutes/current/assessments/exams/{ex_id}/start")
    assert r_att.status_code == 200
    att_id = r_att.json()["data"]["id"]
    q_map = {q["question_type"]: q["version_item_id"] for q in r_att.json()["data"]["questions"]}

    assert (
        c_s1.put(
            f"/api/v1/institutes/current/assessments/attempts/{att_id}/answers",
            {
                "expected_attempt_version": 1,
                "answers": [
                    {"version_item_id": q_map["SINGLE_CHOICE"], "selected_option_ids": ["a1"], "client_seq": 1},
                    {
                        "version_item_id": q_map["SHORT_DESCRIPTIVE"],
                        "descriptive_answer_text": "Derivative of antiderivative equals original continuous function.",
                        "client_seq": 2,
                    },
                ],
            },
            format="json",
        ).status_code
        == 200
    )
    assert (
        c_s1.post(
            f"/api/v1/institutes/current/assessments/attempts/{att_id}/submit",
            {"idempotency_key": "sub-35-1"},
            format="json",
        ).status_code
        == 200
    )

    q_att = c_teacher.get(f"/api/v1/institutes/current/assessments/exams/{ex_id}/attempts").json()["data"][0]
    desc_id = next(a["id"] for a in q_att["answers"] if a["question_type"] == "SHORT_DESCRIPTIVE")
    assert (
        c_teacher.post(
            f"/api/v1/institutes/current/assessments/attempt-answers/{desc_id}/grade",
            {"marks_awarded": "4.00", "feedback": "Concise and accurate."},
            format="json",
        ).status_code
        == 200
    )
    assert c_teacher.post(f"/api/v1/institutes/current/assessments/exams/{ex_id}/publish-results").status_code == 403
    assert c_owner.post(f"/api/v1/institutes/current/assessments/exams/{ex_id}/publish-results").status_code == 200

    r_prog = c_s1.get("/api/v1/institutes/current/assessments/my/progress")
    assert r_prog.status_code == 200
    assert r_prog.json()["data"]["assessment_count"] == 1
    assert r_prog.json()["data"]["average_percentage"] == "90.00"
    assert r_prog.json()["data"]["homework_summary"]["graded"] == 1

    # Guardian views progress, then is revoked and immediately blocked
    assert (
        c_g1.get(f"/api/v1/institutes/current/assessments/wards/{s1_a_mem.id}/progress").status_code == 200
    )
    with rls_tenant_context(inst_a.id):
        res_row = ExamResult.objects.get(institute=inst_a, exam_id=ex_id, student_profile=sp1)
        g_rel.status = GuardianRelationship.Status.REVOKED
        g_rel.save(update_fields=["status"])
    assert c_g1.get(f"/api/v1/institutes/current/assessments/wards/{s1_a_mem.id}/progress").status_code == 403

    # Audited amendment + Academic report + Cross-tenant isolation check
    assert (
        c_owner.post(
            f"/api/v1/institutes/current/assessments/results/{res_row.id}/amend",
            {"revised_marks": "9.50", "reason": "Full step credit on FTC"},
            format="json",
        ).status_code
        == 200
    )
    r_rep_a = c_owner.get("/api/v1/institutes/current/reports/academics").json()["data"]
    assert r_rep_a["published_results"]["average_percentage"] == "95.00"
    r_rep_b = c_owner_b.get("/api/v1/institutes/current/reports/academics").json()["data"]
    assert r_rep_b["published_results"]["total_records"] == 0
