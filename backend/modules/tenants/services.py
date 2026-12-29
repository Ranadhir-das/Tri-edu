from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status

from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_platform_context, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.identity.models import AccountInvitation, AuthSession, User
from modules.identity.tokens import generate_opaque_token, hash_token
from modules.tenants.catalog import BUILT_IN_ROLE_TEMPLATES, PERMISSION_CATALOG
from modules.tenants.models import (
    Branch,
    BranchScope,
    FeatureEntitlement,
    Institute,
    InstituteMembership,
    Permission,
    Role,
    RoleGrant,
    SaaSPlan,
    SupportGrant,
    TenantSetting,
    TenantSubscription,
)
from modules.tenants.policies import require_branch_access, require_permission
from modules.tenants.selectors import get_active_subscription


def ensure_permission_catalog() -> None:
    for codename, module, desc, delegatable, platform_only in PERMISSION_CATALOG:
        Permission.objects.update_or_create(
            codename=codename,
            defaults={
                "module": module,
                "description": desc,
                "is_delegatable_to_custom_role": delegatable,
                "is_platform_only": platform_only,
            },
        )


def ensure_default_saas_plans() -> list[SaaSPlan]:
    defaults = [
        {
            "code": "starter",
            "name": "Starter Coaching Plan",
            "description": "Single or dual branch coaching centers up to 500 registered students.",
            "default_max_branches": 2,
            "default_max_students": 500,
            "default_max_staff": 30,
            "default_storage_gb": 20,
            "default_features": {"live_classes": True, "manual_fees": True, "offline_notes": True},
        },
        {
            "code": "growth",
            "name": "Growth Multi-Branch Plan",
            "description": "Growing coaching networks up to 3,000 registered students across 10 branches.",
            "default_max_branches": 10,
            "default_max_students": 3000,
            "default_max_staff": 150,
            "default_storage_gb": 100,
            "default_features": {"live_classes": True, "manual_fees": True, "offline_notes": True},
        },
        {
            "code": "enterprise",
            "name": "Enterprise Academy Plan",
            "description": "Multi-city coaching institutions up to 10,000 registered students.",
            "default_max_branches": 50,
            "default_max_students": 10000,
            "default_max_staff": 500,
            "default_storage_gb": 500,
            "default_features": {"live_classes": True, "manual_fees": True, "offline_notes": True},
        },
    ]
    plans: list[SaaSPlan] = []
    for item in defaults:
        plan, _ = SaaSPlan.objects.get_or_create(code=item["code"], defaults=item)
        plans.append(plan)
    return plans


def seed_institute_roles(institute: Institute) -> dict[str, Role]:
    """Seed all 10 built-in roles and permission grants for a newly created institute."""
    ensure_permission_catalog()
    roles_by_code: dict[str, Role] = {}
    with rls_tenant_context(institute.id):
        for code, cfg in BUILT_IN_ROLE_TEMPLATES.items():
            role, _ = Role.objects.get_or_create(
                institute=institute,
                code=code,
                defaults={
                    "name": str(cfg["name"]),
                    "role_category": str(cfg["category"]),
                    "is_system_role": True,
                    "is_active": True,
                },
            )
            raw_perms = cfg["permissions"]
            perm_codes = list(raw_perms) if isinstance(raw_perms, list) else []
            for perm_code in perm_codes:
                RoleGrant.objects.get_or_create(
                    institute=institute,
                    role=role,
                    permission_id=perm_code,
                )
            roles_by_code[code] = role
    return roles_by_code


def sync_all_institutes_permissions() -> None:
    """Idempotently sync catalog permissions onto all existing institutes' built-in system roles."""
    ensure_permission_catalog()
    for inst in Institute.objects.all():
        seed_institute_roles(inst)


