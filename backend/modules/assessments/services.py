from __future__ import annotations

import random
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any
from uuid import UUID, uuid4

from django.db import transaction
from django.db.models import Q, QuerySet
from django.utils import timezone
from rest_framework import status

from modules.academics.models import Batch, BatchEnrollment, Course, Subject, TeacherAssignment
from modules.admissions.models import StudentProfile
from modules.assessments.models import (
    AttemptAnswer,
    AttemptEvent,
    Exam,
    ExamAccommodation,
    ExamAttempt,
    ExamAudience,
    ExamItem,
    ExamResult,
    ExamVersion,
    ExamVersionItem,
    ManualGradingRecord,
    Question,
    QuestionBank,
    QuestionVersion,
    ResultPublication,
    ResultRevision,
)
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.content.models import FileAsset
from modules.notifications.events import emit_result_published_event
from modules.tenants.models import Branch
from modules.tenants.policies import (
    is_guardian_context,
    is_student_context,
    is_teacher_context,
    require_branch_access,
    require_staff_permission,
    require_verified_guardian_for_student,
)

DESCRIPTIVE_TYPES = frozenset(
    {Question.QuestionType.SHORT_DESCRIPTIVE, Question.QuestionType.LONG_DESCRIPTIVE}
)


def _q2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _compute_grade_label(pct: Decimal | None) -> str:
    if pct is None:
        return ""
    if pct >= Decimal("90.00"):
        return "A+"
    if pct >= Decimal("80.00"):
        return "A"
    if pct >= Decimal("70.00"):
        return "B+"
    if pct >= Decimal("60.00"):
        return "B"
    if pct >= Decimal("50.00"):
        return "C"
    if pct >= Decimal("35.00"):
        return "D"
    return "F"


def _teacher_assigned_batch_ids(ctx: RequestContext) -> set[UUID]:
    assert ctx.institute is not None and ctx.membership is not None
    return set(
        TeacherAssignment.objects.filter(
            institute=ctx.institute,
            teacher_membership=ctx.membership,
            status=TeacherAssignment.Status.ACTIVE,
        ).values_list("batch_id", flat=True)
    )


def _validate_question_payload(
    *,
    q_type: str,
    options: list[dict[str, Any]],
    correct_answer: dict[str, Any],
) -> tuple[list[dict[str, str]], dict[str, Any]]:
    """Normalize stable UUID option IDs and validate answer-key schema per question type."""
    if q_type in {
        Question.QuestionType.SINGLE_CHOICE,
        Question.QuestionType.MULTI_SELECT,
        Question.QuestionType.TRUE_FALSE,
    }:
        if q_type == Question.QuestionType.TRUE_FALSE and not options:
            options = [
                {"id": str(uuid4()), "text": "True"},
                {"id": str(uuid4()), "text": "False"},
            ]
        if len(options) < 2:
            raise DomainError("Choice questions require at least 2 options.", code="validation_error")
        norm_opts: list[dict[str, str]] = []
        valid_ids: set[str] = set()
        for opt in options:
            oid = str(opt.get("id") or uuid4())
            text = str(opt.get("text", "")).strip()
            if not text:
                raise DomainError("Every option must have non-empty text.", code="validation_error")
            norm_opts.append({"id": oid, "text": text})
            valid_ids.add(oid)

        correct_ids = [str(x) for x in correct_answer.get("correct_option_ids", [])]
        if not correct_ids or not set(correct_ids).issubset(valid_ids):
            raise DomainError(
                "correct_option_ids must reference valid option IDs.",
                code="validation_error",
            )
        if q_type in {Question.QuestionType.SINGLE_CHOICE, Question.QuestionType.TRUE_FALSE} and len(correct_ids) != 1:
            raise DomainError(
                "Single-choice and True/False questions require exactly 1 correct option.",
                code="validation_error",
            )
        return norm_opts, {"correct_option_ids": correct_ids}

    if q_type == Question.QuestionType.NUMERIC:
        raw_num = str(correct_answer.get("numeric_value", "")).strip()
        try:
            dec_val = Decimal(raw_num)
        except (InvalidOperation, ValueError) as exc:
            raise DomainError(
                "Numeric questions require a valid decimal numeric_value in correct_answer.",
                code="validation_error",
            ) from exc
        return [], {"numeric_value": str(dec_val)}

    # Descriptive questions
    model_ans = str(correct_answer.get("reference_answer", "")).strip()
    return [], {"reference_answer": model_ans}


# ---------------- QUESTION BANK & VERSIONED QUESTIONS ---------------- #


@transaction.atomic
def create_question_bank(
    *,
    ctx: RequestContext,
    subject_id: UUID,
    name: str,
    course_id: UUID | None = None,
    description: str = "",
) -> QuestionBank:
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.manage")
    with rls_tenant_context(ctx.institute.id):
        subj = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        if subj is None:
            raise DomainError("Subject not found.", code="resource_not_found", status_code=404)
        crs = None
        if course_id:
            crs = Course.objects.filter(institute=ctx.institute, id=course_id).first()
            if crs is None:
                raise DomainError("Course not found.", code="resource_not_found", status_code=404)
        return QuestionBank.objects.create(
            institute=ctx.institute,
            subject=subj,
            course=crs,
            name=name.strip(),
            description=description.strip(),
            created_by=ctx.user,
        )


@transaction.atomic
def create_question(
    *,
    ctx: RequestContext,
    bank_id: UUID,
    question_type: str,
    prompt_text: str,
    options: list[dict[str, Any]],
    correct_answer: dict[str, Any],
    difficulty: str = Question.Difficulty.MEDIUM,
    chapter: str = "",
    topic: str = "",
    explanation: str = "",
    grading_rubric: str = "",
    default_marks: Decimal = Decimal("4.00"),
    negative_marks: Decimal = Decimal("0.00"),
    multi_select_rule: str = QuestionVersion.MultiSelectRule.EXACT_MATCH,
    numeric_tolerance: Decimal = Decimal("0.0000"),
    attachment_file_id: UUID | None = None,
) -> tuple[Question, QuestionVersion]:
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.manage")
    norm_opts, norm_ans = _validate_question_payload(
        q_type=question_type, options=options, correct_answer=correct_answer
    )
    with rls_tenant_context(ctx.institute.id):
        bank = QuestionBank.objects.select_related("subject").filter(
            institute=ctx.institute, id=bank_id
        ).first()
        if bank is None:
            raise DomainError("Question bank not found.", code="resource_not_found", status_code=404)
        att_file = None
        if attachment_file_id:
            att_file = FileAsset.objects.filter(institute=ctx.institute, id=attachment_file_id).first()
            if att_file is None or not att_file.is_downloadable:
                raise DomainError("Question attachment must be a CLEAN file in this institute.", code="file_not_clean")

        q = Question.objects.create(
            institute=ctx.institute,
            bank=bank,
            subject=bank.subject,
            chapter=chapter.strip(),
            topic=topic.strip(),
            question_type=question_type,
            difficulty=difficulty,
            current_version_number=1,
            created_by=ctx.user,
        )
        qv = QuestionVersion.objects.create(
            institute=ctx.institute,
            question=q,
            version_number=1,
            prompt_text=prompt_text.strip(),
            attachment_file=att_file,
            options_json=norm_opts,
            correct_answer_json=norm_ans,
            explanation=explanation.strip(),
            grading_rubric=grading_rubric.strip(),
            default_marks=_q2(default_marks),
            negative_marks=_q2(negative_marks),
            multi_select_rule=multi_select_rule,
            numeric_tolerance=numeric_tolerance,
            created_by=ctx.user,
        )
        return q, qv


