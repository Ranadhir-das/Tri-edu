from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.db import models
from django.db.models import ExpressionWrapper, F, Q

from modules.common.models import TimestampedModel


class SaaSPlan(TimestampedModel):
    code = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    default_max_branches = models.PositiveIntegerField(default=3)
    default_max_students = models.PositiveIntegerField(default=500)
    default_max_staff = models.PositiveIntegerField(default=50)
    default_storage_gb = models.PositiveIntegerField(default=25)
    default_features = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "tenants_saas_plan"
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class Institute(TimestampedModel):
    class Status(models.TextChoices):
        PROVISIONING = "PROVISIONING", "Provisioning"
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspended"
        ARCHIVED = "ARCHIVED", "Archived"

    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=80, unique=True)
    legal_name = models.CharField(max_length=200, blank=True, default="")
    timezone = models.CharField(max_length=64, default="Asia/Kolkata")
    currency = models.CharField(max_length=3, default="INR")
    contact_email = models.EmailField(max_length=254, blank=True, default="")
    contact_phone = models.CharField(max_length=20, blank=True, default="")
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    suspended_reason = models.TextField(blank=True, default="")
    suspended_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="created_institutes",
    )

    class Meta:
        db_table = "tenants_institute"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.slug})"


class TenantSubscription(TimestampedModel):
    class Status(models.TextChoices):
        TRIAL = "TRIAL", "Trial"
        ACTIVE = "ACTIVE", "Active"
        GRACE = "GRACE", "Grace Period"
        SUSPENDED = "SUSPENDED", "Suspended"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="subscriptions")
    plan = models.ForeignKey(SaaSPlan, on_delete=models.PROTECT, related_name="subscriptions")
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.ACTIVE)
    max_branches = models.PositiveIntegerField(default=3)
    max_students = models.PositiveIntegerField(default=500)
    max_staff = models.PositiveIntegerField(default=50)
    max_storage_gb = models.PositiveIntegerField(default=25)
    starts_on = models.DateField()
    ends_on = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")

    class Meta:
        db_table = "tenants_tenant_subscription"
        constraints = [
            models.UniqueConstraint(
                fields=["institute"],
                condition=Q(status__in=["TRIAL", "ACTIVE", "GRACE"]),
                name="uq_tenant_one_active_subscription",
            )
        ]


class FeatureEntitlement(TimestampedModel):
    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="feature_entitlements")
    feature_key = models.CharField(max_length=64)
    is_enabled = models.BooleanField(default=False)
    config = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "tenants_feature_entitlement"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "feature_key"], name="uq_feature_entitlement_inst_key"
            )
        ]


class TenantSetting(TimestampedModel):
    institute = models.OneToOneField(Institute, on_delete=models.PROTECT, related_name="tenant_setting")
    require_staff_mfa = models.BooleanField(default=True)
    default_attendance_threshold_pct = models.PositiveSmallIntegerField(default=75)
    allow_live_recordings = models.BooleanField(default=False)
    settings = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "tenants_tenant_setting"


