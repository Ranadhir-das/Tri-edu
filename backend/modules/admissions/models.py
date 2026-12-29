from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from modules.common.models import TimestampedModel


class Enquiry(TimestampedModel):
    class Source(models.TextChoices):
        WALK_IN = "WALK_IN", "Walk-In"
        PHONE = "PHONE", "Phone"
        WEBSITE = "WEBSITE", "Website"
        REFERRAL = "REFERRAL", "Referral"
        CAMPAIGN = "CAMPAIGN", "Campaign"
        OTHER = "OTHER", "Other"

    class Status(models.TextChoices):
        NEW = "NEW", "New"
        CONTACTED = "CONTACTED", "Contacted"
        COUNSELLING_SCHEDULED = "COUNSELLING_SCHEDULED", "Counselling Scheduled"
        INTERESTED = "INTERESTED", "Interested"
        ADMISSION_PENDING = "ADMISSION_PENDING", "Admission Pending"
        CONVERTED = "CONVERTED", "Converted"
        CLOSED = "CLOSED", "Closed"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="enquiries"
    )
    interested_branch = models.ForeignKey(
        "tenants.Branch",
        on_delete=models.PROTECT,
        related_name="enquiries",
    )
    assigned_to = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="assigned_enquiries",
    )
    student_name = models.CharField(max_length=150)
    student_email = models.EmailField(max_length=254, blank=True, default="")
    student_phone = models.CharField(max_length=24, blank=True, default="")
    guardian_name = models.CharField(max_length=150, blank=True, default="")
    guardian_phone = models.CharField(max_length=24, blank=True, default="")
    guardian_email = models.EmailField(max_length=254, blank=True, default="")
    source = models.CharField(max_length=24, choices=Source.choices, default=Source.WALK_IN)
    interested_course_name = models.CharField(max_length=150, blank=True, default="")
    interested_course_id = models.UUIDField(null=True, blank=True)
    status = models.CharField(
        max_length=32, choices=Status.choices, default=Status.NEW, db_index=True
    )
    next_follow_up_date = models.DateField(null=True, blank=True, db_index=True)
    notes = models.TextField(blank=True, default="")
    closed_reason = models.CharField(max_length=255, blank=True, default="")
    reopened_count = models.PositiveSmallIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_enquiries",
    )

    class Meta:
        db_table = "admissions_enquiry"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_enquiry_inst_id"),
        ]
        indexes = [
            models.Index(fields=["institute", "status"], name="idx_enq_inst_status"),
            models.Index(
                fields=["institute", "interested_branch", "status"],
                name="idx_enq_inst_branch_status",
            ),
            models.Index(
                fields=["institute", "next_follow_up_date"], name="idx_enq_inst_followup"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.student_name} ({self.status})"


class EnquiryActivity(TimestampedModel):
    class EventType(models.TextChoices):
        CREATED = "CREATED", "Created"
        FOLLOW_UP = "FOLLOW_UP", "Follow-Up Logged"
        STATUS_CHANGED = "STATUS_CHANGED", "Status Changed"
        REOPENED = "REOPENED", "Reopened"
        CONVERTED = "CONVERTED", "Converted to Student"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="enquiry_activities"
    )
    enquiry = models.ForeignKey(Enquiry, on_delete=models.PROTECT, related_name="activities")
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="enquiry_activities"
    )
    event_type = models.CharField(max_length=24, choices=EventType.choices)
    previous_status = models.CharField(max_length=32, blank=True, default="")
    new_status = models.CharField(max_length=32, blank=True, default="")
    follow_up_date = models.DateField(null=True, blank=True)
    note = models.TextField(blank=True, default="")

    class Meta:
        db_table = "admissions_enquiry_activity"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["institute", "enquiry"], name="idx_enq_act_inst_enq"),
        ]


class StudentAdmissionSequence(models.Model):
    """Per-institute atomic counter for concurrency-safe unique admission numbers."""

    institute = models.OneToOneField(
        "tenants.Institute",
        on_delete=models.PROTECT,
        primary_key=True,
        related_name="admission_sequence",
    )
    last_number = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "admissions_student_sequence"

    def __str__(self) -> str:
        return f"AdmissionSeq({self.institute_id}={self.last_number})"


