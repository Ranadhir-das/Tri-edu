from __future__ import annotations

from rest_framework import serializers

from modules.academics.models import (
    AcademicYear,
    Batch,
    BatchEnrollment,
    Classroom,
    ClassSession,
    ClassSessionHistory,
    Course,
    Subject,
    TeacherAssignment,
    TimetableException,
    TimetableSlot,
)


class AcademicYearSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcademicYear
        fields = ["id", "code", "name", "start_date", "end_date", "status", "created_at"]
        read_only_fields = fields


class AcademicYearCreateSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)
    name = serializers.CharField(max_length=120)
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    status = serializers.ChoiceField(choices=AcademicYear.Status.choices, default=AcademicYear.Status.ACTIVE)


class SubjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ["id", "code", "name", "status", "created_at"]
        read_only_fields = fields


class SubjectCreateSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)
    name = serializers.CharField(max_length=120)


class CourseSerializer(serializers.ModelSerializer):
    subjects = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = ["id", "code", "name", "academic_level", "description", "status", "subjects", "created_at"]
        read_only_fields = fields

    def get_subjects(self, obj: Course) -> list[dict[str, str]]:
        return [
            {"id": str(cs.subject_id), "code": cs.subject.code, "name": cs.subject.name}
            for cs in obj.course_subjects.select_related("subject").all()
        ]


class CourseCreateSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)
    name = serializers.CharField(max_length=150)
    academic_level = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    description = serializers.CharField(required=False, allow_blank=True, default="")
    status = serializers.ChoiceField(choices=Course.Status.choices, default=Course.Status.ACTIVE)
    subject_ids = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)


class ClassroomSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True)

    class Meta:
        model = Classroom
        fields = [
            "id",
            "branch",
            "branch_code",
            "branch_name",
            "code",
            "name",
            "capacity",
            "room_type",
            "status",
        ]
        read_only_fields = fields


class ClassroomCreateSerializer(serializers.Serializer):
    branch_id = serializers.UUIDField()
    code = serializers.CharField(max_length=32)
    name = serializers.CharField(max_length=120)
    capacity = serializers.IntegerField(min_value=1, default=40)
    room_type = serializers.ChoiceField(choices=Classroom.RoomType.choices, default=Classroom.RoomType.PHYSICAL)


class BatchSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    academic_year_name = serializers.CharField(source="academic_year.name", read_only=True)
    course_code = serializers.CharField(source="course.code", read_only=True)
    course_name = serializers.CharField(source="course.name", read_only=True)
    active_enrollment_count = serializers.SerializerMethodField()

    class Meta:
        model = Batch
        fields = [
            "id",
            "branch",
            "branch_code",
            "branch_name",
            "academic_year",
            "academic_year_name",
            "course",
            "course_code",
            "course_name",
            "code",
            "name",
            "capacity",
            "active_enrollment_count",
            "start_date",
            "end_date",
            "status",
            "created_at",
        ]
        read_only_fields = fields

    def get_active_enrollment_count(self, obj: Batch) -> int:
        return obj.enrollments.filter(status=BatchEnrollment.Status.ACTIVE).count()


class BatchCreateSerializer(serializers.Serializer):
    branch_id = serializers.UUIDField()
    academic_year_id = serializers.UUIDField()
    course_id = serializers.UUIDField()
    code = serializers.CharField(max_length=48)
    name = serializers.CharField(max_length=150)
    capacity = serializers.IntegerField(min_value=1)
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    status = serializers.ChoiceField(choices=Batch.Status.choices, default=Batch.Status.ACTIVE)


class TeacherAssignmentSerializer(serializers.ModelSerializer):
    teacher_name = serializers.CharField(source="teacher_membership.user.full_name", read_only=True)
    teacher_email = serializers.EmailField(source="teacher_membership.user.email", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    subject_code = serializers.CharField(source="subject.code", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)

    class Meta:
        model = TeacherAssignment
        fields = [
            "id",
            "teacher_membership",
            "teacher_name",
            "teacher_email",
            "batch",
            "batch_code",
            "batch_name",
            "subject",
            "subject_code",
            "subject_name",
            "effective_from",
            "effective_to",
            "is_primary",
            "status",
            "created_at",
        ]
        read_only_fields = fields


class TeacherAssignmentCreateSerializer(serializers.Serializer):
    teacher_membership_id = serializers.UUIDField()
    batch_id = serializers.UUIDField()
    subject_id = serializers.UUIDField()
    effective_from = serializers.DateField(required=False, allow_null=True, default=None)
    effective_to = serializers.DateField(required=False, allow_null=True, default=None)
    is_primary = serializers.BooleanField(default=True)


class TeacherProfileUpsertSerializer(serializers.Serializer):
    membership_id = serializers.UUIDField()
    employee_code = serializers.CharField(max_length=48, required=False, allow_blank=True, default="")
    qualification = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    specialization = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    bio = serializers.CharField(required=False, allow_blank=True, default="")
    subject_ids = serializers.ListField(child=serializers.UUIDField(), required=False)


class BatchEnrollmentSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)
    student_membership_id = serializers.UUIDField(source="student_profile.membership_id", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)

    class Meta:
        model = BatchEnrollment
        fields = [
            "id",
            "student_profile",
            "student_membership_id",
            "student_name",
            "admission_number",
            "batch",
            "batch_code",
            "batch_name",
            "enrolled_on",
            "effective_from",
            "effective_to",
            "status",
            "transferred_from",
            "transfer_reason",
            "fee_policy_note",
            "created_at",
        ]
        read_only_fields = fields


