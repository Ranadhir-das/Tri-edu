from __future__ import annotations

from typing import Any

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models import F, Q

from modules.common.models import TimestampedModel, generate_uuid7


class UserManager(BaseUserManager["User"]):
    def create_user(
        self,
        email: str,
        password: str | None = None,
        *,
        full_name: str = "",
        phone_e164: str | None = None,
        **extra_fields: Any,
    ) -> User:
        if not email:
            raise ValueError("Email address is required.")
        normalized_email = self.normalize_email(email).lower()
        user = self.model(
            email=normalized_email,
            full_name=full_name.strip() or normalized_email.split("@")[0],
            phone_e164=phone_e164 or None,
            **extra_fields,
        )
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str, **extra_fields: Any) -> User:
        extra_fields.setdefault("is_platform_superadmin", True)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_email_verified", True)
        extra_fields.setdefault("is_active", True)
        return self.create_user(email=email, password=password, **extra_fields)


class User(AbstractBaseUser, TimestampedModel):
    """Custom identity model — intentionally has NO global institute `role` field.

    Institute roles live exclusively in `tenants.InstituteMembership`.
    """

    email = models.EmailField(unique=True, max_length=254)
    phone_e164 = models.CharField(max_length=20, null=True, blank=True)
    full_name = models.CharField(max_length=150)
    is_active = models.BooleanField(default=True)
    is_email_verified = models.BooleanField(default=False)
    is_platform_superadmin = models.BooleanField(default=False)
    is_platform_support = models.BooleanField(default=False)
    is_staff = models.BooleanField(default=False)
    token_version = models.PositiveIntegerField(default=1)
    failed_login_count = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    class Meta:
        db_table = "identity_user"
        constraints = [
            models.UniqueConstraint(
                fields=["phone_e164"],
                condition=Q(phone_e164__isnull=False),
                name="uq_identity_user_phone_nonnull",
            )
        ]
        indexes = [
            models.Index(fields=["is_active", "is_platform_superadmin"], name="idx_user_active_superadmin"),
        ]

    def __str__(self) -> str:
        return self.email

    @property
    def is_superuser(self) -> bool:
        return self.is_platform_superadmin

    def has_perm(self, perm: str, obj: Any = None) -> bool:
        return self.is_platform_superadmin

    def has_module_perms(self, app_label: str) -> bool:
        return self.is_platform_superadmin


class MfaDevice(TimestampedModel):
    """TOTP MFA device and hashed single-use recovery codes for privileged accounts."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="mfa_device")
    totp_secret = models.CharField(max_length=64)
    is_confirmed = models.BooleanField(default=False)
    recovery_code_hashes = models.JSONField(default=list, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    last_used_step = models.BigIntegerField(null=True, blank=True)

    class Meta:
        db_table = "identity_mfa_device"


class AuthSession(TimestampedModel):
    """Server-tracked authentication session supporting refresh rotation & reuse detection."""

    class ClientType(models.TextChoices):
        WEB = "WEB", "Web Browser"
        MOBILE_ANDROID = "MOBILE_ANDROID", "Android App"
        MOBILE_IOS = "MOBILE_IOS", "iOS App"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="auth_sessions")
    client_type = models.CharField(max_length=20, choices=ClientType.choices, default=ClientType.WEB)
    family_id = models.UUIDField(default=generate_uuid7, db_index=True)
    refresh_token_hash = models.CharField(max_length=64, unique=True)
    active_membership_id = models.UUIDField(null=True, blank=True)
    mfa_verified_at = models.DateTimeField(null=True, blank=True)
    device_name = models.CharField(max_length=120, blank=True, default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=512, blank=True, default="")
    expires_at = models.DateTimeField(db_index=True)
    rotated_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_reason = models.CharField(max_length=64, blank=True, default="")

    class Meta:
        db_table = "identity_auth_session"
        indexes = [
            models.Index(
                fields=["user", "revoked_at"],
                condition=Q(revoked_at__isnull=True),
                name="idx_auth_session_user_active",
            ),
            models.Index(fields=["family_id", "revoked_at"], name="idx_auth_session_family"),
        ]


class AccountInvitation(TimestampedModel):
    """Expiring invitation token for onboarding Institute Owners, Staff, Teachers, etc."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        EXPIRED = "EXPIRED", "Expired"
        REVOKED = "REVOKED", "Revoked"

    institute = models.ForeignKey(
        "tenants.Institute",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="invitations",
    )
    email = models.EmailField(max_length=254)
    full_name = models.CharField(max_length=150, blank=True, default="")
    role = models.ForeignKey(
        "tenants.Role",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="invitations",
    )
    all_branches_access = models.BooleanField(default=False)
    branch_ids = models.JSONField(default=list, blank=True)
    token_hash = models.CharField(max_length=64, unique=True)
    invited_by = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name="sent_invitations"
    )
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.PENDING, db_index=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="accepted_invitations",
    )

    class Meta:
        db_table = "identity_account_invitation"
        indexes = [
            models.Index(fields=["email", "status"], name="idx_invite_email_status"),
            models.Index(fields=["institute", "status"], name="idx_invite_inst_status"),
        ]


