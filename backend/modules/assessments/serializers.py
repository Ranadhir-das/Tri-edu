from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from modules.assessments.models import (
    AttemptAnswer,
    AttemptEvent,
    Exam,
    ExamAccommodation,
    ExamAttempt,
    ExamItem,
    ExamResult,
    ExamVersion,
    ExamVersionItem,
    ManualGradingRecord,
    Question,
    QuestionBank,
    QuestionVersion,
    ResultPublication,
    ResultRevision,
)


class QuestionBankSerializer(serializers.ModelSerializer[QuestionBank]):
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    course_name = serializers.CharField(source="course.name", read_only=True, default=None)
    question_count = serializers.SerializerMethodField()

    class Meta:
        model = QuestionBank
        fields = [
            "id",
            "subject_id",
            "subject_name",
            "course_id",
            "course_name",
            "name",
            "description",
            "question_count",
            "created_at",
        ]

    @extend_schema_field(serializers.IntegerField())
    def get_question_count(self, obj: QuestionBank) -> int:
        return obj.questions.count()


class QuestionBankCreateSerializer(serializers.Serializer[Any]):
    subject_id = serializers.UUIDField()
    course_id = serializers.UUIDField(required=False, allow_null=True)
    name = serializers.CharField(max_length=160)
    description = serializers.CharField(required=False, allow_blank=True, default="")


class QuestionVersionStaffSerializer(serializers.ModelSerializer[QuestionVersion]):
    """Staff-only version serializer containing answer keys and grading rubrics."""

    class Meta:
        model = QuestionVersion
        fields = [
            "id",
            "question_id",
            "version_number",
            "prompt_text",
            "attachment_file_id",
            "options_json",
            "correct_answer_json",
            "explanation",
            "grading_rubric",
            "default_marks",
            "negative_marks",
            "multi_select_rule",
            "numeric_tolerance",
            "created_at",
        ]


class QuestionStaffSerializer(serializers.ModelSerializer[Question]):
    """Staff-only question representation with all immutable versions."""

    subject_name = serializers.CharField(source="subject.name", read_only=True)
    bank_name = serializers.CharField(source="bank.name", read_only=True)
    latest_version = serializers.SerializerMethodField()
    versions = QuestionVersionStaffSerializer(many=True, read_only=True)

    class Meta:
        model = Question
        fields = [
            "id",
            "bank_id",
            "bank_name",
            "subject_id",
            "subject_name",
            "chapter",
            "topic",
            "question_type",
            "difficulty",
            "current_version_number",
            "status",
            "latest_version",
            "versions",
            "created_at",
        ]

    @extend_schema_field(QuestionVersionStaffSerializer(allow_null=True))
    def get_latest_version(self, obj: Question) -> dict[str, Any] | None:
        v = obj.versions.filter(version_number=obj.current_version_number).first()
        if v is None:
            v = obj.versions.order_by("-version_number").first()
        return QuestionVersionStaffSerializer(v).data if v else None


class QuestionCreateSerializer(serializers.Serializer[Any]):
    bank_id = serializers.UUIDField()
    question_type = serializers.ChoiceField(choices=Question.QuestionType.choices)
    prompt_text = serializers.CharField()
    options = serializers.ListField(child=serializers.DictField(), required=False, default=list)
    correct_answer = serializers.DictField(required=False, default=dict)
    difficulty = serializers.ChoiceField(choices=Question.Difficulty.choices, default=Question.Difficulty.MEDIUM)
    chapter = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    topic = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    explanation = serializers.CharField(required=False, allow_blank=True, default="")
    grading_rubric = serializers.CharField(required=False, allow_blank=True, default="")
    default_marks = serializers.DecimalField(max_digits=7, decimal_places=2, default=Decimal("4.00"))
    negative_marks = serializers.DecimalField(max_digits=7, decimal_places=2, default=Decimal("0.00"))
    multi_select_rule = serializers.ChoiceField(
        choices=QuestionVersion.MultiSelectRule.choices,
        default=QuestionVersion.MultiSelectRule.EXACT_MATCH,
    )
    numeric_tolerance = serializers.DecimalField(max_digits=10, decimal_places=4, default=Decimal("0.0000"))
    attachment_file_id = serializers.UUIDField(required=False, allow_null=True)


