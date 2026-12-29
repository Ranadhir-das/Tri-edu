from __future__ import annotations

from uuid import UUID

from django.utils import timezone
from rest_framework import status
from rest_framework.request import Request

from modules.common.context import RequestContext, get_request_id, rls_platform_context, set_log_actor
from modules.common.exceptions import DomainError
from modules.identity.models import AuthSession, MfaDevice, User
from modules.identity.services import get_client_ip
from modules.tenants.models import Institute, InstituteMembership, SupportGrant


def _check_mfa_verified_if_enrolled(user: User, session: AuthSession) -> None:
    has_confirmed_mfa = MfaDevice.objects.filter(user=user, is_confirmed=True).exists()
    if has_confirmed_mfa and session.mfa_verified_at is None:
        raise DomainError(
            "Multi-factor authentication verification is required for this session.",
            code="mfa_required",
            status_code=status.HTTP_403_FORBIDDEN,
        )


def require_platform_superadmin(request: Request) -> RequestContext:
    user: User = request.user  # type: ignore[assignment]
    session: AuthSession = request.auth  # type: ignore[assignment]
    if not user.is_platform_superadmin:
        raise DomainError(
            "Platform Super Administrator privileges are required.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    _check_mfa_verified_if_enrolled(user, session)
    set_log_actor(user.id, None)
    return RequestContext(
        user=user,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
    )


def resolve_tenant_context(request: Request, *, allow_support_read_only: bool = False) -> RequestContext:
    """Resolve and verify server-side tenant context.

    Never trusts client-supplied tenant headers (`X-Institute-ID` / `X-Tenant-ID`) to override
    verified server membership; mismatches fail closed with 403.
    """
    user: User = request.user  # type: ignore[assignment]
    session: AuthSession = request.auth  # type: ignore[assignment]
    _check_mfa_verified_if_enrolled(user, session)

    client_inst_header = (
        request.META.get("HTTP_X_INSTITUTE_ID") or request.META.get("HTTP_X_TENANT_ID") or ""
    ).strip()

    # Optional audited read-only SupportGrant pathway for Platform Support / Ops
    support_grant_header = request.META.get("HTTP_X_SUPPORT_GRANT_ID", "").strip()
    if support_grant_header and allow_support_read_only and request.method in {"GET", "HEAD", "OPTIONS"}:
        if not (user.is_platform_superadmin or user.is_platform_support):
            raise DomainError(
                "Support grants are restricted to authorized platform personnel.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        now = timezone.now()
        with rls_platform_context():
            grant = (
                SupportGrant.objects.select_related("institute")
                .filter(id=support_grant_header, support_user=user)
                .first()
            )
            if grant is None or grant.revoked_at is not None or grant.starts_at > now or grant.expires_at <= now:
                raise DomainError(
                    "Support access grant is invalid, expired, or revoked.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            if client_inst_header and client_inst_header != str(grant.institute_id):
                raise DomainError(
                    "Client tenant identifier does not match verified support grant.",
                    code="tenant_access_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            set_log_actor(user.id, grant.institute_id)
            return RequestContext(
                user=user,
                request_id=get_request_id(),
                ip_address=get_client_ip(request),
                institute=grant.institute,
                membership=None,
                permissions=frozenset(
                    {
                        "tenancy.institute.read",
                        "tenancy.branch.read",
                        "tenancy.role.read",
                        "tenancy.membership.read",
                        "audit.tenant.read",
                    }
                ),
                all_branches_access=True,
                allowed_branch_ids=frozenset(),
                support_grant_id=grant.id,
            )

    if session.active_membership_id is None:
        raise DomainError(
            "No active institute membership selected for this session.",
            code="tenant_access_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    with rls_platform_context():
        membership = (
            InstituteMembership.objects.select_related("institute", "role")
            .prefetch_related("role__grants", "branch_scopes")
            .filter(id=session.active_membership_id, user=user)
            .first()
        )
        if membership is None:
            raise DomainError(
                "Active institute membership could not be verified.",
                code="tenant_access_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if client_inst_header and client_inst_header != str(membership.institute_id):
            raise DomainError(
                "Client-supplied tenant identifier cannot override verified membership context.",
                code="tenant_access_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if membership.institute.status != Institute.Status.ACTIVE:
            raise DomainError(
                "This institute is suspended or inactive.",
                code="institute_suspended",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if membership.status != InstituteMembership.Status.ACTIVE:
            raise DomainError(
                "Your institute membership has been deactivated or suspended.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if not membership.role.is_active:
            raise DomainError(
                "Assigned role is inactive.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        perms = frozenset(membership.role.grants.values_list("permission_id", flat=True))
        branch_ids = frozenset(membership.branch_scopes.values_list("branch_id", flat=True))

    set_log_actor(user.id, membership.institute_id)
    return RequestContext(
        user=user,
        request_id=get_request_id(),
        ip_address=get_client_ip(request),
        institute=membership.institute,
        membership=membership,
        permissions=perms,
        all_branches_access=membership.all_branches_access,
        allowed_branch_ids=branch_ids,
    )


def require_permission(ctx: RequestContext, codename: str) -> None:
    if not ctx.has_permission(codename):
        raise DomainError(
            f"Missing required permission: {codename}.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )


def require_branch_access(ctx: RequestContext, branch_id: UUID) -> None:
    if not ctx.can_access_branch(branch_id):
        raise DomainError(
            "You do not have access to this branch.",
            code="branch_scope_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
