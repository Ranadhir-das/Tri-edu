from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status

from modules.academics.models import (
    AcademicYear,
    Batch,
    BatchEnrollment,
    Classroom,
    ClassSession,
    ClassSessionHistory,
    Course,
    CourseSubject,
    Subject,
    TeacherAssignment,
    TeacherProfile,
    TeacherSubjectExpertise,
    TimetableException,
    TimetableSlot,
)
from modules.admissions.models import StudentProfile
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.tenants.models import Branch, InstituteMembership, Role
from modules.tenants.policies import (
    is_teacher_context,
    require_branch_access,
    require_staff_permission,
)

MAX_SESSION_DURATION_MINUTES = 8 * 60


# ---------------- F02: ACADEMIC CONFIGURATION ---------------- #


@transaction.atomic
def create_academic_year(
    *,
    ctx: RequestContext,
    code: str,
    name: str,
    start_date: date,
    end_date: date,
    status_val: str = AcademicYear.Status.ACTIVE,
) -> AcademicYear:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    if end_date <= start_date:
        raise DomainError(
            "Academic year end_date must be after start_date.",
            code="validation_error",
            field_errors={"end_date": ["Must be after start_date."]},
        )
    with rls_tenant_context(ctx.institute.id):
        try:
            ay = AcademicYear.objects.create(
                institute=ctx.institute,
                code=code.strip().upper(),
                name=name.strip(),
                start_date=start_date,
                end_date=end_date,
                status=status_val,
            )
        except IntegrityError as exc:
            raise DomainError(
                "An academic year with this code already exists.",
                code="validation_error",
                field_errors={"code": ["Code must be unique within the institute."]},
            ) from exc

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.academic_year.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="AcademicYear",
        target_id=ay.id,
        metadata={"code": ay.code},
        ip_address=ctx.ip_address,
    )
    return ay


@transaction.atomic
def update_academic_year(*, ctx: RequestContext, academic_year_id: UUID, data: dict[str, Any]) -> AcademicYear:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    with rls_tenant_context(ctx.institute.id):
        ay = AcademicYear.objects.filter(institute=ctx.institute, id=academic_year_id).first()
        if ay is None:
            raise DomainError("Academic year not found.", code="resource_not_found", status_code=404)
        for field in ("name", "start_date", "end_date", "status"):
            if field in data:
                setattr(ay, field, data[field])
        if ay.end_date <= ay.start_date:
            raise DomainError("end_date must be after start_date.", code="validation_error")
        ay.save()
    return ay


@transaction.atomic
def create_course(
    *,
    ctx: RequestContext,
    code: str,
    name: str,
    academic_level: str = "",
    description: str = "",
    status_val: str = Course.Status.ACTIVE,
    subject_ids: list[UUID] | None = None,
) -> Course:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    with rls_tenant_context(ctx.institute.id):
        try:
            course = Course.objects.create(
                institute=ctx.institute,
                code=code.strip().upper(),
                name=name.strip(),
                academic_level=academic_level.strip(),
                description=description.strip(),
                status=status_val,
            )
        except IntegrityError as exc:
            raise DomainError(
                "A course with this code already exists.",
                code="validation_error",
                field_errors={"code": ["Code must be unique within the institute."]},
            ) from exc

        if subject_ids:
            subjects = list(Subject.objects.filter(institute=ctx.institute, id__in=subject_ids))
            if len(subjects) != len(set(subject_ids)):
                raise DomainError("One or more subjects were not found in this institute.", code="validation_error")
            for order, subj in enumerate(subjects, start=1):
                CourseSubject.objects.get_or_create(
                    institute=ctx.institute,
                    course=course,
                    subject=subj,
                    defaults={"display_order": order},
                )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.course.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Course",
        target_id=course.id,
        metadata={"code": course.code},
        ip_address=ctx.ip_address,
    )
    return course


@transaction.atomic
def attach_subject_to_course(
    *, ctx: RequestContext, course_id: UUID, subject_id: UUID, is_mandatory: bool = True
) -> CourseSubject:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    with rls_tenant_context(ctx.institute.id):
        course = Course.objects.filter(institute=ctx.institute, id=course_id).first()
        subject = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        if course is None or subject is None:
            raise DomainError("Course or subject not found.", code="resource_not_found", status_code=404)
        cs, _ = CourseSubject.objects.update_or_create(
            institute=ctx.institute,
            course=course,
            subject=subject,
            defaults={"is_mandatory": is_mandatory},
        )
    return cs


@transaction.atomic
def create_subject(*, ctx: RequestContext, code: str, name: str) -> Subject:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    with rls_tenant_context(ctx.institute.id):
        try:
            subj = Subject.objects.create(
                institute=ctx.institute,
                code=code.strip().upper(),
                name=name.strip(),
                status=Subject.Status.ACTIVE,
            )
        except IntegrityError as exc:
            raise DomainError(
                "A subject with this code already exists.",
                code="validation_error",
                field_errors={"code": ["Subject code must be unique."]},
            ) from exc
    return subj


@transaction.atomic
def create_classroom(
    *,
    ctx: RequestContext,
    branch_id: UUID,
    code: str,
    name: str,
    capacity: int = 40,
    room_type: str = Classroom.RoomType.PHYSICAL,
) -> Classroom:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    require_branch_access(ctx, branch_id)
    if capacity <= 0:
        raise DomainError("Classroom capacity must be positive.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        branch = Branch.objects.filter(
            institute=ctx.institute, id=branch_id, status=Branch.Status.ACTIVE
        ).first()
        if branch is None:
            raise DomainError("Branch not found or inactive.", code="validation_error")
        try:
            room = Classroom.objects.create(
                institute=ctx.institute,
                branch=branch,
                code=code.strip().upper(),
                name=name.strip(),
                capacity=capacity,
                room_type=room_type,
                status=Classroom.Status.ACTIVE,
            )
        except IntegrityError as exc:
            raise DomainError(
                "A classroom with this code already exists in this branch.",
                code="validation_error",
                field_errors={"code": ["Classroom code must be unique per branch."]},
            ) from exc
    return room