class QuestionVersionCreateSerializer(serializers.Serializer[Any]):
    prompt_text = serializers.CharField()
    options = serializers.ListField(child=serializers.DictField(), required=False, default=list)
    correct_answer = serializers.DictField(required=False, default=dict)
    explanation = serializers.CharField(required=False, allow_blank=True, default="")
    grading_rubric = serializers.CharField(required=False, allow_blank=True, default="")
    default_marks = serializers.DecimalField(max_digits=7, decimal_places=2, default=Decimal("4.00"))
    negative_marks = serializers.DecimalField(max_digits=7, decimal_places=2, default=Decimal("0.00"))
    multi_select_rule = serializers.ChoiceField(
        choices=QuestionVersion.MultiSelectRule.choices,
        default=QuestionVersion.MultiSelectRule.EXACT_MATCH,
    )
    numeric_tolerance = serializers.DecimalField(max_digits=10, decimal_places=4, default=Decimal("0.0000"))


class ExamItemInputSerializer(serializers.Serializer[Any]):
    question_version_id = serializers.UUIDField()
    display_order = serializers.IntegerField(min_value=1, required=False)
    marks = serializers.DecimalField(max_digits=7, decimal_places=2, required=False, allow_null=True)
    negative_marks = serializers.DecimalField(max_digits=7, decimal_places=2, required=False, allow_null=True)


class ExamCreateSerializer(serializers.Serializer[Any]):
    branch_id = serializers.UUIDField()
    course_id = serializers.UUIDField()
    subject_id = serializers.UUIDField()
    title = serializers.CharField(max_length=200)
    exam_type = serializers.ChoiceField(choices=Exam.ExamType.choices, default=Exam.ExamType.CLASS_TEST)
    instructions = serializers.CharField(required=False, allow_blank=True, default="")
    opens_at = serializers.DateTimeField()
    closes_at = serializers.DateTimeField()
    duration_minutes = serializers.IntegerField(min_value=1, max_value=600)
    cap_at_close_time = serializers.BooleanField(default=True)
    passing_marks = serializers.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    max_attempts = serializers.IntegerField(min_value=1, max_value=20, default=1)
    shuffle_questions = serializers.BooleanField(default=True)
    shuffle_options = serializers.BooleanField(default=True)
    negative_marking_enabled = serializers.BooleanField(default=False)
    release_answer_key_after_publish = serializers.BooleanField(default=False)
    batch_ids = serializers.ListField(child=serializers.UUIDField(), min_length=1)
    items = serializers.ListField(child=ExamItemInputSerializer(), min_length=1)


class ExamItemStaffSerializer(serializers.ModelSerializer[ExamItem]):
    question_id = serializers.UUIDField(source="question_version.question_id", read_only=True)
    question_type = serializers.CharField(source="question_version.question.question_type", read_only=True)
    prompt_text = serializers.CharField(source="question_version.prompt_text", read_only=True)
    version_number = serializers.IntegerField(source="question_version.version_number", read_only=True)

    class Meta:
        model = ExamItem
        fields = [
            "id",
            "question_version_id",
            "question_id",
            "question_type",
            "version_number",
            "prompt_text",
            "display_order",
            "marks",
            "negative_marks",
        ]


class ExamVersionStaffSerializer(serializers.ModelSerializer[ExamVersion]):
    item_count = serializers.SerializerMethodField()

    class Meta:
        model = ExamVersion
        fields = [
            "id",
            "version_number",
            "title_snapshot",
            "opens_at_snapshot",
            "closes_at_snapshot",
            "duration_minutes_snapshot",
            "cap_at_close_time_snapshot",
            "max_marks_snapshot",
            "passing_marks_snapshot",
            "max_attempts_snapshot",
            "shuffle_questions_snapshot",
            "shuffle_options_snapshot",
            "negative_marking_enabled_snapshot",
            "release_answer_key_after_publish_snapshot",
            "item_count",
            "created_at",
        ]

    @extend_schema_field(serializers.IntegerField())
    def get_item_count(self, obj: ExamVersion) -> int:
        return obj.items.count()


class ExamAccommodationSerializer(serializers.ModelSerializer[ExamAccommodation]):
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)

    class Meta:
        model = ExamAccommodation
        fields = [
            "id",
            "exam_id",
            "student_profile_id",
            "student_name",
            "admission_number",
            "extra_minutes",
            "reason",
            "created_at",
        ]