@transaction.atomic
def create_institute_with_bootstrap(
    *,
    ctx: RequestContext,
    name: str,
    slug: str,
    timezone_name: str = "Asia/Kolkata",
    currency: str = "INR",
    legal_name: str = "",
    contact_email: str = "",
    contact_phone: str = "",
    plan_id: UUID | None = None,
    max_branches: int | None = None,
    max_students: int | None = None,
    max_staff: int | None = None,
    initial_branch_name: str = "Main Branch",
    initial_branch_code: str = "MAIN",
    initial_branch_city: str = "",
    owner_email: str | None = None,
    owner_full_name: str = "",
) -> dict[str, Any]:
    ensure_permission_catalog()
    plans = ensure_default_saas_plans()
    plan = SaaSPlan.objects.filter(id=plan_id, is_active=True).first() if plan_id else plans[0]
    if plan is None:
        raise DomainError("Selected SaaS plan was not found or is inactive.", code="validation_error")

    clean_slug = slug.strip().lower()
    if Institute.objects.filter(slug__iexact=clean_slug).exists():
        raise DomainError(
            "An institute with this slug already exists.",
            code="validation_error",
            field_errors={"slug": ["This institute slug is already taken."]},
        )

    institute = Institute.objects.create(
        name=name.strip(),
        slug=clean_slug,
        legal_name=legal_name.strip() or name.strip(),
        timezone=timezone_name,
        currency=currency.upper(),
        contact_email=contact_email.strip().lower(),
        contact_phone=contact_phone.strip(),
        status=Institute.Status.ACTIVE,
        created_by=ctx.user,
    )

    roles = seed_institute_roles(institute)

    with rls_tenant_context(institute.id):
        TenantSetting.objects.create(institute=institute)
        subscription = TenantSubscription.objects.create(
            institute=institute,
            plan=plan,
            status=TenantSubscription.Status.ACTIVE,
            max_branches=max_branches or plan.default_max_branches,
            max_students=max_students or plan.default_max_students,
            max_staff=max_staff or plan.default_max_staff,
            max_storage_gb=plan.default_storage_gb,
            starts_on=date.today(),
        )
        for key, enabled in (plan.default_features or {}).items():
            FeatureEntitlement.objects.create(
                institute=institute,
                feature_key=str(key),
                is_enabled=bool(enabled),
            )
        initial_branch = Branch.objects.create(
            institute=institute,
            code=initial_branch_code.strip().upper() or "MAIN",
            name=initial_branch_name.strip() or "Main Branch",
            city=initial_branch_city.strip(),
            timezone=timezone_name,
            status=Branch.Status.ACTIVE,
        )

    owner_invite = None
    owner_invite_token: str | None = None
    if owner_email and owner_email.strip():
        owner_role = roles["INSTITUTE_OWNER"]
        owner_invite_token = generate_opaque_token(32)
        owner_invite = AccountInvitation.objects.create(
            institute=institute,
            email=owner_email.strip().lower(),
            full_name=owner_full_name.strip() or "Institute Owner",
            role=owner_role,
            all_branches_access=True,
            branch_ids=[],
            token_hash=hash_token(owner_invite_token),
            invited_by=ctx.user,
            status=AccountInvitation.Status.PENDING,
            expires_at=timezone.now() + settings.INVITATION_TTL,
        )

    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        institute_id=institute.id,
        action="platform.institute.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Institute",
        target_id=institute.id,
        metadata={
            "slug": institute.slug,
            "plan_code": plan.code,
            "initial_branch_code": initial_branch.code,
            "owner_invited": bool(owner_invite),
        },
        ip_address=ctx.ip_address,
    )

    return {
        "institute": institute,
        "subscription": subscription,
        "initial_branch": initial_branch,
        "owner_invitation": owner_invite,
        "owner_invitation_token": owner_invite_token,
    }


