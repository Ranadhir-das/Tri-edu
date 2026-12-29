from __future__ import annotations

from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

from modules.common.models import TimestampedModel


class Assignment(TimestampedModel):
    """Scoped homework/assignment authored by authorized faculty for a specific batch."""

    class SubmissionFormat(models.TextChoices):
        TEXT = "TEXT", "Text Answer"
        FILE = "FILE", "File Attachment"
        BOTH = "BOTH", "Text and/or File"

    class LatePolicy(models.TextChoices):
        REJECT = "REJECT", "Reject Late Submissions"
        ALLOW_FLAGGED = "ALLOW_FLAGGED", "Allow Late (Flagged)"

    class FeedbackVisibility(models.TextChoices):
        AFTER_PUBLISH = "AFTER_PUBLISH", "Visible After Explicit Publish"
        IMMEDIATE = "IMMEDIATE", "Visible Immediately On Grade"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        PUBLISHED = "PUBLISHED", "Published"
        CLOSED = "CLOSED", "Closed"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="assignments"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="assignments"
    )
    course = models.ForeignKey(
        "academics.Course", on_delete=models.PROTECT, related_name="assignments"
    )
    subject = models.ForeignKey(
        "academics.Subject", on_delete=models.PROTECT, related_name="assignments"
    )
    batch = models.ForeignKey(
        "academics.Batch", on_delete=models.PROTECT, related_name="assignments"
    )
    assigned_teacher = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="authored_assignments",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    chapter = models.CharField(max_length=140, blank=True, default="")
    topic = models.CharField(max_length=140, blank=True, default="")
    instructions = models.TextField(blank=True, default="")
    due_at = models.DateTimeField(db_index=True)
    max_marks = models.DecimalField(
        max_digits=7, decimal_places=2, null=True, blank=True, default=Decimal("10.00")
    )
    submission_format = models.CharField(
        max_length=16, choices=SubmissionFormat.choices, default=SubmissionFormat.BOTH
    )
    late_policy = models.CharField(
        max_length=20, choices=LatePolicy.choices, default=LatePolicy.ALLOW_FLAGGED
    )
    allow_resubmission = models.BooleanField(default=True)
    max_submissions = models.PositiveSmallIntegerField(default=3)
    feedback_visibility = models.CharField(
        max_length=20, choices=FeedbackVisibility.choices, default=FeedbackVisibility.AFTER_PUBLISH
    )
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True)
    published_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_assignments"
    )

    class Meta:
        db_table = "assignments_assignment"
        ordering = ["-due_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_assignment_inst_id"),
            models.CheckConstraint(
                condition=Q(max_marks__isnull=True) | Q(max_marks__gt=Decimal("0.00")),
                name="chk_assignment_max_marks_pos",
            ),
            models.CheckConstraint(condition=Q(max_submissions__gte=1), name="chk_assignment_max_sub_pos"),
        ]
        indexes = [
            models.Index(fields=["institute", "batch", "status"], name="idx_assign_inst_batch_st"),
        ]

    def __str__(self) -> str:
        return f"Assignment({self.title} [{self.status}])"


class AssignmentAttachment(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="assignment_attachments"
    )
    assignment = models.ForeignKey(
        Assignment, on_delete=models.PROTECT, related_name="attachments"
    )
    file_asset = models.ForeignKey(
        "content.FileAsset", on_delete=models.PROTECT, related_name="assignment_prompt_links"
    )

    class Meta:
        db_table = "assignments_attachment"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "assignment", "file_asset"],
                name="uq_assign_att_inst_assign_file",
            )
        ]


class Submission(TimestampedModel):
    """Per-student homework submission container referencing immutable SubmissionVersion history."""

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        SUBMITTED = "SUBMITTED", "Submitted"
        RETURNED = "RETURNED", "Returned for Correction"
        GRADED = "GRADED", "Graded"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="assignment_submissions"
    )
    assignment = models.ForeignKey(
        Assignment, on_delete=models.PROTECT, related_name="submissions"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="assignment_submissions"
    )
    enrollment = models.ForeignKey(
        "academics.BatchEnrollment", on_delete=models.PROTECT, related_name="assignment_submissions"
    )
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True)
    current_version_number = models.PositiveSmallIntegerField(default=0)
    draft_answer_text = models.TextField(blank=True, default="")
    latest_submitted_at = models.DateTimeField(null=True, blank=True)
    is_late = models.BooleanField(default=False)
    marks_obtained = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    student_feedback = models.TextField(blank=True, default="")
    # Strictly teacher/staff-only — NEVER serialized to students or guardians!
    private_grader_notes = models.TextField(blank=True, default="")
    feedback_published = models.BooleanField(default=False)
    feedback_published_at = models.DateTimeField(null=True, blank=True)
    graded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="graded_submissions",
    )
    graded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "assignments_submission"
        ordering = ["-latest_submitted_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_submission_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "assignment", "student_profile"],
                name="uq_submission_inst_assign_stu",
            ),
            models.CheckConstraint(
                condition=Q(marks_obtained__isnull=True) | Q(marks_obtained__gte=Decimal("0.00")),
                name="chk_sub_marks_nonneg",
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "assignment", "status"], name="idx_sub_inst_assign_st"),
        ]


class SubmissionVersion(TimestampedModel):
    """Immutable append-only history of every submitted homework version."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="submission_versions"
    )
    submission = models.ForeignKey(
        Submission, on_delete=models.PROTECT, related_name="versions"
    )
    version_number = models.PositiveSmallIntegerField()
    answer_text = models.TextField(blank=True, default="")
    idempotency_key = models.CharField(max_length=128)
    is_late = models.BooleanField(default=False)
    submitted_at = models.DateTimeField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_submission_versions"
    )

    class Meta:
        db_table = "assignments_submission_version"
        ordering = ["-version_number"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_subver_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "submission", "version_number"],
                name="uq_subver_inst_sub_num",
            ),
            models.UniqueConstraint(
                fields=["institute", "submission", "idempotency_key"],
                name="uq_subver_inst_sub_idem",
            ),
        ]


class SubmissionAttachment(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="submission_attachments"
    )
    submission_version = models.ForeignKey(
        SubmissionVersion, on_delete=models.PROTECT, related_name="attachments"
    )
    file_asset = models.ForeignKey(
        "content.FileAsset", on_delete=models.PROTECT, related_name="submission_file_links"
    )

    class Meta:
        db_table = "assignments_submission_attachment"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "submission_version", "file_asset"],
                name="uq_subatt_inst_ver_file",
            )
        ]


class SubmissionGradeEvent(TimestampedModel):
    """Immutable append-only history of grading, returns for correction, and feedback publication."""

    class Action(models.TextChoices):
        GRADED = "GRADED", "Graded"
        RETURNED = "RETURNED", "Returned for Correction"
        FEEDBACK_PUBLISHED = "FEEDBACK_PUBLISHED", "Feedback Published"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="submission_grade_events"
    )
    submission = models.ForeignKey(
        Submission, on_delete=models.PROTECT, related_name="grade_events"
    )
    submission_version = models.ForeignKey(
        SubmissionVersion,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="grade_events",
    )
    action = models.CharField(max_length=24, choices=Action.choices)
    marks_obtained = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    student_feedback = models.TextField(blank=True, default="")
    private_grader_notes = models.TextField(blank=True, default="")
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="submission_grade_events"
    )

    class Meta:
        db_table = "assignments_grade_event"
        ordering = ["-created_at"]
