from __future__ import annotations

from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

from modules.common.models import TimestampedModel


class QuestionBank(TimestampedModel):
    """Subject/course-scoped repository of reusable conventional assessment questions."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="question_banks"
    )
    subject = models.ForeignKey(
        "academics.Subject", on_delete=models.PROTECT, related_name="question_banks"
    )
    course = models.ForeignKey(
        "academics.Course",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="question_banks",
    )
    name = models.CharField(max_length=160)
    description = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_question_banks"
    )

    class Meta:
        db_table = "assessments_question_bank"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_qbank_inst_id"),
            models.UniqueConstraint(fields=["institute", "subject", "name"], name="uq_qbank_inst_subj_name"),
        ]


class Question(TimestampedModel):
    """Logical question container pointing to immutable QuestionVersion snapshots."""

    class QuestionType(models.TextChoices):
        SINGLE_CHOICE = "SINGLE_CHOICE", "Single Choice"
        MULTI_SELECT = "MULTI_SELECT", "Multiple Select"
        TRUE_FALSE = "TRUE_FALSE", "True / False"
        NUMERIC = "NUMERIC", "Numeric Answer"
        SHORT_DESCRIPTIVE = "SHORT_DESCRIPTIVE", "Short Descriptive"
        LONG_DESCRIPTIVE = "LONG_DESCRIPTIVE", "Long Descriptive"

    class Difficulty(models.TextChoices):
        EASY = "EASY", "Easy"
        MEDIUM = "MEDIUM", "Medium"
        HARD = "HARD", "Hard"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        ACTIVE = "ACTIVE", "Active"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="questions"
    )
    bank = models.ForeignKey(QuestionBank, on_delete=models.PROTECT, related_name="questions")
    subject = models.ForeignKey(
        "academics.Subject", on_delete=models.PROTECT, related_name="questions"
    )
    chapter = models.CharField(max_length=140, blank=True, default="")
    topic = models.CharField(max_length=140, blank=True, default="")
    question_type = models.CharField(max_length=24, choices=QuestionType.choices)
    difficulty = models.CharField(max_length=16, choices=Difficulty.choices, default=Difficulty.MEDIUM)
    current_version_number = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_questions"
    )

    class Meta:
        db_table = "assessments_question"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_question_inst_id"),
            models.CheckConstraint(condition=Q(current_version_number__gte=1), name="chk_q_ver_pos"),
        ]


class QuestionVersion(TimestampedModel):
    """Immutable published snapshot of a question (editing creates a new version without altering exams)."""

    class MultiSelectRule(models.TextChoices):
        EXACT_MATCH = "EXACT_MATCH", "All-or-Nothing Exact Match"
        PARTIAL_PROPORTIONAL = "PARTIAL_PROPORTIONAL", "Proportional Partial Credit (Zero if Wrong Selected)"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="question_versions"
    )
    question = models.ForeignKey(Question, on_delete=models.PROTECT, related_name="versions")
    version_number = models.PositiveIntegerField()
    prompt_text = models.TextField()
    attachment_file = models.ForeignKey(
        "content.FileAsset",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="question_attachments",
    )
    # List of {"id": "<stable-uuid>", "text": "..."}
    options_json = models.JSONField(default=list, blank=True)
    # Strictly staff-only answer key — NEVER exposed by student attempt serializers!
    correct_answer_json = models.JSONField(default=dict, blank=True)
    explanation = models.TextField(blank=True, default="")
    grading_rubric = models.TextField(blank=True, default="")
    default_marks = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal("4.00"))
    negative_marks = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal("0.00"))
    multi_select_rule = models.CharField(
        max_length=24, choices=MultiSelectRule.choices, default=MultiSelectRule.EXACT_MATCH
    )
    numeric_tolerance = models.DecimalField(
        max_digits=10, decimal_places=4, default=Decimal("0.0000")
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_question_versions"
    )

    class Meta:
        db_table = "assessments_question_version"
        ordering = ["-version_number"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_qver_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "question", "version_number"],
                name="uq_qver_inst_q_num",
            ),
            models.CheckConstraint(
                condition=Q(default_marks__gt=Decimal("0.00")), name="chk_qver_marks_pos"
            ),
            models.CheckConstraint(
                condition=Q(negative_marks__gte=Decimal("0.00")), name="chk_qver_neg_nonneg"
            ),
            models.CheckConstraint(
                condition=Q(numeric_tolerance__gte=Decimal("0.0000")), name="chk_qver_tol_nonneg"
            ),
        ]


class Exam(TimestampedModel):
    """Examination/Quiz builder header (mutable while DRAFT; frozen into ExamVersion on publish)."""

    class ExamType(models.TextChoices):
        PRACTICE_QUIZ = "PRACTICE_QUIZ", "Practice Quiz"
        CLASS_TEST = "CLASS_TEST", "Class Test"
        CHAPTER_TEST = "CHAPTER_TEST", "Chapter Test"
        UNIT_TEST = "UNIT_TEST", "Unit Test"
        MOCK_EXAM = "MOCK_EXAM", "Mock Examination"
        FORMAL_ASSESSMENT = "FORMAL_ASSESSMENT", "Formal Assessment"

    class ResultReleasePolicy(models.TextChoices):
        MANUAL_PUBLISH = "MANUAL_PUBLISH", "Controlled Authorized Publication"
        AFTER_GRADING_APPROVAL = "AFTER_GRADING_APPROVAL", "After Grading Review & Approval"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        PUBLISHED = "PUBLISHED", "Published"
        CLOSED = "CLOSED", "Closed"
        GRADING = "GRADING", "Grading"
        RESULTS_PUBLISHED = "RESULTS_PUBLISHED", "Results Published"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exams"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="exams"
    )
    course = models.ForeignKey(
        "academics.Course", on_delete=models.PROTECT, related_name="exams"
    )
    subject = models.ForeignKey(
        "academics.Subject", on_delete=models.PROTECT, related_name="exams"
    )
    title = models.CharField(max_length=200)
    exam_type = models.CharField(max_length=24, choices=ExamType.choices, default=ExamType.CLASS_TEST)
    instructions = models.TextField(blank=True, default="")
    opens_at = models.DateTimeField(db_index=True)
    closes_at = models.DateTimeField(db_index=True)
    duration_minutes = models.PositiveSmallIntegerField(default=30)
    # Explicit server rule: if True, student deadline = min(started_at + duration, closes_at)
    cap_at_close_time = models.BooleanField(default=True)
    max_marks = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    passing_marks = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    max_attempts = models.PositiveSmallIntegerField(default=1)
    shuffle_questions = models.BooleanField(default=True)
    shuffle_options = models.BooleanField(default=True)
    negative_marking_enabled = models.BooleanField(default=False)
    result_release_policy = models.CharField(
        max_length=24, choices=ResultReleasePolicy.choices, default=ResultReleasePolicy.MANUAL_PUBLISH
    )
    release_answer_key_after_publish = models.BooleanField(default=False)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True)
    published_version_number = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_exams"
    )
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="published_exams",
    )
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "assessments_exam"
        ordering = ["-opens_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_exam_inst_id"),
            models.CheckConstraint(condition=Q(closes_at__gt=models.F("opens_at")), name="chk_exam_window"),
            models.CheckConstraint(condition=Q(duration_minutes__gte=1), name="chk_exam_dur_pos"),
            models.CheckConstraint(condition=Q(max_attempts__gte=1), name="chk_exam_att_pos"),
            models.CheckConstraint(
                condition=Q(passing_marks__gte=Decimal("0.00")), name="chk_exam_pass_nonneg"
            ),
        ]


class ExamItem(TimestampedModel):
    """Draft exam question mapping (copied & frozen into immutable ExamVersionItem at publish)."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exam_items"
    )
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="draft_items")
    question_version = models.ForeignKey(
        QuestionVersion, on_delete=models.PROTECT, related_name="draft_exam_items"
    )
    display_order = models.PositiveSmallIntegerField(default=1)
    marks = models.DecimalField(max_digits=7, decimal_places=2)
    negative_marks = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal("0.00"))

    class Meta:
        db_table = "assessments_exam_item"
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "exam", "question_version"],
                name="uq_exam_item_inst_exam_qver",
            ),
            models.CheckConstraint(condition=Q(marks__gt=Decimal("0.00")), name="chk_exitem_marks_pos"),
            models.CheckConstraint(
                condition=Q(negative_marks__gte=Decimal("0.00")), name="chk_exitem_neg_nonneg"
            ),
        ]


