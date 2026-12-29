from __future__ import annotations

from django.db.models import Q, QuerySet

from modules.admissions.models import Enquiry, StudentProfile
from modules.common.context import RequestContext
from modules.identity.models import GuardianRelationship


def scoped_enquiries_queryset(ctx: RequestContext) -> QuerySet[Enquiry]:
    assert ctx.institute is not None
    qs = Enquiry.objects.select_related(
        "interested_branch", "assigned_to__user", "created_by"
    ).filter(institute=ctx.institute)
    if not ctx.all_branches_access:
        qs = qs.filter(interested_branch_id__in=ctx.allowed_branch_ids)
    return qs


def scoped_students_queryset(ctx: RequestContext) -> QuerySet[StudentProfile]:
    """Return students visible to the authenticated actor's verified scope."""
    assert ctx.institute is not None
    qs = StudentProfile.objects.select_related(
        "primary_branch", "membership__user", "admitted_by"
    ).filter(institute=ctx.institute)

    if ctx.membership and ctx.membership.role.role_category == "STUDENT":
        return qs.filter(membership=ctx.membership)

    if ctx.membership and ctx.membership.role.role_category == "GUARDIAN":
        from datetime import date

        today = date.today()
        ward_ids = GuardianRelationship.objects.filter(
            institute=ctx.institute,
            guardian_membership=ctx.membership,
            status=GuardianRelationship.Status.VERIFIED,
            revoked_at__isnull=True,
        ).filter(
            Q(effective_from__isnull=True) | Q(effective_from__lte=today),
            Q(effective_to__isnull=True) | Q(effective_to__gte=today),
        ).values_list("student_membership_id", flat=True)
        return qs.filter(membership_id__in=ward_ids)

    if not ctx.all_branches_access:
        qs = qs.filter(primary_branch_id__in=ctx.allowed_branch_ids)
    return qs


def scoped_guardian_links_queryset(ctx: RequestContext) -> QuerySet[GuardianRelationship]:
    assert ctx.institute is not None
    qs = GuardianRelationship.objects.select_related(
        "guardian_membership__user",
        "student_membership__user",
        "student_membership__student_profile__primary_branch",
        "verified_by",
        "revoked_by",
    ).filter(institute=ctx.institute)

    if not ctx.all_branches_access:
        qs = qs.filter(
            student_membership__student_profile__primary_branch_id__in=ctx.allowed_branch_ids
        )
    return qs