class ExamAccommodationInputSerializer(serializers.Serializer[Any]):
    student_profile_id = serializers.UUIDField()
    extra_minutes = serializers.IntegerField(min_value=1, max_value=240)
    reason = serializers.CharField(max_length=255)


class ExamStaffSerializer(serializers.ModelSerializer[Exam]):
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    course_name = serializers.CharField(source="course.name", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    target_batches = serializers.SerializerMethodField()
    draft_items = ExamItemStaffSerializer(many=True, read_only=True)
    versions = ExamVersionStaffSerializer(many=True, read_only=True)
    attempt_count = serializers.SerializerMethodField()
    pending_manual_grading_count = serializers.SerializerMethodField()
    derived_window_state = serializers.SerializerMethodField()

    class Meta:
        model = Exam
        fields = [
            "id",
            "branch_id",
            "branch_code",
            "course_id",
            "course_name",
            "subject_id",
            "subject_name",
            "title",
            "exam_type",
            "instructions",
            "opens_at",
            "closes_at",
            "duration_minutes",
            "cap_at_close_time",
            "max_marks",
            "passing_marks",
            "max_attempts",
            "shuffle_questions",
            "shuffle_options",
            "negative_marking_enabled",
            "release_answer_key_after_publish",
            "status",
            "derived_window_state",
            "published_version_number",
            "published_at",
            "target_batches",
            "draft_items",
            "versions",
            "attempt_count",
            "pending_manual_grading_count",
            "created_at",
        ]

    @extend_schema_field(serializers.ListField(child=serializers.DictField()))
    def get_target_batches(self, obj: Exam) -> list[dict[str, str]]:
        return [{"batch_id": str(a.batch_id), "batch_name": a.batch.name} for a in obj.audiences.all()]

    @extend_schema_field(serializers.IntegerField())
    def get_attempt_count(self, obj: Exam) -> int:
        return obj.attempts.count()

    @extend_schema_field(serializers.IntegerField())
    def get_pending_manual_grading_count(self, obj: Exam) -> int:
        return obj.attempts.filter(status=ExamAttempt.Status.PENDING_MANUAL_GRADING).count()

    @extend_schema_field(serializers.CharField())
    def get_derived_window_state(self, obj: Exam) -> str:
        now = timezone.now()
        if obj.status == Exam.Status.DRAFT:
            return "DRAFT"
        if obj.status == Exam.Status.RESULTS_PUBLISHED:
            return "RESULTS_PUBLISHED"
        if obj.status == Exam.Status.ARCHIVED:
            return "ARCHIVED"
        if now < obj.opens_at:
            return "SCHEDULED"
        if obj.opens_at <= now < obj.closes_at:
            return "OPEN"
        return "CLOSED"


class StudentExamSummarySerializer(serializers.ModelSerializer[Exam]):
    """STRICT student-safe exam list/detail serializer — ZERO answer keys or private grading data."""

    subject_name = serializers.CharField(source="subject.name", read_only=True)
    course_name = serializers.CharField(source="course.name", read_only=True)
    question_count = serializers.SerializerMethodField()
    derived_window_state = serializers.SerializerMethodField()
    server_now = serializers.SerializerMethodField()
    student_attempts_used = serializers.SerializerMethodField()
    active_attempt_id = serializers.SerializerMethodField()
    accommodation_extra_minutes = serializers.SerializerMethodField()

    class Meta:
        model = Exam
        fields = [
            "id",
            "title",
            "exam_type",
            "instructions",
            "course_name",
            "subject_name",
            "opens_at",
            "closes_at",
            "duration_minutes",
            "cap_at_close_time",
            "max_marks",
            "passing_marks",
            "max_attempts",
            "negative_marking_enabled",
            "status",
            "derived_window_state",
            "question_count",
            "server_now",
            "student_attempts_used",
            "active_attempt_id",
            "accommodation_extra_minutes",
        ]

    @extend_schema_field(serializers.IntegerField())
    def get_question_count(self, obj: Exam) -> int:
        ver = obj.versions.order_by("-version_number").first()
        return ver.items.count() if ver else 0

    @extend_schema_field(serializers.CharField())
    def get_derived_window_state(self, obj: Exam) -> str:
        now = timezone.now()
        if obj.status == Exam.Status.RESULTS_PUBLISHED:
            return "RESULTS_PUBLISHED"
        if now < obj.opens_at:
            return "SCHEDULED"
        if obj.opens_at <= now < obj.closes_at:
            return "OPEN"
        return "CLOSED"

    @extend_schema_field(serializers.DateTimeField())
    def get_server_now(self, obj: Exam) -> str:
        return timezone.now().isoformat()

    @extend_schema_field(serializers.IntegerField())
    def get_student_attempts_used(self, obj: Exam) -> int:
        sp = self.context.get("student_profile")
        if sp is None:
            return 0
        return ExamAttempt.objects.filter(institute_id=obj.institute_id, exam=obj, student_profile=sp).count()

    @extend_schema_field(serializers.UUIDField(allow_null=True))
    def get_active_attempt_id(self, obj: Exam) -> str | None:
        sp = self.context.get("student_profile")
        if sp is None:
            return None
        att = ExamAttempt.objects.filter(
            institute_id=obj.institute_id,
            exam=obj,
            student_profile=sp,
            status=ExamAttempt.Status.IN_PROGRESS,
        ).first()
        return str(att.id) if att else None

    @extend_schema_field(serializers.IntegerField())
    def get_accommodation_extra_minutes(self, obj: Exam) -> int:
        sp = self.context.get("student_profile")
        if sp is None:
            return 0
        acc = ExamAccommodation.objects.filter(
            institute_id=obj.institute_id, exam=obj, student_profile=sp
        ).first()
        return acc.extra_minutes if acc else 0


class StudentAttemptDetailSerializer(serializers.Serializer[Any]):
    """STRICT zero-answer-key payload returned to a student taking or reviewing an active attempt."""

    @staticmethod
    def serialize_attempt(attempt: ExamAttempt) -> dict[str, Any]:
        now = timezone.now()
        ver = attempt.exam_version
        vitems_by_id = {
            str(vi.id): vi
            for vi in ExamVersionItem.objects.select_related("question_version__question").filter(
                institute_id=attempt.institute_id, exam_version=ver
            )
        }
        ans_by_vitem = {
            str(a.version_item_id): a
            for a in AttemptAnswer.objects.filter(institute_id=attempt.institute_id, attempt=attempt)
        }

        ordered_questions: list[dict[str, Any]] = []
        for idx, vid_str in enumerate(attempt.question_order_json or [], start=1):
            vi = vitems_by_id.get(vid_str)
            if vi is None:
                continue
            qv = vi.question_version
            opt_map = {str(o["id"]): o for o in (qv.options_json or [])}
            frozen_opt_ids = (attempt.option_order_json or {}).get(vid_str) or [
                str(o["id"]) for o in (qv.options_json or [])
            ]
            ordered_opts = [
                {"id": oid, "text": opt_map[oid]["text"]}
                for oid in frozen_opt_ids
                if oid in opt_map
            ]
            ans = ans_by_vitem.get(vid_str)
            # EXPLICITLY OMITS: correct_answer_json, explanation, grading_rubric, marks awarded!
            ordered_questions.append(
                {
                    "index": idx,
                    "version_item_id": str(vi.id),
                    "question_type": qv.question.question_type,
                    "prompt_text": qv.prompt_text,
                    "marks": str(vi.marks),
                    "negative_marks": str(vi.negative_marks) if ver.negative_marking_enabled_snapshot else "0.00",
                    "multi_select_rule": qv.multi_select_rule
                    if qv.question.question_type == Question.QuestionType.MULTI_SELECT
                    else None,
                    "options": ordered_opts,
                    "saved_answer": {
                        "selected_option_ids": list(ans.selected_option_ids_json) if ans else [],
                        "numeric_answer_text": ans.numeric_answer_text if ans else "",
                        "descriptive_answer_text": ans.descriptive_answer_text if ans else "",
                        "marked_for_review": ans.marked_for_review if ans else False,
                        "client_seq": ans.client_seq if ans else 0,
                    },
                }
            )

        remaining = max(0, int((attempt.server_deadline_at - now).total_seconds()))
        return {
            "id": str(attempt.id),
            "exam_id": str(attempt.exam_id),
            "exam_title": ver.title_snapshot,
            "instructions": ver.instructions_snapshot,
            "exam_version_number": ver.version_number,
            "attempt_number": attempt.attempt_number,
            "status": attempt.status,
            "attempt_version": attempt.attempt_version,
            "started_at": attempt.started_at.isoformat(),
            "effective_duration_minutes": attempt.effective_duration_minutes,
            "accommodation_extra_minutes": attempt.accommodation_extra_minutes,
            "server_now": now.isoformat(),
            "server_deadline_at": attempt.server_deadline_at.isoformat(),
            "remaining_seconds": remaining if attempt.status == ExamAttempt.Status.IN_PROGRESS else 0,
            "submitted_at": attempt.submitted_at.isoformat() if attempt.submitted_at else None,
            "max_marks": str(ver.max_marks_snapshot),
            "negative_marking_enabled": ver.negative_marking_enabled_snapshot,
            "questions": ordered_questions,
        }


class AutosaveAnswerItemSerializer(serializers.Serializer[Any]):
    version_item_id = serializers.UUIDField()
    selected_option_ids = serializers.ListField(child=serializers.CharField(), required=False, default=list)
    numeric_answer_text = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    descriptive_answer_text = serializers.CharField(required=False, allow_blank=True, default="")
    marked_for_review = serializers.BooleanField(required=False, default=False)
    client_seq = serializers.IntegerField(min_value=0, required=False, default=0)


class AutosaveRequestSerializer(serializers.Serializer[Any]):
    expected_attempt_version = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    client_op_id = serializers.CharField(max_length=128, required=False, allow_blank=True, default="")
    answers = serializers.ListField(child=AutosaveAnswerItemSerializer(), min_length=1)


class SubmitAttemptRequestSerializer(serializers.Serializer[Any]):
    idempotency_key = serializers.CharField(max_length=128)


class AttemptEventInputSerializer(serializers.Serializer[Any]):
    event_type = serializers.ChoiceField(
        choices=[
            AttemptEvent.EventType.FOCUS_LOST_DISCLOSED,
            AttemptEvent.EventType.RECONNECTED,
        ]
    )
    metadata = serializers.DictField(required=False, default=dict)


class ManualGradeInputSerializer(serializers.Serializer[Any]):
    marks_awarded = serializers.DecimalField(max_digits=7, decimal_places=2)
    feedback = serializers.CharField(required=False, allow_blank=True, default="")
    private_examiner_notes = serializers.CharField(required=False, allow_blank=True, default="")


class ManualGradingRecordSerializer(serializers.ModelSerializer[ManualGradingRecord]):
    graded_by_email = serializers.CharField(source="graded_by.email", read_only=True)

    class Meta:
        model = ManualGradingRecord
        fields = ["id", "marks_awarded", "feedback", "private_examiner_notes", "graded_by_email", "created_at"]


class StaffAttemptAnswerSerializer(serializers.ModelSerializer[AttemptAnswer]):
    question_type = serializers.CharField(source="version_item.question_version.question.question_type", read_only=True)
    prompt_text = serializers.CharField(source="version_item.question_version.prompt_text", read_only=True)
    max_marks = serializers.DecimalField(
        source="version_item.marks", max_digits=7, decimal_places=2, read_only=True
    )
    grading_rubric = serializers.CharField(source="version_item.question_version.grading_rubric", read_only=True)
    correct_answer_json = serializers.JSONField(
        source="version_item.question_version.correct_answer_json", read_only=True
    )
    manual_grading_records = ManualGradingRecordSerializer(many=True, read_only=True)

    class Meta:
        model = AttemptAnswer
        fields = [
            "id",
            "version_item_id",
            "question_type",
            "prompt_text",
            "max_marks",
            "grading_rubric",
            "correct_answer_json",
            "selected_option_ids_json",
            "numeric_answer_text",
            "descriptive_answer_text",
            "auto_marks_awarded",
            "manual_marks_awarded",
            "final_marks_awarded",
            "grading_explanation",
            "is_manually_graded",
            "manual_grading_records",
        ]


class StaffAttemptQueueSerializer(serializers.ModelSerializer[ExamAttempt]):
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)
    answers = StaffAttemptAnswerSerializer(many=True, read_only=True)

    class Meta:
        model = ExamAttempt
        fields = [
            "id",
            "exam_id",
            "exam_version_id",
            "student_profile_id",
            "student_name",
            "admission_number",
            "attempt_number",
            "status",
            "started_at",
            "server_deadline_at",
            "submitted_at",
            "objective_marks",
            "manual_marks",
            "total_marks_obtained",
            "answers",
        ]