class ExamAudience(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exam_audiences"
    )
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="audiences")
    batch = models.ForeignKey(
        "academics.Batch", on_delete=models.PROTECT, related_name="exam_audiences"
    )

    class Meta:
        db_table = "assessments_exam_audience"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "exam", "batch"], name="uq_exam_aud_inst_exam_batch"
            )
        ]


class ExamAccommodation(TimestampedModel):
    """Accessibility extra-time accommodation per student for a specific examination."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exam_accommodations"
    )
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="accommodations")
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="exam_accommodations"
    )
    extra_minutes = models.PositiveSmallIntegerField(default=15)
    reason = models.CharField(max_length=255)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="approved_exam_accommodations"
    )

    class Meta:
        db_table = "assessments_exam_accommodation"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "exam", "student_profile"],
                name="uq_exam_acc_inst_exam_stu",
            ),
            models.CheckConstraint(condition=Q(extra_minutes__gte=1), name="chk_exam_acc_extra_pos"),
        ]


class ExamVersion(TimestampedModel):
    """Immutable frozen snapshot of an examination & its scoring rules at publication time."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exam_versions"
    )
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="versions")
    version_number = models.PositiveIntegerField()
    title_snapshot = models.CharField(max_length=200)
    instructions_snapshot = models.TextField(blank=True, default="")
    opens_at_snapshot = models.DateTimeField()
    closes_at_snapshot = models.DateTimeField()
    duration_minutes_snapshot = models.PositiveSmallIntegerField()
    cap_at_close_time_snapshot = models.BooleanField(default=True)
    max_marks_snapshot = models.DecimalField(max_digits=8, decimal_places=2)
    passing_marks_snapshot = models.DecimalField(max_digits=8, decimal_places=2)
    max_attempts_snapshot = models.PositiveSmallIntegerField(default=1)
    shuffle_questions_snapshot = models.BooleanField(default=True)
    shuffle_options_snapshot = models.BooleanField(default=True)
    negative_marking_enabled_snapshot = models.BooleanField(default=False)
    release_answer_key_after_publish_snapshot = models.BooleanField(default=False)
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="published_exam_versions"
    )

    class Meta:
        db_table = "assessments_exam_version"
        ordering = ["-version_number"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_exver_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "exam", "version_number"],
                name="uq_exver_inst_exam_num",
            ),
        ]