@transaction.atomic
def create_batch(
    *,
    ctx: RequestContext,
    branch_id: UUID,
    academic_year_id: UUID,
    course_id: UUID,
    code: str,
    name: str,
    capacity: int,
    start_date: date,
    end_date: date,
    status_val: str = Batch.Status.ACTIVE,
) -> Batch:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    require_branch_access(ctx, branch_id)
    if capacity <= 0:
        raise DomainError("Batch capacity must be greater than zero.", code="validation_error")
    if end_date < start_date:
        raise DomainError("Batch end_date must be on or after start_date.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        branch = Branch.objects.filter(
            institute=ctx.institute, id=branch_id, status=Branch.Status.ACTIVE
        ).first()
        ay = AcademicYear.objects.filter(institute=ctx.institute, id=academic_year_id).first()
        course = Course.objects.filter(institute=ctx.institute, id=course_id).first()
        if branch is None or ay is None or course is None:
            raise DomainError(
                "Branch, academic year, or course not found in this institute.",
                code="validation_error",
            )
        try:
            batch = Batch.objects.create(
                institute=ctx.institute,
                branch=branch,
                academic_year=ay,
                course=course,
                code=code.strip().upper(),
                name=name.strip(),
                capacity=capacity,
                start_date=start_date,
                end_date=end_date,
                status=status_val,
            )
        except IntegrityError as exc:
            raise DomainError(
                "A batch with this code already exists in this institute.",
                code="validation_error",
                field_errors={"code": ["Batch code must be unique."]},
            ) from exc

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.batch.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Batch",
        target_id=batch.id,
        metadata={"code": batch.code, "capacity": batch.capacity},
        ip_address=ctx.ip_address,
    )
    return batch


# ---------------- F02: TEACHER PROFILES & ASSIGNMENTS ---------------- #


@transaction.atomic
def upsert_teacher_profile(
    *,
    ctx: RequestContext,
    membership_id: UUID,
    employee_code: str = "",
    qualification: str = "",
    specialization: str = "",
    bio: str = "",
    subject_ids: list[UUID] | None = None,
) -> TeacherProfile:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")

    with rls_tenant_context(ctx.institute.id):
        mem = (
            InstituteMembership.objects.select_related("role")
            .filter(
                institute=ctx.institute,
                id=membership_id,
                role__role_category__in=[Role.Category.TEACHER, Role.Category.TEACHING_ASSISTANT],
            )
            .first()
        )
        if mem is None:
            raise DomainError(
                "Target membership is not a Teacher or Teaching Assistant in this institute.",
                code="validation_error",
            )
        profile, _ = TeacherProfile.objects.update_or_create(
            institute=ctx.institute,
            membership=mem,
            defaults={
                "employee_code": employee_code.strip(),
                "qualification": qualification.strip(),
                "specialization": specialization.strip(),
                "bio": bio.strip(),
            },
        )
        if subject_ids is not None:
            subjects = list(Subject.objects.filter(institute=ctx.institute, id__in=subject_ids))
            if len(subjects) != len(set(subject_ids)):
                raise DomainError("Invalid subject IDs provided.", code="validation_error")
            TeacherSubjectExpertise.objects.filter(
                institute=ctx.institute, teacher_profile=profile
            ).delete()
            for subj in subjects:
                TeacherSubjectExpertise.objects.create(
                    institute=ctx.institute, teacher_profile=profile, subject=subj
                )
    return profile