@transaction.atomic
def invite_institute_owner(
    *,
    ctx: RequestContext,
    institute: Institute,
    email: str,
    full_name: str = "",
) -> tuple[AccountInvitation, str]:
    with rls_tenant_context(institute.id):
        owner_role = Role.objects.filter(
            institute=institute, role_category=Role.Category.INSTITUTE_OWNER
        ).first()
        if owner_role is None:
            roles = seed_institute_roles(institute)
            owner_role = roles["INSTITUTE_OWNER"]

    raw_token = generate_opaque_token(32)
    invite = AccountInvitation.objects.create(
        institute=institute,
        email=email.strip().lower(),
        full_name=full_name.strip() or "Institute Owner",
        role=owner_role,
        all_branches_access=True,
        branch_ids=[],
        token_hash=hash_token(raw_token),
        invited_by=ctx.user,
        status=AccountInvitation.Status.PENDING,
        expires_at=timezone.now() + settings.INVITATION_TTL,
    )
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        institute_id=institute.id,
        action="platform.institute.owner_invited",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="AccountInvitation",
        target_id=invite.id,
        metadata={"invitee_email": invite.email},
        ip_address=ctx.ip_address,
    )
    return invite, raw_token


@transaction.atomic
def set_institute_status(
    *,
    ctx: RequestContext,
    institute: Institute,
    new_status: str,
    reason: str = "",
) -> Institute:
    now = timezone.now()
    old_status = institute.status
    institute.status = new_status
    if new_status == Institute.Status.SUSPENDED:
        institute.suspended_reason = reason.strip() or "Suspended by Platform Operations"
        institute.suspended_at = now
        # Immediately invalidate active sessions scoped to this institute
        with rls_platform_context():
            member_ids = list(
                InstituteMembership.objects.filter(institute=institute).values_list("id", flat=True)
            )
        if member_ids:
            AuthSession.objects.filter(
                active_membership_id__in=member_ids, revoked_at__isnull=True
            ).update(revoked_at=now, revoked_reason="institute_suspended")
        from modules.live_classes.services import revoke_live_access_for_institute

        revoke_live_access_for_institute(
            institute_id=institute.id,
            actor_user=ctx.user,
            reason=institute.suspended_reason,
        )
    elif new_status == Institute.Status.ACTIVE:
        institute.suspended_reason = ""
        institute.suspended_at = None

    institute.save(update_fields=["status", "suspended_reason", "suspended_at", "updated_at"])
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        institute_id=institute.id,
        action=f"platform.institute.{new_status.lower()}",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Institute",
        target_id=institute.id,
        reason=reason,
        metadata={"previous_status": old_status, "new_status": new_status},
        ip_address=ctx.ip_address,
    )
    return institute


@transaction.atomic
def update_institute_subscription(
    *,
    ctx: RequestContext,
    institute: Institute,
    plan_id: UUID | None = None,
    max_branches: int | None = None,
    max_students: int | None = None,
    max_staff: int | None = None,
    max_storage_gb: int | None = None,
    notes: str | None = None,
) -> TenantSubscription:
    with rls_tenant_context(institute.id):
        sub = get_active_subscription(institute.id)
        if sub is None:
            raise DomainError("No active subscription found for institute.", code="resource_not_found")
        if plan_id is not None:
            plan = SaaSPlan.objects.filter(id=plan_id, is_active=True).first()
            if plan is None:
                raise DomainError("Invalid SaaS plan.", code="validation_error")
            sub.plan = plan
        if max_branches is not None:
            sub.max_branches = max_branches
        if max_students is not None:
            sub.max_students = max_students
        if max_staff is not None:
            sub.max_staff = max_staff
        if max_storage_gb is not None:
            sub.max_storage_gb = max_storage_gb
        if notes is not None:
            sub.notes = notes
        sub.save()

    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        institute_id=institute.id,
        action="platform.subscription.updated",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="TenantSubscription",
        target_id=sub.id,
        metadata={
            "plan_code": sub.plan.code,
            "max_branches": sub.max_branches,
            "max_students": sub.max_students,
            "max_staff": sub.max_staff,
        },
        ip_address=ctx.ip_address,
    )
    return sub