class EnrollmentCreateSerializer(serializers.Serializer):
    student_profile_id = serializers.UUIDField()
    batch_id = serializers.UUIDField()
    effective_from = serializers.DateField(required=False, allow_null=True, default=None)


class EnrollmentTransferSerializer(serializers.Serializer):
    target_batch_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=255)
    effective_date = serializers.DateField(required=False, allow_null=True, default=None)


class EnrollmentStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[BatchEnrollment.Status.WITHDRAWN, BatchEnrollment.Status.COMPLETED]
    )
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class TimetableSlotSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    teacher_name = serializers.CharField(source="teacher_membership.user.full_name", read_only=True)
    classroom_name = serializers.SerializerMethodField()

    class Meta:
        model = TimetableSlot
        fields = [
            "id",
            "branch",
            "branch_code",
            "batch",
            "batch_code",
            "batch_name",
            "subject",
            "subject_name",
            "teacher_membership",
            "teacher_name",
            "classroom",
            "classroom_name",
            "day_of_week",
            "start_time",
            "end_time",
            "effective_from",
            "effective_to",
            "teaching_mode",
            "status",
        ]
        read_only_fields = fields

    def get_classroom_name(self, obj: TimetableSlot) -> str | None:
        return obj.classroom.name if obj.classroom else None


class TimetableSlotCreateSerializer(serializers.Serializer):
    batch_id = serializers.UUIDField()
    subject_id = serializers.UUIDField()
    teacher_membership_id = serializers.UUIDField()
    classroom_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    day_of_week = serializers.IntegerField(min_value=0, max_value=6)
    start_time = serializers.TimeField()
    end_time = serializers.TimeField()
    effective_from = serializers.DateField()
    effective_to = serializers.DateField(required=False, allow_null=True, default=None)
    teaching_mode = serializers.ChoiceField(
        choices=TimetableSlot.TeachingMode.choices, default=TimetableSlot.TeachingMode.PHYSICAL
    )


class TimetableExceptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = TimetableException
        fields = ["id", "branch", "batch", "exception_date", "exception_type", "reason", "created_at"]
        read_only_fields = fields


class TimetableExceptionCreateSerializer(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    batch_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    exception_date = serializers.DateField()
    exception_type = serializers.ChoiceField(
        choices=TimetableException.ExceptionType.choices, default=TimetableException.ExceptionType.HOLIDAY
    )
    reason = serializers.CharField(max_length=255)


class SessionGenerateSerializer(serializers.Serializer):
    start_date = serializers.DateField()
    end_date = serializers.DateField()
    batch_id = serializers.UUIDField(required=False, allow_null=True, default=None)


class ClassSessionSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    teacher_name = serializers.CharField(source="teacher_membership.user.full_name", read_only=True)
    substitute_teacher_name = serializers.SerializerMethodField()
    classroom_name = serializers.SerializerMethodField()

    class Meta:
        model = ClassSession
        fields = [
            "id",
            "branch",
            "branch_code",
            "batch",
            "batch_code",
            "batch_name",
            "subject",
            "subject_name",
            "timetable_slot",
            "teacher_membership",
            "teacher_name",
            "substitute_teacher_membership",
            "substitute_teacher_name",
            "classroom",
            "classroom_name",
            "teaching_mode",
            "scheduled_start_at",
            "scheduled_end_at",
            "actual_start_at",
            "actual_end_at",
            "status",
            "topic",
            "session_notes",
            "cancellation_reason",
            "reschedule_count",
            "created_at",
        ]
        read_only_fields = fields

    def get_substitute_teacher_name(self, obj: ClassSession) -> str | None:
        return obj.substitute_teacher_membership.user.full_name if obj.substitute_teacher_membership else None

    def get_classroom_name(self, obj: ClassSession) -> str | None:
        return obj.classroom.name if obj.classroom else None


class ClassSessionCreateSerializer(serializers.Serializer):
    batch_id = serializers.UUIDField()
    subject_id = serializers.UUIDField()
    teacher_membership_id = serializers.UUIDField()
    classroom_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    teaching_mode = serializers.ChoiceField(
        choices=TimetableSlot.TeachingMode.choices, default=TimetableSlot.TeachingMode.PHYSICAL
    )
    scheduled_start_at = serializers.DateTimeField()
    scheduled_end_at = serializers.DateTimeField()
    topic = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")


class ClassSessionRescheduleSerializer(serializers.Serializer):
    new_start_at = serializers.DateTimeField()
    new_end_at = serializers.DateTimeField()
    reason = serializers.CharField(max_length=255)
    classroom_id = serializers.UUIDField(required=False, allow_null=True, default=None)


class ClassSessionSubstituteSerializer(serializers.Serializer):
    substitute_teacher_membership_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=255)


class ClassSessionActionSerializer(serializers.Serializer):
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class ClassSessionHistorySerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)

    class Meta:
        model = ClassSessionHistory
        fields = [
            "id",
            "event_type",
            "previous_start_at",
            "previous_end_at",
            "new_start_at",
            "new_end_at",
            "reason",
            "metadata",
            "actor_email",
            "created_at",
        ]
        read_only_fields = fields
