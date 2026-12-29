from __future__ import annotations

from datetime import timedelta
from typing import Any
from urllib.parse import urlparse
from uuid import UUID

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.db.models import Q, QuerySet
from django.utils import timezone
from rest_framework import status

from modules.academics.models import Batch, BatchEnrollment, ClassSession, Course, Subject, TeacherAssignment
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.content.models import (
    FileAccessEvent,
    FileAsset,
    FileScanRecord,
    Resource,
    ResourceAudience,
    ResourceCategory,
    ResourceEntitlement,
    ResourceVersion,
    StorageUsage,
    UploadIntent,
)
from modules.content.scanner import (
    ALLOWED_FILE_TYPES,
    detect_and_validate_binary,
    get_malware_scanner,
)
from modules.content.storage import (
    generate_tenant_storage_key,
    get_private_storage,
    sanitize_display_filename,
    validate_storage_key,
)
from modules.identity.tokens import generate_opaque_token, hash_token
from modules.tenants.models import Branch, InstituteMembership, TenantSubscription
from modules.tenants.policies import (
    is_guardian_context,
    is_staff_context,
    is_student_context,
    is_teacher_context,
    require_branch_access,
    require_staff_permission,
)

SIGNED_GRANT_SALT = "edtech.content.signed_download_grant.v1"


def _get_storage_quota_bytes(institute_id: UUID) -> int:
    sub = (
        TenantSubscription.objects.filter(
            institute_id=institute_id,
            status__in=[
                TenantSubscription.Status.ACTIVE,
                TenantSubscription.Status.TRIAL,
                TenantSubscription.Status.GRACE,
            ],
        )
        .order_by("-created_at")
        .first()
    )
    gb = sub.max_storage_gb if sub else 10
    return int(gb) * 1024 * 1024 * 1024


def _validate_external_url(raw_url: str) -> str:
    cleaned = raw_url.strip()
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme != "https" or not parsed.netloc:
        raise DomainError(
            "External educational links must use valid https:// URLs.",
            code="validation_error",
        )
    return cleaned


def _get_teacher_assigned_batch_ids(ctx: RequestContext) -> set[UUID]:
    assert ctx.institute is not None and ctx.membership is not None
    return set(
        TeacherAssignment.objects.filter(
            institute=ctx.institute,
            teacher_membership=ctx.membership,
            status=TeacherAssignment.Status.ACTIVE,
        ).values_list("batch_id", flat=True)
    )


def _get_student_enrolled_batch_and_course_ids(ctx: RequestContext) -> tuple[set[UUID], set[UUID], set[UUID]]:
    assert ctx.institute is not None and ctx.membership is not None
    enrs = list(
        BatchEnrollment.objects.select_related("batch")
        .filter(
            institute=ctx.institute,
            student_profile__membership=ctx.membership,
            status__in=[BatchEnrollment.Status.ACTIVE, BatchEnrollment.Status.COMPLETED],
        )
    )
    batch_ids = {e.batch_id for e in enrs}
    course_ids = {e.batch.course_id for e in enrs}
    branch_ids = {e.batch.branch_id for e in enrs}
    return batch_ids, course_ids, branch_ids