class ResultRevisionSerializer(serializers.ModelSerializer[ResultRevision]):
    amended_by_email = serializers.CharField(source="amended_by.email", read_only=True)

    class Meta:
        model = ResultRevision
        fields = [
            "id",
            "revision_version",
            "previous_marks",
            "revised_marks",
            "previous_outcome",
            "revised_outcome",
            "reason",
            "amended_by_email",
            "created_at",
        ]


class ExamResultStaffSerializer(serializers.ModelSerializer[ExamResult]):
    exam_title = serializers.CharField(source="exam_version.title_snapshot", read_only=True)
    subject_name = serializers.CharField(source="exam.subject.name", read_only=True)
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)
    revisions = ResultRevisionSerializer(many=True, read_only=True)

    class Meta:
        model = ExamResult
        fields = [
            "id",
            "exam_id",
            "exam_title",
            "subject_name",
            "student_profile_id",
            "student_name",
            "admission_number",
            "attempt_id",
            "result_status",
            "outcome",
            "max_marks",
            "obtained_marks",
            "percentage",
            "grade_label",
            "approved_feedback",
            "private_examiner_notes",
            "publication_version",
            "published_at",
            "revisions",
        ]


class StudentExamResultSerializer(serializers.ModelSerializer[ExamResult]):
    """STRICT Student/Guardian serializer — omits private_examiner_notes & gates answer-key review."""

    exam_title = serializers.CharField(source="exam_version.title_snapshot", read_only=True)
    subject_name = serializers.CharField(source="exam.subject.name", read_only=True)
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    revisions = ResultRevisionSerializer(many=True, read_only=True)
    question_review = serializers.SerializerMethodField()

    class Meta:
        model = ExamResult
        fields = [
            "id",
            "exam_id",
            "exam_title",
            "subject_name",
            "student_name",
            "result_status",
            "outcome",
            "max_marks",
            "obtained_marks",
            "percentage",
            "grade_label",
            "approved_feedback",
            "publication_version",
            "published_at",
            "revisions",
            "question_review",
        ]

    @extend_schema_field(serializers.ListField(child=serializers.DictField()))
    def get_question_review(self, obj: ExamResult) -> list[dict[str, Any]]:
        # Never expose review unless PUBLISHED
        if obj.result_status != ExamResult.ResultStatus.PUBLISHED or obj.attempt_id is None:
            return []
        allow_key = bool(obj.exam_version.release_answer_key_after_publish_snapshot)
        answers = AttemptAnswer.objects.select_related(
            "version_item__question_version__question"
        ).filter(institute_id=obj.institute_id, attempt_id=obj.attempt_id)
        review = []
        for a in answers:
            qv = a.version_item.question_version
            row: dict[str, Any] = {
                "version_item_id": str(a.version_item_id),
                "question_type": qv.question.question_type,
                "prompt_text": qv.prompt_text,
                "max_marks": str(a.version_item.marks),
                "final_marks_awarded": str(a.final_marks_awarded) if a.final_marks_awarded is not None else None,
                "grading_explanation": a.grading_explanation,
            }
            if allow_key:
                row["correct_answer"] = qv.correct_answer_json
                row["explanation"] = qv.explanation
            review.append(row)
        return review


class PublishResultsInputSerializer(serializers.Serializer[Any]):
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class ResultPublicationSerializer(serializers.ModelSerializer[ResultPublication]):
    class Meta:
        model = ResultPublication
        fields = ["id", "exam_id", "exam_version_id", "publication_version", "published_count", "notes", "created_at"]


class AmendResultInputSerializer(serializers.Serializer[Any]):
    revised_marks = serializers.DecimalField(max_digits=8, decimal_places=2)
    reason = serializers.CharField(max_length=255)
    approved_feedback = serializers.CharField(required=False, allow_blank=True, allow_null=True, default=None)