@transaction.atomic
def create_question_version(
    *,
    ctx: RequestContext,
    question_id: UUID,
    prompt_text: str,
    options: list[dict[str, Any]],
    correct_answer: dict[str, Any],
    explanation: str = "",
    grading_rubric: str = "",
    default_marks: Decimal = Decimal("4.00"),
    negative_marks: Decimal = Decimal("0.00"),
    multi_select_rule: str = QuestionVersion.MultiSelectRule.EXACT_MATCH,
    numeric_tolerance: Decimal = Decimal("0.0000"),
) -> QuestionVersion:
    """Append a new immutable QuestionVersion without altering any already-published exams."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.manage")
    with rls_tenant_context(ctx.institute.id):
        q = Question.objects.select_for_update().filter(institute=ctx.institute, id=question_id).first()
        if q is None:
            raise DomainError("Question not found.", code="resource_not_found", status_code=404)
        norm_opts, norm_ans = _validate_question_payload(
            q_type=q.question_type, options=options, correct_answer=correct_answer
        )
        next_ver = q.current_version_number + 1
        qv = QuestionVersion.objects.create(
            institute=ctx.institute,
            question=q,
            version_number=next_ver,
            prompt_text=prompt_text.strip(),
            options_json=norm_opts,
            correct_answer_json=norm_ans,
            explanation=explanation.strip(),
            grading_rubric=grading_rubric.strip(),
            default_marks=_q2(default_marks),
            negative_marks=_q2(negative_marks),
            multi_select_rule=multi_select_rule,
            numeric_tolerance=numeric_tolerance,
            created_by=ctx.user,
        )
        q.current_version_number = next_ver
        q.save(update_fields=["current_version_number", "updated_at"])
        return qv


# ---------------- EXAM BUILDER & VERSIONED PUBLICATION ---------------- #


def scoped_exams_queryset(ctx: RequestContext) -> QuerySet[Exam]:
    assert ctx.institute is not None
    qs = (
        Exam.objects.select_related("branch", "course", "subject", "created_by", "published_by")
        .prefetch_related("audiences__batch", "draft_items__question_version__question")
        .filter(institute=ctx.institute)
    )
    if is_student_context(ctx) and ctx.membership is not None:
        enr_batches = BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile__membership=ctx.membership,
            status__in=[BatchEnrollment.Status.ACTIVE, BatchEnrollment.Status.COMPLETED],
        ).values_list("batch_id", flat=True)
        return (
            qs.filter(
                audiences__batch_id__in=enr_batches,
                status__in=[
                    Exam.Status.PUBLISHED,
                    Exam.Status.CLOSED,
                    Exam.Status.GRADING,
                    Exam.Status.RESULTS_PUBLISHED,
                ],
            )
            .distinct()
        )
    if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
        assigned = _teacher_assigned_batch_ids(ctx)
        return qs.filter(Q(created_by=ctx.user) | Q(audiences__batch_id__in=assigned)).distinct()
    if not ctx.all_branches_access:
        return qs.filter(branch_id__in=ctx.allowed_branch_ids)
    return qs


@transaction.atomic
def create_exam(
    *,
    ctx: RequestContext,
    branch_id: UUID,
    course_id: UUID,
    subject_id: UUID,
    title: str,
    exam_type: str,
    opens_at: datetime,
    closes_at: datetime,
    duration_minutes: int,
    passing_marks: Decimal,
    batch_ids: list[UUID],
    items: list[dict[str, Any]],
    instructions: str = "",
    cap_at_close_time: bool = True,
    max_attempts: int = 1,
    shuffle_questions: bool = True,
    shuffle_options: bool = True,
    negative_marking_enabled: bool = False,
    release_answer_key_after_publish: bool = False,
) -> Exam:
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.manage")
    require_branch_access(ctx, branch_id)
    if closes_at <= opens_at:
        raise DomainError("Closing time must be strictly after opening time.", code="validation_error")
    if not batch_ids:
        raise DomainError("Select at least one eligible batch.", code="validation_error")
    if not items:
        raise DomainError("Add at least one question to the examination.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        branch = Branch.objects.filter(institute=ctx.institute, id=branch_id).first()
        course = Course.objects.filter(institute=ctx.institute, id=course_id).first()
        subject = Subject.objects.filter(institute=ctx.institute, id=subject_id).first()
        if not branch or not course or not subject:
            raise DomainError("Branch, course, or subject not found.", code="resource_not_found", status_code=404)

        assigned = (
            _teacher_assigned_batch_ids(ctx)
            if (is_teacher_context(ctx) and not ctx.has_permission("academics.manage"))
            else None
        )
        batches: list[Batch] = []
        for bid in batch_ids:
            b = Batch.objects.filter(institute=ctx.institute, id=bid).first()
            if b is None:
                raise DomainError("Target batch not found.", code="resource_not_found", status_code=404)
            require_branch_access(ctx, b.branch_id)
            if assigned is not None and b.id not in assigned:
                raise DomainError(
                    "Teachers may target only their assigned batches in examinations.",
                    code="permission_denied",
                    status_code=403,
                )
            batches.append(b)

        resolved_items: list[tuple[QuestionVersion, int, Decimal, Decimal]] = []
        total_marks = Decimal("0.00")
        for idx, it in enumerate(items, start=1):
            qv = QuestionVersion.objects.filter(
                institute=ctx.institute, id=it["question_version_id"]
            ).first()
            if qv is None:
                raise DomainError(
                    "QuestionVersion not found in this institute.",
                    code="resource_not_found",
                    status_code=404,
                )
            m = _q2(Decimal(str(it.get("marks") or qv.default_marks)))
            raw_neg = it.get("negative_marks")
            nm = _q2(Decimal(str(raw_neg if raw_neg is not None else qv.negative_marks)))
            if m <= Decimal("0.00") or nm < Decimal("0.00"):
                raise DomainError(
                    "Item marks must be positive and negative marks non-negative.",
                    code="validation_error",
                )
            total_marks += m
            resolved_items.append((qv, int(it.get("display_order") or idx), m, nm))

        if passing_marks < Decimal("0.00") or passing_marks > total_marks:
            raise DomainError("Passing marks must be between 0 and total exam marks.", code="validation_error")

        exam = Exam.objects.create(
            institute=ctx.institute,
            branch=branch,
            course=course,
            subject=subject,
            title=title.strip(),
            exam_type=exam_type,
            instructions=instructions.strip(),
            opens_at=opens_at,
            closes_at=closes_at,
            duration_minutes=duration_minutes,
            cap_at_close_time=cap_at_close_time,
            max_marks=_q2(total_marks),
            passing_marks=_q2(passing_marks),
            max_attempts=max_attempts,
            shuffle_questions=shuffle_questions,
            shuffle_options=shuffle_options,
            negative_marking_enabled=negative_marking_enabled,
            release_answer_key_after_publish=release_answer_key_after_publish,
            status=Exam.Status.DRAFT,
            created_by=ctx.user,
        )
        for b in batches:
            ExamAudience.objects.create(institute=ctx.institute, exam=exam, batch=b)
        for qv, order_i, m, nm in resolved_items:
            ExamItem.objects.create(
                institute=ctx.institute,
                exam=exam,
                question_version=qv,
                display_order=order_i,
                marks=m,
                negative_marks=nm,
            )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assessments.exam.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Exam",
        target_id=exam.id,
        metadata={"item_count": len(resolved_items), "max_marks": str(exam.max_marks)},
        ip_address=ctx.ip_address,
    )
    return exam


@transaction.atomic
def publish_exam(*, ctx: RequestContext, exam_id: UUID) -> tuple[Exam, ExamVersion]:
    """Freeze exam metadata, items, and scoring rules into an immutable ExamVersion."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.manage")
    now = timezone.now()

    with rls_tenant_context(ctx.institute.id):
        if not scoped_exams_queryset(ctx).filter(id=exam_id).exists():
            raise DomainError("Exam not found.", code="resource_not_found", status_code=404)
        exam = Exam.objects.select_for_update().get(institute=ctx.institute, id=exam_id)
        if exam.status not in {Exam.Status.DRAFT}:
            raise DomainError(
                f"Only DRAFT exams can be published (current: {exam.status}).",
                code="invalid_state_transition",
            )
        draft_items = list(
            ExamItem.objects.select_related("question_version").filter(
                institute=ctx.institute, exam=exam
            )
        )
        if not draft_items:
            raise DomainError("Cannot publish an exam with zero questions.", code="validation_error")
        if not ExamAudience.objects.filter(institute=ctx.institute, exam=exam).exists():
            raise DomainError("Cannot publish an exam with zero target batches.", code="validation_error")

        next_ver = exam.published_version_number + 1
        max_marks = _q2(sum((di.marks for di in draft_items), Decimal("0.00")))
        ver = ExamVersion.objects.create(
            institute=ctx.institute,
            exam=exam,
            version_number=next_ver,
            title_snapshot=exam.title,
            instructions_snapshot=exam.instructions,
            opens_at_snapshot=exam.opens_at,
            closes_at_snapshot=exam.closes_at,
            duration_minutes_snapshot=exam.duration_minutes,
            cap_at_close_time_snapshot=exam.cap_at_close_time,
            max_marks_snapshot=max_marks,
            passing_marks_snapshot=exam.passing_marks,
            max_attempts_snapshot=exam.max_attempts,
            shuffle_questions_snapshot=exam.shuffle_questions,
            shuffle_options_snapshot=exam.shuffle_options,
            negative_marking_enabled_snapshot=exam.negative_marking_enabled,
            release_answer_key_after_publish_snapshot=exam.release_answer_key_after_publish,
            published_by=ctx.user,
        )
        for di in draft_items:
            ExamVersionItem.objects.create(
                institute=ctx.institute,
                exam_version=ver,
                question_version=di.question_version,
                display_order=di.display_order,
                marks=di.marks,
                negative_marks=di.negative_marks,
            )

        exam.max_marks = max_marks
        exam.published_version_number = next_ver
        exam.status = Exam.Status.PUBLISHED
        exam.published_by = ctx.user
        exam.published_at = now
        exam.save(
            update_fields=[
                "max_marks",
                "published_version_number",
                "status",
                "published_by",
                "published_at",
                "updated_at",
            ]
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assessments.exam.published",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Exam",
        target_id=exam.id,
        metadata={"exam_version_id": str(ver.id), "version_number": next_ver},
        ip_address=ctx.ip_address,
    )
    return exam, ver


