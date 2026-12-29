from __future__ import annotations

import io
import zipfile
from datetime import date, timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.content.models import FileAsset, UploadIntent
from modules.content.scanner import (
    MalwareScannerAdapter,
    ScanVerdict,
    detect_and_validate_binary,
    override_scanner_for_tests,
)
from modules.content.storage import validate_storage_key
from modules.tenants.services import sync_all_institutes_permissions
from tests.conftest import mobile_client_for

VALID_PDF = b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"


class _StubCleanScanner(MalwareScannerAdapter):
    def scan(self, data: bytes, filename: str) -> ScanVerdict:
        return ScanVerdict("CLAMAV_TEST_STUB", "1.0", "CLEAN", "stream: OK")


class _StubInfectedScanner(MalwareScannerAdapter):
    def scan(self, data: bytes, filename: str) -> ScanVerdict:
        return ScanVerdict("CLAMAV_TEST_STUB", "1.0", "REJECTED", "stream: Eicar-Test-Signature FOUND")


def _setup_academic_batch(world, owner_client):
    ay_id = owner_client.post(
        "/api/v1/institutes/current/academics/academic-years",
        {"code": "AY-G1", "name": "2026-27", "start_date": "2026-04-01", "end_date": "2027-03-31"},
        format="json",
    ).data["data"]["id"]
    subj_id = owner_client.post(
        "/api/v1/institutes/current/academics/subjects",
        {"code": "PHY-G1", "name": "Physics"},
        format="json",
    ).data["data"]["id"]
    course_id = owner_client.post(
        "/api/v1/institutes/current/academics/courses",
        {"code": "JEE-G1", "name": "JEE 2026", "subject_ids": [subj_id]},
        format="json",
    ).data["data"]["id"]
    batch_id = owner_client.post(
        "/api/v1/institutes/current/academics/batches",
        {
            "branch_id": str(world["a_b1"].id),
            "academic_year_id": ay_id,
            "course_id": course_id,
            "code": "JEE-B1",
            "name": "JEE Morning",
            "capacity": 30,
            "start_date": "2026-04-01",
            "end_date": "2027-03-01",
        },
        format="json",
    ).data["data"]["id"]
    owner_client.post(
        "/api/v1/institutes/current/academics/teacher-assignments",
        {
            "teacher_membership_id": str(world["teacher_a_mem"].id),
            "batch_id": batch_id,
            "subject_id": subj_id,
        },
        format="json",
    )
    # Create Student A1 profile & enroll into batch1 (Student A2 stays unenrolled!)
    from modules.admissions.models import StudentProfile

    with rls_tenant_context(world["inst_a"].id):
        sp1 = StudentProfile.objects.create(
            institute=world["inst_a"],
            membership=world["student_a1_mem"],
            primary_branch=world["a_b1"],
            admission_number="ADM-G1-001",
            full_name="Student A1",
            contact_email=world["student_a1"].email,
            admission_date=date.today(),
            admitted_by=world["owner_a"],
        )
    owner_client.post(
        "/api/v1/institutes/current/academics/enrollments",
        {"student_profile_id": str(sp1.id), "batch_id": batch_id},
        format="json",
    )
    return subj_id, course_id, batch_id, sp1


@pytest.mark.django_db
def test_g01_binary_validation_zip_bomb_and_storage_key_isolation(synthetic_world):
    # 1. Executable magic bytes disguised as PDF rejected
    res_exe = detect_and_validate_binary(
        filename="notes.pdf", declared_content_type="application/pdf", data=b"MZ\x90\x00fake-pe"
    )
    assert not res_exe.valid
    assert "Executable" in res_exe.rejection_reason

    # 2. Extension mismatch rejected (PNG bytes with .pdf extension)
    res_mismatch = detect_and_validate_binary(
        filename="notes.pdf",
        declared_content_type="application/pdf",
        data=b"\x89PNG\r\n\x1a\n" + b"\x00" * 32,
    )
    assert not res_mismatch.valid

    # 3. Active HTML/script rejected
    res_html = detect_and_validate_binary(
        filename="notes.txt", declared_content_type="text/plain", data=b"<script>alert(1)</script>"
    )
    assert not res_html.valid

    # 4. Zip-bomb (high compression ratio) rejected
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", b"A" * (1024 * 1024))  # 1MB zeros -> >200x ratio
    res_bomb = detect_and_validate_binary(
        filename="bomb.docx",
        declared_content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        data=buf.getvalue(),
    )
    assert not res_bomb.valid
    assert "ratio" in res_bomb.rejection_reason.lower()

    # 5. Cross-tenant object key substitution raises 403
    inst_a_id = synthetic_world["inst_a"].id
    inst_b_id = synthetic_world["inst_b"].id
    with pytest.raises(DomainError) as exc_info:
        validate_storage_key(f"t/{inst_b_id}/2026/12/00000000-0000-0000-0000-000000000001.pdf", inst_a_id)
    assert exc_info.value.status_code == 403


