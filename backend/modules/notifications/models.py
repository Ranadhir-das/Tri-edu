from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from modules.common.models import TimestampedModel


class Notice(TimestampedModel):
    class Category(models.TextChoices):
        GENERAL = "GENERAL", "General"
        ACADEMIC = "ACADEMIC", "Academic"
        ATTENDANCE = "ATTENDANCE", "Attendance"
        FINANCE = "FINANCE", "Finance"
        URGENT = "URGENT", "Urgent"

    class AudienceType(models.TextChoices):
        INSTITUTE_ALL = "INSTITUTE_ALL", "Entire Institute"
        BRANCH = "BRANCH", "Specific Branch"
        BATCH = "BATCH", "Specific Batch"
        TEACHERS = "TEACHERS", "Teachers & Faculty"
        STUDENTS = "STUDENTS", "Students"
        GUARDIANS = "GUARDIANS", "Verified Guardians"
        FINANCE_RECIPIENTS = "FINANCE_RECIPIENTS", "Fee Account Holders (Students & Verified Guardians)"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        SCHEDULED = "SCHEDULED", "Scheduled"
        PUBLISHED = "PUBLISHED", "Published"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="notices"
    )
    title = models.CharField(max_length=180)
    body = models.TextField()
    category = models.CharField(
        max_length=24, choices=Category.choices, default=Category.GENERAL
    )
    audience_type = models.CharField(
        max_length=24, choices=AudienceType.choices, default=AudienceType.INSTITUTE_ALL
    )
    target_branch = models.ForeignKey(
        "tenants.Branch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="targeted_notices",
    )
    target_batch = models.ForeignKey(
        "academics.Batch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="targeted_notices",
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    scheduled_for = models.DateTimeField(null=True, blank=True, db_index=True)
    published_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_notices"
    )

    class Meta:
        db_table = "notifications_notice"
        ordering = ["-published_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_notice_inst_id"),
        ]
        indexes = [
            models.Index(fields=["institute", "status"], name="idx_notice_inst_st"),
        ]

    def __str__(self) -> str:
        return f"Notice({self.title[:40]} [{self.status}])"


class NotificationOutboxEvent(TimestampedModel):
    """Transactional outbox ensuring idempotent, retryable, tenant-safe notification delivery."""

    class EventType(models.TextChoices):
        NOTICE_PUBLISHED = "NOTICE_PUBLISHED", "Notice Published"
        ADMISSION_COMPLETED = "ADMISSION_COMPLETED", "Admission Completed"
        GUARDIAN_VERIFIED = "GUARDIAN_VERIFIED", "Guardian Verified"
        SESSION_RESCHEDULED = "SESSION_RESCHEDULED", "Class Rescheduled"
        SESSION_CANCELLED = "SESSION_CANCELLED", "Class Cancelled"
        STUDENT_ABSENT = "STUDENT_ABSENT", "Student Absence Recorded"
        FEE_DUE_UPCOMING = "FEE_DUE_UPCOMING", "Upcoming Fee Due"
        FEE_OVERDUE = "FEE_OVERDUE", "Overdue Fee Reminder"
        PAYMENT_RECEIPT_ISSUED = "PAYMENT_RECEIPT_ISSUED", "Manual Payment Receipt Issued"
        ASSIGNMENT_PUBLISHED = "ASSIGNMENT_PUBLISHED", "Assignment Published"
        ASSIGNMENT_DUE_SOON = "ASSIGNMENT_DUE_SOON", "Assignment Due Reminder"
        ASSIGNMENT_OVERDUE = "ASSIGNMENT_OVERDUE", "Assignment Overdue"
        SUBMISSION_CONFIRMED = "SUBMISSION_CONFIRMED", "Submission Confirmed"
        SUBMISSION_RETURNED = "SUBMISSION_RETURNED", "Resubmission Requested"
        ASSIGNMENT_GRADED = "ASSIGNMENT_GRADED", "Assignment Graded & Feedback Published"
        EXAM_PUBLISHED = "EXAM_PUBLISHED", "Examination Published"
        RESULT_PUBLISHED = "RESULT_PUBLISHED", "Examination Result Published"
        RESULT_REVISED = "RESULT_REVISED", "Examination Result Amended"
        LIVE_CLASS_STARTED = "LIVE_CLASS_STARTED", "Live Classroom Started"
        LIVE_CLASS_CANCELLED = "LIVE_CLASS_CANCELLED", "Live Classroom Cancelled"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        RETRYING = "RETRYING", "Retrying"
        PROCESSED = "PROCESSED", "Processed"
        FAILED = "FAILED", "Failed"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="notification_outbox_events"
    )
    event_type = models.CharField(max_length=32, choices=EventType.choices, db_index=True)
    idempotency_key = models.CharField(max_length=160)
    notice = models.ForeignKey(
        Notice, on_delete=models.PROTECT, null=True, blank=True, related_name="outbox_events"
    )
    target_membership_ids = models.JSONField(default=list, blank=True)
    audience_spec = models.JSONField(default=dict, blank=True)
    category = models.CharField(max_length=24, default=Notice.Category.GENERAL)
    in_app_title = models.CharField(max_length=180)
    in_app_body = models.TextField()
    # Strictly redacted payload for OS lock-screen push notifications (zero marks/balances/PII)
    push_safe_title = models.CharField(max_length=120)
    push_safe_body = models.CharField(max_length=180)
    deep_link_path = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    attempt_count = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=3)
    next_retry_at = models.DateTimeField(null=True, blank=True, db_index=True)
    last_error = models.TextField(blank=True, default="")
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notifications_outbox_event"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_outbox_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "idempotency_key"], name="uq_outbox_inst_idem"
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "status", "next_retry_at"], name="idx_outbox_poll"),
        ]

    def __str__(self) -> str:
        return f"Outbox({self.event_type} [{self.status}])"


class UserNotification(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="user_notifications"
    )
    recipient_membership = models.ForeignKey(
        "tenants.InstituteMembership", on_delete=models.PROTECT, related_name="inbox_notifications"
    )
    outbox_event = models.ForeignKey(
        NotificationOutboxEvent,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="deliveries",
    )
    notice = models.ForeignKey(
        Notice, on_delete=models.PROTECT, null=True, blank=True, related_name="user_deliveries"
    )
    category = models.CharField(max_length=24, default=Notice.Category.GENERAL)
    title = models.CharField(max_length=180)
    body = models.TextField()
    push_safe_preview = models.CharField(max_length=180, blank=True, default="")
    deep_link_path = models.CharField(max_length=255, blank=True, default="")
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "notifications_user_inbox"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "outbox_event", "recipient_membership"],
                condition=Q(outbox_event__isnull=False),
                name="uq_inbox_outbox_recipient",
            )
        ]
        indexes = [
            models.Index(
                fields=["institute", "recipient_membership", "is_read"],
                name="idx_inbox_recip_read",
            )
        ]

    def __str__(self) -> str:
        return f"Inbox({self.recipient_membership_id}: {self.title[:30]})"


class NotificationPreference(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="notification_preferences"
    )
    membership = models.OneToOneField(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="notification_preference",
    )
    in_app_enabled = models.BooleanField(default=True)
    push_enabled = models.BooleanField(default=True)
    muted_categories = models.JSONField(default=list, blank=True)

    class Meta:
        db_table = "notifications_preference"

    def __str__(self) -> str:
        return f"NotifPref({self.membership_id})"
