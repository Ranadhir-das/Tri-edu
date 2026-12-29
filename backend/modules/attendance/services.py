from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status

from modules.academics.models import BatchEnrollment, ClassSession
from modules.admissions.models import StudentProfile
from modules.attendance.models import (
    AttendanceQrCheckIn,
    AttendanceQrToken,
    StudentAttendanceCorrection,
    StudentAttendanceRecord,
    StudentAttendanceRegister,
    TeacherAttendanceCorrection,
    TeacherWorkAttendance,
)
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.identity.tokens import generate_opaque_token, hash_token
from modules.tenants.models import Branch
from modules.tenants.policies import (
    is_student_context,
    is_teacher_context,
    require_branch_access,
    require_staff_permission,
)

QR_TOKEN_DEFAULT_TTL_SECONDS = 90
QR_TOKEN_MAX_TTL_SECONDS = 180

ATTENDED_STATUSES = frozenset(
    {StudentAttendanceRecord.Status.PRESENT, StudentAttendanceRecord.Status.LATE}
)
COUNTABLE_STATUSES = frozenset(
    {
        StudentAttendanceRecord.Status.PRESENT,
        StudentAttendanceRecord.Status.LATE,
        StudentAttendanceRecord.Status.ABSENT,
    }
)


def compute_attendance_summary(records: list[StudentAttendanceRecord]) -> dict[str, Any]:
    """Explicit attendance percentage rule: (PRESENT + LATE) / (PRESENT + LATE + ABSENT).

    EXCUSED and UNMARKED rows are reported transparently and excluded from the denominator.
    """
    present = sum(1 for r in records if r.status == StudentAttendanceRecord.Status.PRESENT)
    late = sum(1 for r in records if r.status == StudentAttendanceRecord.Status.LATE)
    absent = sum(1 for r in records if r.status == StudentAttendanceRecord.Status.ABSENT)
    excused = sum(1 for r in records if r.status == StudentAttendanceRecord.Status.EXCUSED)
    unmarked = sum(1 for r in records if r.status == StudentAttendanceRecord.Status.UNMARKED)
    countable = present + late + absent
    pct = round(((present + late) / countable) * 100, 2) if countable > 0 else None
    return {
        "present": present,
        "late": late,
        "absent": absent,
        "excused": excused,
        "unmarked": unmarked,
        "countable_sessions": countable,
        "attendance_percentage": pct,
        "formula_rule": "(PRESENT + LATE) / (PRESENT + LATE + ABSENT); EXCUSED and UNMARKED excluded",
    }


# ---------------- 6.1 TEACHER / STAFF WORK ATTENDANCE ---------------- #


@transaction.atomic
def staff_check_in(
    *,
    ctx: RequestContext,
    branch_id: UUID,
    work_date: date | None = None,
    notes: str = "",
) -> TeacherWorkAttendance:
    assert ctx.institute is not None and ctx.membership is not None
    require_staff_permission(ctx, "attendance.staff.submit")
    require_branch_access(ctx, branch_id)

    w_date = work_date or date.today()
    with rls_tenant_context(ctx.institute.id):
        branch = Branch.objects.filter(
            institute=ctx.institute, id=branch_id, status=Branch.Status.ACTIVE
        ).first()
        if branch is None:
            raise DomainError("Branch not found or inactive.", code="validation_error")

        if TeacherWorkAttendance.objects.filter(
            institute=ctx.institute, staff_membership=ctx.membership, work_date=w_date
        ).exists():
            raise DomainError(
                f"Work attendance check-in already recorded for {w_date.isoformat()}.",
                code="duplicate_attendance",
                status_code=status.HTTP_409_CONFLICT,
            )

        rec = TeacherWorkAttendance.objects.create(
            institute=ctx.institute,
            staff_membership=ctx.membership,
            branch=branch,
            work_date=w_date,
            check_in_at=timezone.now(),
            status=TeacherWorkAttendance.Status.PRESENT,
            notes=notes.strip(),
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="attendance.staff.checked_in",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="TeacherWorkAttendance",
        target_id=rec.id,
        metadata={"work_date": w_date.isoformat(), "branch_code": branch.code},
        ip_address=ctx.ip_address,
    )
    return rec