class ExamVersionItem(TimestampedModel):
    """Immutable frozen question item bound to a published ExamVersion."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exam_version_items"
    )
    exam_version = models.ForeignKey(
        ExamVersion, on_delete=models.PROTECT, related_name="items"
    )
    question_version = models.ForeignKey(
        QuestionVersion, on_delete=models.PROTECT, related_name="published_exam_items"
    )
    display_order = models.PositiveSmallIntegerField()
    marks = models.DecimalField(max_digits=7, decimal_places=2)
    negative_marks = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal("0.00"))

    class Meta:
        db_table = "assessments_exam_version_item"
        ordering = ["display_order", "id"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_exvitem_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "exam_version", "question_version"],
                name="uq_exvitem_inst_ver_qver",
            ),
        ]


class ExamAttempt(TimestampedModel):
    """Server-authoritative timed student attempt against an immutable ExamVersion."""

    class Status(models.TextChoices):
        IN_PROGRESS = "IN_PROGRESS", "In Progress"
        SUBMITTED = "SUBMITTED", "Submitted"
        EXPIRED_FINALIZED = "EXPIRED_FINALIZED", "Expired & Finalized"
        PENDING_MANUAL_GRADING = "PENDING_MANUAL_GRADING", "Pending Manual Grading"
        GRADED = "GRADED", "Graded"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exam_attempts"
    )
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="attempts")
    exam_version = models.ForeignKey(
        ExamVersion, on_delete=models.PROTECT, related_name="attempts"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="exam_attempts"
    )
    enrollment = models.ForeignKey(
        "academics.BatchEnrollment", on_delete=models.PROTECT, related_name="exam_attempts"
    )
    attempt_number = models.PositiveSmallIntegerField()
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.IN_PROGRESS, db_index=True
    )
    started_at = models.DateTimeField()
    effective_duration_minutes = models.PositiveSmallIntegerField()
    accommodation_extra_minutes = models.PositiveSmallIntegerField(default=0)
    server_deadline_at = models.DateTimeField(db_index=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    submission_idempotency_key = models.CharField(max_length=128, blank=True, default="")
    attempt_version = models.PositiveIntegerField(default=1)
    # Stable frozen per-attempt randomization
    question_order_json = models.JSONField(default=list)
    option_order_json = models.JSONField(default=dict)
    objective_marks = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    manual_marks = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    total_marks_obtained = models.DecimalField(
        max_digits=8, decimal_places=2, null=True, blank=True
    )

    class Meta:
        db_table = "assessments_exam_attempt"
        ordering = ["-started_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_attempt_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "exam_version", "student_profile", "attempt_number"],
                name="uq_attempt_inst_ver_stu_num",
            ),
            # Guarantees at most one concurrent IN_PROGRESS attempt per student per exam version
            models.UniqueConstraint(
                fields=["institute", "exam_version", "student_profile"],
                condition=Q(status="IN_PROGRESS"),
                name="uq_attempt_one_active",
            ),
        ]


class AttemptAnswer(TimestampedModel):
    """Per-question student answer with client_seq stale-write protection & deterministic grading."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="attempt_answers"
    )
    attempt = models.ForeignKey(ExamAttempt, on_delete=models.PROTECT, related_name="answers")
    version_item = models.ForeignKey(
        ExamVersionItem, on_delete=models.PROTECT, related_name="attempt_answers"
    )
    selected_option_ids_json = models.JSONField(default=list, blank=True)
    numeric_answer_text = models.CharField(max_length=64, blank=True, default="")
    descriptive_answer_text = models.TextField(blank=True, default="")
    marked_for_review = models.BooleanField(default=False)
    client_op_id = models.CharField(max_length=128, blank=True, default="")
    client_seq = models.PositiveIntegerField(default=0)
    auto_marks_awarded = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    manual_marks_awarded = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    final_marks_awarded = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    grading_explanation = models.CharField(max_length=255, blank=True, default="")
    is_manually_graded = models.BooleanField(default=False)

    class Meta:
        db_table = "assessments_attempt_answer"
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_attans_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "attempt", "version_item"],
                name="uq_attans_inst_att_item",
            ),
        ]