@transaction.atomic
def create_support_grant(
    *,
    ctx: RequestContext,
    institute: Institute,
    support_user_id: UUID,
    reason: str,
    ticket_reference: str,
    duration_minutes: int = 60,
) -> SupportGrant:
    if duration_minutes < 5 or duration_minutes > settings.SUPPORT_GRANT_MAX_HOURS * 60:
        raise DomainError(
            f"Support grant duration must be between 5 and {settings.SUPPORT_GRANT_MAX_HOURS * 60} minutes.",
            code="validation_error",
            field_errors={"duration_minutes": ["Exceeds maximum allowed 4-hour support access window."]},
        )
    support_user = User.objects.filter(id=support_user_id, is_active=True).first()
    if support_user is None or not (
        support_user.is_platform_superadmin or support_user.is_platform_support
    ):
        raise DomainError(
            "Support user must be an active platform operator or support agent.",
            code="validation_error",
        )
    now = timezone.now()
    with rls_tenant_context(institute.id):
        grant = SupportGrant.objects.create(
            institute=institute,
            support_user=support_user,
            approved_by=ctx.user,
            reason=reason.strip(),
            ticket_reference=ticket_reference.strip(),
            access_level=SupportGrant.AccessLevel.READ_ONLY,
            starts_at=now,
            expires_at=now + timedelta(minutes=duration_minutes),
        )
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        institute_id=institute.id,
        support_grant_id=grant.id,
        action="platform.support_grant.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="SupportGrant",
        target_id=grant.id,
        reason=reason.strip(),
        metadata={"ticket_reference": ticket_reference.strip(), "duration_minutes": duration_minutes},
        ip_address=ctx.ip_address,
    )
    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=institute.id,
        support_grant_id=grant.id,
        action="tenancy.support_grant.granted",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="SupportGrant",
        target_id=grant.id,
        reason=reason.strip(),
        metadata={"ticket_reference": ticket_reference.strip(), "expires_at": grant.expires_at.isoformat()},
        ip_address=ctx.ip_address,
    )
    return grant