@transaction.atomic
def grant_exam_accommodation(
    *,
    ctx: RequestContext,
    exam_id: UUID,
    student_profile_id: UUID,
    extra_minutes: int,
    reason: str,
) -> ExamAccommodation:
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.manage")
    with rls_tenant_context(ctx.institute.id):
        if not scoped_exams_queryset(ctx).filter(id=exam_id).exists():
            raise DomainError("Exam not found.", code="resource_not_found", status_code=404)
        exam = Exam.objects.get(institute=ctx.institute, id=exam_id)
        stu = StudentProfile.objects.filter(institute=ctx.institute, id=student_profile_id).first()
        if stu is None:
            raise DomainError("Student not found.", code="resource_not_found", status_code=404)
        acc, _ = ExamAccommodation.objects.update_or_create(
            institute=ctx.institute,
            exam=exam,
            student_profile=stu,
            defaults={
                "extra_minutes": extra_minutes,
                "reason": reason.strip(),
                "approved_by": ctx.user,
            },
        )
        return acc


# ---------------- TIMED ATTEMPT ENGINE & DETERMINISTIC GRADING ---------------- #


def _grade_objective_item(
    *,
    vitem: ExamVersionItem,
    ans: AttemptAnswer | None,
    negative_enabled: bool,
) -> tuple[Decimal | None, str]:
    qv = vitem.question_version
    q_type = qv.question.question_type
    if q_type in DESCRIPTIVE_TYPES:
        return None, "Pending manual teacher grading."

    if ans is None:
        return Decimal("0.00"), "Unanswered (0 marks)."

    neg = vitem.negative_marks if negative_enabled else Decimal("0.00")
    key = qv.correct_answer_json

    if q_type in {Question.QuestionType.SINGLE_CHOICE, Question.QuestionType.TRUE_FALSE}:
        selected = [str(x) for x in (ans.selected_option_ids_json or [])]
        if not selected:
            return Decimal("0.00"), "Unanswered (0 marks)."
        expected = [str(x) for x in key.get("correct_option_ids", [])]
        if selected == expected:
            return _q2(vitem.marks), "Exact match."
        return _q2(-neg), f"Incorrect selection (-{neg})." if neg > 0 else "Incorrect selection (0 marks)."

    if q_type == Question.QuestionType.MULTI_SELECT:
        selected_set = {str(x) for x in (ans.selected_option_ids_json or [])}
        if not selected_set:
            return Decimal("0.00"), "Unanswered (0 marks)."
        expected_set = {str(x) for x in key.get("correct_option_ids", [])}
        if selected_set == expected_set:
            return _q2(vitem.marks), "Exact multi-select match."
        if qv.multi_select_rule == QuestionVersion.MultiSelectRule.PARTIAL_PROPORTIONAL:
            wrong_selected = selected_set - expected_set
            if wrong_selected:
                return _q2(-neg), "Wrong option selected in multi-select."
            matched = len(selected_set & expected_set)
            partial = _q2((Decimal(matched) / Decimal(max(1, len(expected_set)))) * vitem.marks)
            return partial, f"Proportional partial credit ({matched}/{len(expected_set)})."
        return _q2(-neg), "All-or-nothing multi-select mismatch."

    if q_type == Question.QuestionType.NUMERIC:
        raw = ans.numeric_answer_text.strip()
        if not raw:
            return Decimal("0.00"), "Unanswered (0 marks)."
        try:
            given = Decimal(raw)
            expected_num = Decimal(str(key.get("numeric_value", "0")))
        except (InvalidOperation, ValueError):
            return _q2(-neg), "Non-numeric entry."
        if abs(given - expected_num) <= qv.numeric_tolerance:
            return _q2(vitem.marks), f"Within numeric tolerance (±{qv.numeric_tolerance})."
        return _q2(-neg), "Outside numeric tolerance."

    return Decimal("0.00"), "Unrecognized question type."


