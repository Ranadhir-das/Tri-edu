from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from modules.assignments.models import (
    Assignment,
    Submission,
    SubmissionGradeEvent,
    SubmissionVersion,
)


class AssignmentSerializer(serializers.ModelSerializer):
    subject_code = serializers.CharField(source="subject.code", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    teacher_name = serializers.CharField(source="assigned_teacher.user.full_name", read_only=True)
    attachments = serializers.SerializerMethodField()
    submission_count = serializers.SerializerMethodField()
    graded_count = serializers.SerializerMethodField()

    class Meta:
        model = Assignment
        fields = [
            "id",
            "branch",
            "branch_code",
            "course",
            "subject",
            "subject_code",
            "subject_name",
            "batch",
            "batch_code",
            "batch_name",
            "assigned_teacher",
            "teacher_name",
            "title",
            "description",
            "chapter",
            "topic",
            "instructions",
            "due_at",
            "max_marks",
            "submission_format",
            "late_policy",
            "allow_resubmission",
            "max_submissions",
            "feedback_visibility",
            "status",
            "published_at",
            "closed_at",
            "attachments",
            "submission_count",
            "graded_count",
            "created_at",
        ]
        read_only_fields = fields

    def get_attachments(self, obj: Assignment) -> list[dict[str, object]]:
        return [
            {
                "file_asset_id": str(att.file_asset_id),
                "filename": att.file_asset.original_filename,
                "content_type": att.file_asset.detected_content_type,
                "size_bytes": att.file_asset.file_size_bytes,
            }
            for att in obj.attachments.select_related("file_asset").all()
        ]

    def get_submission_count(self, obj: Assignment) -> int:
        return obj.submissions.filter(current_version_number__gte=1).count()

    def get_graded_count(self, obj: Assignment) -> int:
        return obj.submissions.filter(status=Submission.Status.GRADED).count()


class AssignmentCreateSerializer(serializers.Serializer):
    batch_id = serializers.UUIDField()
    subject_id = serializers.UUIDField()
    title = serializers.CharField(max_length=200)
    due_at = serializers.DateTimeField()
    description = serializers.CharField(required=False, allow_blank=True, default="")
    chapter = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    topic = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    instructions = serializers.CharField(required=False, allow_blank=True, default="")
    max_marks = serializers.DecimalField(
        max_digits=7,
        decimal_places=2,
        required=False,
        allow_null=True,
        default=Decimal("10.00"),
    )
    submission_format = serializers.ChoiceField(
        choices=Assignment.SubmissionFormat.choices, default=Assignment.SubmissionFormat.BOTH
    )
    late_policy = serializers.ChoiceField(
        choices=Assignment.LatePolicy.choices, default=Assignment.LatePolicy.ALLOW_FLAGGED
    )
    allow_resubmission = serializers.BooleanField(default=True)
    max_submissions = serializers.IntegerField(min_value=1, max_value=20, default=3)
    feedback_visibility = serializers.ChoiceField(
        choices=Assignment.FeedbackVisibility.choices,
        default=Assignment.FeedbackVisibility.AFTER_PUBLISH,
    )
    attachment_file_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, default=list
    )
    publish_now = serializers.BooleanField(default=False)


class SubmissionVersionSerializer(serializers.ModelSerializer):
    attachments = serializers.SerializerMethodField()

    class Meta:
        model = SubmissionVersion
        fields = [
            "id",
            "version_number",
            "answer_text",
            "is_late",
            "submitted_at",
            "attachments",
        ]
        read_only_fields = fields

    def get_attachments(self, obj: SubmissionVersion) -> list[dict[str, object]]:
        return [
            {
                "file_asset_id": str(att.file_asset_id),
                "filename": att.file_asset.original_filename,
                "size_bytes": att.file_asset.file_size_bytes,
            }
            for att in obj.attachments.select_related("file_asset").all()
        ]

    def get_submission_count(self, obj: Assignment) -> int:
        return obj.submissions.filter(current_version_number__gte=1).count()

    def get_graded_count(self, obj: Assignment) -> int:
        return obj.submissions.filter(status=Submission.Status.GRADED).count()


class StudentSubmissionSerializer(serializers.ModelSerializer):
    """Student-facing submission serializer — NEVER exposes private_grader_notes or unpublished marks."""

    versions = SubmissionVersionSerializer(many=True, read_only=True)
    published_marks = serializers.SerializerMethodField()
    published_feedback = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        fields = [
            "id",
            "assignment",
            "status",
            "current_version_number",
            "draft_answer_text",
            "latest_submitted_at",
            "is_late",
            "feedback_published",
            "feedback_published_at",
            "published_marks",
            "published_feedback",
            "versions",
        ]
        read_only_fields = fields

    def get_published_marks(self, obj: Submission) -> str | None:
        if obj.feedback_published and obj.marks_obtained is not None:
            return str(obj.marks_obtained)
        return None

    def get_published_feedback(self, obj: Submission) -> str:
        return obj.student_feedback if obj.feedback_published else ""


class TeacherSubmissionSerializer(serializers.ModelSerializer):
    """Teacher/Staff grading view including private_grader_notes & grade history."""

    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)
    graded_by_email = serializers.EmailField(source="graded_by.email", read_only=True, allow_null=True)
    versions = SubmissionVersionSerializer(many=True, read_only=True)

    class Meta:
        model = Submission
        fields = [
            "id",
            "assignment",
            "student_profile",
            "student_name",
            "admission_number",
            "status",
            "current_version_number",
            "latest_submitted_at",
            "is_late",
            "marks_obtained",
            "student_feedback",
            "private_grader_notes",
            "feedback_published",
            "feedback_published_at",
            "graded_by_email",
            "graded_at",
            "versions",
        ]
        read_only_fields = fields


class SubmissionDraftSerializer(serializers.Serializer):
    answer_text = serializers.CharField(allow_blank=True)


class SubmissionSubmitSerializer(serializers.Serializer):
    idempotency_key = serializers.CharField(max_length=128)
    answer_text = serializers.CharField(required=False, allow_blank=True, default="")
    attachment_file_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, default=list
    )


class SubmissionGradeSerializer(serializers.Serializer):
    marks_obtained = serializers.DecimalField(
        max_digits=7, decimal_places=2, required=False, allow_null=True, default=None
    )
    student_feedback = serializers.CharField(required=False, allow_blank=True, default="")
    private_grader_notes = serializers.CharField(required=False, allow_blank=True, default="")
    publish_feedback = serializers.BooleanField(default=False)


class SubmissionReturnSerializer(serializers.Serializer):
    student_feedback = serializers.CharField()
    private_grader_notes = serializers.CharField(required=False, allow_blank=True, default="")


class SubmissionGradeEventSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)

    class Meta:
        model = SubmissionGradeEvent
        fields = ["id", "action", "marks_obtained", "student_feedback", "actor_email", "created_at"]
        read_only_fields = fields
