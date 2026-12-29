from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from django.db import transaction
from django.db.models import Q, QuerySet
from django.utils import timezone
from rest_framework import status

from modules.academics.models import Batch, BatchEnrollment, Subject, TeacherAssignment
from modules.admissions.models import StudentProfile
from modules.assignments.models import (
    Assignment,
    AssignmentAttachment,
    Submission,
    SubmissionAttachment,
    SubmissionGradeEvent,
    SubmissionVersion,
)
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.content.models import FileAsset
from modules.notifications.events import emit_assignment_published, emit_submission_event
from modules.notifications.models import NotificationOutboxEvent
from modules.tenants.policies import (
    is_guardian_context,
    is_student_context,
    is_teacher_context,
    require_branch_access,
    require_staff_permission,
    require_verified_guardian_for_student,
)


def _teacher_assigned_batch_ids(ctx: RequestContext) -> set[UUID]:
    assert ctx.institute is not None and ctx.membership is not None
    return set(
        TeacherAssignment.objects.filter(
            institute=ctx.institute,
            teacher_membership=ctx.membership,
            status=TeacherAssignment.Status.ACTIVE,
        ).values_list("batch_id", flat=True)
    )


def scoped_assignments_queryset(ctx: RequestContext) -> QuerySet[Assignment]:
    assert ctx.institute is not None
    qs = (
        Assignment.objects.select_related(
            "branch", "course", "subject", "batch", "assigned_teacher__user", "created_by"
        )
        .prefetch_related("attachments__file_asset")
        .filter(institute=ctx.institute)
    )
    if is_student_context(ctx) and ctx.membership is not None:
        enr_batches = BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile__membership=ctx.membership,
            status__in=[BatchEnrollment.Status.ACTIVE, BatchEnrollment.Status.COMPLETED],
        ).values_list("batch_id", flat=True)
        return qs.filter(
            batch_id__in=enr_batches,
            status__in=[Assignment.Status.PUBLISHED, Assignment.Status.CLOSED],
        )
    if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
        assigned = _teacher_assigned_batch_ids(ctx)
        return qs.filter(Q(batch_id__in=assigned) | Q(created_by=ctx.user)).distinct()
    if not ctx.all_branches_access:
        return qs.filter(branch_id__in=ctx.allowed_branch_ids)
    return qs