def _finalize_and_grade_locked_attempt(
    *,
    attempt: ExamAttempt,
    actor_user,
    expired: bool,
    idempotency_key: str = "",
    ip_address: str | None = None,
) -> ExamAttempt:
    """Deterministic finalization & objective grading for a row-locked IN_PROGRESS attempt."""
    now = timezone.now()
    ver = attempt.exam_version
    vitems = list(
        ExamVersionItem.objects.select_related("question_version__question").filter(
            institute_id=attempt.institute_id, exam_version=ver
        )
    )
    ans_by_item = {
        a.version_item_id: a
        for a in AttemptAnswer.objects.filter(institute_id=attempt.institute_id, attempt=attempt)
    }

    has_descriptive = False
    objective_total = Decimal("0.00")
    for vi in vitems:
        ans = ans_by_item.get(vi.id)
        if vi.question_version.question.question_type in DESCRIPTIVE_TYPES:
            has_descriptive = True
            if ans is None:
                ans = AttemptAnswer.objects.create(
                    institute_id=attempt.institute_id,
                    attempt=attempt,
                    version_item=vi,
                )
            ans.grading_explanation = "Pending manual teacher grading."
            ans.save(update_fields=["grading_explanation", "updated_at"])
        else:
            score, note = _grade_objective_item(
                vitem=vi,
                ans=ans,
                negative_enabled=ver.negative_marking_enabled_snapshot,
            )
            assert score is not None
            objective_total += score
            if ans is None:
                AttemptAnswer.objects.create(
                    institute_id=attempt.institute_id,
                    attempt=attempt,
                    version_item=vi,
                    auto_marks_awarded=score,
                    final_marks_awarded=score,
                    grading_explanation=note,
                )
            else:
                ans.auto_marks_awarded = score
                ans.final_marks_awarded = score
                ans.grading_explanation = note
                ans.save(
                    update_fields=[
                        "auto_marks_awarded",
                        "final_marks_awarded",
                        "grading_explanation",
                        "updated_at",
                    ]
                )

    objective_total = _q2(objective_total)
    attempt.submitted_at = min(now, attempt.server_deadline_at) if expired else now
    if idempotency_key:
        attempt.submission_idempotency_key = idempotency_key
    attempt.objective_marks = objective_total
    attempt.total_marks_obtained = objective_total if not has_descriptive else None
    attempt.status = (
        ExamAttempt.Status.PENDING_MANUAL_GRADING
        if has_descriptive
        else (ExamAttempt.Status.EXPIRED_FINALIZED if expired else ExamAttempt.Status.GRADED)
    )
    attempt.attempt_version += 1
    attempt.save(
        update_fields=[
            "submitted_at",
            "submission_idempotency_key",
            "objective_marks",
            "total_marks_obtained",
            "status",
            "attempt_version",
            "updated_at",
        ]
    )

    AttemptEvent.objects.create(
        institute_id=attempt.institute_id,
        attempt=attempt,
        event_type=(
            AttemptEvent.EventType.EXPIRED_FINALIZED
            if expired
            else AttemptEvent.EventType.SUBMITTED
        ),
        metadata_json={"has_descriptive": has_descriptive, "objective_marks": str(objective_total)},
        actor=actor_user,
        ip_address=ip_address,
    )

    # Create/update DRAFT ExamResult (strictly unpublished until authorized ResultPublication!)
    _sync_draft_exam_result(attempt)
    return attempt


def _sync_draft_exam_result(attempt: ExamAttempt) -> ExamResult:
    ver = attempt.exam_version
    max_m = ver.max_marks_snapshot
    if attempt.total_marks_obtained is None:
        outcome = ExamResult.Outcome.PENDING_GRADING
        pct = None
        grade = ""
    else:
        obtained = _q2(attempt.total_marks_obtained)
        pct = _q2((obtained / max_m) * Decimal("100.00")) if max_m > 0 else Decimal("0.00")
        outcome = (
            ExamResult.Outcome.PASSED
            if obtained >= ver.passing_marks_snapshot
            else ExamResult.Outcome.FAILED
        )
        grade = _compute_grade_label(pct)

    res, _ = ExamResult.objects.update_or_create(
        institute_id=attempt.institute_id,
        exam_version=ver,
        student_profile_id=attempt.student_profile_id,
        defaults={
            "exam_id": attempt.exam_id,
            "attempt": attempt,
            "result_status": ExamResult.ResultStatus.DRAFT,
            "outcome": outcome,
            "max_marks": max_m,
            "obtained_marks": attempt.total_marks_obtained,
            "percentage": pct,
            "grade_label": grade,
        },
    )
    return res