@transaction.atomic
def create_upload_intent(
    *,
    ctx: RequestContext,
    filename: str,
    content_type: str,
    size_bytes: int,
    purpose: str,
) -> tuple[UploadIntent, str]:
    assert ctx.institute is not None
    if purpose == FileAsset.Purpose.ASSIGNMENT_SUBMISSION:
        if not is_student_context(ctx):
            raise DomainError(
                "Only students can create assignment submission upload intents.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
    else:
        require_staff_permission(ctx, "lms.content.manage")

    safe_name = sanitize_display_filename(filename)
    max_bytes = int(getattr(settings, "FILE_UPLOAD_MAX_BYTES", 25 * 1024 * 1024))
    if size_bytes <= 0 or size_bytes > max_bytes:
        raise DomainError(
            f"Declared file size must be between 1 and {max_bytes} bytes.",
            code="file_too_large",
        )

    ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else ""
    norm_ct = content_type.split(";")[0].strip().lower()
    if norm_ct not in ALLOWED_FILE_TYPES or ext not in ALLOWED_FILE_TYPES[norm_ct]:
        raise DomainError(
            f"File type '{norm_ct}' with extension '.{ext}' is not permitted.",
            code="invalid_file_type",
        )

    now = timezone.now()
    ttl = int(getattr(settings, "FILE_UPLOAD_INTENT_TTL_SECONDS", 900))
    storage_key = generate_tenant_storage_key(
        institute_id=ctx.institute.id, year=now.year, month=now.month, extension=ext
    )
    storage = get_private_storage()

    with rls_tenant_context(ctx.institute.id):
        usage, _ = StorageUsage.objects.select_for_update().get_or_create(institute=ctx.institute)
        quota_bytes = _get_storage_quota_bytes(ctx.institute.id)
        if usage.used_bytes + size_bytes > quota_bytes:
            raise DomainError(
                "Institute private storage quota exceeded.",
                code="quota_exceeded",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        asset = FileAsset.objects.create(
            institute=ctx.institute,
            uploaded_by=ctx.user,
            storage_backend=storage.backend_name,
            storage_key=storage_key,
            original_filename=safe_name,
            declared_content_type=norm_ct,
            file_extension=ext,
            file_size_bytes=0,
            purpose=purpose,
            upload_status=FileAsset.UploadStatus.UPLOAD_PENDING,
            scan_status=FileAsset.ScanStatus.PENDING,
        )
        raw_token = generate_opaque_token(32)
        intent = UploadIntent.objects.create(
            institute=ctx.institute,
            file_asset=asset,
            created_by=ctx.user,
            upload_token_hash=hash_token(raw_token),
            declared_filename=safe_name,
            declared_content_type=norm_ct,
            declared_size_bytes=size_bytes,
            purpose=purpose,
            status=UploadIntent.Status.OPEN,
            expires_at=now + timedelta(seconds=ttl),
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="content.upload_intent.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="FileAsset",
        target_id=asset.id,
        metadata={"purpose": purpose, "declared_content_type": norm_ct, "declared_size_bytes": size_bytes},
        ip_address=ctx.ip_address,
    )
    return intent, raw_token


@transaction.atomic
def complete_upload_intent(
    *,
    ctx: RequestContext,
    intent_id: UUID,
    upload_token: str,
    raw_bytes: bytes,
    override_filename: str | None = None,
) -> FileAsset:
    """Validate uploaded binary bytes (magic bytes, extension match, zip-bomb check, checksum),
    persist to private tenant-scoped storage, and execute malware scanning lifecycle."""
    assert ctx.institute is not None
    now = timezone.now()

    with rls_tenant_context(ctx.institute.id):
        intent = (
            UploadIntent.objects.select_for_update(of=("self",))
            .select_related("file_asset")
            .filter(institute=ctx.institute, id=intent_id)
            .first()
        )
        if intent is None:
            raise DomainError("Upload intent not found.", code="resource_not_found", status_code=404)
        if intent.created_by_id != ctx.user.id:
            raise DomainError(
                "Only the uploader who initiated this intent may complete it.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if intent.status != UploadIntent.Status.OPEN:
            raise DomainError("Upload intent is no longer open.", code="invalid_state_transition")
        if intent.expires_at <= now:
            intent.status = UploadIntent.Status.EXPIRED
            intent.save(update_fields=["status", "updated_at"])
            raise DomainError("Upload intent has expired.", code="upload_intent_expired", status_code=410)
        if hash_token(upload_token) != intent.upload_token_hash:
            raise DomainError("Invalid upload intent token.", code="permission_denied", status_code=403)

        asset = FileAsset.objects.select_for_update().get(id=intent.file_asset_id)
        validate_storage_key(asset.storage_key, ctx.institute.id)

        check_name = sanitize_display_filename(override_filename) if override_filename else intent.declared_filename
        validation = detect_and_validate_binary(
            filename=check_name,
            declared_content_type=intent.declared_content_type,
            data=raw_bytes,
        )

        if not validation.valid:
            asset.upload_status = FileAsset.UploadStatus.FAILED
            asset.scan_status = FileAsset.ScanStatus.REJECTED
            asset.detected_content_type = validation.detected_content_type
            asset.file_size_bytes = validation.size_bytes
            asset.sha256_checksum = validation.sha256_checksum
            asset.scan_detail = validation.rejection_reason
            asset.save(
                update_fields=[
                    "upload_status",
                    "scan_status",
                    "detected_content_type",
                    "file_size_bytes",
                    "sha256_checksum",
                    "scan_detail",
                    "updated_at",
                ]
            )
            FileScanRecord.objects.create(
                institute=ctx.institute,
                file_asset=asset,
                scanner_name="BINARY_SIGNATURE_VALIDATOR",
                scanner_version="1.0",
                verdict=FileScanRecord.Verdict.REJECTED,
                detail=validation.rejection_reason,
            )
            intent.status = UploadIntent.Status.COMPLETED
            intent.completed_at = now
            intent.save(update_fields=["status", "completed_at", "updated_at"])
            record_audit_event(
                scope=AuditEvent.Scope.TENANT,
                institute_id=ctx.institute.id,
                action="content.file.rejected",
                actor_user_id=ctx.user.id,
                actor_email=ctx.user.email,
                target_type="FileAsset",
                target_id=asset.id,
                reason=validation.rejection_reason,
                ip_address=ctx.ip_address,
            )
            return asset

        # Enforce storage quota against actual uploaded byte count under lock
        usage, _ = StorageUsage.objects.select_for_update().get_or_create(institute=ctx.institute)
        quota_bytes = _get_storage_quota_bytes(ctx.institute.id)
        if usage.used_bytes + validation.size_bytes > quota_bytes:
            raise DomainError(
                "Actual file size exceeds institute storage quota.",
                code="quota_exceeded",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        # Persist bytes to private non-public storage
        storage = get_private_storage()
        storage.put_bytes(asset.storage_key, raw_bytes, validation.detected_content_type)

        # Run configured scanner (ClamAV daemon or fail-closed strict quarantine)
        scanner = get_malware_scanner()
        verdict = scanner.scan(raw_bytes, check_name)

        scan_status_map = {
            "CLEAN": FileAsset.ScanStatus.CLEAN,
            "REJECTED": FileAsset.ScanStatus.REJECTED,
            "QUARANTINED": FileAsset.ScanStatus.QUARANTINED,
        }
        mapped_scan = scan_status_map.get(verdict.verdict, FileAsset.ScanStatus.QUARANTINED)

        asset.detected_content_type = validation.detected_content_type
        asset.file_size_bytes = validation.size_bytes
        asset.sha256_checksum = validation.sha256_checksum
        asset.upload_status = (
            FileAsset.UploadStatus.FAILED
            if mapped_scan == FileAsset.ScanStatus.REJECTED
            else FileAsset.UploadStatus.UPLOADED
        )
        asset.scan_status = mapped_scan
        asset.scan_detail = verdict.detail
        asset.save(
            update_fields=[
                "detected_content_type",
                "file_size_bytes",
                "sha256_checksum",
                "upload_status",
                "scan_status",
                "scan_detail",
                "updated_at",
            ]
        )

        FileScanRecord.objects.create(
            institute=ctx.institute,
            file_asset=asset,
            scanner_name=verdict.scanner_name,
            scanner_version=verdict.scanner_version,
            verdict=mapped_scan if mapped_scan in FileScanRecord.Verdict.values else FileScanRecord.Verdict.QUARANTINED,
            detail=verdict.detail,
        )

        if mapped_scan == FileAsset.ScanStatus.REJECTED:
            storage.delete(asset.storage_key)
        else:
            usage.used_bytes += validation.size_bytes
            usage.file_count += 1
            usage.save(update_fields=["used_bytes", "file_count", "updated_at"])

        intent.status = UploadIntent.Status.COMPLETED
        intent.completed_at = now
        intent.save(update_fields=["status", "completed_at", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="content.file.uploaded",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="FileAsset",
        target_id=asset.id,
        metadata={
            "scan_status": asset.scan_status,
            "detected_content_type": asset.detected_content_type,
            "size_bytes": asset.file_size_bytes,
        },
        ip_address=ctx.ip_address,
    )
    return asset


@transaction.atomic
def review_quarantined_file(
    *,
    ctx: RequestContext,
    file_asset_id: UUID,
    approve: bool,
    reason: str,
) -> FileAsset:
    """Explicit audited quarantine review by privileged security reviewer (Owner/Admin only)."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "lms.file.approve_quarantine")
    if not reason.strip():
        raise DomainError("An explicit security review reason is required.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        asset = (
            FileAsset.objects.select_for_update()
            .filter(institute=ctx.institute, id=file_asset_id)
            .first()
        )
        if asset is None:
            raise DomainError("File asset not found.", code="resource_not_found", status_code=404)
        if asset.scan_status != FileAsset.ScanStatus.QUARANTINED:
            raise DomainError(
                f"Only QUARANTINED files can undergo quarantine review (current: {asset.scan_status}).",
                code="invalid_state_transition",
            )
        if asset.upload_status != FileAsset.UploadStatus.UPLOADED:
            raise DomainError("File upload is not complete.", code="invalid_state_transition")

        new_status = FileAsset.ScanStatus.CLEAN if approve else FileAsset.ScanStatus.REJECTED
        asset.scan_status = new_status
        asset.scan_detail = (
            f"Audited manual security review ({'APPROVED' if approve else 'REJECTED'}): {reason.strip()}"
        )
        if not approve:
            asset.upload_status = FileAsset.UploadStatus.ARCHIVED
        asset.save(update_fields=["scan_status", "scan_detail", "upload_status", "updated_at"])

        FileScanRecord.objects.create(
            institute=ctx.institute,
            file_asset=asset,
            scanner_name="AUDITED_SECURITY_REVIEW",
            scanner_version="1.0",
            verdict=FileScanRecord.Verdict.CLEAN if approve else FileScanRecord.Verdict.REJECTED,
            detail=reason.strip(),
            reviewed_by=ctx.user,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="content.file.quarantine_reviewed",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="FileAsset",
        target_id=asset.id,
        reason=reason.strip(),
        metadata={"approved": approve, "new_scan_status": asset.scan_status},
        ip_address=ctx.ip_address,
    )
    return asset


def create_dev_fixture_clean_file(
    *,
    ctx: RequestContext,
    filename: str,
    content_type: str,
    raw_bytes: bytes,
    purpose: str = FileAsset.Purpose.RESOURCE,
) -> FileAsset:
    """Strictly dev/test-only fixture helper for synthetic seed materials (blocked in production)."""
    if getattr(settings, "DJANGO_ENV", "production") not in {"development", "test"}:
        raise DomainError("Dev fixture uploads are forbidden in production.", status_code=403)
    assert ctx.institute is not None
    safe_name = sanitize_display_filename(filename)
    validation = detect_and_validate_binary(
        filename=safe_name, declared_content_type=content_type, data=raw_bytes
    )
    if not validation.valid:
        raise DomainError(validation.rejection_reason, code="invalid_file_type")
    now = timezone.now()
    key = generate_tenant_storage_key(
        institute_id=ctx.institute.id, year=now.year, month=now.month, extension=validation.extension
    )
    storage = get_private_storage()
    storage.put_bytes(key, raw_bytes, validation.detected_content_type)
    with rls_tenant_context(ctx.institute.id):
        usage, _ = StorageUsage.objects.select_for_update().get_or_create(institute=ctx.institute)
        asset = FileAsset.objects.create(
            institute=ctx.institute,
            uploaded_by=ctx.user,
            storage_backend=storage.backend_name,
            storage_key=key,
            original_filename=safe_name,
            declared_content_type=validation.detected_content_type,
            detected_content_type=validation.detected_content_type,
            file_extension=validation.extension,
            file_size_bytes=validation.size_bytes,
            sha256_checksum=validation.sha256_checksum,
            purpose=purpose,
            upload_status=FileAsset.UploadStatus.UPLOADED,
            scan_status=FileAsset.ScanStatus.CLEAN,
            scan_detail="Synthetic development fixture allowlisted (dev/test only).",
            is_dev_fixture=True,
        )
        FileScanRecord.objects.create(
            institute=ctx.institute,
            file_asset=asset,
            scanner_name="DEV_FIXTURE_ALLOWLIST",
            scanner_version="1.0",
            verdict=FileScanRecord.Verdict.CLEAN,
            detail="Synthetic development fixture allowlisted in non-production environment.",
        )
        usage.used_bytes += validation.size_bytes
        usage.file_count += 1
        usage.save(update_fields=["used_bytes", "file_count", "updated_at"])
        return asset


def _can_actor_download_file(ctx: RequestContext, asset: FileAsset) -> tuple[bool, str]:
    """Server-side authorization check for downloading a FileAsset across Resources & Assignments."""
    assert ctx.institute is not None
    if asset.institute_id != ctx.institute.id:
        return False, "Cross-tenant file access denied."
    if not asset.is_downloadable:
        return False, f"File is not downloadable (upload={asset.upload_status}, scan={asset.scan_status})."

    # 1. Authorized institute staff with content/assessments manage permissions
    if is_staff_context(ctx):
        if ctx.has_permission("lms.file.approve_quarantine") or ctx.has_permission("academics.manage"):
            return True, "Authorized institute administrator."
        if asset.uploaded_by_id == ctx.user.id:
            return True, "Uploader access."
        # Teachers: allowed if linked to a resource/assignment in their assigned batches
        if is_teacher_context(ctx) and ctx.membership is not None:
            assigned_batches = _get_teacher_assigned_batch_ids(ctx)
            in_res = Resource.objects.filter(
                institute=ctx.institute,
                status__in=[Resource.Status.DRAFT, Resource.Status.PUBLISHED],
            ).filter(
                Q(current_file=asset) | Q(versions__file_asset=asset)
            ).filter(
                Q(created_by=ctx.user) | Q(audiences__batch_id__in=assigned_batches)
            ).exists()
            if in_res:
                return True, "Teacher assigned resource access."
            from modules.assignments.models import AssignmentAttachment, SubmissionAttachment

            if AssignmentAttachment.objects.filter(
                institute=ctx.institute,
                file_asset=asset,
                assignment__batch_id__in=assigned_batches,
            ).exists():
                return True, "Teacher assigned homework prompt attachment."
            if SubmissionAttachment.objects.filter(
                institute=ctx.institute,
                file_asset=asset,
                submission_version__submission__assignment__batch_id__in=assigned_batches,
            ).exists():
                return True, "Teacher grading student submission attachment."
            return False, "File is outside your assigned teaching batches."
        return False, "Insufficient staff scope for this private file."

    # 2. Students: only PUBLISHED resources matching enrollment OR own assignment prompt/submission
    if is_student_context(ctx) and ctx.membership is not None:
        batch_ids, course_ids, branch_ids = _get_student_enrolled_batch_and_course_ids(ctx)
        matching_res = (
            Resource.objects.filter(
                institute=ctx.institute,
                status=Resource.Status.PUBLISHED,
            )
            .filter(Q(current_file=asset) | Q(versions__file_asset=asset))
            .filter(
                Q(audiences__scope_type=ResourceAudience.ScopeType.BATCH, audiences__batch_id__in=batch_ids)
                | Q(audiences__scope_type=ResourceAudience.ScopeType.COURSE, audiences__course_id__in=course_ids)
                | Q(audiences__scope_type=ResourceAudience.ScopeType.BRANCH, audiences__branch_id__in=branch_ids)
                | Q(
                    audiences__scope_type=ResourceAudience.ScopeType.CLASS_SESSION,
                    audiences__class_session__batch_id__in=batch_ids,
                )
            )
            .first()
        )
        if matching_res is not None:
            # Verify entitlement not explicitly revoked
            revoked = ResourceEntitlement.objects.filter(
                institute=ctx.institute,
                resource=matching_res,
                student_membership=ctx.membership,
                revoked_at__isnull=False,
            ).exists()
            if revoked:
                return False, "Resource offline/download entitlement has been revoked."
            return True, "Enrolled student published resource access."

        from modules.assignments.models import Assignment, AssignmentAttachment, SubmissionAttachment

        if AssignmentAttachment.objects.filter(
            institute=ctx.institute,
            file_asset=asset,
            assignment__status=Assignment.Status.PUBLISHED,
            assignment__batch_id__in=batch_ids,
        ).exists():
            return True, "Enrolled student published assignment attachment."
        if SubmissionAttachment.objects.filter(
            institute=ctx.institute,
            file_asset=asset,
            submission_version__submission__student_profile__membership=ctx.membership,
        ).exists():
            return True, "Student own submission attachment."
        return False, "You are not enrolled in an eligible batch/course for this file."

    # 3. Guardians: NEVER automatically granted access to private learning files (Section 3.4)
    if is_guardian_context(ctx):
        return False, "Guardians do not have direct download access to private learning files."

    return False, "Access denied."


def authorize_and_read_file_bytes(
    *,
    ctx: RequestContext,
    file_asset_id: UUID,
    access_type: str = FileAccessEvent.AccessType.STREAM_DOWNLOAD,
) -> tuple[FileAsset, bytes]:
    """Authenticated streaming download enforcing live membership, scan status & scope."""
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        asset = FileAsset.objects.filter(institute=ctx.institute, id=file_asset_id).first()
        if asset is None:
            raise DomainError("File not found.", code="resource_not_found", status_code=404)

        allowed, reason = _can_actor_download_file(ctx, asset)
        FileAccessEvent.objects.create(
            institute=ctx.institute,
            file_asset=asset,
            actor=ctx.user,
            membership=ctx.membership,
            access_type=access_type if allowed else FileAccessEvent.AccessType.DENIED,
            outcome="ALLOWED" if allowed else "DENIED",
            reason=reason,
            ip_address=ctx.ip_address,
        )
        if not allowed:
            code = "file_quarantined" if not asset.is_downloadable else "permission_denied"
            raise DomainError(reason, code=code, status_code=status.HTTP_403_FORBIDDEN)

        validate_storage_key(asset.storage_key, ctx.institute.id)
        data = get_private_storage().read_bytes(asset.storage_key)
        return asset, data


def issue_signed_download_grant(*, ctx: RequestContext, file_asset_id: UUID) -> dict[str, Any]:
    """Issue a short-lived HMAC-signed download grant (60s TTL) bound to tenant, actor & version."""
    assert ctx.institute is not None
    ttl = int(getattr(settings, "FILE_SIGNED_GRANT_TTL_SECONDS", 60))
    now = timezone.now()

    with rls_tenant_context(ctx.institute.id):
        asset = FileAsset.objects.filter(institute=ctx.institute, id=file_asset_id).first()
        if asset is None:
            raise DomainError("File not found.", code="resource_not_found", status_code=404)
        allowed, reason = _can_actor_download_file(ctx, asset)
        FileAccessEvent.objects.create(
            institute=ctx.institute,
            file_asset=asset,
            actor=ctx.user,
            membership=ctx.membership,
            access_type=(
                FileAccessEvent.AccessType.SIGNED_GRANT_ISSUED
                if allowed
                else FileAccessEvent.AccessType.DENIED
            ),
            outcome="ALLOWED" if allowed else "DENIED",
            reason=reason,
            ip_address=ctx.ip_address,
        )
        if not allowed:
            code = "file_quarantined" if not asset.is_downloadable else "permission_denied"
            raise DomainError(reason, code=code, status_code=status.HTTP_403_FORBIDDEN)

        payload = {
            "fid": str(asset.id),
            "iid": str(ctx.institute.id),
            "uid": str(ctx.user.id),
            "mid": str(ctx.membership.id) if ctx.membership else "",
            "pv": ctx.membership.permission_version if ctx.membership else 0,
        }
        grant_token = signing.dumps(payload, salt=SIGNED_GRANT_SALT)
        return {
            "file_asset_id": str(asset.id),
            "grant_token": grant_token,
            "download_path": f"/api/v1/institutes/current/content/files/signed/{grant_token}",
            "expires_at": (now + timedelta(seconds=ttl)).isoformat(),
            "ttl_seconds": ttl,
            "sha256_checksum": asset.sha256_checksum,
            "residual_window_note": (
                f"Short-lived bearer capability ({ttl}s TTL); authenticated streaming endpoint "
                "rechecks live authorization on every request."
            ),
        }


def resolve_signed_download(*, grant_token: str, ip_address: str | None = None) -> tuple[FileAsset, bytes]:
    """Validate short-lived HMAC signed grant AND recheck live scan status, membership & archive state."""
    ttl = int(getattr(settings, "FILE_SIGNED_GRANT_TTL_SECONDS", 60))
    try:
        payload = signing.loads(grant_token, salt=SIGNED_GRANT_SALT, max_age=ttl)
    except signing.SignatureExpired as exc:
        raise DomainError("Signed download grant has expired.", code="grant_expired", status_code=403) from exc
    except signing.BadSignature as exc:
        raise DomainError("Invalid signed download grant.", code="invalid_grant", status_code=403) from exc

    inst_id = UUID(payload["iid"])
    file_id = UUID(payload["fid"])
    mem_id = payload.get("mid")

    with rls_tenant_context(inst_id):
        if mem_id:
            mem = InstituteMembership.objects.filter(
                institute_id=inst_id,
                id=mem_id,
                status=InstituteMembership.Status.ACTIVE,
            ).first()
            if mem is None or mem.permission_version != payload.get("pv"):
                raise DomainError(
                    "Membership revoked or permissions changed after grant issuance.",
                    code="permission_denied",
                    status_code=403,
                )
        asset = FileAsset.objects.filter(institute_id=inst_id, id=file_id).first()
        if asset is None or not asset.is_downloadable:
            raise DomainError("File is unavailable or quarantined.", code="file_quarantined", status_code=403)
        # Ensure primary resource has not been archived since grant issuance
        if Resource.objects.filter(
            institute_id=inst_id, current_file=asset, status=Resource.Status.ARCHIVED
        ).exists():
            raise DomainError(
                "Associated learning resource has been archived.",
                code="resource_archived",
                status_code=403,
            )

        validate_storage_key(asset.storage_key, inst_id)
        data = get_private_storage().read_bytes(asset.storage_key)
        return asset, data


# ---------------- RESOURCE LIBRARY SERVICES ---------------- #


def scoped_resources_queryset(ctx: RequestContext) -> QuerySet[Resource]:
    assert ctx.institute is not None
    qs = (
        Resource.objects.select_related(
            "branch", "course", "subject", "category", "current_file", "created_by"
        )
        .prefetch_related("audiences__batch", "audiences__course", "audiences__branch")
        .filter(institute=ctx.institute)
    )
    if is_student_context(ctx) and ctx.membership is not None:
        batch_ids, course_ids, branch_ids = _get_student_enrolled_batch_and_course_ids(ctx)
        return (
            qs.filter(status=Resource.Status.PUBLISHED)
            .filter(
                Q(audiences__scope_type=ResourceAudience.ScopeType.BATCH, audiences__batch_id__in=batch_ids)
                | Q(audiences__scope_type=ResourceAudience.ScopeType.COURSE, audiences__course_id__in=course_ids)
                | Q(audiences__scope_type=ResourceAudience.ScopeType.BRANCH, audiences__branch_id__in=branch_ids)
                | Q(
                    audiences__scope_type=ResourceAudience.ScopeType.CLASS_SESSION,
                    audiences__class_session__batch_id__in=batch_ids,
                )
            )
            .distinct()
        )
    if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
        assigned_batches = _get_teacher_assigned_batch_ids(ctx)
        return qs.filter(
            Q(created_by=ctx.user) | Q(audiences__batch_id__in=assigned_batches)
        ).distinct()
    if not ctx.all_branches_access:
        return qs.filter(
            Q(branch_id__in=ctx.allowed_branch_ids)
            | Q(audiences__branch_id__in=ctx.allowed_branch_ids)
            | Q(audiences__batch__branch_id__in=ctx.allowed_branch_ids)
        ).distinct()
    return qs


@transaction.atomic
def create_resource(
    *,
    ctx: RequestContext,
    title: str,
    subject_id: UUID,
    resource_type: str,
    audiences: list[dict[str, Any]],
    description: str = "",
    chapter: str = "",
    topic: str = "",
    branch_id: UUID | None = None,
    course_id: UUID | None = None,
    category_id: UUID | None = None,
    class_session_id: UUID | None = None,
    file_asset_id: UUID | None = None,
    external_url: str = "",
    allow_offline_download: bool = True,
    offline_ttl_days: int = 30,
    publish_now: bool = False,
) -> Resource:
    assert ctx.institute is not None
    require_staff_permission(ctx, "lms.content.manage")

    if not audiences:
        raise DomainError("At least one explicit target audience is required.", code="validation_error")

    clean_url = _validate_external_url(external_url)
    if resource_type == Resource.ResourceType.EXTERNAL_LINK and not clean_url:
        raise DomainError("External link resources require an https:// URL.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        subject = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        if subject is None:
            raise DomainError("Subject not found.", code="resource_not_found", status_code=404)

        branch = None
        if branch_id:
            require_branch_access(ctx, branch_id)
            branch = Branch.objects.filter(institute=ctx.institute, id=branch_id).first()
            if branch is None:
                raise DomainError("Branch not found.", code="resource_not_found", status_code=404)

        course = None
        if course_id:
            course = Course.objects.filter(institute=ctx.institute, id=course_id).first()
            if course is None:
                raise DomainError("Course not found.", code="resource_not_found", status_code=404)

        category = None
        if category_id:
            category = ResourceCategory.objects.filter(institute=ctx.institute, id=category_id).first()

        class_session = None
        if class_session_id:
            class_session = ClassSession.objects.filter(institute=ctx.institute, id=class_session_id).first()
            if class_session is None:
                raise DomainError("Class session not found.", code="resource_not_found", status_code=404)

        file_asset = None
        if file_asset_id:
            file_asset = FileAsset.objects.filter(institute=ctx.institute, id=file_asset_id).first()
            if file_asset is None:
                raise DomainError(
                    "File asset not found in this institute.",
                    code="tenant_access_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            if publish_now and not file_asset.is_downloadable:
                raise DomainError(
                    f"Cannot publish resource while attached file is '{file_asset.scan_status}'. "
                    "File must pass security scan/review before publication.",
                    code="file_not_clean",
                )

        # Validate audiences & enforce teacher assignment scope
        assigned_batches = (
            _get_teacher_assigned_batch_ids(ctx)
            if (is_teacher_context(ctx) and not ctx.has_permission("academics.manage"))
            else None
        )
        validated_auds: list[dict[str, Any]] = []
        for aud in audiences:
            st = aud["scope_type"]
            if st == ResourceAudience.ScopeType.BATCH:
                bid = aud.get("batch_id")
                if not isinstance(bid, UUID):
                    raise DomainError("batch_id is required for BATCH audience.", code="validation_error")
                batch = Batch.objects.filter(institute=ctx.institute, id=bid).first()
                if batch is None:
                    raise DomainError("Target batch not found.", code="resource_not_found", status_code=404)
                require_branch_access(ctx, batch.branch_id)
                if assigned_batches is not None and batch.id not in assigned_batches:
                    raise DomainError(
                        "Teachers may publish resources only to their assigned batches.",
                        code="permission_denied",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                validated_auds.append({"scope_type": st, "batch": batch})
            elif st == ResourceAudience.ScopeType.COURSE:
                if assigned_batches is not None:
                    raise DomainError(
                        "Teachers must target their assigned batches or class sessions.",
                        code="permission_denied",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                cid = aud.get("course_id")
                if not isinstance(cid, UUID):
                    raise DomainError("course_id is required for COURSE audience.", code="validation_error")
                crs = Course.objects.filter(institute=ctx.institute, id=cid).first()
                if crs is None:
                    raise DomainError("Target course not found.", code="resource_not_found", status_code=404)
                validated_auds.append({"scope_type": st, "course": crs})
            elif st == ResourceAudience.ScopeType.BRANCH:
                if assigned_batches is not None:
                    raise DomainError(
                        "Teachers must target their assigned batches or class sessions.",
                        code="permission_denied",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                brid = aud.get("branch_id")
                if not isinstance(brid, UUID):
                    raise DomainError("branch_id is required for BRANCH audience.", code="validation_error")
                require_branch_access(ctx, brid)
                br = Branch.objects.filter(institute=ctx.institute, id=brid).first()
                if br is None:
                    raise DomainError("Target branch not found.", code="resource_not_found", status_code=404)
                validated_auds.append({"scope_type": st, "branch": br})
            elif st == ResourceAudience.ScopeType.CLASS_SESSION:
                sid = aud.get("class_session_id")
                if not isinstance(sid, UUID):
                    raise DomainError(
                        "class_session_id is required for CLASS_SESSION audience.",
                        code="validation_error",
                    )
                sess = ClassSession.objects.select_related("batch").filter(
                    institute=ctx.institute, id=sid
                ).first()
                if sess is None:
                    raise DomainError("Target class session not found.", code="resource_not_found", status_code=404)
                if assigned_batches is not None and sess.batch_id not in assigned_batches:
                    raise DomainError(
                        "Teachers may attach resources only to sessions in assigned batches.",
                        code="permission_denied",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
                validated_auds.append({"scope_type": st, "class_session": sess})
            else:
                raise DomainError("Invalid audience scope_type.", code="validation_error")

        now = timezone.now()
        res = Resource.objects.create(
            institute=ctx.institute,
            branch=branch,
            course=course,
            subject=subject,
            category=category,
            class_session=class_session,
            title=title.strip(),
            description=description.strip(),
            chapter=chapter.strip(),
            topic=topic.strip(),
            resource_type=resource_type,
            external_url=clean_url,
            current_file=file_asset,
            current_version_number=1,
            allow_offline_download=allow_offline_download,
            offline_ttl_days=offline_ttl_days,
            status=Resource.Status.PUBLISHED if publish_now else Resource.Status.DRAFT,
            created_by=ctx.user,
            published_by=ctx.user if publish_now else None,
            published_at=now if publish_now else None,
        )
        ResourceVersion.objects.create(
            institute=ctx.institute,
            resource=res,
            version_number=1,
            file_asset=file_asset,
            external_url=clean_url,
            change_notes="Initial version",
            checksum_snapshot=file_asset.sha256_checksum if file_asset else "",
            created_by=ctx.user,
        )
        for va in validated_auds:
            ResourceAudience.objects.create(institute=ctx.institute, resource=res, **va)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="content.resource.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Resource",
        target_id=res.id,
        metadata={"status": res.status, "resource_type": res.resource_type},
        ip_address=ctx.ip_address,
    )
    return res


@transaction.atomic
def add_resource_version(
    *,
    ctx: RequestContext,
    resource_id: UUID,
    file_asset_id: UUID | None = None,
    external_url: str = "",
    change_notes: str = "",
) -> ResourceVersion:
    assert ctx.institute is not None
    require_staff_permission(ctx, "lms.content.manage")
    clean_url = _validate_external_url(external_url)

    with rls_tenant_context(ctx.institute.id):
        if not scoped_resources_queryset(ctx).filter(id=resource_id).exists():
            raise DomainError("Resource not found.", code="resource_not_found", status_code=404)
        res = Resource.objects.select_for_update().get(institute=ctx.institute, id=resource_id)
        if res.status == Resource.Status.ARCHIVED:
            raise DomainError("Archived resources cannot accept new versions.", code="invalid_state_transition")

        file_asset = None
        if file_asset_id:
            file_asset = FileAsset.objects.filter(institute=ctx.institute, id=file_asset_id).first()
            if file_asset is None:
                raise DomainError("File asset not found.", code="tenant_access_denied", status_code=403)
            if res.status == Resource.Status.PUBLISHED and not file_asset.is_downloadable:
                raise DomainError(
                    "Attached file must be CLEAN before updating a published resource.",
                    code="file_not_clean",
                )

        next_ver = res.current_version_number + 1
        ver = ResourceVersion.objects.create(
            institute=ctx.institute,
            resource=res,
            version_number=next_ver,
            file_asset=file_asset,
            external_url=clean_url or res.external_url,
            change_notes=change_notes.strip() or f"Version {next_ver}",
            checksum_snapshot=file_asset.sha256_checksum if file_asset else "",
            created_by=ctx.user,
        )
        res.current_version_number = next_ver
        if file_asset:
            res.current_file = file_asset
        if clean_url:
            res.external_url = clean_url
        res.save(update_fields=["current_version_number", "current_file", "external_url", "updated_at"])
        return ver


@transaction.atomic
def transition_resource_status(*, ctx: RequestContext, resource_id: UUID, action: str) -> Resource:
    assert ctx.institute is not None
    require_staff_permission(ctx, "lms.content.manage")
    now = timezone.now()

    with rls_tenant_context(ctx.institute.id):
        if not scoped_resources_queryset(ctx).filter(id=resource_id).exists():
            raise DomainError("Resource not found.", code="resource_not_found", status_code=404)
        res = Resource.objects.select_for_update().get(institute=ctx.institute, id=resource_id)

        if action == "publish":
            if res.status == Resource.Status.ARCHIVED:
                raise DomainError("Archived resources cannot be published.", code="invalid_state_transition")
            if res.current_file and not res.current_file.is_downloadable:
                raise DomainError(
                    f"Cannot publish resource while attached file is '{res.current_file.scan_status}'.",
                    code="file_not_clean",
                )
            res.status = Resource.Status.PUBLISHED
            res.published_by = ctx.user
            res.published_at = now
            res.save(update_fields=["status", "published_by", "published_at", "updated_at"])
        elif action == "archive":
            res.status = Resource.Status.ARCHIVED
            res.archived_at = now
            res.save(update_fields=["status", "archived_at", "updated_at"])
            # Revoke all active student offline entitlements for this archived resource
            ResourceEntitlement.objects.filter(
                institute=ctx.institute, resource=res, revoked_at__isnull=True
            ).update(revoked_at=now, offline_allowed=False)
        else:
            raise DomainError("Unsupported resource action.", code="validation_error")

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action=f"content.resource.{action}d",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Resource",
        target_id=res.id,
        metadata={"status": res.status},
        ip_address=ctx.ip_address,
    )
    return res


def get_student_offline_sync_manifest(*, ctx: RequestContext) -> list[dict[str, Any]]:
    """Return server-authoritative resource metadata & offline entitlements for Mobile sync."""
    assert ctx.institute is not None and ctx.membership is not None
    if not is_student_context(ctx):
        raise DomainError("Student context required.", code="permission_denied", status_code=403)
    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        resources = list(scoped_resources_queryset(ctx))
        out: list[dict[str, Any]] = []
        for res in resources:
            if not res.current_file or not res.current_file.is_downloadable:
                continue
            ent, _ = ResourceEntitlement.objects.get_or_create(
                institute=ctx.institute,
                resource=res,
                student_membership=ctx.membership,
                defaults={
                    "offline_allowed": res.allow_offline_download,
                    "expires_at": now + timedelta(days=max(1, res.offline_ttl_days)),
                    "last_synced_version": res.current_version_number,
                },
            )
            out.append(
                {
                    "resource_id": str(res.id),
                    "title": res.title,
                    "subject_name": res.subject.name,
                    "chapter": res.chapter,
                    "version": res.current_version_number,
                    "file_asset_id": str(res.current_file_id),
                    "filename": res.current_file.original_filename,
                    "content_type": res.current_file.detected_content_type,
                    "size_bytes": res.current_file.file_size_bytes,
                    "sha256_checksum": res.current_file.sha256_checksum,
                    "offline_allowed": bool(
                        res.allow_offline_download and ent.offline_allowed and ent.revoked_at is None
                    ),
                    "expires_at": ent.expires_at.isoformat(),
                    "revoked": ent.revoked_at is not None,
                }
            )
        return out