@transaction.atomic
def create_assignment(
    *,
    ctx: RequestContext,
    batch_id: UUID,
    subject_id: UUID,
    title: str,
    due_at: datetime,
    description: str = "",
    chapter: str = "",
    topic: str = "",
    instructions: str = "",
    max_marks: Decimal | None = Decimal("10.00"),
    submission_format: str = Assignment.SubmissionFormat.BOTH,
    late_policy: str = Assignment.LatePolicy.ALLOW_FLAGGED,
    allow_resubmission: bool = True,
    max_submissions: int = 3,
    feedback_visibility: str = Assignment.FeedbackVisibility.AFTER_PUBLISH,
    attachment_file_ids: list[UUID] | None = None,
    publish_now: bool = False,
) -> Assignment:
    assert ctx.institute is not None and ctx.membership is not None
    require_staff_permission(ctx, "lms.content.manage")

    with rls_tenant_context(ctx.institute.id):
        batch = Batch.objects.select_related("branch", "course").filter(
            institute=ctx.institute, id=batch_id
        ).first()
        if batch is None:
            raise DomainError("Batch not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, batch.branch_id)

        if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
            if batch.id not in _teacher_assigned_batch_ids(ctx):
                raise DomainError(
                    "Teachers cannot assign homework to batches outside their active assignments.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        subject = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        if subject is None:
            raise DomainError("Subject not found.", code="resource_not_found", status_code=404)

        if max_marks is not None and max_marks <= Decimal("0.00"):
            raise DomainError("Maximum marks must be positive.", code="validation_error")

        # Validate prompt attachments belong to tenant & are CLEAN
        clean_files: list[FileAsset] = []
        for fid in attachment_file_ids or []:
            fa = FileAsset.objects.filter(institute=ctx.institute, id=fid).first()
            if fa is None:
                raise DomainError(
                    "Attachment file not found in this institute.",
                    code="tenant_access_denied",
                    status_code=403,
                )
            if not fa.is_downloadable:
                raise DomainError(
                    f"Attachment '{fa.original_filename}' must pass security validation (CLEAN) before attaching.",
                    code="file_not_clean",
                )
            clean_files.append(fa)

        now = timezone.now()
        assign = Assignment.objects.create(
            institute=ctx.institute,
            branch=batch.branch,
            course=batch.course,
            subject=subject,
            batch=batch,
            assigned_teacher=ctx.membership,
            title=title.strip(),
            description=description.strip(),
            chapter=chapter.strip(),
            topic=topic.strip(),
            instructions=instructions.strip(),
            due_at=due_at,
            max_marks=max_marks,
            submission_format=submission_format,
            late_policy=late_policy,
            allow_resubmission=allow_resubmission,
            max_submissions=max_submissions,
            feedback_visibility=feedback_visibility,
            status=Assignment.Status.PUBLISHED if publish_now else Assignment.Status.DRAFT,
            published_at=now if publish_now else None,
            created_by=ctx.user,
        )
        for fa in clean_files:
            AssignmentAttachment.objects.create(
                institute=ctx.institute, assignment=assign, file_asset=fa
            )
        if publish_now:
            emit_assignment_published(assign)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assignments.assignment.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Assignment",
        target_id=assign.id,
        metadata={"batch_id": str(batch.id), "status": assign.status},
        ip_address=ctx.ip_address,
    )
    return assign


@transaction.atomic
def transition_assignment_status(*, ctx: RequestContext, assignment_id: UUID, action: str) -> Assignment:
    assert ctx.institute is not None
    require_staff_permission(ctx, "lms.content.manage")
    now = timezone.now()

    with rls_tenant_context(ctx.institute.id):
        if not scoped_assignments_queryset(ctx).filter(id=assignment_id).exists():
            raise DomainError("Assignment not found.", code="resource_not_found", status_code=404)
        assign = Assignment.objects.select_for_update().get(institute=ctx.institute, id=assignment_id)

        if action == "publish":
            if assign.status != Assignment.Status.DRAFT:
                raise DomainError("Only DRAFT assignments can be published.", code="invalid_state_transition")
            assign.status = Assignment.Status.PUBLISHED
            assign.published_at = now
            assign.save(update_fields=["status", "published_at", "updated_at"])
            emit_assignment_published(assign)
        elif action == "close":
            if assign.status != Assignment.Status.PUBLISHED:
                raise DomainError("Only PUBLISHED assignments can be closed.", code="invalid_state_transition")
            assign.status = Assignment.Status.CLOSED
            assign.closed_at = now
            assign.save(update_fields=["status", "closed_at", "updated_at"])
        elif action == "archive":
            assign.status = Assignment.Status.ARCHIVED
            assign.save(update_fields=["status", "updated_at"])
        else:
            raise DomainError("Unsupported assignment action.", code="validation_error")

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action=f"assignments.assignment.{action}d",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Assignment",
        target_id=assign.id,
        ip_address=ctx.ip_address,
    )
    return assign