@transaction.atomic
def start_or_resume_exam_attempt(*, ctx: RequestContext, exam_id: UUID) -> ExamAttempt:
    """Transaction-safe, server-authoritative attempt creation / reconnect resume."""
    assert ctx.institute is not None and ctx.membership is not None
    if not is_student_context(ctx):
        raise DomainError(
            "Only eligible students may start an examination attempt (guardians are read-only).",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        exam = Exam.objects.filter(institute=ctx.institute, id=exam_id).first()
        if exam is None or exam.status not in {Exam.Status.PUBLISHED, Exam.Status.GRADING}:
            raise DomainError("Published examination not found.", code="resource_not_found", status_code=404)

        ver = (
            ExamVersion.objects.filter(institute=ctx.institute, exam=exam)
            .order_by("-version_number")
            .first()
        )
        if ver is None:
            raise DomainError("Exam has no published version.", code="invalid_state_transition")

        # Serialize concurrent attempt starts per student via mutable StudentProfile row lock
        sp = (
            StudentProfile.objects.select_for_update()
            .filter(institute=ctx.institute, membership=ctx.membership)
            .first()
        )
        if sp is None:
            raise DomainError("Student profile not found.", code="permission_denied", status_code=403)

        aud_batches = list(
            ExamAudience.objects.filter(institute=ctx.institute, exam=exam).values_list("batch_id", flat=True)
        )
        enr = BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile=sp,
            batch_id__in=aud_batches,
            status=BatchEnrollment.Status.ACTIVE,
        ).first()
        if enr is None:
            raise DomainError(
                "You are not actively enrolled in an eligible batch for this examination.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        # Check for existing IN_PROGRESS attempt (resume if still valid; finalize if expired)
        active_att = (
            ExamAttempt.objects.select_for_update()
            .filter(
                institute=ctx.institute,
                exam_version=ver,
                student_profile=sp,
                status=ExamAttempt.Status.IN_PROGRESS,
            )
            .first()
        )
        if active_att is not None:
            if now <= active_att.server_deadline_at:
                AttemptEvent.objects.create(
                    institute=ctx.institute,
                    attempt=active_att,
                    event_type=AttemptEvent.EventType.RECONNECTED,
                    actor=ctx.user,
                    ip_address=ctx.ip_address,
                )
                return active_att
            _finalize_and_grade_locked_attempt(
                attempt=active_att, actor_user=ctx.user, expired=True, ip_address=ctx.ip_address
            )

        # Server-authoritative availability window check
        if now < ver.opens_at_snapshot:
            raise DomainError("Examination has not opened yet.", code="exam_not_open", status_code=403)
        if now >= ver.closes_at_snapshot:
            raise DomainError("Examination closing time has passed.", code="exam_closed", status_code=403)

        prior_count = ExamAttempt.objects.filter(
            institute=ctx.institute, exam_version=ver, student_profile=sp
        ).count()
        if prior_count >= ver.max_attempts_snapshot:
            raise DomainError(
                f"Maximum permitted attempts ({ver.max_attempts_snapshot}) already used.",
                code="attempt_limit_reached",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        # Apply approved accessibility accommodation if present
        acc = ExamAccommodation.objects.filter(
            institute=ctx.institute, exam=exam, student_profile=sp
        ).first()
        extra_mins = acc.extra_minutes if acc else 0
        eff_duration = ver.duration_minutes_snapshot + extra_mins
        raw_deadline = now + timedelta(minutes=eff_duration)
        deadline = (
            min(raw_deadline, ver.closes_at_snapshot)
            if ver.cap_at_close_time_snapshot
            else raw_deadline
        )

        # Freeze stable per-attempt question order and option order
        vitems = list(
            ExamVersionItem.objects.select_related("question_version").filter(
                institute=ctx.institute, exam_version=ver
            )
        )
        rng = random.SystemRandom()
        q_order = [str(vi.id) for vi in vitems]
        if ver.shuffle_questions_snapshot:
            rng.shuffle(q_order)

        opt_order: dict[str, list[str]] = {}
        for vi in vitems:
            opts = [str(o["id"]) for o in (vi.question_version.options_json or [])]
            if ver.shuffle_options_snapshot and len(opts) > 1:
                rng.shuffle(opts)
            opt_order[str(vi.id)] = opts

        attempt = ExamAttempt.objects.create(
            institute=ctx.institute,
            exam=exam,
            exam_version=ver,
            student_profile=sp,
            enrollment=enr,
            attempt_number=prior_count + 1,
            status=ExamAttempt.Status.IN_PROGRESS,
            started_at=now,
            effective_duration_minutes=eff_duration,
            accommodation_extra_minutes=extra_mins,
            server_deadline_at=deadline,
            attempt_version=1,
            question_order_json=q_order,
            option_order_json=opt_order,
        )
        AttemptEvent.objects.create(
            institute=ctx.institute,
            attempt=attempt,
            event_type=AttemptEvent.EventType.STARTED,
            metadata_json={"effective_duration_minutes": eff_duration, "accommodation_extra": extra_mins},
            actor=ctx.user,
            ip_address=ctx.ip_address,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assessments.attempt.started",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="ExamAttempt",
        target_id=attempt.id,
        metadata={"exam_id": str(exam.id), "attempt_number": attempt.attempt_number},
        ip_address=ctx.ip_address,
    )
    return attempt


@transaction.atomic
def autosave_attempt_answers(
    *,
    ctx: RequestContext,
    attempt_id: UUID,
    answers: list[dict[str, Any]],
    expected_attempt_version: int | None = None,
    client_op_id: str = "",
) -> tuple[ExamAttempt, bool]:
    """Incremental idempotent autosave with server-deadline check and stale-write protection."""
    assert ctx.institute is not None and ctx.membership is not None
    if not is_student_context(ctx):
        raise DomainError("Student context required.", code="permission_denied", status_code=403)

    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        attempt = (
            ExamAttempt.objects.select_for_update(of=("self",))
            .select_related("student_profile", "exam_version")
            .filter(institute=ctx.institute, id=attempt_id)
            .first()
        )
        if attempt is None:
            raise DomainError("Attempt not found.", code="resource_not_found", status_code=404)
        if attempt.student_profile.membership_id != ctx.membership.id:
            raise DomainError("Cannot modify another student's attempt.", code="permission_denied", status_code=403)
        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            raise DomainError(
                "Attempt is already locked and read-only.",
                code="attempt_locked",
                status_code=status.HTTP_409_CONFLICT,
            )

        # Strict server-authoritative deadline enforcement: auto-finalize acknowledged answers on expiry
        if now > attempt.server_deadline_at:
            _finalize_and_grade_locked_attempt(
                attempt=attempt, actor_user=ctx.user, expired=True, ip_address=ctx.ip_address
            )
            return attempt, True

        if expected_attempt_version is not None and expected_attempt_version != attempt.attempt_version:
            raise DomainError(
                f"Stale attempt version (expected v{expected_attempt_version}, current v{attempt.attempt_version}).",
                code="version_conflict",
                status_code=status.HTTP_409_CONFLICT,
            )

        valid_vitems = {
            vi.id: vi
            for vi in ExamVersionItem.objects.filter(
                institute=ctx.institute, exam_version=attempt.exam_version
            )
        }
        for item in answers:
            vi_id = item["version_item_id"]
            if vi_id not in valid_vitems:
                raise DomainError("Question item does not belong to this exam version.", code="validation_error")
            seq = int(item.get("client_seq") or 0)
            ans, created = AttemptAnswer.objects.get_or_create(
                institute=ctx.institute,
                attempt=attempt,
                version_item_id=vi_id,
            )
            # Ignore stale out-of-order autosave updates when a newer client_seq is already persisted
            if not created and seq > 0 and seq < ans.client_seq:
                continue
            ans.selected_option_ids_json = [str(x) for x in item.get("selected_option_ids", [])]
            ans.numeric_answer_text = str(item.get("numeric_answer_text", "")).strip()
            ans.descriptive_answer_text = str(item.get("descriptive_answer_text", ""))
            ans.marked_for_review = bool(item.get("marked_for_review", False))
            if client_op_id:
                ans.client_op_id = client_op_id
            if seq > 0:
                ans.client_seq = seq
            ans.save()

        attempt.attempt_version += 1
        attempt.save(update_fields=["attempt_version", "updated_at"])
        AttemptEvent.objects.create(
            institute=ctx.institute,
            attempt=attempt,
            event_type=AttemptEvent.EventType.ANSWER_SAVED,
            metadata_json={"saved_count": len(answers), "version": attempt.attempt_version},
            actor=ctx.user,
            ip_address=ctx.ip_address,
        )
        return attempt, False


@transaction.atomic
def submit_exam_attempt(
    *, ctx: RequestContext, attempt_id: UUID, idempotency_key: str
) -> ExamAttempt:
    """Idempotent final submission locking answers read-only and running deterministic objective grading."""
    assert ctx.institute is not None and ctx.membership is not None
    if not is_student_context(ctx):
        raise DomainError("Student context required.", code="permission_denied", status_code=403)
    clean_idem = idempotency_key.strip()
    if not clean_idem:
        raise DomainError("idempotency_key is required.", code="validation_error")

    now = timezone.now()
    with rls_tenant_context(ctx.institute.id):
        attempt = (
            ExamAttempt.objects.select_for_update(of=("self",))
            .select_related("student_profile", "exam_version")
            .filter(institute=ctx.institute, id=attempt_id)
            .first()
        )
        if attempt is None:
            raise DomainError("Attempt not found.", code="resource_not_found", status_code=404)
        if attempt.student_profile.membership_id != ctx.membership.id:
            raise DomainError("Cannot submit another student's attempt.", code="permission_denied", status_code=403)

        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            # Safe idempotent retry returns already-finalized attempt without duplicate results
            if attempt.submission_idempotency_key == clean_idem or attempt.submitted_at is not None:
                return attempt
            raise DomainError("Attempt already submitted.", code="attempt_locked", status_code=409)

        expired = now > attempt.server_deadline_at
        return _finalize_and_grade_locked_attempt(
            attempt=attempt,
            actor_user=ctx.user,
            expired=expired,
            idempotency_key=clean_idem,
            ip_address=ctx.ip_address,
        )


@transaction.atomic
def record_disclosed_attempt_event(
    *, ctx: RequestContext, attempt_id: UUID, event_type: str, metadata: dict[str, Any] | None = None
) -> AttemptEvent:
    """Log disclosed informational events (e.g., focus loss). NEVER auto-sanctions or disqualifies."""
    assert ctx.institute is not None and ctx.membership is not None
    if not is_student_context(ctx):
        raise DomainError("Student context required.", code="permission_denied", status_code=403)
    if event_type not in {AttemptEvent.EventType.FOCUS_LOST_DISCLOSED, AttemptEvent.EventType.RECONNECTED}:
        raise DomainError("Unsupported client attempt event.", code="validation_error")
    with rls_tenant_context(ctx.institute.id):
        attempt = ExamAttempt.objects.select_related("student_profile").filter(
            institute=ctx.institute, id=attempt_id
        ).first()
        if attempt is None or attempt.student_profile.membership_id != ctx.membership.id:
            raise DomainError("Attempt not found.", code="resource_not_found", status_code=404)
        return AttemptEvent.objects.create(
            institute=ctx.institute,
            attempt=attempt,
            event_type=event_type,
            metadata_json=metadata or {},
            actor=ctx.user,
            ip_address=ctx.ip_address,
        )


# ---------------- MANUAL GRADING, RESULT PUBLICATION & AUDITED REVISIONS ---------------- #


@transaction.atomic
def grade_descriptive_answer(
    *,
    ctx: RequestContext,
    attempt_answer_id: UUID,
    marks_awarded: Decimal,
    feedback: str = "",
    private_examiner_notes: str = "",
) -> ExamAttempt:
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.manage")
    with rls_tenant_context(ctx.institute.id):
        ans = (
            AttemptAnswer.objects.select_for_update(of=("self",))
            .select_related("attempt__exam", "attempt__exam_version", "version_item__question_version__question")
            .filter(institute=ctx.institute, id=attempt_answer_id)
            .first()
        )
        if ans is None:
            raise DomainError("Attempt answer not found.", code="resource_not_found", status_code=404)
        if not scoped_exams_queryset(ctx).filter(id=ans.attempt.exam_id).exists():
            raise DomainError("Exam is outside your authorized scope.", code="permission_denied", status_code=403)
        if ans.attempt.status == ExamAttempt.Status.IN_PROGRESS:
            raise DomainError("Cannot grade an in-progress attempt.", code="invalid_state_transition")

        max_q_marks = ans.version_item.marks
        q_marks = _q2(marks_awarded)
        if q_marks < Decimal("0.00") or q_marks > max_q_marks:
            raise DomainError(
                f"Marks ({q_marks}) must be between 0 and question maximum ({max_q_marks}).",
                code="validation_error",
            )

        ans.manual_marks_awarded = q_marks
        ans.final_marks_awarded = q_marks
        ans.is_manually_graded = True
        ans.grading_explanation = feedback.strip() or "Manually graded."
        ans.save(
            update_fields=[
                "manual_marks_awarded",
                "final_marks_awarded",
                "is_manually_graded",
                "grading_explanation",
                "updated_at",
            ]
        )

        ManualGradingRecord.objects.create(
            institute=ctx.institute,
            attempt=ans.attempt,
            attempt_answer=ans,
            marks_awarded=q_marks,
            feedback=feedback.strip(),
            private_examiner_notes=private_examiner_notes.strip(),
            graded_by=ctx.user,
        )

        # Recompute attempt manual_marks & total_marks_obtained under row lock
        attempt = ExamAttempt.objects.select_for_update().get(id=ans.attempt_id)
        all_answers = list(
            AttemptAnswer.objects.select_related("version_item__question_version__question").filter(
                institute=ctx.institute, attempt=attempt
            )
        )
        desc_answers = [
            a for a in all_answers if a.version_item.question_version.question.question_type in DESCRIPTIVE_TYPES
        ]
        all_desc_graded = all(a.is_manually_graded for a in desc_answers)
        manual_sum = _q2(
            sum((a.manual_marks_awarded or Decimal("0.00") for a in desc_answers), Decimal("0.00"))
        )
        attempt.manual_marks = manual_sum
        if all_desc_graded:
            attempt.total_marks_obtained = _q2(attempt.objective_marks + manual_sum)
            attempt.status = ExamAttempt.Status.GRADED
        attempt.save(update_fields=["manual_marks", "total_marks_obtained", "status", "updated_at"])

        res = _sync_draft_exam_result(attempt)
        if feedback.strip() or private_examiner_notes.strip():
            if feedback.strip():
                res.approved_feedback = feedback.strip()
            if private_examiner_notes.strip():
                res.private_examiner_notes = private_examiner_notes.strip()
            res.save(update_fields=["approved_feedback", "private_examiner_notes", "updated_at"])
        return attempt


@transaction.atomic
def publish_exam_results(*, ctx: RequestContext, exam_id: UUID, notes: str = "") -> ResultPublication:
    """Authorized controlled publication of exam results (requires assessments.result.publish)."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.result.publish")
    now = timezone.now()

    with rls_tenant_context(ctx.institute.id):
        if not scoped_exams_queryset(ctx).filter(id=exam_id).exists():
            raise DomainError("Exam not found.", code="resource_not_found", status_code=404)
        exam = Exam.objects.select_for_update().get(institute=ctx.institute, id=exam_id)
        ver = ExamVersion.objects.filter(institute=ctx.institute, exam=exam).order_by("-version_number").first()
        if ver is None:
            raise DomainError("Exam has never been published.", code="invalid_state_transition")

        # Finalize any overdue IN_PROGRESS attempts before publishing results
        overdue_atts = list(
            ExamAttempt.objects.select_for_update()
            .filter(
                institute=ctx.institute,
                exam_version=ver,
                status=ExamAttempt.Status.IN_PROGRESS,
                server_deadline_at__lt=now,
            )
        )
        for oa in overdue_atts:
            _finalize_and_grade_locked_attempt(
                attempt=oa, actor_user=ctx.user, expired=True, ip_address=ctx.ip_address
            )

        # Ensure explicit NOT_ATTEMPTED rows exist for enrolled students who never attempted
        aud_batches = list(
            ExamAudience.objects.filter(institute=ctx.institute, exam=exam).values_list("batch_id", flat=True)
        )
        enrolled_stu_ids = set(
            BatchEnrollment.objects.filter(
                institute=ctx.institute,
                batch_id__in=aud_batches,
                status=BatchEnrollment.Status.ACTIVE,
            ).values_list("student_profile_id", flat=True)
        )
        existing_stu_ids = set(
            ExamResult.objects.filter(institute=ctx.institute, exam_version=ver).values_list(
                "student_profile_id", flat=True
            )
        )
        for missing_sid in enrolled_stu_ids - existing_stu_ids:
            ExamResult.objects.create(
                institute=ctx.institute,
                exam=exam,
                exam_version=ver,
                student_profile_id=missing_sid,
                result_status=ExamResult.ResultStatus.DRAFT,
                outcome=ExamResult.Outcome.NOT_ATTEMPTED,
                max_marks=ver.max_marks_snapshot,
                obtained_marks=None,
                percentage=None,
            )

        # Verify no pending manual grading blocks publication
        pending_count = ExamResult.objects.filter(
            institute=ctx.institute,
            exam_version=ver,
            outcome=ExamResult.Outcome.PENDING_GRADING,
        ).count()
        if pending_count > 0:
            raise DomainError(
                f"{pending_count} attempt(s) still require manual descriptive grading before publication.",
                code="pending_manual_grading",
            )

        last_pub = (
            ResultPublication.objects.filter(institute=ctx.institute, exam_version=ver)
            .order_by("-publication_version")
            .first()
        )
        pub_ver = (last_pub.publication_version + 1) if last_pub else 1

        results = list(
            ExamResult.objects.select_related("student_profile").filter(
                institute=ctx.institute, exam_version=ver
            )
        )
        for r in results:
            r.result_status = ExamResult.ResultStatus.PUBLISHED
            r.publication_version = pub_ver
            r.published_by = ctx.user
            r.published_at = now
            r.save(
                update_fields=[
                    "result_status",
                    "publication_version",
                    "published_by",
                    "published_at",
                    "updated_at",
                ]
            )
            emit_result_published_event(
                institute_id=ctx.institute.id,
                student_membership_id=r.student_profile.membership_id,
                result_id=r.id,
                exam_title=ver.title_snapshot,
                is_revision=False,
            )

        pub = ResultPublication.objects.create(
            institute=ctx.institute,
            exam=exam,
            exam_version=ver,
            publication_version=pub_ver,
            published_count=len(results),
            published_by=ctx.user,
            notes=notes.strip(),
        )
        exam.status = Exam.Status.RESULTS_PUBLISHED
        exam.save(update_fields=["status", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assessments.results.published",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Exam",
        target_id=exam.id,
        metadata={"publication_version": pub_ver, "published_count": len(results)},
        ip_address=ctx.ip_address,
    )
    return pub


@transaction.atomic
def amend_published_result(
    *,
    ctx: RequestContext,
    result_id: UUID,
    revised_marks: Decimal,
    reason: str,
    approved_feedback: str | None = None,
) -> tuple[ExamResult, ResultRevision]:
    """Audited immutable correction to a published result — never silently edits history."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "assessments.result.publish")
    if not reason.strip():
        raise DomainError("An explicit audit reason is required to amend a published result.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        res = (
            ExamResult.objects.select_for_update(of=("self",))
            .select_related("exam_version", "student_profile")
            .filter(institute=ctx.institute, id=result_id)
            .first()
        )
        if res is None:
            raise DomainError("Result not found.", code="resource_not_found", status_code=404)
        if res.result_status != ExamResult.ResultStatus.PUBLISHED:
            raise DomainError("Only PUBLISHED results require an audited revision.", code="invalid_state_transition")

        rev_m = _q2(revised_marks)
        if rev_m < Decimal("0.00") or rev_m > res.max_marks:
            raise DomainError(f"Revised marks must be between 0 and {res.max_marks}.", code="validation_error")

        prev_marks = res.obtained_marks
        prev_outcome = res.outcome
        new_pct = _q2((rev_m / res.max_marks) * Decimal("100.00")) if res.max_marks > 0 else Decimal("0.00")
        new_outcome = (
            ExamResult.Outcome.PASSED
            if rev_m >= res.exam_version.passing_marks_snapshot
            else ExamResult.Outcome.FAILED
        )

        last_rev = res.revisions.order_by("-revision_version").first()
        next_rev_ver = (last_rev.revision_version + 1) if last_rev else 1

        rev = ResultRevision.objects.create(
            institute=ctx.institute,
            result=res,
            revision_version=next_rev_ver,
            previous_marks=prev_marks,
            revised_marks=rev_m,
            previous_outcome=prev_outcome,
            revised_outcome=new_outcome,
            reason=reason.strip(),
            amended_by=ctx.user,
            approved_by=ctx.user,
        )

        res.obtained_marks = rev_m
        res.percentage = new_pct
        res.outcome = new_outcome
        res.grade_label = _compute_grade_label(new_pct)
        res.publication_version += 1
        if approved_feedback is not None:
            res.approved_feedback = approved_feedback.strip()
        res.save(
            update_fields=[
                "obtained_marks",
                "percentage",
                "outcome",
                "grade_label",
                "publication_version",
                "approved_feedback",
                "updated_at",
            ]
        )

        emit_result_published_event(
            institute_id=ctx.institute.id,
            student_membership_id=res.student_profile.membership_id,
            result_id=res.id,
            exam_title=res.exam_version.title_snapshot,
            is_revision=True,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="assessments.result.amended",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="ExamResult",
        target_id=res.id,
        reason=reason.strip(),
        metadata={
            "previous_marks": str(prev_marks),
            "revised_marks": str(rev_m),
            "revision_version": next_rev_ver,
        },
        ip_address=ctx.ip_address,
    )
    return res, rev


def build_student_academic_progress(
    *, ctx: RequestContext, student_membership_id: UUID
) -> dict[str, Any]:
    """Real calculated student/guardian academic analytics based exclusively on PUBLISHED results."""
    assert ctx.institute is not None
    if is_student_context(ctx) and ctx.membership:
        if ctx.membership.id != student_membership_id:
            raise DomainError(
                "Students may view only their own academic progress.",
                code="permission_denied",
                status_code=403,
            )
    elif is_guardian_context(ctx):
        require_verified_guardian_for_student(ctx, student_membership_id)
    else:
        require_staff_permission(ctx, "assessments.result.read")

    with rls_tenant_context(ctx.institute.id):
        sp = (
            StudentProfile.objects.select_related("primary_branch")
            .filter(institute=ctx.institute, membership_id=student_membership_id)
            .first()
        )
        if sp is None:
            return {
                "student_profile": None,
                "assessment_count": 0,
                "total_published_records": 0,
                "average_percentage": None,
                "subject_performance": [],
                "published_results": [],
                "exam_schedule": [],
                "homework_summary": {"total": 0, "submitted": 0, "graded": 0},
            }

        pub_results = list(
            ExamResult.objects.select_related("exam__subject", "exam_version")
            .prefetch_related("revisions")
            .filter(
                institute=ctx.institute,
                student_profile=sp,
                result_status=ExamResult.ResultStatus.PUBLISHED,
            )
            .order_by("-published_at")
        )

        scored = [r for r in pub_results if r.percentage is not None]
        pct_sum = sum((r.percentage for r in scored if r.percentage is not None), Decimal("0.00"))
        avg_pct = str(_q2(pct_sum / Decimal(len(scored)))) if scored else None

        by_subj: dict[str, list[Decimal]] = {}
        for r in scored:
            assert r.percentage is not None
            by_subj.setdefault(r.exam.subject.name, []).append(r.percentage)

        subject_perf = [
            {
                "subject_name": sname,
                "assessment_count": len(vals),
                "average_percentage": str(_q2(sum(vals, Decimal("0.00")) / Decimal(len(vals)))),
            }
            for sname, vals in sorted(by_subj.items())
        ]

        from modules.assignments.models import Assignment, Submission

        enrollments = list(
            BatchEnrollment.objects.select_related("batch__course")
            .filter(institute=ctx.institute, student_profile=sp)
        )
        enr_batches = [e.batch_id for e in enrollments]
        active_batches = [
            {
                "id": str(e.batch_id),
                "code": e.batch.code,
                "name": e.batch.name,
                "course_name": e.batch.course.name,
            }
            for e in enrollments
            if e.status == BatchEnrollment.Status.ACTIVE
        ]

        # Read-only exam schedule metadata for enrolled batches (strictly no questions, keys, or unpublished marks)
        now = timezone.now()
        scheduled_exams = list(
            Exam.objects.select_related("subject")
            .filter(
                institute=ctx.institute,
                audiences__batch_id__in=enr_batches,
            )
            .exclude(status__in=[Exam.Status.DRAFT, Exam.Status.ARCHIVED])
            .distinct()
            .order_by("-opens_at")[:25]
        )
        latest_attempt_by_exam: dict[UUID, str] = {}
        if scheduled_exams:
            for att in (
                ExamAttempt.objects.filter(
                    institute=ctx.institute,
                    student_profile=sp,
                    exam_id__in=[ex.id for ex in scheduled_exams],
                )
                .order_by("exam_id", "-attempt_number")
                .only("exam_id", "status")
            ):
                latest_attempt_by_exam.setdefault(att.exam_id, att.status)

        exam_schedule = [
            {
                "id": str(ex.id),
                "title": ex.title,
                "subject_name": ex.subject.name,
                "exam_type": ex.exam_type,
                "opens_at": ex.opens_at.isoformat(),
                "closes_at": ex.closes_at.isoformat(),
                "duration_minutes": ex.duration_minutes,
                "max_marks": str(ex.max_marks),
                "passing_marks": str(ex.passing_marks),
                "status": ex.status,
                "window_state": (
                    "UPCOMING"
                    if now < ex.opens_at
                    else ("OPEN" if now <= ex.closes_at else "CLOSED")
                ),
                "student_attempt_status": latest_attempt_by_exam.get(ex.id, "NOT_STARTED"),
            }
            for ex in scheduled_exams
        ]

        total_hw = Assignment.objects.filter(
            institute=ctx.institute,
            batch_id__in=enr_batches,
            status__in=[Assignment.Status.PUBLISHED, Assignment.Status.CLOSED],
        ).count()
        stu_subs = Submission.objects.filter(
            institute=ctx.institute, student_profile=sp, current_version_number__gte=1
        )
        return {
            "student_profile": {
                "full_name": sp.full_name,
                "admission_number": sp.admission_number,
                "branch_name": sp.primary_branch.name if sp.primary_branch else "",
                "branch_code": sp.primary_branch.code if sp.primary_branch else "",
                "batches": active_batches,
            },
            "assessment_count": len(scored),
            "total_published_records": len(pub_results),
            "average_percentage": avg_pct,
            "subject_performance": subject_perf,
            "exam_schedule": exam_schedule,
            "homework_summary": {
                "total": total_hw,
                "submitted": stu_subs.count(),
                "graded": stu_subs.filter(status=Submission.Status.GRADED, feedback_published=True).count(),
            },
            "published_results": [
                {
                    "id": str(r.id),
                    "exam_id": str(r.exam_id),
                    "exam_title": r.exam_version.title_snapshot,
                    "subject_name": r.exam.subject.name,
                    "max_marks": str(r.max_marks),
                    "obtained_marks": str(r.obtained_marks) if r.obtained_marks is not None else None,
                    "percentage": str(r.percentage) if r.percentage is not None else None,
                    "grade_label": r.grade_label,
                    "outcome": r.outcome,
                    "approved_feedback": r.approved_feedback,
                    "publication_version": r.publication_version,
                    "published_at": r.published_at.isoformat() if r.published_at else None,
                    "revision_count": r.revisions.count(),
                }
                for r in pub_results
            ],
        }