class PasswordResetToken(TimestampedModel):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="password_reset_tokens")
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "identity_password_reset_token"


class GuardianRelationship(TimestampedModel):
    """Verified guardian-to-student relationship foundation (Gate E foundation; Gate F admissions UI).

    Enforces PostgreSQL RLS, composite tenant FKs, verification gating, effective dates,
    and restricted guardianship controls.
    """

    class Status(models.TextChoices):
        PENDING_VERIFICATION = "PENDING_VERIFICATION", "Pending Verification"
        VERIFIED = "VERIFIED", "Verified"
        REJECTED = "REJECTED", "Rejected"
        REVOKED = "REVOKED", "Revoked"
        EXPIRED = "EXPIRED", "Expired"

    class RelationshipType(models.TextChoices):
        MOTHER = "MOTHER", "Mother"
        FATHER = "FATHER", "Father"
        LEGAL_GUARDIAN = "LEGAL_GUARDIAN", "Legal Guardian"
        OTHER = "OTHER", "Other"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="guardian_relationships"
    )
    guardian_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="ward_relationships",
    )
    student_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="guardian_links",
    )
    relationship_type = models.CharField(
        max_length=32, choices=RelationshipType.choices, default=RelationshipType.LEGAL_GUARDIAN
    )
    status = models.CharField(
        max_length=32,
        choices=Status.choices,
        default=Status.PENDING_VERIFICATION,
        db_index=True,
    )
    is_primary = models.BooleanField(default=False)
    is_restricted = models.BooleanField(default=False)
    restriction_notes = models.CharField(max_length=255, blank=True, default="")
    effective_from = models.DateField(null=True, blank=True)
    effective_to = models.DateField(null=True, blank=True)
    verified_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="verified_guardian_links",
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="revoked_guardian_links",
    )
    revoked_at = models.DateTimeField(null=True, blank=True)
    revocation_reason = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "identity_guardian_relationship"
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_guardian_rel_inst_id"),
            models.CheckConstraint(
                condition=~Q(guardian_membership=F("student_membership")),
                name="chk_guardian_not_same_membership",
            ),
            models.CheckConstraint(
                condition=Q(effective_to__isnull=True)
                | Q(effective_from__isnull=True)
                | Q(effective_to__gte=F("effective_from")),
                name="chk_guardian_effective_dates",
            ),
            models.UniqueConstraint(
                fields=["institute", "guardian_membership", "student_membership"],
                condition=Q(status__in=["PENDING_VERIFICATION", "VERIFIED"]),
                name="uq_guardian_active_link",
            ),
        ]
        indexes = [
            models.Index(
                fields=["institute", "guardian_membership", "status"],
                name="idx_guardian_inst_status",
            ),
        ]