def _get_student_enrollment_for_assignment(
    ctx: RequestContext, assign: Assignment
) -> tuple[StudentProfile, BatchEnrollment]:
    assert ctx.institute is not None and ctx.membership is not None
    if not is_student_context(ctx):
        raise DomainError(
            "Only enrolled students may save or submit homework (guardians are read-only).",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    sp = StudentProfile.objects.filter(institute=ctx.institute, membership=ctx.membership).first()
    if sp is None:
        raise DomainError("Student profile not found.", code="permission_denied", status_code=403)
    enr = BatchEnrollment.objects.filter(
        institute=ctx.institute,
        student_profile=sp,
        batch=assign.batch,
        status=BatchEnrollment.Status.ACTIVE,
    ).first()
    if enr is None:
        raise DomainError(
            "You are not actively enrolled in the target batch for this assignment.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    return sp, enr


@transaction.atomic
def save_student_draft_submission(
    *, ctx: RequestContext, assignment_id: UUID, answer_text: str
) -> Submission:
    assert ctx.institute is not None
    with rls_tenant_context(ctx.institute.id):
        assign = Assignment.objects.filter(
            institute=ctx.institute, id=assignment_id, status=Assignment.Status.PUBLISHED
        ).first()
        if assign is None:
            raise DomainError("Published assignment not found.", code="resource_not_found", status_code=404)
        sp, enr = _get_student_enrollment_for_assignment(ctx, assign)
        sub, _ = Submission.objects.select_for_update().get_or_create(
            institute=ctx.institute,
            assignment=assign,
            student_profile=sp,
            defaults={"enrollment": enr, "status": Submission.Status.DRAFT},
        )
        sub.draft_answer_text = answer_text
        sub.save(update_fields=["draft_answer_text", "updated_at"])
        return sub


@transaction.atomic
def submit_student_assignment(
    *,
    ctx: RequestContext,
    assignment_id: UUID,
    idempotency_key: str,
    answer_text: str = "",
    attachment_file_ids: list[UUID] | None = None,
) -> tuple[Submission, SubmissionVersion]:
    """Idempotent, version-preserving homework submission with server-side deadline & attachment checks."""
    assert ctx.institute is not None
    clean_idem = idempotency_key.strip()
    if not clean_idem:
        raise DomainError("idempotency_key is required for homework submission.", code="validation_error")

    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        assign = Assignment.objects.select_related("batch").filter(
            institute=ctx.institute, id=assignment_id
        ).first()
        if assign is None:
            raise DomainError("Assignment not found.", code="resource_not_found", status_code=404)
        if assign.status != Assignment.Status.PUBLISHED:
            raise DomainError("Assignment is not accepting submissions.", code="invalid_state_transition")

        sp, enr = _get_student_enrollment_for_assignment(ctx, assign)

        sub, _ = Submission.objects.select_for_update().get_or_create(
            institute=ctx.institute,
            assignment=assign,
            student_profile=sp,
            defaults={"enrollment": enr, "status": Submission.Status.DRAFT},
        )

        # Idempotent retry protection: return existing version without duplicating!
        existing_ver = SubmissionVersion.objects.filter(
            institute=ctx.institute, submission=sub, idempotency_key=clean_idem
        ).first()
        if existing_ver is not None:
            return sub, existing_ver

        is_late = now > assign.due_at
        if is_late and assign.late_policy == Assignment.LatePolicy.REJECT:
            raise DomainError(
                "Submission deadline has passed and late submissions are disabled for this assignment.",
                code="deadline_passed",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if sub.current_version_number >= 1:
            if not assign.allow_resubmission and sub.status != Submission.Status.RETURNED:
                raise DomainError(
                    "Resubmission is not allowed for this assignment.",
                    code="resubmission_not_allowed",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            if sub.current_version_number >= assign.max_submissions:
                raise DomainError(
                    f"Maximum submission limit ({assign.max_submissions}) reached.",
                    code="submission_limit_reached",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        file_ids = attachment_file_ids or []
        if assign.submission_format == Assignment.SubmissionFormat.TEXT and not answer_text.strip():
            raise DomainError("Text answer is required.", code="validation_error")
        if assign.submission_format == Assignment.SubmissionFormat.FILE and not file_ids:
            raise DomainError("At least one validated file attachment is required.", code="validation_error")
        if not answer_text.strip() and not file_ids:
            raise DomainError("Provide answer text or at least one file attachment.", code="validation_error")

        # Validate student-uploaded attachments belong to this tenant, this student, and are CLEAN
        validated_files: list[FileAsset] = []
        for fid in file_ids:
            fa = FileAsset.objects.filter(institute=ctx.institute, id=fid).first()
            if fa is None:
                raise DomainError(
                    "Attachment not found in this institute.",
                    code="tenant_access_denied",
                    status_code=403,
                )
            if fa.uploaded_by_id != ctx.user.id:
                raise DomainError(
                    "Students may attach only files they uploaded themselves.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            if not fa.is_downloadable:
                raise DomainError(
                    f"Attachment '{fa.original_filename}' is '{fa.scan_status}' and cannot be submitted yet.",
                    code="file_not_clean",
                )
            validated_files.append(fa)

        next_ver_num = sub.current_version_number + 1
        ver = SubmissionVersion.objects.create(
            institute=ctx.institute,
            submission=sub,
            version_number=next_ver_num,
            answer_text=answer_text.strip(),
            idempotency_key=clean_idem,
            is_late=is_late,
            submitted_at=now,
            created_by=ctx.user,
        )
        for fa in validated_files:
            SubmissionAttachment.objects.create(
                institute=ctx.institute, submission_version=ver, file_asset=fa
            )

        sub.current_version_number = next_ver_num
        sub.draft_answer_text = answer_text.strip()
        sub.latest_submitted_at = now
        sub.is_late = is_late
        sub.status = Submission.Status.SUBMITTED
        # Reset published-feedback flag on resubmission so draft re-grading is not leaked early
        sub.feedback_published = False
        sub.save(
            update_fields=[
                "current_version_number",
                "draft_answer_text",
                "latest_submitted_at",
                "is_late",
                "status",
                "feedback_published",
                "updated_at",
            ]
        )

        emit_submission_event(
            submission=sub,
            event_type=NotificationOutboxEvent.EventType.SUBMISSION_CONFIRMED,
            idempotency_key=f"sub-confirmed-{ver.id}",
            in_app_title=f"Homework Submitted: {assign.title}",
            in_app_body=f"Submission v{next_ver_num} received{' (Late)' if is_late else ''}.",
            push_safe_title="Homework Submitted",
            push_safe_body="Your homework submission has been recorded. Open app for receipt.",
            include_guardians=False,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assignments.submission.submitted",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Submission",
        target_id=sub.id,
        metadata={"version": next_ver_num, "is_late": is_late},
        ip_address=ctx.ip_address,
    )
    return sub, ver


def _lock_submission_for_teacher_grading(ctx: RequestContext, submission_id: UUID) -> Submission:
    assert ctx.institute is not None
    require_staff_permission(ctx, "lms.content.manage")
    sub = (
        Submission.objects.select_for_update(of=("self",))
        .select_related("assignment__batch", "student_profile__membership")
        .filter(institute=ctx.institute, id=submission_id)
        .first()
    )
    if sub is None:
        raise DomainError("Submission not found.", code="resource_not_found", status_code=404)
    require_branch_access(ctx, sub.assignment.branch_id)
    if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
        if sub.assignment.batch_id not in _teacher_assigned_batch_ids(ctx):
            raise DomainError(
                "You can grade submissions only for your assigned batches.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
    return sub


@transaction.atomic
def grade_submission(
    *,
    ctx: RequestContext,
    submission_id: UUID,
    marks_obtained: Decimal | None,
    student_feedback: str = "",
    private_grader_notes: str = "",
    publish_feedback: bool = False,
) -> Submission:
    assert ctx.institute is not None
    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        sub = _lock_submission_for_teacher_grading(ctx, submission_id)
        if sub.current_version_number < 1:
            raise DomainError("Cannot grade an unsubmitted draft.", code="invalid_state_transition")
        if marks_obtained is not None:
            if marks_obtained < Decimal("0.00"):
                raise DomainError("Marks cannot be negative.", code="validation_error")
            if sub.assignment.max_marks is not None and marks_obtained > sub.assignment.max_marks:
                raise DomainError(
                    f"Marks ({marks_obtained}) cannot exceed maximum marks ({sub.assignment.max_marks}).",
                    code="validation_error",
                )

        latest_ver = sub.versions.order_by("-version_number").first()
        effective_publish = bool(
            publish_feedback
            or sub.assignment.feedback_visibility == Assignment.FeedbackVisibility.IMMEDIATE
        )

        sub.marks_obtained = marks_obtained
        sub.student_feedback = student_feedback.strip()
        sub.private_grader_notes = private_grader_notes.strip()
        sub.status = Submission.Status.GRADED
        sub.graded_by = ctx.user
        sub.graded_at = now
        if effective_publish:
            sub.feedback_published = True
            sub.feedback_published_at = now
        sub.save(
            update_fields=[
                "marks_obtained",
                "student_feedback",
                "private_grader_notes",
                "status",
                "graded_by",
                "graded_at",
                "feedback_published",
                "feedback_published_at",
                "updated_at",
            ]
        )

        ev = SubmissionGradeEvent.objects.create(
            institute=ctx.institute,
            submission=sub,
            submission_version=latest_ver,
            action=SubmissionGradeEvent.Action.GRADED,
            marks_obtained=marks_obtained,
            student_feedback=sub.student_feedback,
            private_grader_notes=sub.private_grader_notes,
            actor=ctx.user,
        )

        if effective_publish:
            emit_submission_event(
                submission=sub,
                event_type=NotificationOutboxEvent.EventType.ASSIGNMENT_GRADED,
                idempotency_key=f"sub-graded-{ev.id}",
                in_app_title=f"Homework Feedback Published: {sub.assignment.title}",
                in_app_body="Your teacher has graded your submission and published feedback.",
                push_safe_title="Homework Feedback Ready",
                push_safe_body="Homework feedback has been published. Open app to review.",
                include_guardians=True,
            )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assignments.submission.graded",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Submission",
        target_id=sub.id,
        metadata={"feedback_published": sub.feedback_published},
        ip_address=ctx.ip_address,
    )
    return sub


@transaction.atomic
def return_submission_for_correction(
    *, ctx: RequestContext, submission_id: UUID, student_feedback: str, private_grader_notes: str = ""
) -> Submission:
    assert ctx.institute is not None
    if not student_feedback.strip():
        raise DomainError("Provide feedback explaining required corrections.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        sub = _lock_submission_for_teacher_grading(ctx, submission_id)
        latest_ver = sub.versions.order_by("-version_number").first()
        sub.status = Submission.Status.RETURNED
        sub.student_feedback = student_feedback.strip()
        if private_grader_notes.strip():
            sub.private_grader_notes = private_grader_notes.strip()
        sub.feedback_published = True
        sub.feedback_published_at = timezone.now()
        sub.save(
            update_fields=[
                "status",
                "student_feedback",
                "private_grader_notes",
                "feedback_published",
                "feedback_published_at",
                "updated_at",
            ]
        )
        ev = SubmissionGradeEvent.objects.create(
            institute=ctx.institute,
            submission=sub,
            submission_version=latest_ver,
            action=SubmissionGradeEvent.Action.RETURNED,
            student_feedback=sub.student_feedback,
            private_grader_notes=sub.private_grader_notes,
            actor=ctx.user,
        )
        emit_submission_event(
            submission=sub,
            event_type=NotificationOutboxEvent.EventType.SUBMISSION_RETURNED,
            idempotency_key=f"sub-returned-{ev.id}",
            in_app_title=f"Resubmission Requested: {sub.assignment.title}",
            in_app_body="Your teacher returned this assignment with correction notes.",
            push_safe_title="Homework Returned",
            push_safe_body="A homework submission requires correction. Open app to view notes.",
            include_guardians=True,
        )
        return sub


@transaction.atomic
def publish_submission_feedback(*, ctx: RequestContext, submission_id: UUID) -> Submission:
    assert ctx.institute is not None
    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        sub = _lock_submission_for_teacher_grading(ctx, submission_id)
        if sub.status != Submission.Status.GRADED:
            raise DomainError("Submission must be GRADED before publishing feedback.", code="invalid_state_transition")
        sub.feedback_published = True
        sub.feedback_published_at = now
        sub.save(update_fields=["feedback_published", "feedback_published_at", "updated_at"])
        ev = SubmissionGradeEvent.objects.create(
            institute=ctx.institute,
            submission=sub,
            action=SubmissionGradeEvent.Action.FEEDBACK_PUBLISHED,
            marks_obtained=sub.marks_obtained,
            student_feedback=sub.student_feedback,
            actor=ctx.user,
        )
        emit_submission_event(
            submission=sub,
            event_type=NotificationOutboxEvent.EventType.ASSIGNMENT_GRADED,
            idempotency_key=f"sub-pubfb-{ev.id}",
            in_app_title=f"Homework Feedback Published: {sub.assignment.title}",
            in_app_body="Published marks and teacher feedback are now available.",
            push_safe_title="Homework Feedback Ready",
            push_safe_body="Homework feedback has been published. Open app to review.",
            include_guardians=True,
        )
        return sub


def get_guardian_ward_homework(*, ctx: RequestContext, student_membership_id: UUID) -> list[dict]:
    """Read-only verified-guardian summary of a linked child's homework (zero private notes)."""
    assert ctx.institute is not None
    if not is_guardian_context(ctx):
        raise DomainError("Guardian context required.", code="permission_denied", status_code=403)
    require_verified_guardian_for_student(ctx, student_membership_id)

    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        sp = StudentProfile.objects.filter(
            institute=ctx.institute, membership_id=student_membership_id
        ).first()
        if sp is None:
            return []
        enr_batches = list(
            BatchEnrollment.objects.filter(
                institute=ctx.institute,
                student_profile=sp,
                status__in=[BatchEnrollment.Status.ACTIVE, BatchEnrollment.Status.COMPLETED],
            ).values_list("batch_id", flat=True)
        )
        assignments = list(
            Assignment.objects.select_related("subject", "batch")
            .filter(
                institute=ctx.institute,
                batch_id__in=enr_batches,
                status__in=[Assignment.Status.PUBLISHED, Assignment.Status.CLOSED],
            )
            .order_by("-due_at")[:50]
        )
        subs_by_aid = {
            s.assignment_id: s
            for s in Submission.objects.filter(
                institute=ctx.institute, student_profile=sp, assignment__in=assignments
            )
        }
        rows: list[dict] = []
        for a in assignments:
            s = subs_by_aid.get(a.id)
            if s is None or s.current_version_number == 0:
                comp_status = "MISSING_OVERDUE" if now > a.due_at else "NOT_SUBMITTED"
            else:
                comp_status = s.status
            rows.append(
                {
                    "assignment_id": str(a.id),
                    "title": a.title,
                    "subject_name": a.subject.name,
                    "batch_name": a.batch.name,
                    "due_at": a.due_at.isoformat(),
                    "max_marks": str(a.max_marks) if a.max_marks is not None else None,
                    "completion_status": comp_status,
                    "is_late": s.is_late if s else (now > a.due_at),
                    "submitted_at": s.latest_submitted_at.isoformat() if (s and s.latest_submitted_at) else None,
                    "published_marks": (
                        str(s.marks_obtained)
                        if (s and s.feedback_published and s.marks_obtained is not None)
                        else None
                    ),
                    "published_feedback": (
                        s.student_feedback if (s and s.feedback_published) else ""
                    ),
                }
            )
        return rows