class Branch(TimestampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        INACTIVE = "INACTIVE", "Inactive"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="branches")
    code = models.CharField(max_length=32)
    name = models.CharField(max_length=150)
    address_line = models.CharField(max_length=255, blank=True, default="")
    city = models.CharField(max_length=100, blank=True, default="")
    timezone = models.CharField(max_length=64, default="Asia/Kolkata")
    is_virtual = models.BooleanField(default=False)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.ACTIVE, db_index=True)

    class Meta:
        db_table = "tenants_branch"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_branch_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_branch_inst_code"),
        ]
        indexes = [
            models.Index(fields=["institute", "status"], name="idx_branch_inst_status"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class Permission(models.Model):
    codename = models.CharField(max_length=100, primary_key=True)
    module = models.CharField(max_length=40, db_index=True)
    description = models.CharField(max_length=255)
    is_delegatable_to_custom_role = models.BooleanField(default=True)
    is_platform_only = models.BooleanField(default=False)

    class Meta:
        db_table = "tenants_permission"
        ordering = ["module", "codename"]

    def __str__(self) -> str:
        return self.codename


class Role(TimestampedModel):
    class Category(models.TextChoices):
        INSTITUTE_OWNER = "INSTITUTE_OWNER", "Institute Owner"
        INSTITUTE_ADMIN = "INSTITUTE_ADMIN", "Institute Administrator"
        BRANCH_MANAGER = "BRANCH_MANAGER", "Branch Manager"
        ACADEMIC_COORDINATOR = "ACADEMIC_COORDINATOR", "Academic Coordinator"
        ACCOUNTANT = "ACCOUNTANT", "Accountant"
        RECEPTIONIST = "RECEPTIONIST", "Receptionist"
        TEACHER = "TEACHER", "Teacher"
        TEACHING_ASSISTANT = "TEACHING_ASSISTANT", "Teaching Assistant"
        STUDENT = "STUDENT", "Student"
        GUARDIAN = "GUARDIAN", "Guardian"
        CUSTOM = "CUSTOM", "Custom Role"

    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="roles")
    code = models.CharField(max_length=64)
    name = models.CharField(max_length=120)
    role_category = models.CharField(max_length=32, choices=Category.choices, default=Category.CUSTOM)
    is_system_role = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "tenants_role"
        ordering = ["-is_system_role", "name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_role_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_role_inst_code"),
        ]

    def __str__(self) -> str:
        return f"{self.name} [{self.code}]"


class RoleGrant(TimestampedModel):
    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="role_grants")
    role = models.ForeignKey(Role, on_delete=models.CASCADE, related_name="grants")
    permission = models.ForeignKey(Permission, on_delete=models.PROTECT, related_name="role_grants")

    class Meta:
        db_table = "tenants_role_grant"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "role", "permission"], name="uq_role_grant_inst_role_perm"
            )
        ]


class InstituteMembership(TimestampedModel):
    class Status(models.TextChoices):
        INVITED = "INVITED", "Invited"
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspended"
        DEACTIVATED = "DEACTIVATED", "Deactivated"

    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="memberships")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="memberships"
    )
    role = models.ForeignKey(Role, on_delete=models.PROTECT, related_name="memberships")
    all_branches_access = models.BooleanField(default=False)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    permission_version = models.PositiveIntegerField(default=1)
    member_code = models.CharField(max_length=64, blank=True, default="")
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="invited_memberships",
    )
    joined_at = models.DateTimeField(null=True, blank=True)
    deactivated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "tenants_membership"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_membership_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "user", "role"],
                condition=Q(status__in=["INVITED", "ACTIVE", "SUSPENDED"]),
                name="uq_membership_active_inst_user_role",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "status"], name="idx_membership_user_status"),
            models.Index(fields=["institute", "status"], name="idx_membership_inst_status"),
        ]


class BranchScope(TimestampedModel):
    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="branch_scopes")
    membership = models.ForeignKey(
        InstituteMembership, on_delete=models.CASCADE, related_name="branch_scopes"
    )
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="membership_scopes")

    class Meta:
        db_table = "tenants_branch_scope"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "membership", "branch"], name="uq_branch_scope_inst_mem_branch"
            )
        ]


class SupportGrant(TimestampedModel):
    class AccessLevel(models.TextChoices):
        READ_ONLY = "READ_ONLY", "Read Only"

    institute = models.ForeignKey(Institute, on_delete=models.PROTECT, related_name="support_grants")
    support_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="received_support_grants"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="approved_support_grants"
    )
    reason = models.TextField()
    ticket_reference = models.CharField(max_length=100)
    access_level = models.CharField(
        max_length=24, choices=AccessLevel.choices, default=AccessLevel.READ_ONLY
    )
    starts_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="revoked_support_grants",
    )

    class Meta:
        db_table = "tenants_support_grant"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(expires_at__gt=F("starts_at"))
                & Q(
                    expires_at__lte=ExpressionWrapper(
                        F("starts_at") + timedelta(hours=4),
                        output_field=models.DateTimeField(),
                    )
                ),
                name="chk_support_grant_max_4h",
            )
        ]