class StudentProfile(TimestampedModel):
    """Institute-scoped student academic & admissions profile.

    Strictly separated from global `identity.User`, `tenants.InstituteMembership`,
    `academics.BatchEnrollment`, and `identity.GuardianRelationship`.
    Minimizes PII: zero government IDs or biometric fields.
    """

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        ON_HOLD = "ON_HOLD", "On Hold"
        COMPLETED = "COMPLETED", "Completed"
        WITHDRAWN = "WITHDRAWN", "Withdrawn"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="student_profiles"
    )
    membership = models.OneToOneField(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="student_profile",
    )
    primary_branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="student_profiles"
    )
    admission_number = models.CharField(max_length=48)
    full_name = models.CharField(max_length=150)
    contact_email = models.EmailField(max_length=254)
    contact_phone = models.CharField(max_length=24, blank=True, default="")
    date_of_birth = models.DateField(null=True, blank=True)
    admission_date = models.DateField(db_index=True)
    academic_year_label = models.CharField(max_length=64, blank=True, default="")
    academic_year_id = models.UUIDField(null=True, blank=True)
    primary_course_id = models.UUIDField(null=True, blank=True)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    source_enquiry = models.OneToOneField(
        Enquiry,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="converted_student",
    )
    notes = models.TextField(blank=True, default="")
    admitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="admitted_students",
    )

    class Meta:
        db_table = "admissions_student_profile"
        ordering = ["-admission_date", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_student_profile_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "admission_number"], name="uq_student_inst_adm_no"
            ),
            models.UniqueConstraint(
                fields=["institute", "membership"], name="uq_student_inst_membership"
            ),
        ]
        indexes = [
            models.Index(
                fields=["institute", "primary_branch", "status"],
                name="idx_student_inst_branch_status",
            ),
            models.Index(fields=["institute", "admission_date"], name="idx_student_inst_adm_date"),
        ]

    def __str__(self) -> str:
        return f"{self.admission_number} — {self.full_name}"


class StudentAdmissionHistory(TimestampedModel):
    class EventType(models.TextChoices):
        ADMITTED = "ADMITTED", "Direct Admission"
        ENQUIRY_CONVERTED = "ENQUIRY_CONVERTED", "Converted from Enquiry"
        BULK_IMPORTED = "BULK_IMPORTED", "Bulk Imported"
        PROFILE_UPDATED = "PROFILE_UPDATED", "Profile Updated"
        BRANCH_CHANGED = "BRANCH_CHANGED", "Primary Branch Changed"
        STATUS_CHANGED = "STATUS_CHANGED", "Status Changed"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="student_admission_history"
    )
    student_profile = models.ForeignKey(
        StudentProfile, on_delete=models.PROTECT, related_name="history_events"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="student_history_actions"
    )
    event_type = models.CharField(max_length=32, choices=EventType.choices)
    details = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "admissions_student_history"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["institute", "student_profile"], name="idx_stu_hist_inst_stu"),
        ]


class GuardianVerificationEvent(TimestampedModel):
    class Action(models.TextChoices):
        INVITED = "INVITED", "Guardian Invited"
        LINKED = "LINKED", "Link Created (Pending Verification)"
        VERIFIED = "VERIFIED", "Link Verified"
        UPDATED = "UPDATED", "Restrictions / Dates Updated"
        REJECTED = "REJECTED", "Link Rejected"
        REVOKED = "REVOKED", "Link Revoked"
        EXPIRED = "EXPIRED", "Link Expired"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="guardian_verification_events"
    )
    relationship = models.ForeignKey(
        "identity.GuardianRelationship",
        on_delete=models.PROTECT,
        related_name="verification_events",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="guardian_verification_actions",
    )
    action = models.CharField(max_length=24, choices=Action.choices)
    note = models.CharField(max_length=255, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "admissions_guardian_verification_event"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["institute", "relationship"], name="idx_gve_inst_rel"),
        ]


class StudentImportJob(TimestampedModel):
    class Status(models.TextChoices):
        DRY_RUN_READY = "DRY_RUN_READY", "Dry-Run Preview Ready"
        COMMITTED = "COMMITTED", "Committed"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="student_import_jobs"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="student_import_jobs"
    )
    filename = models.CharField(max_length=255)
    idempotency_key = models.CharField(max_length=128)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.DRY_RUN_READY, db_index=True
    )
    total_rows = models.PositiveIntegerField(default=0)
    valid_rows = models.PositiveIntegerField(default=0)
    invalid_rows = models.PositiveIntegerField(default=0)
    committed_rows = models.PositiveIntegerField(default=0)
    committed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "admissions_import_job"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_import_job_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "idempotency_key"],
                condition=~Q(idempotency_key=""),
                name="uq_import_job_inst_idem",
            ),
        ]


class StudentImportRow(TimestampedModel):
    class RowStatus(models.TextChoices):
        VALID = "VALID", "Valid"
        INVALID = "INVALID", "Invalid"
        IMPORTED = "IMPORTED", "Imported"
        SKIPPED = "SKIPPED", "Skipped"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="student_import_rows"
    )
    job = models.ForeignKey(StudentImportJob, on_delete=models.CASCADE, related_name="rows")
    row_number = models.PositiveIntegerField()
    raw_data = models.JSONField(default=dict)
    normalized_data = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=16, choices=RowStatus.choices, default=RowStatus.VALID)
    error_messages = models.JSONField(default=list, blank=True)
    created_student = models.ForeignKey(
        StudentProfile,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="import_source_rows",
    )

    class Meta:
        db_table = "admissions_import_row"
        ordering = ["row_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "job", "row_number"], name="uq_import_row_job_num"
            )
        ]