@transaction.atomic
def assign_teacher_to_batch(
    *,
    ctx: RequestContext,
    teacher_membership_id: UUID,
    batch_id: UUID,
    subject_id: UUID,
    effective_from: date | None = None,
    effective_to: date | None = None,
    is_primary: bool = True,
) -> TeacherAssignment:
    """Assign a teacher to a batch + subject. Teachers CANNOT self-assign (`academics.manage` required)."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")

    eff_from = effective_from or date.today()
    if effective_to and effective_to < eff_from:
        raise DomainError("effective_to must be on or after effective_from.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        batch = Batch.objects.filter(institute=ctx.institute, id=batch_id).first()
        if batch is None:
            raise DomainError("Batch not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, batch.branch_id)

        subject = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        if subject is None:
            raise DomainError("Subject not found.", code="resource_not_found", status_code=404)

        teacher_mem = (
            InstituteMembership.objects.select_related("role")
            .filter(
                institute=ctx.institute,
                id=teacher_membership_id,
                status=InstituteMembership.Status.ACTIVE,
                role__role_category__in=[Role.Category.TEACHER, Role.Category.TEACHING_ASSISTANT],
            )
            .first()
        )
        if teacher_mem is None:
            raise DomainError(
                "Active Teacher or Teaching Assistant membership not found.",
                code="validation_error",
            )

        try:
            assignment = TeacherAssignment.objects.create(
                institute=ctx.institute,
                teacher_membership=teacher_mem,
                batch=batch,
                subject=subject,
                effective_from=eff_from,
                effective_to=effective_to,
                is_primary=is_primary,
                status=TeacherAssignment.Status.ACTIVE,
                assigned_by=ctx.user,
            )
        except IntegrityError as exc:
            raise DomainError(
                "This teacher already has an active assignment for this batch and subject.",
                code="duplicate_assignment",
            ) from exc

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.teacher.assigned",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="TeacherAssignment",
        target_id=assignment.id,
        metadata={
            "teacher_membership_id": str(teacher_mem.id),
            "batch_code": batch.code,
            "subject_code": subject.code,
        },
        ip_address=ctx.ip_address,
    )
    return assignment


@transaction.atomic
def end_teacher_assignment(*, ctx: RequestContext, assignment_id: UUID) -> TeacherAssignment:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    with rls_tenant_context(ctx.institute.id):
        assignment = (
            TeacherAssignment.objects.select_related("batch")
            .filter(institute=ctx.institute, id=assignment_id)
            .first()
        )
        if assignment is None:
            raise DomainError("Teacher assignment not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, assignment.batch.branch_id)
        assignment.status = TeacherAssignment.Status.ENDED
        assignment.effective_to = max(date.today(), assignment.effective_from)
        assignment.save(update_fields=["status", "effective_to", "updated_at"])
    return assignment


# ---------------- F02: CONCURRENCY-SAFE ENROLLMENT & HISTORICAL TRANSFERS ---------------- #


@transaction.atomic
def enroll_student_in_batch(
    *,
    ctx: RequestContext,
    student_profile_id: UUID,
    batch_id: UUID,
    effective_from: date | None = None,
) -> BatchEnrollment:
    """Concurrency-safe student batch enrollment locking the Batch row (`SELECT FOR UPDATE`)."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")

    eff_from = effective_from or date.today()
    with rls_tenant_context(ctx.institute.id):
        # Row-lock Batch to guarantee capacity check is strictly atomic under concurrency
        batch = (
            Batch.objects.select_for_update()
            .filter(institute=ctx.institute, id=batch_id)
            .first()
        )
        if batch is None:
            raise DomainError("Batch not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, batch.branch_id)
        if batch.status not in {Batch.Status.ACTIVE, Batch.Status.DRAFT}:
            raise DomainError(
                f"Cannot enroll students into a batch with status {batch.status}.",
                code="invalid_state_transition",
            )

        student = StudentProfile.objects.filter(
            institute=ctx.institute, id=student_profile_id
        ).first()
        if student is None:
            raise DomainError("Student profile not found.", code="resource_not_found", status_code=404)
        if student.status != StudentProfile.Status.ACTIVE:
            raise DomainError("Only ACTIVE students can be enrolled in a batch.", code="validation_error")

        if BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile=student,
            batch=batch,
            status=BatchEnrollment.Status.ACTIVE,
        ).exists():
            raise DomainError(
                "Student is already actively enrolled in this batch.",
                code="duplicate_enrollment",
            )

        active_count = BatchEnrollment.objects.filter(
            institute=ctx.institute, batch=batch, status=BatchEnrollment.Status.ACTIVE
        ).count()
        if active_count >= batch.capacity:
            raise DomainError(
                f"Batch '{batch.name}' is at full capacity ({batch.capacity}/{batch.capacity}).",
                code="batch_capacity_exceeded",
                status_code=status.HTTP_409_CONFLICT,
            )

        enrollment = BatchEnrollment.objects.create(
            institute=ctx.institute,
            student_profile=student,
            batch=batch,
            enrolled_on=date.today(),
            effective_from=eff_from,
            status=BatchEnrollment.Status.ACTIVE,
            enrolled_by=ctx.user,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.enrollment.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="BatchEnrollment",
        target_id=enrollment.id,
        metadata={"student_id": str(student.id), "batch_code": batch.code},
        ip_address=ctx.ip_address,
    )
    return enrollment


@transaction.atomic
def transfer_student_batch(
    *,
    ctx: RequestContext,
    enrollment_id: UUID,
    target_batch_id: UUID,
    reason: str,
    effective_date: date | None = None,
) -> tuple[BatchEnrollment, BatchEnrollment]:
    """Transfer student between batches preserving full historical attendance, marks, and fees.

    Fee Policy: Existing student fee agreements remain strictly unchanged on batch transfer;
    any fee difference requires an explicit Accountant review and agreement update.
    """
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    clean_reason = reason.strip()
    if len(clean_reason) < 3:
        raise DomainError(
            "Provide a clear transfer reason.",
            code="validation_error",
            field_errors={"reason": ["Reason is required."]},
        )

    tx_date = effective_date or date.today()
    with rls_tenant_context(ctx.institute.id):
        source = (
            BatchEnrollment.objects.select_for_update()
            .filter(institute=ctx.institute, id=enrollment_id)
            .first()
        )
        if source is None:
            raise DomainError("Enrollment not found.", code="resource_not_found", status_code=404)
        if source.status != BatchEnrollment.Status.ACTIVE:
            raise DomainError("Only ACTIVE enrollments can be transferred.", code="invalid_state_transition")
        if source.batch_id == target_batch_id:
            raise DomainError("Target batch must differ from the current batch.", code="validation_error")

        # Lock both batches in deterministic UUID order to avoid deadlocks under concurrent transfers
        lock_ids = sorted([source.batch_id, target_batch_id])
        locked_batches = {
            b.id: b
            for b in Batch.objects.select_for_update().filter(
                institute=ctx.institute, id__in=lock_ids
            )
        }
        src_batch = locked_batches.get(source.batch_id)
        dst_batch = locked_batches.get(target_batch_id)
        if src_batch is None or dst_batch is None:
            raise DomainError("Target batch not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, src_batch.branch_id)
        require_branch_access(ctx, dst_batch.branch_id)

        if dst_batch.status != Batch.Status.ACTIVE:
            raise DomainError("Target batch must be ACTIVE.", code="invalid_state_transition")

        active_dst = BatchEnrollment.objects.filter(
            institute=ctx.institute, batch=dst_batch, status=BatchEnrollment.Status.ACTIVE
        ).count()
        if active_dst >= dst_batch.capacity:
            raise DomainError(
                f"Target batch '{dst_batch.name}' is at full capacity ({dst_batch.capacity}).",
                code="batch_capacity_exceeded",
                status_code=status.HTTP_409_CONFLICT,
            )

        if BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile_id=source.student_profile_id,
            batch=dst_batch,
            status=BatchEnrollment.Status.ACTIVE,
        ).exists():
            raise DomainError("Student is already actively enrolled in the target batch.", code="duplicate_enrollment")

        source.status = BatchEnrollment.Status.TRANSFERRED_OUT
        source.effective_to = max(tx_date, source.effective_from)
        source.transfer_reason = clean_reason
        source.save(update_fields=["status", "effective_to", "transfer_reason", "updated_at"])

        new_enr = BatchEnrollment.objects.create(
            institute=ctx.institute,
            student_profile_id=source.student_profile_id,
            batch=dst_batch,
            enrolled_on=tx_date,
            effective_from=tx_date,
            status=BatchEnrollment.Status.ACTIVE,
            transferred_from=source,
            transfer_reason=clean_reason,
            fee_policy_note=(
                "Historical fee agreements preserved unchanged on transfer; "
                "Accountant must review any fee differential explicitly."
            ),
            enrolled_by=ctx.user,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.enrollment.transferred",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="BatchEnrollment",
        target_id=new_enr.id,
        reason=clean_reason,
        metadata={
            "source_enrollment_id": str(source.id),
            "from_batch": src_batch.code,
            "to_batch": dst_batch.code,
            "fees_unchanged": True,
        },
        ip_address=ctx.ip_address,
    )
    return source, new_enr


