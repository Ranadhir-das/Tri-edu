from __future__ import annotations

from rest_framework import serializers

from modules.attendance.models import (
    AttendanceQrCheckIn,
    StudentAttendanceCorrection,
    StudentAttendanceRecord,
    StudentAttendanceRegister,
    TeacherAttendanceCorrection,
    TeacherWorkAttendance,
)


class TeacherWorkAttendanceSerializer(serializers.ModelSerializer):
    staff_name = serializers.CharField(source="staff_membership.user.full_name", read_only=True)
    staff_email = serializers.EmailField(source="staff_membership.user.email", read_only=True)
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True)

    class Meta:
        model = TeacherWorkAttendance
        fields = [
            "id",
            "staff_membership",
            "staff_name",
            "staff_email",
            "branch",
            "branch_code",
            "branch_name",
            "work_date",
            "check_in_at",
            "check_out_at",
            "status",
            "notes",
            "created_at",
        ]
        read_only_fields = fields


class StaffCheckInSerializer(serializers.Serializer):
    branch_id = serializers.UUIDField()
    work_date = serializers.DateField(required=False, allow_null=True, default=None)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class StaffCheckOutSerializer(serializers.Serializer):
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class StaffCorrectionCreateSerializer(serializers.Serializer):
    work_attendance_id = serializers.UUIDField()
    proposed_status = serializers.ChoiceField(choices=TeacherWorkAttendance.Status.choices)
    proposed_check_in_at = serializers.DateTimeField(required=False, allow_null=True, default=None)
    proposed_check_out_at = serializers.DateTimeField(required=False, allow_null=True, default=None)
    reason = serializers.CharField(max_length=255)


class CorrectionReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
    review_note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class TeacherAttendanceCorrectionSerializer(serializers.ModelSerializer):
    requested_by_email = serializers.EmailField(source="requested_by.email", read_only=True)
    reviewed_by_email = serializers.EmailField(source="reviewed_by.email", read_only=True, allow_null=True)

    class Meta:
        model = TeacherAttendanceCorrection
        fields = [
            "id",
            "work_attendance",
            "requested_by_email",
            "original_status",
            "proposed_status",
            "proposed_check_in_at",
            "proposed_check_out_at",
            "reason",
            "review_status",
            "reviewed_by_email",
            "reviewed_at",
            "review_note",
            "created_at",
        ]
        read_only_fields = fields


class StudentAttendanceRecordSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)
    student_membership_id = serializers.UUIDField(source="student_profile.membership_id", read_only=True)
    session_start_at = serializers.DateTimeField(source="session.scheduled_start_at", read_only=True)
    batch_name = serializers.CharField(source="session.batch.name", read_only=True)
    subject_name = serializers.CharField(source="session.subject.name", read_only=True)

    class Meta:
        model = StudentAttendanceRecord
        fields = [
            "id",
            "register",
            "session",
            "session_start_at",
            "batch_name",
            "subject_name",
            "enrollment",
            "student_profile",
            "student_membership_id",
            "student_name",
            "admission_number",
            "status",
            "qr_checked_in",
            "qr_checked_in_at",
            "marked_at",
            "note",
        ]
        read_only_fields = fields


class StudentAttendanceRegisterSerializer(serializers.ModelSerializer):
    finalized_by_email = serializers.EmailField(source="finalized_by.email", read_only=True, allow_null=True)

    class Meta:
        model = StudentAttendanceRegister
        fields = [
            "id",
            "session",
            "branch",
            "responsible_teacher",
            "status",
            "version",
            "last_sync_op_id",
            "finalized_by_email",
            "finalized_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class RegisterMarkItemSerializer(serializers.Serializer):
    enrollment_id = serializers.UUIDField()
    status = serializers.ChoiceField(choices=StudentAttendanceRecord.Status.choices)
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class RegisterSaveDraftSerializer(serializers.Serializer):
    entries = RegisterMarkItemSerializer(many=True)
    expected_version = serializers.IntegerField(min_value=1, required=False, allow_null=True, default=None)
    client_op_id = serializers.CharField(max_length=128, required=False, allow_blank=True, default="")


class QrTokenCreateSerializer(serializers.Serializer):
    ttl_seconds = serializers.IntegerField(min_value=15, max_value=180, default=90)


class QrCheckInSubmitSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=256)


class QrCheckInSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)

    class Meta:
        model = AttendanceQrCheckIn
        fields = [
            "id",
            "session",
            "enrollment",
            "student_profile",
            "student_name",
            "checked_in_at",
            "verified_by_teacher",
        ]
        read_only_fields = fields


class StudentCorrectionCreateSerializer(serializers.Serializer):
    record_id = serializers.UUIDField()
    proposed_status = serializers.ChoiceField(
        choices=[
            (StudentAttendanceRecord.Status.PRESENT, "Present"),
            (StudentAttendanceRecord.Status.ABSENT, "Absent"),
            (StudentAttendanceRecord.Status.LATE, "Late"),
            (StudentAttendanceRecord.Status.EXCUSED, "Excused"),
        ]
    )
    reason = serializers.CharField(max_length=255)


class StudentAttendanceCorrectionSerializer(serializers.ModelSerializer):
    requested_by_email = serializers.EmailField(source="requested_by.email", read_only=True)
    reviewed_by_email = serializers.EmailField(source="reviewed_by.email", read_only=True, allow_null=True)
    student_name = serializers.CharField(source="record.student_profile.full_name", read_only=True)

    class Meta:
        model = StudentAttendanceCorrection
        fields = [
            "id",
            "record",
            "student_name",
            "requested_by_email",
            "original_status",
            "proposed_status",
            "final_status",
            "reason",
            "review_status",
            "reviewed_by_email",
            "reviewed_at",
            "review_note",
            "created_at",
        ]
        read_only_fields = fields