@transaction.atomic
def staff_check_out(*, ctx: RequestContext, work_attendance_id: UUID, notes: str = "") -> TeacherWorkAttendance:
    assert ctx.institute is not None and ctx.membership is not None
    require_staff_permission(ctx, "attendance.staff.submit")

    with rls_tenant_context(ctx.institute.id):
        rec = (
            TeacherWorkAttendance.objects.select_for_update()
            .filter(institute=ctx.institute, id=work_attendance_id, staff_membership=ctx.membership)
            .first()
        )
        if rec is None:
            raise DomainError("Work attendance record not found.", code="resource_not_found", status_code=404)
        if rec.check_out_at is not None:
            raise DomainError("Check-out has already been recorded for this shift.", code="duplicate_attendance")
        now = timezone.now()
        if now < rec.check_in_at:
            raise DomainError("Check-out timestamp cannot precede check-in.", code="validation_error")
        rec.check_out_at = now
        if notes.strip():
            rec.notes = notes.strip()
        rec.save(update_fields=["check_out_at", "notes", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="attendance.staff.checked_out",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="TeacherWorkAttendance",
        target_id=rec.id,
        ip_address=ctx.ip_address,
    )
    return rec


@transaction.atomic
def request_staff_attendance_correction(
    *,
    ctx: RequestContext,
    work_attendance_id: UUID,
    proposed_status: str,
    reason: str,
    proposed_check_in_at: datetime | None = None,
    proposed_check_out_at: datetime | None = None,
) -> TeacherAttendanceCorrection:
    assert ctx.institute is not None and ctx.membership is not None
    require_staff_permission(ctx, "attendance.staff.submit")
    if len(reason.strip()) < 3:
        raise DomainError("Provide a clear reason for correction.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        rec = TeacherWorkAttendance.objects.filter(
            institute=ctx.institute, id=work_attendance_id, staff_membership=ctx.membership
        ).first()
        if rec is None:
            raise DomainError("Work attendance record not found.", code="resource_not_found", status_code=404)
        if proposed_check_in_at and proposed_check_out_at and proposed_check_out_at < proposed_check_in_at:
            raise DomainError("proposed_check_out_at cannot precede proposed_check_in_at.", code="validation_error")

        corr = TeacherAttendanceCorrection.objects.create(
            institute=ctx.institute,
            work_attendance=rec,
            requested_by=ctx.user,
            original_status=rec.status,
            proposed_status=proposed_status,
            proposed_check_in_at=proposed_check_in_at,
            proposed_check_out_at=proposed_check_out_at,
            reason=reason.strip(),
            review_status=TeacherAttendanceCorrection.ReviewStatus.PENDING,
        )
    return corr


@transaction.atomic
def review_staff_attendance_correction(
    *,
    ctx: RequestContext,
    correction_id: UUID,
    approve: bool,
    review_note: str = "",
) -> TeacherAttendanceCorrection:
    assert ctx.institute is not None
    require_staff_permission(ctx, "attendance.correction.approve")

    with rls_tenant_context(ctx.institute.id):
        corr = (
            TeacherAttendanceCorrection.objects.select_for_update(of=("self",))
            .select_related("work_attendance")
            .filter(institute=ctx.institute, id=correction_id)
            .first()
        )
        if corr is None:
            raise DomainError("Correction request not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, corr.work_attendance.branch_id)
        if corr.requested_by_id == ctx.user.id:
            raise DomainError(
                "You cannot approve your own attendance correction request.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if corr.review_status != TeacherAttendanceCorrection.ReviewStatus.PENDING:
            raise DomainError("Correction request has already been reviewed.", code="invalid_state_transition")

        corr.review_status = (
            TeacherAttendanceCorrection.ReviewStatus.APPROVED
            if approve
            else TeacherAttendanceCorrection.ReviewStatus.REJECTED
        )
        corr.reviewed_by = ctx.user
        corr.reviewed_at = timezone.now()
        corr.review_note = review_note.strip()
        corr.save(update_fields=["review_status", "reviewed_by", "reviewed_at", "review_note", "updated_at"])

        if approve:
            wa = corr.work_attendance
            wa.status = corr.proposed_status
            if corr.proposed_check_in_at is not None:
                wa.check_in_at = corr.proposed_check_in_at
            if corr.proposed_check_out_at is not None:
                wa.check_out_at = corr.proposed_check_out_at
            wa.save()

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="attendance.staff_correction.reviewed",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="TeacherAttendanceCorrection",
        target_id=corr.id,
        reason=review_note.strip(),
        metadata={
            "approved": approve,
            "original_status": corr.original_status,
            "proposed_status": corr.proposed_status,
        },
        ip_address=ctx.ip_address,
    )
    return corr


# ---------------- 6.2 & 6.3 STUDENT CLASSROOM ATTENDANCE & ROTATING QR ---------------- #


def _assert_can_manage_session_register(ctx: RequestContext, sess: ClassSession) -> None:
    require_staff_permission(ctx, "attendance.manage")
    if ctx.has_permission("academics.manage"):
        require_branch_access(ctx, sess.branch_id)
        return
    if is_teacher_context(ctx) and ctx.membership is not None:
        if sess.effective_teacher_membership_id == ctx.membership.id:
            return
    raise DomainError(
        "You are not assigned to manage attendance for this class session.",
        code="permission_denied",
        status_code=status.HTTP_403_FORBIDDEN,
    )


@transaction.atomic
def get_or_open_session_register(*, ctx: RequestContext, session_id: UUID) -> StudentAttendanceRegister:
    """Open (or retrieve) the attendance register for a session.

    All newly initialized student rows start explicitly as UNMARKED — never defaulted to PRESENT/ABSENT.
    """
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        sess = (
            ClassSession.objects.select_related("batch", "branch")
            .filter(institute=ctx.institute, id=session_id)
            .first()
        )
        if sess is None:
            raise DomainError("Class session not found.", code="resource_not_found", status_code=404)
        _assert_can_manage_session_register(ctx, sess)

        reg, _ = StudentAttendanceRegister.objects.get_or_create(
            institute=ctx.institute,
            session=sess,
            defaults={
                "branch_id": sess.branch_id,
                "responsible_teacher_id": sess.effective_teacher_membership_id,
                "status": StudentAttendanceRegister.Status.DRAFT,
            },
        )

        # Ensure every currently ACTIVE enrollment in this batch has an UNMARKED row if register is still DRAFT
        if reg.status == StudentAttendanceRegister.Status.DRAFT:
            enrollments = list(
                BatchEnrollment.objects.filter(
                    institute=ctx.institute,
                    batch_id=sess.batch_id,
                    status=BatchEnrollment.Status.ACTIVE,
                )
            )
            existing_enr_ids = set(
                StudentAttendanceRecord.objects.filter(
                    institute=ctx.institute, register=reg
                ).values_list("enrollment_id", flat=True)
            )
            qr_map = {
                ci.enrollment_id: ci.checked_in_at
                for ci in AttendanceQrCheckIn.objects.filter(
                    institute=ctx.institute, session=sess
                )
            }
            new_rows = [
                StudentAttendanceRecord(
                    institute=ctx.institute,
                    register=reg,
                    session=sess,
                    enrollment=enr,
                    student_profile_id=enr.student_profile_id,
                    status=StudentAttendanceRecord.Status.UNMARKED,
                    qr_checked_in=enr.id in qr_map,
                    qr_checked_in_at=qr_map.get(enr.id),
                )
                for enr in enrollments
                if enr.id not in existing_enr_ids
            ]
            if new_rows:
                StudentAttendanceRecord.objects.bulk_create(new_rows)
    return reg


@transaction.atomic
def save_register_draft(
    *,
    ctx: RequestContext,
    session_id: UUID,
    entries: list[dict[str, Any]],
    expected_version: int | None = None,
    client_op_id: str = "",
) -> StudentAttendanceRegister:
    """Save individual or bulk marks into a DRAFT attendance register with optimistic concurrency."""
    assert ctx.institute is not None
    reg = get_or_open_session_register(ctx=ctx, session_id=session_id)

    with rls_tenant_context(ctx.institute.id):
        locked_reg = (
            StudentAttendanceRegister.objects.select_for_update(of=("self",))
            .select_related("session")
            .get(id=reg.id)
        )
        _assert_can_manage_session_register(ctx, locked_reg.session)

        if locked_reg.status == StudentAttendanceRegister.Status.FINALIZED:
            raise DomainError(
                "Finalized attendance registers cannot be edited directly; submit an audited correction request.",
                code="register_finalized",
            )
        if client_op_id and locked_reg.last_sync_op_id == client_op_id:
            return locked_reg
        if expected_version is not None and locked_reg.version != expected_version:
            raise DomainError(
                f"Register version conflict (expected v{expected_version}, current v{locked_reg.version}).",
                code="version_conflict",
                status_code=status.HTTP_409_CONFLICT,
            )

        now = timezone.now()
        records_by_enr = {
            r.enrollment_id: r
            for r in StudentAttendanceRecord.objects.select_for_update().filter(
                institute=ctx.institute, register=locked_reg
            )
        }
        for item in entries:
            enr_id = item["enrollment_id"]
            rec = records_by_enr.get(enr_id)
            if rec is None:
                raise DomainError(
                    f"Enrollment {enr_id} is not on this session's roster.",
                    code="validation_error",
                )
            rec.status = item["status"]
            rec.note = str(item.get("note", "")).strip()
            rec.marked_by = ctx.user
            rec.marked_at = now
            rec.save(update_fields=["status", "note", "marked_by", "marked_at", "updated_at"])

            if rec.qr_checked_in and rec.status in {
                StudentAttendanceRecord.Status.PRESENT,
                StudentAttendanceRecord.Status.LATE,
            }:
                AttendanceQrCheckIn.objects.filter(
                    institute=ctx.institute, session=locked_reg.session, enrollment_id=enr_id
                ).update(verified_by_teacher=True)

        locked_reg.version += 1
        if client_op_id:
            locked_reg.last_sync_op_id = client_op_id
        locked_reg.save(update_fields=["version", "last_sync_op_id", "updated_at"])
        return locked_reg


@transaction.atomic
def finalize_session_register(
    *, ctx: RequestContext, session_id: UUID
) -> tuple[StudentAttendanceRegister, list[StudentAttendanceRecord]]:
    """Finalize the classroom attendance register (requires all students to be explicitly marked)."""
    assert ctx.institute is not None
    reg = get_or_open_session_register(ctx=ctx, session_id=session_id)

    with rls_tenant_context(ctx.institute.id):
        locked_reg = (
            StudentAttendanceRegister.objects.select_for_update(of=("self",))
            .select_related("session")
            .get(id=reg.id)
        )
        _assert_can_manage_session_register(ctx, locked_reg.session)

        if locked_reg.status == StudentAttendanceRegister.Status.FINALIZED:
            raise DomainError("Register is already finalized.", code="register_finalized")

        records = list(
            StudentAttendanceRecord.objects.select_related("student_profile").filter(
                institute=ctx.institute, register=locked_reg
            )
        )
        unmarked = [r for r in records if r.status == StudentAttendanceRecord.Status.UNMARKED]
        if unmarked:
            raise DomainError(
                f"{len(unmarked)} student(s) are still UNMARKED. Mark every student before finalizing.",
                code="unmarked_students_remaining",
            )

        locked_reg.status = StudentAttendanceRegister.Status.FINALIZED
        locked_reg.finalized_by = ctx.user
        locked_reg.finalized_at = timezone.now()
        locked_reg.version += 1
        locked_reg.save(update_fields=["status", "finalized_by", "finalized_at", "version", "updated_at"])

        absent_records = [r for r in records if r.status == StudentAttendanceRecord.Status.ABSENT]
        if absent_records:
            from modules.notifications.events import emit_student_absence_alerts

            emit_student_absence_alerts(absent_records)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="attendance.register.finalized",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentAttendanceRegister",
        target_id=locked_reg.id,
        metadata={
            "session_id": str(session_id),
            "total_students": len(records),
            "absent_count": len(absent_records),
        },
        ip_address=ctx.ip_address,
    )
    return locked_reg, absent_records


@transaction.atomic
def generate_rotating_qr_token(
    *, ctx: RequestContext, session_id: UUID, ttl_seconds: int = QR_TOKEN_DEFAULT_TTL_SECONDS
) -> tuple[AttendanceQrToken, str]:
    """Generate a rotating, short-lived, opaque QR token bound strictly to (institute, session)."""
    assert ctx.institute is not None
    if ttl_seconds < 15 or ttl_seconds > QR_TOKEN_MAX_TTL_SECONDS:
        raise DomainError(
            f"QR token TTL must be between 15 and {QR_TOKEN_MAX_TTL_SECONDS} seconds.",
            code="validation_error",
        )

    with rls_tenant_context(ctx.institute.id):
        sess = ClassSession.objects.filter(institute=ctx.institute, id=session_id).first()
        if sess is None:
            raise DomainError("Class session not found.", code="resource_not_found", status_code=404)
        _assert_can_manage_session_register(ctx, sess)
        if sess.status != ClassSession.Status.STARTED:
            raise DomainError(
                "QR check-in tokens can only be generated for STARTED class sessions.",
                code="invalid_state_transition",
            )

        # Rotate: deactivate previous QR tokens for this session
        AttendanceQrToken.objects.filter(
            institute=ctx.institute, session=sess, is_active=True
        ).update(is_active=False)

        raw_token = f"qr_{generate_opaque_token(24)}"
        tok = AttendanceQrToken.objects.create(
            institute=ctx.institute,
            session=sess,
            token_hash=hash_token(raw_token),
            is_active=True,
            expires_at=timezone.now() + timedelta(seconds=ttl_seconds),
            created_by=ctx.user,
        )
    return tok, raw_token


@transaction.atomic
def submit_student_qr_checkin(*, ctx: RequestContext, token: str) -> AttendanceQrCheckIn:
    """Record student QR check-in EVIDENCE only. Never automatically marks full attendance."""
    assert ctx.institute is not None and ctx.membership is not None
    if not is_student_context(ctx):
        raise DomainError(
            "Only an enrolled student may submit a QR check-in.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    clean_tok = token.strip()
    if not clean_tok:
        raise DomainError("QR token is required.", code="validation_error")

    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        qr = (
            AttendanceQrToken.objects.select_related("session")
            .filter(institute=ctx.institute, token_hash=hash_token(clean_tok))
            .first()
        )
        if qr is None or not qr.is_active or qr.expires_at <= now:
            raise DomainError(
                "QR check-in code is invalid or expired. Scan the current rotating code shown by your teacher.",
                code="qr_expired_or_invalid",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        sess = qr.session
        if sess.status != ClassSession.Status.STARTED:
            raise DomainError(
                "Check-in is only permitted while the class session is STARTED.",
                code="invalid_state_transition",
            )

        student = StudentProfile.objects.filter(
            institute=ctx.institute, membership=ctx.membership
        ).first()
        if student is None:
            raise DomainError("Student profile not found.", code="resource_not_found", status_code=404)

        enrollment = BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile=student,
            batch_id=sess.batch_id,
            status=BatchEnrollment.Status.ACTIVE,
        ).first()
        if enrollment is None:
            raise DomainError(
                "You are not actively enrolled in the batch for this class session.",
                code="unenrolled_student",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if AttendanceQrCheckIn.objects.filter(
            institute=ctx.institute, session=sess, student_profile=student
        ).exists():
            raise DomainError(
                "QR check-in has already been recorded for this class session.",
                code="duplicate_checkin",
                status_code=status.HTTP_409_CONFLICT,
            )

        try:
            ci = AttendanceQrCheckIn.objects.create(
                institute=ctx.institute,
                session=sess,
                qr_token=qr,
                enrollment=enrollment,
                student_profile=student,
                checked_in_at=now,
                verified_by_teacher=False,
            )
        except IntegrityError as exc:
            raise DomainError(
                "QR check-in already recorded.",
                code="duplicate_checkin",
                status_code=status.HTTP_409_CONFLICT,
            ) from exc

        # Attach check-in evidence to existing DRAFT register row WITHOUT changing status from UNMARKED
        StudentAttendanceRecord.objects.filter(
            institute=ctx.institute,
            session=sess,
            enrollment=enrollment,
            register__status=StudentAttendanceRegister.Status.DRAFT,
        ).update(qr_checked_in=True, qr_checked_in_at=now)

    return ci


# ---------------- 6.4 AUDITED STUDENT ATTENDANCE CORRECTIONS ---------------- #


@transaction.atomic
def request_student_attendance_correction(
    *,
    ctx: RequestContext,
    record_id: UUID,
    proposed_status: str,
    reason: str,
) -> StudentAttendanceCorrection:
    assert ctx.institute is not None
    require_staff_permission(ctx, "attendance.manage")
    if len(reason.strip()) < 3:
        raise DomainError("Provide a clear reason for attendance correction.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        rec = (
            StudentAttendanceRecord.objects.select_related("register__session")
            .filter(institute=ctx.institute, id=record_id)
            .first()
        )
        if rec is None:
            raise DomainError("Attendance record not found.", code="resource_not_found", status_code=404)
        _assert_can_manage_session_register(ctx, rec.register.session)

        if rec.register.status != StudentAttendanceRegister.Status.FINALIZED:
            raise DomainError(
                "Register is still DRAFT; edit the draft register directly instead of filing a correction.",
                code="invalid_state_transition",
            )
        if proposed_status == rec.status:
            raise DomainError("Proposed status matches current status.", code="validation_error")

        corr = StudentAttendanceCorrection.objects.create(
            institute=ctx.institute,
            record=rec,
            requested_by=ctx.user,
            original_status=rec.status,
            proposed_status=proposed_status,
            reason=reason.strip(),
            review_status=StudentAttendanceCorrection.ReviewStatus.PENDING,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="attendance.student_correction.requested",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentAttendanceCorrection",
        target_id=corr.id,
        reason=reason.strip(),
        metadata={"original_status": rec.status, "proposed_status": proposed_status},
        ip_address=ctx.ip_address,
    )
    return corr


@transaction.atomic
def review_student_attendance_correction(
    *,
    ctx: RequestContext,
    correction_id: UUID,
    approve: bool,
    review_note: str = "",
) -> StudentAttendanceCorrection:
    assert ctx.institute is not None
    require_staff_permission(ctx, "attendance.correction.approve")

    with rls_tenant_context(ctx.institute.id):
        corr = (
            StudentAttendanceCorrection.objects.select_for_update(of=("self",))
            .select_related("record__register")
            .filter(institute=ctx.institute, id=correction_id)
            .first()
        )
        if corr is None:
            raise DomainError("Correction request not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, corr.record.register.branch_id)

        if corr.requested_by_id == ctx.user.id:
            raise DomainError(
                "Self-approval of attendance corrections is not permitted.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if corr.review_status != StudentAttendanceCorrection.ReviewStatus.PENDING:
            raise DomainError("Correction has already been reviewed.", code="invalid_state_transition")

        now = timezone.now()
        corr.review_status = (
            StudentAttendanceCorrection.ReviewStatus.APPROVED
            if approve
            else StudentAttendanceCorrection.ReviewStatus.REJECTED
        )
        corr.reviewed_by = ctx.user
        corr.reviewed_at = now
        corr.review_note = review_note.strip()
        corr.final_status = corr.proposed_status if approve else corr.original_status
        corr.save(
            update_fields=[
                "review_status",
                "reviewed_by",
                "reviewed_at",
                "review_note",
                "final_status",
                "updated_at",
            ]
        )

        if approve:
            rec = StudentAttendanceRecord.objects.select_for_update().get(id=corr.record_id)
            rec.status = corr.proposed_status
            rec.marked_by = ctx.user
            rec.marked_at = now
            rec.save(update_fields=["status", "marked_by", "marked_at", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="attendance.student_correction.reviewed",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentAttendanceCorrection",
        target_id=corr.id,
        reason=review_note.strip(),
        metadata={
            "approved": approve,
            "original_status": corr.original_status,
            "final_status": corr.final_status,
        },
        ip_address=ctx.ip_address,
    )
    return corr