@pytest.mark.django_db
def test_g01_quarantine_fail_closed_security_review_and_download_authz(synthetic_world):
    sync_all_institutes_permissions()
    pwd = synthetic_world["password"]
    owner_a, _ = mobile_client_for(synthetic_world["owner_a"].email, pwd, synthetic_world["owner_a_mem"].id)
    teacher_a, _ = mobile_client_for(synthetic_world["teacher_a"].email, pwd, synthetic_world["teacher_a_mem"].id)
    student_a1, _ = mobile_client_for(synthetic_world["student_a1"].email, pwd, synthetic_world["student_a1_mem"].id)
    student_a2, _ = mobile_client_for(synthetic_world["student_a2"].email, pwd, synthetic_world["student_a2_mem"].id)
    guardian_v, _ = mobile_client_for(
        synthetic_world["guardian_verified"].email, pwd, synthetic_world["guardian_v_mem"].id
    )
    owner_b, _ = mobile_client_for(synthetic_world["owner_b"].email, pwd, synthetic_world["owner_b_mem"].id)

    subj_id, _, batch_id, _ = _setup_academic_batch(synthetic_world, owner_a)

    # Path traversal filename blocked at intent creation
    bad_intent = teacher_a.post(
        "/api/v1/institutes/current/content/upload-intents",
        {"filename": "../../secret.pdf", "content_type": "application/pdf", "size_bytes": len(VALID_PDF)},
        format="json",
    )
    assert bad_intent.status_code == 400

    # Valid upload intent created by Teacher A
    intent_resp = teacher_a.post(
        "/api/v1/institutes/current/content/upload-intents",
        {"filename": "kinematics_ch1.pdf", "content_type": "application/pdf", "size_bytes": len(VALID_PDF)},
        format="json",
    )
    assert intent_resp.status_code == 201, intent_resp.data
    intent_id = intent_resp.data["data"]["intent"]["id"]
    upload_token = intent_resp.data["data"]["upload_token"]

    # Complete upload under default StrictQuarantineScanner -> MUST stay QUARANTINED (never auto-clean!)
    upload_resp = teacher_a.post(
        f"/api/v1/institutes/current/content/upload-intents/{intent_id}/upload",
        {"file": SimpleUploadedFile("kinematics_ch1.pdf", VALID_PDF, content_type="application/pdf")},
        format="multipart",
        HTTP_X_UPLOAD_TOKEN=upload_token,
    )
    assert upload_resp.status_code == 200, upload_resp.data
    file_id = upload_resp.data["data"]["id"]
    assert upload_resp.data["data"]["scan_status"] == "QUARANTINED"
    assert upload_resp.data["data"]["is_downloadable"] is False
    assert "storage_key" not in upload_resp.data["data"]

    # Quarantined file CANNOT be downloaded or published
    assert teacher_a.get(f"/api/v1/institutes/current/content/files/{file_id}/download").status_code == 403
    pub_blocked = teacher_a.post(
        "/api/v1/institutes/current/content/resources",
        {
            "title": "Kinematics Notes",
            "subject_id": subj_id,
            "resource_type": "PDF",
            "file_asset_id": file_id,
            "publish_now": True,
            "audiences": [{"scope_type": "BATCH", "batch_id": batch_id}],
        },
        format="json",
    )
    assert pub_blocked.status_code == 400

    # Create resource in DRAFT while file is quarantined
    draft_res = teacher_a.post(
        "/api/v1/institutes/current/content/resources",
        {
            "title": "Kinematics Notes",
            "subject_id": subj_id,
            "resource_type": "PDF",
            "file_asset_id": file_id,
            "publish_now": False,
            "audiences": [{"scope_type": "BATCH", "batch_id": batch_id}],
        },
        format="json",
    )
    assert draft_res.status_code == 201
    res_id = draft_res.data["data"]["id"]

    # Teacher CANNOT self-approve quarantine (403)
    assert (
        teacher_a.post(
            f"/api/v1/institutes/current/content/files/{file_id}/quarantine-review",
            {"approve": True, "reason": "Self approve attempt"},
            format="json",
        ).status_code
        == 403
    )

    # Owner A approves quarantine with audit reason -> CLEAN
    rev = owner_a.post(
        f"/api/v1/institutes/current/content/files/{file_id}/quarantine-review",
        {"approve": True, "reason": "Verified synthetic educational PDF during local review."},
        format="json",
    )
    assert rev.status_code == 200
    assert rev.data["data"]["scan_status"] == "CLEAN"

    # Now Teacher A publishes resource to assigned batch
    pub = teacher_a.post(f"/api/v1/institutes/current/content/resources/{res_id}/publish")
    assert pub.status_code == 200
    assert pub.data["data"]["status"] == "PUBLISHED"

    # Eligible enrolled Student A1 can download via authenticated stream & short-lived signed grant
    dl_stream = student_a1.get(f"/api/v1/institutes/current/content/files/{file_id}/download")
    assert dl_stream.status_code == 200
    assert dl_stream.content == VALID_PDF

    grant = student_a1.post(f"/api/v1/institutes/current/content/files/{file_id}/download-grant")
    assert grant.status_code == 200
    signed_path = grant.data["data"]["download_path"]
    dl_signed = student_a1.get(signed_path)
    assert dl_signed.status_code == 200
    assert dl_signed.content == VALID_PDF

    # Offline manifest returns item with SHA-256 & offline entitlement
    manifest = student_a1.get("/api/v1/institutes/current/content/offline-manifest")
    assert manifest.status_code == 200
    assert len(manifest.data["data"]["items"]) == 1
    assert manifest.data["data"]["items"][0]["offline_allowed"] is True

    # Unenrolled Student A2, Verified Guardian, and Cross-Tenant Owner B are ALL denied!
    assert student_a2.get(f"/api/v1/institutes/current/content/files/{file_id}/download").status_code == 403
    assert guardian_v.get(f"/api/v1/institutes/current/content/files/{file_id}/download").status_code == 403
    assert owner_b.get(f"/api/v1/institutes/current/content/files/{file_id}/download").status_code == 404

    # Cross-tenant file attachment to Institute B resource denied (403)
    subj_b = owner_b.post(
        "/api/v1/institutes/current/academics/subjects", {"code": "PHY-B", "name": "Physics"}, format="json"
    ).data["data"]["id"]
    x_att = owner_b.post(
        "/api/v1/institutes/current/content/resources",
        {
            "title": "Stolen PDF",
            "subject_id": subj_b,
            "resource_type": "PDF",
            "file_asset_id": file_id,
            "audiences": [{"scope_type": "BRANCH", "branch_id": str(synthetic_world["b_b1"].id)}],
        },
        format="json",
    )
    assert x_att.status_code == 403

    # Archiving resource revokes both signed grant and student download immediately!
    arch = teacher_a.post(f"/api/v1/institutes/current/content/resources/{res_id}/archive")
    assert arch.status_code == 200
    assert student_a1.get(f"/api/v1/institutes/current/content/files/{file_id}/download").status_code == 403
    assert student_a1.get(signed_path).status_code == 403