@transaction.atomic
def update_enrollment_status(
    *, ctx: RequestContext, enrollment_id: UUID, new_status: str, reason: str = ""
) -> BatchEnrollment:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    if new_status not in {BatchEnrollment.Status.WITHDRAWN, BatchEnrollment.Status.COMPLETED}:
        raise DomainError(
            "Use WITHDRAWN or COMPLETED (or the transfer endpoint for batch transfers).",
            code="validation_error",
        )
    with rls_tenant_context(ctx.institute.id):
        enr = (
            BatchEnrollment.objects.select_for_update(of=("self",))
            .select_related("batch")
            .filter(institute=ctx.institute, id=enrollment_id)
            .first()
        )
        if enr is None:
            raise DomainError("Enrollment not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, enr.batch.branch_id)
        if enr.status != BatchEnrollment.Status.ACTIVE:
            raise DomainError("Only ACTIVE enrollments can change status.", code="invalid_state_transition")
        enr.status = new_status
        enr.effective_to = max(date.today(), enr.effective_from)
        enr.transfer_reason = reason.strip()
        enr.save(update_fields=["status", "effective_to", "transfer_reason", "updated_at"])
    return enr


# ---------------- F03: TIMETABLE & TRANSACTION-SAFE CONFLICT DETECTION ---------------- #


def _lock_scheduling_resources(
    *,
    institute_id: UUID,
    batch_id: UUID,
    teacher_membership_id: UUID,
    classroom_id: UUID | None,
) -> None:
    """Acquire deterministic row locks on Batch, Teacher membership, and Classroom to serialize conflict checks."""
    list(Batch.objects.select_for_update().filter(institute_id=institute_id, id=batch_id))
    list(
        InstituteMembership.objects.select_for_update().filter(
            institute_id=institute_id, id=teacher_membership_id
        )
    )
    if classroom_id is not None:
        list(Classroom.objects.select_for_update().filter(institute_id=institute_id, id=classroom_id))


def _assert_no_timetable_conflicts(
    *,
    institute_id: UUID,
    day_of_week: int,
    start_time: time,
    end_time: time,
    effective_from: date,
    effective_to: date | None,
    batch_id: UUID,
    teacher_membership_id: UUID,
    classroom_id: UUID | None,
    exclude_slot_id: UUID | None = None,
) -> None:
    base = TimetableSlot.objects.filter(
        institute_id=institute_id,
        status=TimetableSlot.Status.ACTIVE,
        day_of_week=day_of_week,
        start_time__lt=end_time,
        end_time__gt=start_time,
    )
    if exclude_slot_id is not None:
        base = base.exclude(id=exclude_slot_id)

    # Effective date-range overlap check
    date_q = Q(effective_to__isnull=True) | Q(effective_to__gte=effective_from)
    if effective_to is not None:
        date_q &= Q(effective_from__lte=effective_to)
    overlapping = base.filter(date_q)

    if overlapping.filter(teacher_membership_id=teacher_membership_id).exists():
        raise DomainError(
            "Schedule conflict: selected teacher already has an overlapping timetable slot.",
            code="schedule_conflict",
            status_code=status.HTTP_409_CONFLICT,
            field_errors={"teacher_membership_id": ["Teacher schedule overlap detected."]},
        )
    if overlapping.filter(batch_id=batch_id).exists():
        raise DomainError(
            "Schedule conflict: selected batch already has an overlapping timetable slot.",
            code="schedule_conflict",
            status_code=status.HTTP_409_CONFLICT,
            field_errors={"batch_id": ["Batch schedule overlap detected."]},
        )
    if classroom_id is not None and overlapping.filter(classroom_id=classroom_id).exists():
        raise DomainError(
            "Schedule conflict: selected classroom is already booked during this time.",
            code="schedule_conflict",
            status_code=status.HTTP_409_CONFLICT,
            field_errors={"classroom_id": ["Classroom overlap detected."]},
        )


@transaction.atomic
def create_timetable_slot(
    *,
    ctx: RequestContext,
    batch_id: UUID,
    subject_id: UUID,
    teacher_membership_id: UUID,
    day_of_week: int,
    start_time: time,
    end_time: time,
    effective_from: date,
    effective_to: date | None = None,
    classroom_id: UUID | None = None,
    teaching_mode: str = TimetableSlot.TeachingMode.PHYSICAL,
) -> TimetableSlot:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")

    if end_time <= start_time:
        raise DomainError("end_time must be after start_time.", code="validation_error")
    duration_mins = (
        datetime.combine(date.today(), end_time) - datetime.combine(date.today(), start_time)
    ).total_seconds() / 60
    if duration_mins <= 0 or duration_mins > MAX_SESSION_DURATION_MINUTES:
        raise DomainError(
            f"Class duration must be between 1 and {MAX_SESSION_DURATION_MINUTES} minutes.",
            code="validation_error",
        )
    if teaching_mode == TimetableSlot.TeachingMode.PHYSICAL and classroom_id is None:
        raise DomainError(
            "A classroom is required for PHYSICAL classes.",
            code="validation_error",
            field_errors={"classroom_id": ["Classroom is required for physical mode."]},
        )

    with rls_tenant_context(ctx.institute.id):
        batch = Batch.objects.filter(institute=ctx.institute, id=batch_id).first()
        if batch is None:
            raise DomainError("Batch not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, batch.branch_id)

        subject = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        if subject is None:
            raise DomainError("Subject not found.", code="resource_not_found", status_code=404)

        teacher = (
            InstituteMembership.objects.select_related("role")
            .filter(
                institute=ctx.institute,
                id=teacher_membership_id,
                status=InstituteMembership.Status.ACTIVE,
                role__role_category__in=[Role.Category.TEACHER, Role.Category.TEACHING_ASSISTANT],
            )
            .first()
        )
        if teacher is None:
            raise DomainError("Active teacher membership not found.", code="validation_error")

        classroom = None
        if classroom_id is not None:
            classroom = Classroom.objects.filter(
                institute=ctx.institute,
                id=classroom_id,
                branch_id=batch.branch_id,
                status=Classroom.Status.ACTIVE,
            ).first()
            if classroom is None:
                raise DomainError(
                    "Classroom not found in the batch's branch.",
                    code="validation_error",
                    field_errors={"classroom_id": ["Must belong to the same branch as the batch."]},
                )

        _lock_scheduling_resources(
            institute_id=ctx.institute.id,
            batch_id=batch.id,
            teacher_membership_id=teacher.id,
            classroom_id=classroom.id if classroom else None,
        )
        _assert_no_timetable_conflicts(
            institute_id=ctx.institute.id,
            day_of_week=day_of_week,
            start_time=start_time,
            end_time=end_time,
            effective_from=effective_from,
            effective_to=effective_to,
            batch_id=batch.id,
            teacher_membership_id=teacher.id,
            classroom_id=classroom.id if classroom else None,
        )

        slot = TimetableSlot.objects.create(
            institute=ctx.institute,
            branch_id=batch.branch_id,
            batch=batch,
            subject=subject,
            teacher_membership=teacher,
            classroom=classroom,
            day_of_week=day_of_week,
            start_time=start_time,
            end_time=end_time,
            effective_from=effective_from,
            effective_to=effective_to,
            teaching_mode=teaching_mode,
            status=TimetableSlot.Status.ACTIVE,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.timetable_slot.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="TimetableSlot",
        target_id=slot.id,
        metadata={"batch_code": batch.code, "day_of_week": day_of_week, "mode": teaching_mode},
        ip_address=ctx.ip_address,
    )
    return slot


@transaction.atomic
def create_timetable_exception(
    *,
    ctx: RequestContext,
    exception_date: date,
    exception_type: str,
    reason: str,
    branch_id: UUID | None = None,
    batch_id: UUID | None = None,
) -> TimetableException:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    if branch_id is not None:
        require_branch_access(ctx, branch_id)

    with rls_tenant_context(ctx.institute.id):
        branch = (
            Branch.objects.filter(institute=ctx.institute, id=branch_id).first()
            if branch_id
            else None
        )
        batch = (
            Batch.objects.filter(institute=ctx.institute, id=batch_id).first()
            if batch_id
            else None
        )
        if branch_id and branch is None:
            raise DomainError("Branch not found.", code="validation_error")
        if batch_id and batch is None:
            raise DomainError("Batch not found.", code="validation_error")
        if batch is not None:
            require_branch_access(ctx, batch.branch_id)
            branch = batch.branch

        exc_obj = TimetableException.objects.create(
            institute=ctx.institute,
            branch=branch,
            batch=batch,
            exception_date=exception_date,
            exception_type=exception_type,
            reason=reason.strip(),
        )
    return exc_obj


def _assert_no_session_conflicts(
    *,
    institute_id: UUID,
    scheduled_start_at: datetime,
    scheduled_end_at: datetime,
    batch_id: UUID,
    effective_teacher_id: UUID,
    classroom_id: UUID | None,
    exclude_session_id: UUID | None = None,
) -> None:
    if scheduled_end_at <= scheduled_start_at:
        raise DomainError("Session end time must be after start time.", code="validation_error")
    dur = (scheduled_end_at - scheduled_start_at).total_seconds() / 60
    if dur <= 0 or dur > MAX_SESSION_DURATION_MINUTES:
        raise DomainError(
            f"Session duration must be between 1 and {MAX_SESSION_DURATION_MINUTES} minutes.",
            code="validation_error",
        )

    qs = ClassSession.objects.filter(
        institute_id=institute_id,
        scheduled_start_at__lt=scheduled_end_at,
        scheduled_end_at__gt=scheduled_start_at,
    ).exclude(status=ClassSession.Status.CANCELLED)
    if exclude_session_id is not None:
        qs = qs.exclude(id=exclude_session_id)

    # Check teacher conflict (accounting for primary teacher when no substitute OR active substitute)
    teacher_conflict = qs.filter(
        Q(substitute_teacher_membership_id=effective_teacher_id)
        | (Q(substitute_teacher_membership__isnull=True) & Q(teacher_membership_id=effective_teacher_id))
    ).exists()
    if teacher_conflict:
        raise DomainError(
            "Session conflict: teacher already has an overlapping class session.",
            code="schedule_conflict",
            status_code=status.HTTP_409_CONFLICT,
        )
    if qs.filter(batch_id=batch_id).exists():
        raise DomainError(
            "Session conflict: batch already has an overlapping class session.",
            code="schedule_conflict",
            status_code=status.HTTP_409_CONFLICT,
        )
    if classroom_id is not None and qs.filter(classroom_id=classroom_id).exists():
        raise DomainError(
            "Session conflict: classroom is already allocated during this time window.",
            code="schedule_conflict",
            status_code=status.HTTP_409_CONFLICT,
        )


@transaction.atomic
def create_class_session(
    *,
    ctx: RequestContext,
    batch_id: UUID,
    subject_id: UUID,
    teacher_membership_id: UUID,
    scheduled_start_at: datetime,
    scheduled_end_at: datetime,
    classroom_id: UUID | None = None,
    teaching_mode: str = TimetableSlot.TeachingMode.PHYSICAL,
    topic: str = "",
    timetable_slot_id: UUID | None = None,
) -> ClassSession:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")

    if timezone.is_naive(scheduled_start_at) or timezone.is_naive(scheduled_end_at):
        raise DomainError("Session timestamps must be timezone-aware.", code="validation_error")

    start_utc = scheduled_start_at.astimezone(ZoneInfo("UTC"))
    end_utc = scheduled_end_at.astimezone(ZoneInfo("UTC"))

    with rls_tenant_context(ctx.institute.id):
        batch = Batch.objects.filter(institute=ctx.institute, id=batch_id).first()
        if batch is None:
            raise DomainError("Batch not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, batch.branch_id)

        subject = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        teacher = InstituteMembership.objects.filter(
            institute=ctx.institute,
            id=teacher_membership_id,
            status=InstituteMembership.Status.ACTIVE,
            role__role_category__in=[Role.Category.TEACHER, Role.Category.TEACHING_ASSISTANT],
        ).first()
        if subject is None or teacher is None:
            raise DomainError("Subject or active teacher not found.", code="validation_error")

        classroom = None
        if classroom_id is not None:
            classroom = Classroom.objects.filter(
                institute=ctx.institute, id=classroom_id, branch_id=batch.branch_id
            ).first()
            if classroom is None:
                raise DomainError("Classroom not found in batch's branch.", code="validation_error")

        _lock_scheduling_resources(
            institute_id=ctx.institute.id,
            batch_id=batch.id,
            teacher_membership_id=teacher.id,
            classroom_id=classroom.id if classroom else None,
        )
        _assert_no_session_conflicts(
            institute_id=ctx.institute.id,
            scheduled_start_at=start_utc,
            scheduled_end_at=end_utc,
            batch_id=batch.id,
            effective_teacher_id=teacher.id,
            classroom_id=classroom.id if classroom else None,
        )

        session = ClassSession.objects.create(
            institute=ctx.institute,
            branch_id=batch.branch_id,
            batch=batch,
            subject=subject,
            timetable_slot_id=timetable_slot_id,
            teacher_membership=teacher,
            classroom=classroom,
            teaching_mode=teaching_mode,
            scheduled_start_at=start_utc,
            scheduled_end_at=end_utc,
            status=ClassSession.Status.SCHEDULED,
            topic=topic.strip(),
            created_by=ctx.user,
        )
        ClassSessionHistory.objects.create(
            institute=ctx.institute,
            session=session,
            actor=ctx.user,
            event_type=ClassSessionHistory.EventType.CREATED,
            new_start_at=start_utc,
            new_end_at=end_utc,
            reason="Scheduled",
        )

    return session


@transaction.atomic
def generate_sessions_from_timetable(
    *,
    ctx: RequestContext,
    start_date: date,
    end_date: date,
    batch_id: UUID | None = None,
) -> list[ClassSession]:
    """Generate concrete UTC ClassSessions from weekly TimetableSlots, skipping holidays/exceptions."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    if end_date < start_date or (end_date - start_date).days > 62:
        raise DomainError(
            "Session generation range must be between 1 and 62 days.",
            code="validation_error",
        )

    inst_tz = ZoneInfo(ctx.institute.timezone or "Asia/Kolkata")
    created: list[ClassSession] = []

    with rls_tenant_context(ctx.institute.id):
        slots_qs = TimetableSlot.objects.select_related("batch").filter(
            institute=ctx.institute, status=TimetableSlot.Status.ACTIVE
        )
        if batch_id is not None:
            slots_qs = slots_qs.filter(batch_id=batch_id)
        if not ctx.all_branches_access:
            slots_qs = slots_qs.filter(branch_id__in=ctx.allowed_branch_ids)

        slots = list(slots_qs)
        exceptions = list(
            TimetableException.objects.filter(
                institute=ctx.institute,
                exception_date__gte=start_date,
                exception_date__lte=end_date,
                exception_type__in=[
                    TimetableException.ExceptionType.HOLIDAY,
                    TimetableException.ExceptionType.CANCELLED_DAY,
                ],
            )
        )

        cur_day = start_date
        while cur_day <= end_date:
            dow = cur_day.weekday()
            for slot in slots:
                if slot.day_of_week != dow:
                    continue
                if slot.effective_from > cur_day:
                    continue
                if slot.effective_to and slot.effective_to < cur_day:
                    continue
                # Check if holiday/exception applies to institute, branch, or batch
                blocked = any(
                    ex.exception_date == cur_day
                    and (ex.branch_id is None or ex.branch_id == slot.branch_id)
                    and (ex.batch_id is None or ex.batch_id == slot.batch_id)
                    for ex in exceptions
                )
                if blocked:
                    continue

                local_start = datetime.combine(cur_day, slot.start_time, tzinfo=inst_tz)
                local_end = datetime.combine(cur_day, slot.end_time, tzinfo=inst_tz)
                start_utc = local_start.astimezone(ZoneInfo("UTC"))
                end_utc = local_end.astimezone(ZoneInfo("UTC"))

                # Idempotently skip if already generated for this slot & start time
                if ClassSession.objects.filter(
                    institute=ctx.institute,
                    timetable_slot=slot,
                    scheduled_start_at=start_utc,
                ).exists():
                    continue

                _lock_scheduling_resources(
                    institute_id=ctx.institute.id,
                    batch_id=slot.batch_id,
                    teacher_membership_id=slot.teacher_membership_id,
                    classroom_id=slot.classroom_id,
                )
                _assert_no_session_conflicts(
                    institute_id=ctx.institute.id,
                    scheduled_start_at=start_utc,
                    scheduled_end_at=end_utc,
                    batch_id=slot.batch_id,
                    effective_teacher_id=slot.teacher_membership_id,
                    classroom_id=slot.classroom_id,
                )
                sess = ClassSession.objects.create(
                    institute=ctx.institute,
                    branch_id=slot.branch_id,
                    batch_id=slot.batch_id,
                    subject_id=slot.subject_id,
                    timetable_slot=slot,
                    teacher_membership_id=slot.teacher_membership_id,
                    classroom_id=slot.classroom_id,
                    teaching_mode=slot.teaching_mode,
                    scheduled_start_at=start_utc,
                    scheduled_end_at=end_utc,
                    status=ClassSession.Status.SCHEDULED,
                    created_by=ctx.user,
                )
                ClassSessionHistory.objects.create(
                    institute=ctx.institute,
                    session=sess,
                    actor=ctx.user,
                    event_type=ClassSessionHistory.EventType.CREATED,
                    new_start_at=start_utc,
                    new_end_at=end_utc,
                    reason="Generated from weekly timetable",
                )
                created.append(sess)
            cur_day += timedelta(days=1)

    return created


@transaction.atomic
def reschedule_class_session(
    *,
    ctx: RequestContext,
    session_id: UUID,
    new_start_at: datetime,
    new_end_at: datetime,
    reason: str,
    classroom_id: UUID | None = None,
) -> ClassSession:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")
    if timezone.is_naive(new_start_at) or timezone.is_naive(new_end_at):
        raise DomainError("Timestamps must be timezone-aware.", code="validation_error")

    start_utc = new_start_at.astimezone(ZoneInfo("UTC"))
    end_utc = new_end_at.astimezone(ZoneInfo("UTC"))

    with rls_tenant_context(ctx.institute.id):
        sess = (
            ClassSession.objects.select_for_update()
            .filter(institute=ctx.institute, id=session_id)
            .first()
        )
        if sess is None:
            raise DomainError("Class session not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, sess.branch_id)
        if sess.status != ClassSession.Status.SCHEDULED:
            raise DomainError(
                f"Only SCHEDULED sessions can be rescheduled (current: {sess.status}).",
                code="invalid_state_transition",
            )

        target_classroom_id = classroom_id if classroom_id is not None else sess.classroom_id
        if classroom_id is not None:
            if not Classroom.objects.filter(
                institute=ctx.institute, id=classroom_id, branch_id=sess.branch_id
            ).exists():
                raise DomainError("Target classroom not found in branch.", code="validation_error")

        _lock_scheduling_resources(
            institute_id=ctx.institute.id,
            batch_id=sess.batch_id,
            teacher_membership_id=sess.effective_teacher_membership_id,
            classroom_id=target_classroom_id,
        )
        _assert_no_session_conflicts(
            institute_id=ctx.institute.id,
            scheduled_start_at=start_utc,
            scheduled_end_at=end_utc,
            batch_id=sess.batch_id,
            effective_teacher_id=sess.effective_teacher_membership_id,
            classroom_id=target_classroom_id,
            exclude_session_id=sess.id,
        )

        prev_start, prev_end = sess.scheduled_start_at, sess.scheduled_end_at
        sess.scheduled_start_at = start_utc
        sess.scheduled_end_at = end_utc
        sess.classroom_id = target_classroom_id
        sess.reschedule_count += 1
        sess.save(
            update_fields=[
                "scheduled_start_at",
                "scheduled_end_at",
                "classroom",
                "reschedule_count",
                "updated_at",
            ]
        )

        ClassSessionHistory.objects.create(
            institute=ctx.institute,
            session=sess,
            actor=ctx.user,
            event_type=ClassSessionHistory.EventType.RESCHEDULED,
            previous_start_at=prev_start,
            previous_end_at=prev_end,
            new_start_at=start_utc,
            new_end_at=end_utc,
            reason=reason.strip() or "Rescheduled",
        )
        from modules.notifications.events import emit_session_schedule_change

        emit_session_schedule_change(sess, cancelled=False, reason=reason.strip())

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.session.rescheduled",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="ClassSession",
        target_id=sess.id,
        reason=reason.strip(),
        ip_address=ctx.ip_address,
    )
    return sess


@transaction.atomic
def assign_substitute_teacher(
    *,
    ctx: RequestContext,
    session_id: UUID,
    substitute_teacher_membership_id: UUID,
    reason: str,
) -> ClassSession:
    assert ctx.institute is not None
    require_staff_permission(ctx, "academics.manage")

    with rls_tenant_context(ctx.institute.id):
        sess = (
            ClassSession.objects.select_for_update()
            .filter(institute=ctx.institute, id=session_id)
            .first()
        )
        if sess is None:
            raise DomainError("Class session not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, sess.branch_id)
        if sess.status != ClassSession.Status.SCHEDULED:
            raise DomainError("Substitute can only be assigned to SCHEDULED sessions.", code="invalid_state_transition")

        sub = InstituteMembership.objects.filter(
            institute=ctx.institute,
            id=substitute_teacher_membership_id,
            status=InstituteMembership.Status.ACTIVE,
            role__role_category__in=[Role.Category.TEACHER, Role.Category.TEACHING_ASSISTANT],
        ).first()
        if sub is None:
            raise DomainError("Active substitute teacher membership not found.", code="validation_error")

        _lock_scheduling_resources(
            institute_id=ctx.institute.id,
            batch_id=sess.batch_id,
            teacher_membership_id=sub.id,
            classroom_id=sess.classroom_id,
        )
        _assert_no_session_conflicts(
            institute_id=ctx.institute.id,
            scheduled_start_at=sess.scheduled_start_at,
            scheduled_end_at=sess.scheduled_end_at,
            batch_id=sess.batch_id,
            effective_teacher_id=sub.id,
            classroom_id=sess.classroom_id,
            exclude_session_id=sess.id,
        )

        sess.substitute_teacher_membership = sub
        sess.save(update_fields=["substitute_teacher_membership", "updated_at"])
        ClassSessionHistory.objects.create(
            institute=ctx.institute,
            session=sess,
            actor=ctx.user,
            event_type=ClassSessionHistory.EventType.SUBSTITUTE_ASSIGNED,
            reason=reason.strip() or "Substitute assigned",
            metadata={"substitute_teacher_membership_id": str(sub.id)},
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="academics.session.substitute_assigned",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="ClassSession",
        target_id=sess.id,
        reason=reason.strip(),
        ip_address=ctx.ip_address,
    )
    return sess


def _assert_can_conduct_session(ctx: RequestContext, sess: ClassSession) -> None:
    if ctx.has_permission("academics.manage"):
        require_branch_access(ctx, sess.branch_id)
        return
    if is_teacher_context(ctx) and ctx.membership is not None:
        if sess.effective_teacher_membership_id == ctx.membership.id:
            return
    raise DomainError(
        "Only the assigned teacher or an academic administrator may conduct this session.",
        code="permission_denied",
        status_code=status.HTTP_403_FORBIDDEN,
    )


@transaction.atomic
def transition_class_session(
    *,
    ctx: RequestContext,
    session_id: UUID,
    action: str,
    notes: str = "",
    reason: str = "",
) -> ClassSession:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        sess = (
            ClassSession.objects.select_for_update()
            .filter(institute=ctx.institute, id=session_id)
            .first()
        )
        if sess is None:
            raise DomainError("Class session not found.", code="resource_not_found", status_code=404)

        now = timezone.now()
        if action == "start":
            _assert_can_conduct_session(ctx, sess)
            if sess.status != ClassSession.Status.SCHEDULED:
                raise DomainError(
                    f"Cannot start session in status {sess.status}.",
                    code="invalid_state_transition",
                )
            sess.status = ClassSession.Status.STARTED
            sess.actual_start_at = now
            if notes.strip():
                sess.session_notes = notes.strip()
            sess.save(update_fields=["status", "actual_start_at", "session_notes", "updated_at"])
            ev_type = ClassSessionHistory.EventType.STARTED

        elif action == "complete":
            _assert_can_conduct_session(ctx, sess)
            if sess.status != ClassSession.Status.STARTED:
                raise DomainError(
                    f"Only STARTED sessions can be completed (current: {sess.status}).",
                    code="invalid_state_transition",
                )
            sess.status = ClassSession.Status.COMPLETED
            sess.actual_end_at = now
            if notes.strip():
                sess.session_notes = notes.strip()
            sess.save(update_fields=["status", "actual_end_at", "session_notes", "updated_at"])
            ev_type = ClassSessionHistory.EventType.COMPLETED

        elif action == "cancel":
            require_staff_permission(ctx, "academics.manage")
            require_branch_access(ctx, sess.branch_id)
            if sess.status != ClassSession.Status.SCHEDULED:
                raise DomainError(
                    f"Only SCHEDULED sessions can be cancelled (current: {sess.status}).",
                    code="invalid_state_transition",
                )
            clean_reason = reason.strip()
            if len(clean_reason) < 3:
                raise DomainError(
                    "Provide a cancellation reason.",
                    code="validation_error",
                    field_errors={"reason": ["Cancellation reason is required."]},
                )
            sess.status = ClassSession.Status.CANCELLED
            sess.cancellation_reason = clean_reason
            sess.save(update_fields=["status", "cancellation_reason", "updated_at"])
            ev_type = ClassSessionHistory.EventType.CANCELLED
            from modules.notifications.events import emit_session_schedule_change

            emit_session_schedule_change(sess, cancelled=True, reason=clean_reason)
        else:
            raise DomainError("Unsupported session action.", code="validation_error")

        ClassSessionHistory.objects.create(
            institute=ctx.institute,
            session=sess,
            actor=ctx.user,
            event_type=ev_type,
            reason=reason.strip() or notes.strip(),
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action=f"academics.session.{action}",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="ClassSession",
        target_id=sess.id,
        reason=reason.strip(),
        ip_address=ctx.ip_address,
    )
    return sess
