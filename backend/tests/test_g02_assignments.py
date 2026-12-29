from __future__ import annotations

from datetime import timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from modules.content.models import FileAsset
from modules.content.scanner import MalwareScannerAdapter, ScanVerdict, override_scanner_for_tests
from modules.tenants.services import sync_all_institutes_permissions
from tests.conftest import mobile_client_for
from tests.test_g01_storage_and_resources import VALID_PDF, _setup_academic_batch


class _CleanScanner(MalwareScannerAdapter):
    def scan(self, data: bytes, filename: str) -> ScanVerdict:
        return ScanVerdict("CLAMAV_TEST", "1.0", "CLEAN", "stream: OK")


@pytest.mark.django_db
def test_g02_assignments_submissions_grading_resubmission_and_guardian_isolation(synthetic_world):
    sync_all_institutes_permissions()
    pwd = synthetic_world["password"]
    owner_a, _ = mobile_client_for(synthetic_world["owner_a"].email, pwd, synthetic_world["owner_a_mem"].id)
    teacher_a, _ = mobile_client_for(synthetic_world["teacher_a"].email, pwd, synthetic_world["teacher_a_mem"].id)
    student_a1, _ = mobile_client_for(synthetic_world["student_a1"].email, pwd, synthetic_world["student_a1_mem"].id)
    student_a2, _ = mobile_client_for(synthetic_world["student_a2"].email, pwd, synthetic_world["student_a2_mem"].id)
    guardian_v, _ = mobile_client_for(
        synthetic_world["guardian_verified"].email, pwd, synthetic_world["guardian_v_mem"].id
    )
    guardian_p, _ = mobile_client_for(
        synthetic_world["guardian_pending"].email, pwd, synthetic_world["guardian_p_mem"].id
    )
    owner_b, _ = mobile_client_for(synthetic_world["owner_b"].email, pwd, synthetic_world["owner_b_mem"].id)

    subj_id, course_id, batch_id, _ = _setup_academic_batch(synthetic_world, owner_a)

    # Create a second batch on South branch where Teacher A is NOT assigned
    ay_id = owner_a.get("/api/v1/institutes/current/academics/academic-years").data["data"][0]["id"]
    unassigned_batch = owner_a.post(
        "/api/v1/institutes/current/academics/batches",
        {
            "branch_id": str(synthetic_world["a_b2"].id),
            "academic_year_id": ay_id,
            "course_id": course_id,
            "code": "OTHER-B2",
            "name": "South Unassigned Batch",
            "capacity": 20,
            "start_date": "2026-04-01",
            "end_date": "2027-03-01",
        },
        format="json",
    ).data["data"]["id"]

    due_future = (timezone.now() + timedelta(days=3)).isoformat()

    # 1. Teacher CANNOT assign homework to unrelated batch (403)
    bad_assign = teacher_a.post(
        "/api/v1/institutes/current/assignments",
        {"batch_id": unassigned_batch, "subject_id": subj_id, "title": "Unauthorized HW", "due_at": due_future},
        format="json",
    )
    assert bad_assign.status_code == 403

    # 2. Teacher creates & publishes assignment to assigned batch
    a_resp = teacher_a.post(
        "/api/v1/institutes/current/assignments",
        {
            "batch_id": batch_id,
            "subject_id": subj_id,
            "title": "Laws of Motion Problem Set",
            "instructions": "Solve Q1 to Q5 with free-body diagrams.",
            "due_at": due_future,
            "max_marks": "20.00",
            "submission_format": "BOTH",
            "late_policy": "ALLOW_FLAGGED",
            "allow_resubmission": True,
            "feedback_visibility": "AFTER_PUBLISH",
            "publish_now": True,
        },
        format="json",
    )
    assert a_resp.status_code == 201, a_resp.data
    assign_id = a_resp.data["data"]["id"]

    # 3. Student A1 uploads a clean private attachment & submits with idempotency key
    intent = student_a1.post(
        "/api/v1/institutes/current/content/upload-intents",
        {
            "filename": "hw_sol.pdf",
            "content_type": "application/pdf",
            "size_bytes": len(VALID_PDF),
            "purpose": FileAsset.Purpose.ASSIGNMENT_SUBMISSION,
        },
        format="json",
    ).data["data"]
    with override_scanner_for_tests(_CleanScanner()):
        up = student_a1.post(
            f"/api/v1/institutes/current/content/upload-intents/{intent['intent']['id']}/upload",
            {"file": SimpleUploadedFile("hw_sol.pdf", VALID_PDF, content_type="application/pdf")},
            format="multipart",
            HTTP_X_UPLOAD_TOKEN=intent["upload_token"],
        )
    assert up.status_code == 200
    sub_file_id = up.data["data"]["id"]

    sub1 = student_a1.post(
        f"/api/v1/institutes/current/assignments/{assign_id}/submit",
        {
            "idempotency_key": "hw-sub-idem-001",
            "answer_text": "Attempt 1 derivation attached.",
            "attachment_file_ids": [sub_file_id],
        },
        format="json",
    )
    assert sub1.status_code == 201, sub1.data
    sub_id = sub1.data["data"]["submission"]["id"]
    assert sub1.data["data"]["receipt_version"]["version_number"] == 1

    # Duplicate network retry with same idempotency_key does NOT create v2
    sub1_dup = student_a1.post(
        f"/api/v1/institutes/current/assignments/{assign_id}/submit",
        {
            "idempotency_key": "hw-sub-idem-001",
            "answer_text": "Attempt 1 derivation attached.",
            "attachment_file_ids": [sub_file_id],
        },
        format="json",
    )
    assert sub1_dup.status_code == 201
    assert sub1_dup.data["data"]["receipt_version"]["version_number"] == 1

    # Unenrolled Student A2 & Guardian CANNOT submit homework (403)
    assert (
        student_a2.post(
            f"/api/v1/institutes/current/assignments/{assign_id}/submit",
            {"idempotency_key": "bad-stu", "answer_text": "Unauthorized"},
            format="json",
        ).status_code
        == 403
    )
    assert (
        guardian_v.post(
            f"/api/v1/institutes/current/assignments/{assign_id}/submit",
            {"idempotency_key": "bad-guard", "answer_text": "Parent proxy attempt"},
            format="json",
        ).status_code
        == 403
    )

    # 4. Teacher returns for correction -> Student resubmits v2 (v1 preserved!)
    ret = teacher_a.post(
        f"/api/v1/institutes/current/assignments/submissions/{sub_id}/return",
        {"student_feedback": "Please show friction diagram in Q3."},
        format="json",
    )
    assert ret.status_code == 200
    sub2 = student_a1.post(
        f"/api/v1/institutes/current/assignments/{assign_id}/submit",
        {"idempotency_key": "hw-sub-idem-002", "answer_text": "Added friction diagram for Q3."},
        format="json",
    )
    assert sub2.status_code == 201
    assert sub2.data["data"]["receipt_version"]["version_number"] == 2
    assert len(sub2.data["data"]["submission"]["versions"]) == 2

    # 5. Teacher cannot assign marks > max_marks (25 > 20 -> 400)
    assert (
        teacher_a.post(
            f"/api/v1/institutes/current/assignments/submissions/{sub_id}/grade",
            {"marks_obtained": "25.00", "student_feedback": "Too high"},
            format="json",
        ).status_code
        == 400
    )

    # 6. Teacher grades submission with private_grader_notes (unpublished first)
    gr = teacher_a.post(
        f"/api/v1/institutes/current/assignments/submissions/{sub_id}/grade",
        {
            "marks_obtained": "18.50",
            "student_feedback": "Clear diagrams and accurate calculations.",
            "private_grader_notes": "INTERNAL ONLY: Watch algebra pacing.",
            "publish_feedback": False,
        },
        format="json",
    )
    assert gr.status_code == 200
    assert gr.data["data"]["private_grader_notes"] == "INTERNAL ONLY: Watch algebra pacing."

    # Student sees NEITHER private_grader_notes NOR unpublished marks before publish
    my_sub = student_a1.get(f"/api/v1/institutes/current/assignments/{assign_id}/my-submission").data["data"][
        "submission"
    ]
    assert "private_grader_notes" not in my_sub
    assert my_sub["published_marks"] is None

    # 7. Teacher publishes feedback -> Student & Verified Guardian see published marks, ZERO private notes
    pub_fb = teacher_a.post(
        f"/api/v1/institutes/current/assignments/submissions/{sub_id}/publish-feedback"
    )
    assert pub_fb.status_code == 200

    my_sub2 = student_a1.get(f"/api/v1/institutes/current/assignments/{assign_id}/my-submission").data["data"][
        "submission"
    ]
    assert my_sub2["published_marks"] == "18.50"
    assert "private_grader_notes" not in my_sub2

    ward_hw = guardian_v.get(
        f"/api/v1/institutes/current/assignments/wards/{synthetic_world['student_a1_mem'].id}"
    )
    assert ward_hw.status_code == 200
    hw_item = ward_hw.data["data"]["homework"][0]
    assert hw_item["published_marks"] == "18.50"
    assert "private_grader_notes" not in hw_item

    # Guardian cannot view unrelated student; unverified guardian denied; Cross-tenant Owner B denied!
    assert (
        guardian_v.get(
            f"/api/v1/institutes/current/assignments/wards/{synthetic_world['student_a2_mem'].id}"
        ).status_code
        == 403
    )
    assert (
        guardian_p.get(
            f"/api/v1/institutes/current/assignments/wards/{synthetic_world['student_a2_mem'].id}"
        ).status_code
        == 403
    )
    assert owner_b.get(f"/api/v1/institutes/current/assignments/{assign_id}").status_code == 404
    assert owner_b.get(f"/api/v1/institutes/current/assignments/{assign_id}/submissions").status_code == 404