@transaction.atomic
def revoke_support_grant(*, ctx: RequestContext, grant_id: UUID, institute_id: UUID) -> SupportGrant:
    with rls_tenant_context(institute_id):
        grant = SupportGrant.objects.filter(id=grant_id, institute_id=institute_id).first()
        if grant is None:
            raise DomainError(
                "Support grant not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        grant.revoked_at = timezone.now()
        grant.revoked_by = ctx.user
        grant.save(update_fields=["revoked_at", "revoked_by", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        institute_id=institute_id,
        support_grant_id=grant.id,
        action="platform.support_grant.revoked",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="SupportGrant",
        target_id=grant.id,
        ip_address=ctx.ip_address,
    )
    return grant


# ---------------- INSTITUTE-SCOPED OPERATIONS ---------------- #


@transaction.atomic
def create_branch(
    *,
    ctx: RequestContext,
    code: str,
    name: str,
    address_line: str = "",
    city: str = "",
    timezone_name: str = "Asia/Kolkata",
    is_virtual: bool = False,
) -> Branch:
    assert ctx.institute is not None
    require_permission(ctx, "tenancy.branch.manage")
    if not ctx.all_branches_access:
        raise DomainError(
            "Creating new branches requires institute-wide branch authority.",
            code="branch_scope_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    with rls_tenant_context(ctx.institute.id):
        sub = get_active_subscription(ctx.institute.id)
        active_count = Branch.objects.filter(
            institute=ctx.institute, status=Branch.Status.ACTIVE
        ).count()
        if sub and active_count >= sub.max_branches:
            raise DomainError(
                f"Branch quota exceeded (limit: {sub.max_branches}). Contact platform operations to adjust plan.",
                code="quota_exceeded",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        try:
            branch = Branch.objects.create(
                institute=ctx.institute,
                code=code.strip().upper(),
                name=name.strip(),
                address_line=address_line.strip(),
                city=city.strip(),
                timezone=timezone_name,
                is_virtual=is_virtual,
                status=Branch.Status.ACTIVE,
            )
        except IntegrityError as exc:
            raise DomainError(
                "A branch with this code already exists in this institute.",
                code="validation_error",
                field_errors={"code": ["Branch code must be unique within the institute."]},
            ) from exc

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="tenancy.branch.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Branch",
        target_id=branch.id,
        metadata={"code": branch.code, "name": branch.name},
        ip_address=ctx.ip_address,
    )
    return branch


@transaction.atomic
def update_branch(
    *,
    ctx: RequestContext,
    branch_id: UUID,
    data: dict[str, Any],
) -> Branch:
    assert ctx.institute is not None
    require_permission(ctx, "tenancy.branch.manage")
    require_branch_access(ctx, branch_id)

    with rls_tenant_context(ctx.institute.id):
        branch = Branch.objects.filter(id=branch_id, institute=ctx.institute).first()
        if branch is None:
            raise DomainError(
                "Branch not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        for field in ("name", "address_line", "city", "timezone", "is_virtual", "status"):
            if field in data:
                setattr(branch, field, data[field])
        branch.save()

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="tenancy.branch.updated",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Branch",
        target_id=branch.id,
        metadata={"updated_fields": sorted(data.keys())},
        ip_address=ctx.ip_address,
    )
    return branch


def _validate_custom_role_permissions(ctx: RequestContext, perm_codes: list[str]) -> list[Permission]:
    unique_codes = sorted(set(perm_codes))
    if not unique_codes:
        raise DomainError(
            "Custom role must include at least one permission.",
            code="validation_error",
            field_errors={"permissions": ["Select at least one permission."]},
        )
    perms = list(Permission.objects.filter(codename__in=unique_codes))
    found_codes = {p.codename for p in perms}
    missing = set(unique_codes) - found_codes
    if missing:
        raise DomainError(
            f"Unknown permission codenames: {', '.join(sorted(missing))}",
            code="validation_error",
            field_errors={"permissions": ["One or more permission codenames are invalid."]},
        )

    for perm in perms:
        if perm.is_platform_only or not perm.is_delegatable_to_custom_role:
            raise DomainError(
                f"Permission '{perm.codename}' cannot be delegated to custom roles.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if perm.codename not in ctx.permissions:
            raise DomainError(
                f"Cannot grant permission '{perm.codename}' that you do not possess.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
    return perms


@transaction.atomic
def create_custom_role(
    *,
    ctx: RequestContext,
    code: str,
    name: str,
    permissions: list[str],
) -> Role:
    assert ctx.institute is not None
    require_permission(ctx, "tenancy.role.manage")
    validated_perms = _validate_custom_role_permissions(ctx, permissions)

    with rls_tenant_context(ctx.institute.id):
        try:
            role = Role.objects.create(
                institute=ctx.institute,
                code=code.strip().upper(),
                name=name.strip(),
                role_category=Role.Category.CUSTOM,
                is_system_role=False,
                is_active=True,
            )
        except IntegrityError as exc:
            raise DomainError(
                "A role with this code already exists in this institute.",
                code="validation_error",
                field_errors={"code": ["Role code must be unique."]},
            ) from exc

        for perm in validated_perms:
            RoleGrant.objects.create(institute=ctx.institute, role=role, permission=perm)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="tenancy.role.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Role",
        target_id=role.id,
        metadata={"code": role.code, "permissions": [p.codename for p in validated_perms]},
        ip_address=ctx.ip_address,
    )
    return role


@transaction.atomic
def update_custom_role(
    *,
    ctx: RequestContext,
    role_id: UUID,
    name: str | None = None,
    permissions: list[str] | None = None,
    is_active: bool | None = None,
) -> Role:
    assert ctx.institute is not None
    require_permission(ctx, "tenancy.role.manage")

    with rls_tenant_context(ctx.institute.id):
        role = Role.objects.filter(id=role_id, institute=ctx.institute).first()
        if role is None:
            raise DomainError(
                "Role not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if role.is_system_role:
            raise DomainError(
                "Built-in system roles cannot be modified directly; create a custom role instead.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if name is not None:
            role.name = name.strip()
        if is_active is not None:
            role.is_active = is_active
        role.save()

        if permissions is not None:
            validated_perms = _validate_custom_role_permissions(ctx, permissions)
            RoleGrant.objects.filter(institute=ctx.institute, role=role).delete()
            for perm in validated_perms:
                RoleGrant.objects.create(institute=ctx.institute, role=role, permission=perm)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="tenancy.role.updated",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Role",
        target_id=role.id,
        ip_address=ctx.ip_address,
    )
    return role


def _assert_can_assign_role(ctx: RequestContext, target_role: Role) -> None:
    if target_role.role_category == Role.Category.INSTITUTE_OWNER and not ctx.has_permission(
        "tenancy.owner.manage"
    ):
        raise DomainError(
            "Only an Institute Owner may assign the Institute Owner role.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    role_perms = set(target_role.grants.values_list("permission_id", flat=True))
    excess = role_perms - ctx.permissions
    if excess:
        raise DomainError(
            "Cannot assign a role containing permissions you do not possess.",
            code="permission_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )


@transaction.atomic
def invite_staff_member(
    *,
    ctx: RequestContext,
    email: str,
    full_name: str,
    role_id: UUID,
    all_branches_access: bool = False,
    branch_ids: list[UUID] | None = None,
) -> tuple[AccountInvitation, str]:
    assert ctx.institute is not None
    require_permission(ctx, "tenancy.membership.manage")

    branch_ids = branch_ids or []
    if all_branches_access and not ctx.all_branches_access:
        raise DomainError(
            "Branch-scoped managers cannot grant institute-wide branch access.",
            code="branch_scope_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    for bid in branch_ids:
        require_branch_access(ctx, bid)

    with rls_tenant_context(ctx.institute.id):
        role = Role.objects.prefetch_related("grants").filter(
            id=role_id, institute=ctx.institute, is_active=True
        ).first()
        if role is None:
            raise DomainError(
                "Target role not found in this institute.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        _assert_can_assign_role(ctx, role)

        # Verify all requested branches belong to this institute
        if branch_ids:
            valid_count = Branch.objects.filter(
                institute=ctx.institute, id__in=branch_ids
            ).count()
            if valid_count != len(set(branch_ids)):
                raise DomainError(
                    "One or more selected branches do not belong to this institute.",
                    code="validation_error",
                    field_errors={"branch_ids": ["Invalid branch selection for this institute."]},
                )

        # Check manual staff/student quota
        sub = get_active_subscription(ctx.institute.id)
        if sub is not None:
            is_student_role = role.role_category == Role.Category.STUDENT
            if is_student_role:
                student_count = InstituteMembership.objects.filter(
                    institute=ctx.institute,
                    role__role_category=Role.Category.STUDENT,
                    status=InstituteMembership.Status.ACTIVE,
                ).count()
                if student_count >= sub.max_students:
                    raise DomainError(
                        f"Student quota exceeded (limit: {sub.max_students}).",
                        code="quota_exceeded",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )
            elif role.role_category != Role.Category.GUARDIAN:
                staff_count = InstituteMembership.objects.filter(
                    institute=ctx.institute,
                    status=InstituteMembership.Status.ACTIVE,
                ).exclude(role__role_category__in=[Role.Category.STUDENT, Role.Category.GUARDIAN]).count()
                if staff_count >= sub.max_staff:
                    raise DomainError(
                        f"Staff quota exceeded (limit: {sub.max_staff}).",
                        code="quota_exceeded",
                        status_code=status.HTTP_403_FORBIDDEN,
                    )

    raw_token = generate_opaque_token(32)
    invite = AccountInvitation.objects.create(
        institute=ctx.institute,
        email=email.strip().lower(),
        full_name=full_name.strip(),
        role=role,
        all_branches_access=all_branches_access,
        branch_ids=[str(b) for b in branch_ids],
        token_hash=hash_token(raw_token),
        invited_by=ctx.user,
        status=AccountInvitation.Status.PENDING,
        expires_at=timezone.now() + settings.INVITATION_TTL,
    )
    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="tenancy.membership.invited",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="AccountInvitation",
        target_id=invite.id,
        metadata={"invitee_email": invite.email, "role_code": role.code},
        ip_address=ctx.ip_address,
    )
    return invite, raw_token


@transaction.atomic
def update_membership(
    *,
    ctx: RequestContext,
    membership_id: UUID,
    status_val: str | None = None,
    role_id: UUID | None = None,
    all_branches_access: bool | None = None,
    branch_ids: list[UUID] | None = None,
) -> InstituteMembership:
    assert ctx.institute is not None
    require_permission(ctx, "tenancy.membership.manage")

    with rls_tenant_context(ctx.institute.id):
        membership = (
            InstituteMembership.objects.select_related("role", "user")
            .prefetch_related("branch_scopes")
            .filter(id=membership_id, institute=ctx.institute)
            .first()
        )
        if membership is None:
            raise DomainError(
                "Membership not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        # Protect Institute Owner memberships from non-Owner edits
        if membership.role.role_category == Role.Category.INSTITUTE_OWNER and not ctx.has_permission(
            "tenancy.owner.manage"
        ):
            raise DomainError(
                "Only an Institute Owner may modify an Institute Owner membership.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        # Branch-scoped manager may only edit memberships inside their branch scope
        if not ctx.all_branches_access:
            target_branches = set(membership.branch_scopes.values_list("branch_id", flat=True))
            if membership.all_branches_access or not target_branches.issubset(ctx.allowed_branch_ids):
                raise DomainError(
                    "Cannot modify a membership outside your authorized branch scope.",
                    code="branch_scope_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        if role_id is not None:
            new_role = Role.objects.prefetch_related("grants").filter(
                id=role_id, institute=ctx.institute, is_active=True
            ).first()
            if new_role is None:
                raise DomainError("Target role not found.", code="resource_not_found", status_code=404)
            _assert_can_assign_role(ctx, new_role)
            membership.role = new_role

        if all_branches_access is not None:
            if all_branches_access and not ctx.all_branches_access:
                raise DomainError(
                    "Branch-scoped managers cannot grant institute-wide branch access.",
                    code="branch_scope_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            membership.all_branches_access = all_branches_access

        if branch_ids is not None:
            for bid in branch_ids:
                require_branch_access(ctx, bid)
            valid_branches = list(Branch.objects.filter(institute=ctx.institute, id__in=branch_ids))
            if len(valid_branches) != len(set(branch_ids)):
                raise DomainError("Invalid branch selection.", code="validation_error")
            BranchScope.objects.filter(institute=ctx.institute, membership=membership).delete()
            for br in valid_branches:
                BranchScope.objects.create(
                    institute=ctx.institute, membership=membership, branch=br
                )

        if status_val is not None:
            if (
                membership.role.role_category == Role.Category.INSTITUTE_OWNER
                and status_val != InstituteMembership.Status.ACTIVE
            ):
                active_owners = InstituteMembership.objects.filter(
                    institute=ctx.institute,
                    role__role_category=Role.Category.INSTITUTE_OWNER,
                    status=InstituteMembership.Status.ACTIVE,
                ).exclude(id=membership.id).count()
                if active_owners == 0:
                    raise DomainError(
                        "Cannot deactivate the last active Institute Owner.",
                        code="invalid_state_transition",
                        status_code=status.HTTP_409_CONFLICT,
                    )
            membership.status = status_val
            if status_val in {
                InstituteMembership.Status.DEACTIVATED,
                InstituteMembership.Status.SUSPENDED,
            }:
                membership.deactivated_at = timezone.now()
            elif status_val == InstituteMembership.Status.ACTIVE:
                membership.deactivated_at = None

        membership.permission_version += 1
        membership.save()

    # Revoke active sessions bound to a deactivated/suspended membership immediately
    if status_val in {
        InstituteMembership.Status.DEACTIVATED,
        InstituteMembership.Status.SUSPENDED,
    }:
        AuthSession.objects.filter(
            active_membership_id=membership.id, revoked_at__isnull=True
        ).update(revoked_at=timezone.now(), revoked_reason="membership_revoked")
        from modules.live_classes.services import revoke_live_access_for_membership

        revoke_live_access_for_membership(
            institute_id=ctx.institute.id,
            membership_id=membership.id,
            actor_user=ctx.user,
            reason=f"membership_{status_val.lower()}",
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="tenancy.membership.updated",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="InstituteMembership",
        target_id=membership.id,
        metadata={"status": membership.status, "role_code": membership.role.code},
        ip_address=ctx.ip_address,
    )
    return membership
