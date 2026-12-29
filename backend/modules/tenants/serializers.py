from __future__ import annotations

from rest_framework import serializers

from modules.identity.models import AccountInvitation, GuardianRelationship
from modules.tenants.models import (
    Branch,
    Institute,
    InstituteMembership,
    Permission,
    Role,
    SaaSPlan,
    SupportGrant,
    TenantSetting,
    TenantSubscription,
)


class SaaSPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SaaSPlan
        fields = [
            "id",
            "code",
            "name",
            "description",
            "default_max_branches",
            "default_max_students",
            "default_max_staff",
            "default_storage_gb",
            "default_features",
            "is_active",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class TenantSubscriptionSerializer(serializers.ModelSerializer):
    plan_code = serializers.CharField(source="plan.code", read_only=True)
    plan_name = serializers.CharField(source="plan.name", read_only=True)

    class Meta:
        model = TenantSubscription
        fields = [
            "id",
            "plan",
            "plan_code",
            "plan_name",
            "status",
            "max_branches",
            "max_students",
            "max_staff",
            "max_storage_gb",
            "starts_on",
            "ends_on",
            "notes",
            "created_at",
        ]
        read_only_fields = fields


class TenantSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = TenantSetting
        fields = [
            "require_staff_mfa",
            "default_attendance_threshold_pct",
            "allow_live_recordings",
            "settings",
            "updated_at",
        ]


class BranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = [
            "id",
            "institute",
            "code",
            "name",
            "address_line",
            "city",
            "timezone",
            "is_virtual",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "institute", "created_at", "updated_at"]


class BranchCreateSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)
    name = serializers.CharField(max_length=150)
    address_line = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    timezone = serializers.CharField(max_length=64, required=False, default="Asia/Kolkata")
    is_virtual = serializers.BooleanField(required=False, default=False)


class BranchUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    address_line = serializers.CharField(max_length=255, required=False, allow_blank=True)
    city = serializers.CharField(max_length=100, required=False, allow_blank=True)
    timezone = serializers.CharField(max_length=64, required=False)
    is_virtual = serializers.BooleanField(required=False)
    status = serializers.ChoiceField(choices=Branch.Status.choices, required=False)


class InstituteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Institute
        fields = [
            "id",
            "name",
            "slug",
            "legal_name",
            "timezone",
            "currency",
            "contact_email",
            "contact_phone",
            "status",
            "suspended_reason",
            "suspended_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "slug", "status", "suspended_reason", "suspended_at", "created_at", "updated_at"]


class PlatformCreateInstituteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    slug = serializers.SlugField(max_length=80)
    legal_name = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    timezone = serializers.CharField(max_length=64, required=False, default="Asia/Kolkata")
    currency = serializers.CharField(max_length=3, required=False, default="INR")
    contact_email = serializers.EmailField(required=False, allow_blank=True, default="")
    contact_phone = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    plan_id = serializers.UUIDField(required=False, allow_null=True)
    max_branches = serializers.IntegerField(min_value=1, max_value=500, required=False, allow_null=True)
    max_students = serializers.IntegerField(min_value=10, max_value=100000, required=False, allow_null=True)
    max_staff = serializers.IntegerField(min_value=1, max_value=5000, required=False, allow_null=True)
    initial_branch_name = serializers.CharField(max_length=150, required=False, default="Main Branch")
    initial_branch_code = serializers.CharField(max_length=32, required=False, default="MAIN")
    initial_branch_city = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    owner_email = serializers.EmailField(required=False, allow_blank=True, allow_null=True)
    owner_full_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")


class PlatformSubscriptionUpdateSerializer(serializers.Serializer):
    plan_id = serializers.UUIDField(required=False, allow_null=True)
    max_branches = serializers.IntegerField(min_value=1, max_value=500, required=False)
    max_students = serializers.IntegerField(min_value=10, max_value=100000, required=False)
    max_staff = serializers.IntegerField(min_value=1, max_value=5000, required=False)
    max_storage_gb = serializers.IntegerField(min_value=1, max_value=10000, required=False)
    notes = serializers.CharField(required=False, allow_blank=True)


class InviteOwnerSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class PermissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Permission
        fields = [
            "codename",
            "module",
            "description",
            "is_delegatable_to_custom_role",
            "is_platform_only",
        ]
        read_only_fields = fields


class RoleSerializer(serializers.ModelSerializer):
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = Role
        fields = [
            "id",
            "code",
            "name",
            "role_category",
            "is_system_role",
            "is_active",
            "permissions",
            "created_at",
        ]
        read_only_fields = fields

    def get_permissions(self, obj: Role) -> list[str]:
        return sorted(g.permission_id for g in obj.grants.all())


class CustomRoleCreateSerializer(serializers.Serializer):
    code = serializers.SlugField(max_length=64)
    name = serializers.CharField(max_length=120)
    permissions = serializers.ListField(child=serializers.CharField(max_length=100), min_length=1)


class CustomRoleUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120, required=False)
    permissions = serializers.ListField(
        child=serializers.CharField(max_length=100), required=False, min_length=1
    )
    is_active = serializers.BooleanField(required=False)


class MembershipListSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    role_id = serializers.UUIDField(source="role.id", read_only=True)
    role_code = serializers.CharField(source="role.code", read_only=True)
    role_name = serializers.CharField(source="role.name", read_only=True)
    role_category = serializers.CharField(source="role.role_category", read_only=True)
    branches = serializers.SerializerMethodField()

    class Meta:
        model = InstituteMembership
        fields = [
            "id",
            "user_id",
            "email",
            "full_name",
            "role_id",
            "role_code",
            "role_name",
            "role_category",
            "all_branches_access",
            "branches",
            "status",
            "member_code",
            "joined_at",
            "created_at",
        ]
        read_only_fields = fields

    def get_branches(self, obj: InstituteMembership) -> list[dict[str, str]]:
        return [
            {"id": str(bs.branch_id), "code": bs.branch.code, "name": bs.branch.name}
            for bs in obj.branch_scopes.all()
        ]


class InviteStaffSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    role_id = serializers.UUIDField()
    all_branches_access = serializers.BooleanField(default=False)
    branch_ids = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)


class MembershipUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=InstituteMembership.Status.choices, required=False)
    role_id = serializers.UUIDField(required=False)
    all_branches_access = serializers.BooleanField(required=False)
    branch_ids = serializers.ListField(child=serializers.UUIDField(), required=False)


class InvitationRecordSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source="role.name", read_only=True, default="")
    invited_by_email = serializers.EmailField(source="invited_by.email", read_only=True)

    class Meta:
        model = AccountInvitation
        fields = [
            "id",
            "email",
            "full_name",
            "role",
            "role_name",
            "all_branches_access",
            "branch_ids",
            "status",
            "expires_at",
            "invited_by_email",
            "created_at",
        ]
        read_only_fields = fields


class SupportGrantSerializer(serializers.ModelSerializer):
    institute_name = serializers.CharField(source="institute.name", read_only=True)
    support_user_email = serializers.EmailField(source="support_user.email", read_only=True)
    approved_by_email = serializers.EmailField(source="approved_by.email", read_only=True)

    class Meta:
        model = SupportGrant
        fields = [
            "id",
            "institute",
            "institute_name",
            "support_user",
            "support_user_email",
            "approved_by_email",
            "reason",
            "ticket_reference",
            "access_level",
            "starts_at",
            "expires_at",
            "revoked_at",
            "created_at",
        ]
        read_only_fields = fields


class SupportGrantCreateSerializer(serializers.Serializer):
    institute_id = serializers.UUIDField()
    support_user_id = serializers.UUIDField(required=False, allow_null=True)
    reason = serializers.CharField(min_length=10, max_length=500)
    ticket_reference = serializers.CharField(min_length=2, max_length=100)
    duration_minutes = serializers.IntegerField(min_value=5, max_value=240, default=60)


class GuardianWardSerializer(serializers.ModelSerializer):
    student_membership_id = serializers.UUIDField(read_only=True)
    student_name = serializers.CharField(source="student_membership.user.full_name", read_only=True)
    student_email = serializers.EmailField(source="student_membership.user.email", read_only=True)

    class Meta:
        model = GuardianRelationship
        fields = [
            "id",
            "student_membership_id",
            "student_name",
            "student_email",
            "relationship_type",
            "status",
            "effective_from",
            "effective_to",
            "verified_at",
        ]
        read_only_fields = fields
