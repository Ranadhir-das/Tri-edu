from __future__ import annotations

from datetime import date
from uuid import UUID

from django.db.models import Q, QuerySet

from modules.academics.models import (
    Batch,
    BatchEnrollment,
    Classroom,
    ClassSession,
    TeacherAssignment,
    TimetableSlot,
)
from modules.common.context import RequestContext
from modules.identity.models import GuardianRelationship
from modules.tenants.policies import is_guardian_context, is_student_context, is_teacher_context


def teacher_assigned_batch_ids(ctx: RequestContext) -> set[UUID]:
    assert ctx.institute is not None and ctx.membership is not None
    today = date.today()
    direct = set(
        TeacherAssignment.objects.filter(
            institute=ctx.institute,
            teacher_membership=ctx.membership,
            status=TeacherAssignment.Status.ACTIVE,
            effective_from__lte=today,
        )
        .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
        .values_list("batch_id", flat=True)
    )
    sub_batches = set(
        ClassSession.objects.filter(
            institute=ctx.institute,
            substitute_teacher_membership=ctx.membership,
            status__in=[ClassSession.Status.SCHEDULED, ClassSession.Status.STARTED],
        ).values_list("batch_id", flat=True)
    )
    return direct | sub_batches


def student_active_batch_ids(institute_id: UUID, student_membership_id: UUID) -> set[UUID]:
    return set(
        BatchEnrollment.objects.filter(
            institute_id=institute_id,
            student_profile__membership_id=student_membership_id,
            status=BatchEnrollment.Status.ACTIVE,
        ).values_list("batch_id", flat=True)
    )


def guardian_verified_ward_batch_ids(ctx: RequestContext) -> set[UUID]:
    assert ctx.institute is not None and ctx.membership is not None
    today = date.today()
    ward_mem_ids = list(
        GuardianRelationship.objects.filter(
            institute=ctx.institute,
            guardian_membership=ctx.membership,
            status=GuardianRelationship.Status.VERIFIED,
            revoked_at__isnull=True,
            is_restricted=False,
        )
        .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
        .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
        .values_list("student_membership_id", flat=True)
    )
    if not ward_mem_ids:
        return set()
    return set(
        BatchEnrollment.objects.filter(
            institute=ctx.institute,
            student_profile__membership_id__in=ward_mem_ids,
            status=BatchEnrollment.Status.ACTIVE,
        ).values_list("batch_id", flat=True)
    )


def scoped_batches_queryset(ctx: RequestContext) -> QuerySet[Batch]:
    assert ctx.institute is not None
    qs = Batch.objects.select_related("branch", "academic_year", "course").filter(
        institute=ctx.institute
    )
    if is_student_context(ctx) and ctx.membership:
        return qs.filter(id__in=student_active_batch_ids(ctx.institute.id, ctx.membership.id))
    if is_guardian_context(ctx):
        return qs.filter(id__in=guardian_verified_ward_batch_ids(ctx))
    if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
        return qs.filter(id__in=teacher_assigned_batch_ids(ctx))
    if not ctx.all_branches_access:
        qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
    return qs


def scoped_classrooms_queryset(ctx: RequestContext) -> QuerySet[Classroom]:
    assert ctx.institute is not None
    qs = Classroom.objects.select_related("branch").filter(institute=ctx.institute)
    if not ctx.all_branches_access:
        qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
    return qs


def scoped_timetable_slots_queryset(ctx: RequestContext) -> QuerySet[TimetableSlot]:
    assert ctx.institute is not None
    qs = TimetableSlot.objects.select_related(
        "branch", "batch", "subject", "teacher_membership__user", "classroom"
    ).filter(institute=ctx.institute)
    if is_student_context(ctx) and ctx.membership:
        return qs.filter(
            batch_id__in=student_active_batch_ids(ctx.institute.id, ctx.membership.id),
            status=TimetableSlot.Status.ACTIVE,
        )
    if is_guardian_context(ctx):
        return qs.filter(
            batch_id__in=guardian_verified_ward_batch_ids(ctx),
            status=TimetableSlot.Status.ACTIVE,
        )
    if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
        assert ctx.membership is not None
        return qs.filter(teacher_membership=ctx.membership)
    if not ctx.all_branches_access:
        qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
    return qs


def scoped_sessions_queryset(ctx: RequestContext) -> QuerySet[ClassSession]:
    assert ctx.institute is not None
    qs = ClassSession.objects.select_related(
        "branch",
        "batch",
        "subject",
        "teacher_membership__user",
        "substitute_teacher_membership__user",
        "classroom",
    ).filter(institute=ctx.institute)
    if is_student_context(ctx) and ctx.membership:
        return qs.filter(batch_id__in=student_active_batch_ids(ctx.institute.id, ctx.membership.id))
    if is_guardian_context(ctx):
        return qs.filter(batch_id__in=guardian_verified_ward_batch_ids(ctx))
    if is_teacher_context(ctx) and not ctx.has_permission("academics.manage"):
        assert ctx.membership is not None
        return qs.filter(
            Q(teacher_membership=ctx.membership) | Q(substitute_teacher_membership=ctx.membership)
        )
    if not ctx.all_branches_access:
        qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
    return qs
