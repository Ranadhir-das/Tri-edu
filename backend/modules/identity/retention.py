from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta
from typing import Any
from uuid import UUID

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from modules.common.context import rls_tenant_context
from modules.identity.models import AccountInvitation, AuthSession, PasswordResetToken


@dataclass(frozen=True)
class RetentionRule:
    entity_group: str
    retention_days: int
    hard_delete_allowed: bool
    legal_basis_note: str


# Authoritative technical retention registry aligned with docs/architecture/DATABASE_DESIGN.md
# Final statutory retention periods in India require qualified legal counsel sign-off prior to launch.
RETENTION_POLICY_REGISTRY: tuple[RetentionRule, ...] = (
    RetentionRule(
        entity_group="ephemeral_auth_sessions",
        retention_days=90,
        hard_delete_allowed=True,
        legal_basis_note="Expired or revoked auth sessions >90 days post-revocation/expiry.",
    ),
    RetentionRule(
        entity_group="ephemeral_invitations_and_resets",
        retention_days=90,
        hard_delete_allowed=True,
        legal_basis_note="Expired, accepted, or revoked account invitations and password reset tokens >90 days.",
    ),
    RetentionRule(
        entity_group="audit_and_security_events",
        retention_days=2555,
        hard_delete_allowed=False,
        legal_basis_note="Strictly append-only (PG trigger enforced); retain >= 7 years or active legal hold.",
    ),
    RetentionRule(
        entity_group="financial_receipts_and_ledger",
        retention_days=2920,
        hard_delete_allowed=False,
        legal_basis_note=(
            "Immutable receipts, manual payments, reversals, and fee ledger (>= 8 years statutory review)."
        ),
    ),
    RetentionRule(
        entity_group="academic_attendance_and_results",
        retention_days=2555,
        hard_delete_allowed=False,
        legal_basis_note="Never hard-deleted; student PII anonymized only after retention/legal-hold expiry.",
    ),
    RetentionRule(
        entity_group="guardian_links_and_support_grants",
        retention_days=2555,
        hard_delete_allowed=False,
        legal_basis_note="Retained permanently for child-safety and administrative accountability.",
    ),
)


def inspect_ephemeral_hygiene_candidates(*, older_than_days: int = 90) -> dict[str, Any]:
    """Read-only inspection of ephemeral auth records eligible for safe retention cleanup."""
    cutoff = timezone.now() - timedelta(days=max(30, older_than_days))
    expired_sessions = AuthSession.objects.filter(
        Q(revoked_at__isnull=False, revoked_at__lt=cutoff) | Q(expires_at__lt=cutoff)
    ).count()
    stale_invites = AccountInvitation.objects.filter(
        Q(status__in=[AccountInvitation.Status.EXPIRED, AccountInvitation.Status.REVOKED], updated_at__lt=cutoff)
        | Q(expires_at__lt=cutoff)
    ).count()
    stale_resets = PasswordResetToken.objects.filter(
        Q(used_at__isnull=False, used_at__lt=cutoff) | Q(expires_at__lt=cutoff)
    ).count()
    return {
        "cutoff_utc": cutoff.isoformat(),
        "older_than_days": max(30, older_than_days),
        "eligible_ephemeral_auth_sessions": expired_sessions,
        "eligible_ephemeral_invitations": stale_invites,
        "eligible_ephemeral_password_resets": stale_resets,
        "immutable_protected_tables": [
            r.entity_group for r in RETENTION_POLICY_REGISTRY if not r.hard_delete_allowed
        ],
    }


@transaction.atomic
def apply_ephemeral_auth_hygiene(*, older_than_days: int = 90) -> dict[str, int]:
    """Safely purge ONLY expired/revoked ephemeral auth artifacts older than cutoff.

    NEVER touches AuditEvent, StudentProfile, financial ledgers, grades, or GuardianRelationship rows.
    """
    cutoff = timezone.now() - timedelta(days=max(30, older_than_days))
    del_sessions, _ = AuthSession.objects.filter(
        Q(revoked_at__isnull=False, revoked_at__lt=cutoff) | Q(expires_at__lt=cutoff)
    ).delete()
    del_invites, _ = AccountInvitation.objects.filter(
        Q(status__in=[AccountInvitation.Status.EXPIRED, AccountInvitation.Status.REVOKED], updated_at__lt=cutoff)
        | Q(expires_at__lt=cutoff)
    ).delete()
    del_resets, _ = PasswordResetToken.objects.filter(
        Q(used_at__isnull=False, used_at__lt=cutoff) | Q(expires_at__lt=cutoff)
    ).delete()
    return {
        "deleted_sessions": del_sessions,
        "deleted_invitations": del_invites,
        "deleted_password_resets": del_resets,
    }


def build_student_anonymization_dry_run_plan(*, institute_id: UUID, student_profile_id: UUID) -> dict[str, Any]:
    """Generate a non-destructive DPDP anonymization impact preview preserving statutory records."""
    from modules.academics.models import BatchEnrollment
    from modules.admissions.models import StudentProfile
    from modules.assessments.models import ExamResult
    from modules.billing.models import FeeReceipt

    with rls_tenant_context(institute_id):
        stu = StudentProfile.objects.filter(institute_id=institute_id, id=student_profile_id).first()
        if stu is None:
            raise ValueError("Student profile not found in target institute.")
        enrollment_count = BatchEnrollment.objects.filter(
            institute_id=institute_id, student_profile=stu
        ).count()
        receipt_count = FeeReceipt.objects.filter(
            institute_id=institute_id, student_profile=stu
        ).count()
        result_count = ExamResult.objects.filter(
            institute_id=institute_id, student_profile=stu
        ).count()

    return {
        "dry_run": True,
        "student_profile_id": str(student_profile_id),
        "institute_id": str(institute_id),
        "fields_to_anonymize": [
            "full_name -> Anonymized Student",
            "contact_email -> redacted+<id>@anonymized.invalid",
            "contact_phone -> ''",
            "date_of_birth -> NULL",
        ],
        "preserved_referential_records": {
            "batch_enrollments": enrollment_count,
            "immutable_fee_receipts": receipt_count,
            "published_exam_results": result_count,
        },
        "hard_delete_executed": False,
        "legal_signoff_required": True,
    }