class AttemptEvent(TimestampedModel):
    """Immutable append-only conventional attempt audit log (never auto-sanctions)."""

    class EventType(models.TextChoices):
        STARTED = "STARTED", "Attempt Started"
        ANSWER_SAVED = "ANSWER_SAVED", "Answer Autosaved"
        RECONNECTED = "RECONNECTED", "Reconnected & Resumed"
        FOCUS_LOST_DISCLOSED = "FOCUS_LOST_DISCLOSED", "Disclosed Focus Loss (Informational Only)"
        SUBMITTED = "SUBMITTED", "Final Submission"
        EXPIRED_FINALIZED = "EXPIRED_FINALIZED", "Server Deadline Finalized"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="attempt_events"
    )
    attempt = models.ForeignKey(ExamAttempt, on_delete=models.PROTECT, related_name="events")
    event_type = models.CharField(max_length=24, choices=EventType.choices)
    metadata_json = models.JSONField(default=dict, blank=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="attempt_events"
    )
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        db_table = "assessments_attempt_event"
        ordering = ["-created_at"]


class ManualGradingRecord(TimestampedModel):
    """Immutable append-only manual grading audit trail for descriptive questions."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="manual_grading_records"
    )
    attempt = models.ForeignKey(
        ExamAttempt, on_delete=models.PROTECT, related_name="manual_grading_records"
    )
    attempt_answer = models.ForeignKey(
        AttemptAnswer, on_delete=models.PROTECT, related_name="manual_grading_records"
    )
    marks_awarded = models.DecimalField(max_digits=7, decimal_places=2)
    feedback = models.TextField(blank=True, default="")
    private_examiner_notes = models.TextField(blank=True, default="")
    graded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="manual_grading_records"
    )

    class Meta:
        db_table = "assessments_manual_grading_record"
        ordering = ["-created_at"]


class ExamResult(TimestampedModel):
    """Controlled examination result record separating DRAFT grading from PUBLISHED visibility."""

    class ResultStatus(models.TextChoices):
        DRAFT = "DRAFT", "Draft Grading"
        UNDER_REVIEW = "UNDER_REVIEW", "Under Review"
        PUBLISHED = "PUBLISHED", "Published"
        ARCHIVED = "ARCHIVED", "Archived"

    class Outcome(models.TextChoices):
        PASSED = "PASSED", "Passed"
        FAILED = "FAILED", "Failed"
        PENDING_GRADING = "PENDING_GRADING", "Pending Grading"
        ABSENT = "ABSENT", "Absent"
        NOT_ATTEMPTED = "NOT_ATTEMPTED", "Not Attempted"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="exam_results"
    )
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="results")
    exam_version = models.ForeignKey(
        ExamVersion, on_delete=models.PROTECT, related_name="results"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="exam_results"
    )
    attempt = models.ForeignKey(
        ExamAttempt,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="results",
    )
    result_status = models.CharField(
        max_length=16, choices=ResultStatus.choices, default=ResultStatus.DRAFT, db_index=True
    )
    outcome = models.CharField(
        max_length=20, choices=Outcome.choices, default=Outcome.PENDING_GRADING
    )
    max_marks = models.DecimalField(max_digits=8, decimal_places=2)
    obtained_marks = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    percentage = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    grade_label = models.CharField(max_length=16, blank=True, default="")
    approved_feedback = models.TextField(blank=True, default="")
    # Strictly staff-only — NEVER serialized to students or guardians!
    private_examiner_notes = models.TextField(blank=True, default="")
    publication_version = models.PositiveSmallIntegerField(default=0)
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="published_exam_results",
    )
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "assessments_exam_result"
        ordering = ["-published_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_exres_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "exam_version", "student_profile"],
                name="uq_exres_inst_ver_stu",
            ),
        ]


class ResultPublication(TimestampedModel):
    """Immutable append-only record of authorized result publication events."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="result_publications"
    )
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="publications")
    exam_version = models.ForeignKey(
        ExamVersion, on_delete=models.PROTECT, related_name="publications"
    )
    publication_version = models.PositiveSmallIntegerField()
    published_count = models.PositiveIntegerField(default=0)
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="result_publications"
    )
    notes = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "assessments_result_publication"
        ordering = ["-created_at"]


class ResultRevision(TimestampedModel):
    """Immutable append-only history of audited amendments to published examination results."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="result_revisions"
    )
    result = models.ForeignKey(ExamResult, on_delete=models.PROTECT, related_name="revisions")
    revision_version = models.PositiveSmallIntegerField()
    previous_marks = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    revised_marks = models.DecimalField(max_digits=8, decimal_places=2)
    previous_outcome = models.CharField(max_length=20)
    revised_outcome = models.CharField(max_length=20)
    reason = models.CharField(max_length=255)
    amended_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="amended_exam_results"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="approved_result_revisions",
    )

    class Meta:
        db_table = "assessments_result_revision"
        ordering = ["-revision_version"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "result", "revision_version"],
                name="uq_resrev_inst_res_ver",
            )
        ]