@pytest.mark.django_db
def test_g01_scanner_adapters_and_expired_upload_intent(synthetic_world):
    sync_all_institutes_permissions()
    pwd = synthetic_world["password"]
    teacher_a, _ = mobile_client_for(synthetic_world["teacher_a"].email, pwd, synthetic_world["teacher_a_mem"].id)

    # 1. Expired upload intent rejected with 410
    i1 = teacher_a.post(
        "/api/v1/institutes/current/content/upload-intents",
        {"filename": "late.pdf", "content_type": "application/pdf", "size_bytes": len(VALID_PDF)},
        format="json",
    ).data["data"]
    with rls_tenant_context(synthetic_world["inst_a"].id):
        UploadIntent.objects.filter(id=i1["intent"]["id"]).update(
            expires_at=timezone.now() - timedelta(minutes=5)
        )
    exp_resp = teacher_a.post(
        f"/api/v1/institutes/current/content/upload-intents/{i1['intent']['id']}/upload",
        {"file": SimpleUploadedFile("late.pdf", VALID_PDF, content_type="application/pdf")},
        format="multipart",
        HTTP_X_UPLOAD_TOKEN=i1["upload_token"],
    )
    assert exp_resp.status_code == 410

    # 2. Infected scanner verdict marks file REJECTED & deletes binary
    i2 = teacher_a.post(
        "/api/v1/institutes/current/content/upload-intents",
        {"filename": "infected.pdf", "content_type": "application/pdf", "size_bytes": len(VALID_PDF)},
        format="json",
    ).data["data"]
    with override_scanner_for_tests(_StubInfectedScanner()):
        inf_resp = teacher_a.post(
            f"/api/v1/institutes/current/content/upload-intents/{i2['intent']['id']}/upload",
            {"file": SimpleUploadedFile("infected.pdf", VALID_PDF, content_type="application/pdf")},
            format="multipart",
            HTTP_X_UPLOAD_TOKEN=i2["upload_token"],
        )
    assert inf_resp.status_code == 200
    assert inf_resp.data["data"]["scan_status"] == FileAsset.ScanStatus.REJECTED
    assert inf_resp.data["data"]["is_downloadable"] is False

    # 3. Clean scanner verdict allows immediate download authorization
    i3 = teacher_a.post(
        "/api/v1/institutes/current/content/upload-intents",
        {"filename": "clean.pdf", "content_type": "application/pdf", "size_bytes": len(VALID_PDF)},
        format="json",
    ).data["data"]
    with override_scanner_for_tests(_StubCleanScanner()):
        clean_resp = teacher_a.post(
            f"/api/v1/institutes/current/content/upload-intents/{i3['intent']['id']}/upload",
            {"file": SimpleUploadedFile("clean.pdf", VALID_PDF, content_type="application/pdf")},
            format="multipart",
            HTTP_X_UPLOAD_TOKEN=i3["upload_token"],
        )
    assert clean_resp.status_code == 200
    assert clean_resp.data["data"]["scan_status"] == FileAsset.ScanStatus.CLEAN
    assert clean_resp.data["data"]["is_downloadable"] is True
