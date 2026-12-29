from __future__ import annotations

from datetime import date
from uuid import UUID

from django.db.models import Q, QuerySet

from modules.audit.models import AuditEvent
from modules.common.context import RequestContext
from modules.identity.models import AccountInvitation, GuardianRelationship
from modules.tenants.models import (
    Branch,
    InstituteMembership,
    Permission,
    Role,
    TenantSubscription,
)


def list_scoped_branches(ctx: RequestContext) -> QuerySet[Branch]:
    assert ctx.institute_id is not None
    qs = Branch.objects.filter(institute_id=ctx.institute_id)
    if not ctx.all_branches_access:
        qs = qs.filter(id__in=ctx.allowed_branch_ids)
    return qs.order_by("name")


def list_scoped_roles(ctx: RequestContext) -> QuerySet[Role]:
    assert ctx.institute_id is not None
    return (
        Role.objects.filter(institute_id=ctx.institute_id)
        .prefetch_related("grants__permission")
        .order_by("-is_system_role", "name")
    )


def list_delegatable_permissions(ctx: RequestContext) -> QuerySet[Permission]:
    """Return only institute permissions that are delegatable and possessed by the caller."""
    return Permission.objects.filter(
        is_platform_only=False,
        is_delegatable_to_custom_role=True,
        codename__in=ctx.permissions,
    ).order_by("module", "codename")


def list_scoped_memberships(ctx: RequestContext) -> QuerySet[InstituteMembership]:
    assert ctx.institute_id is not None
    qs = (
        InstituteMembership.objects.select_related("user", "role")
        .prefetch_related("branch_scopes__branch")
        .filter(institute_id=ctx.institute_id)
    )
    if not ctx.all_branches_access:
        qs = qs.filter(branch_scopes__branch_id__in=ctx.allowed_branch_ids).distinct()
    return qs.order_by("-created_at")


def list_scoped_invitations(ctx: RequestContext) -> QuerySet[AccountInvitation]:
    assert ctx.institute_id is not None
    qs = AccountInvitation.objects.select_related("role", "invited_by").filter(
        institute_id=ctx.institute_id
    )
    if not ctx.all_branches_access:
        allowed_strs = {str(b) for b in ctx.allowed_branch_ids}
        matching_ids = [
            inv.id
            for inv in qs
            if not inv.all_branches_access and inv.branch_ids and set(inv.branch_ids).issubset(allowed_strs)
        ]
        qs = qs.filter(id__in=matching_ids)
    return qs.order_by("-created_at")


def get_active_subscription(institute_id: UUID) -> TenantSubscription | None:
    return (
        TenantSubscription.objects.select_related("plan")
        .filter(
            institute_id=institute_id,
            status__in=[
                TenantSubscription.Status.TRIAL,
                TenantSubscription.Status.ACTIVE,
                TenantSubscription.Status.GRACE,
            ],
        )
        .first()
    )


def list_scoped_tenant_audit(ctx: RequestContext) -> QuerySet[AuditEvent]:
    assert ctx.institute_id is not None
    return AuditEvent.objects.filter(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute_id,
    ).order_by("-created_at")


def list_verified_wards_for_guardian(ctx: RequestContext) -> QuerySet[GuardianRelationship]:
    assert ctx.institute_id is not None
    assert ctx.membership is not None
    today = date.today()
    return (
        GuardianRelationship.objects.select_related("student_membership__user", "student_membership__role")
        .filter(
            institute_id=ctx.institute_id,
            guardian_membership_id=ctx.membership.id,
            status=GuardianRelationship.Status.VERIFIED,
            revoked_at__isnull=True,
            is_restricted=False,
        )
        .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
        .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
        .order_by("created_at")
    )
