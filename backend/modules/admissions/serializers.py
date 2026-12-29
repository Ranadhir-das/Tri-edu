from __future__ import annotations

from typing import Any

from rest_framework import serializers

from modules.admissions.models import (
    Enquiry,
    EnquiryActivity,
    GuardianVerificationEvent,
    StudentAdmissionHistory,
    StudentImportJob,
    StudentImportRow,
    StudentProfile,
)
from modules.identity.models import GuardianRelationship


class EnquiryActivitySerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)

    class Meta:
        model = EnquiryActivity
        fields = [
            "id",
            "event_type",
            "previous_status",
            "new_status",
            "follow_up_date",
            "note",
            "actor_email",
            "created_at",
        ]
        read_only_fields = fields


class EnquirySerializer(serializers.ModelSerializer):
    interested_branch_id = serializers.UUIDField(source="interested_branch.id", read_only=True)
    interested_branch_code = serializers.CharField(source="interested_branch.code", read_only=True)
    interested_branch_name = serializers.CharField(source="interested_branch.name", read_only=True)
    assigned_to_id = serializers.UUIDField(source="assigned_to.id", read_only=True, allow_null=True)
    assigned_to_name = serializers.SerializerMethodField()
    converted_student_id = serializers.SerializerMethodField()

    class Meta:
        model = Enquiry
        fields = [
            "id",
            "interested_branch_id",
            "interested_branch_code",
            "interested_branch_name",
            "assigned_to_id",
            "assigned_to_name",
            "student_name",
            "student_email",
            "student_phone",
            "guardian_name",
            "guardian_phone",
            "guardian_email",
            "source",
            "interested_course_name",
            "interested_course_id",
            "status",
            "next_follow_up_date",
            "notes",
            "closed_reason",
            "reopened_count",
            "converted_student_id",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_assigned_to_name(self, obj: Enquiry) -> str | None:
        return obj.assigned_to.user.full_name if obj.assigned_to else None

    def get_converted_student_id(self, obj: Enquiry) -> str | None:
        stu = getattr(obj, "converted_student", None)
        return str(stu.id) if stu else None


class EnquiryCreateSerializer(serializers.Serializer):
    interested_branch_id = serializers.UUIDField()
    student_name = serializers.CharField(max_length=150)
    student_email = serializers.EmailField(required=False, allow_blank=True, default="")
    student_phone = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")
    guardian_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    guardian_phone = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")
    guardian_email = serializers.EmailField(required=False, allow_blank=True, default="")
    source = serializers.ChoiceField(  # type: ignore[assignment]
        choices=Enquiry.Source.choices, default=Enquiry.Source.WALK_IN
    )
    interested_course_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    interested_course_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    assigned_to_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    next_follow_up_date = serializers.DateField(required=False, allow_null=True, default=None)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class EnquiryUpdateSerializer(serializers.Serializer):
    interested_branch_id = serializers.UUIDField(required=False)
    assigned_to_id = serializers.UUIDField(required=False, allow_null=True)
    student_name = serializers.CharField(max_length=150, required=False)
    student_email = serializers.EmailField(required=False, allow_blank=True)
    student_phone = serializers.CharField(max_length=24, required=False, allow_blank=True)
    guardian_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    guardian_phone = serializers.CharField(max_length=24, required=False, allow_blank=True)
    guardian_email = serializers.EmailField(required=False, allow_blank=True)
    source = serializers.ChoiceField(  # type: ignore[assignment]
        choices=Enquiry.Source.choices, required=False
    )
    interested_course_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    interested_course_id = serializers.UUIDField(required=False, allow_null=True)
    status = serializers.ChoiceField(choices=Enquiry.Status.choices, required=False)
    next_follow_up_date = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True)
    closed_reason = serializers.CharField(max_length=255, required=False, allow_blank=True)
    follow_up_note = serializers.CharField(required=False, allow_blank=True)


class EnquiryReopenSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)


class EnquiryConvertSerializer(serializers.Serializer):
    primary_branch_id = serializers.UUIDField(required=False, allow_null=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    phone = serializers.CharField(max_length=24, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    admission_date = serializers.DateField(required=False, allow_null=True)
    admission_number = serializers.CharField(max_length=48, required=False, allow_blank=True, default="")
    academic_year_label = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    academic_year_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    primary_course_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    invite_guardian = serializers.BooleanField(default=False)
    guardian_email = serializers.EmailField(required=False, allow_blank=True, default="")
    guardian_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    guardian_relationship = serializers.ChoiceField(
        choices=GuardianRelationship.RelationshipType.choices,
        default=GuardianRelationship.RelationshipType.LEGAL_GUARDIAN,
    )


class StudentProfileSerializer(serializers.ModelSerializer):
    membership_id = serializers.UUIDField(source="membership.id", read_only=True)
    primary_branch_id = serializers.UUIDField(source="primary_branch.id", read_only=True)
    primary_branch_code = serializers.CharField(source="primary_branch.code", read_only=True)
    primary_branch_name = serializers.CharField(source="primary_branch.name", read_only=True)

    class Meta:
        model = StudentProfile
        fields = [
            "id",
            "membership_id",
            "admission_number",
            "full_name",
            "contact_email",
            "contact_phone",
            "date_of_birth",
            "admission_date",
            "primary_branch_id",
            "primary_branch_code",
            "primary_branch_name",
            "academic_year_label",
            "academic_year_id",
            "primary_course_id",
            "status",
            "source_enquiry",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class StudentCreateSerializer(serializers.Serializer):
    primary_branch_id = serializers.UUIDField()
    full_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    phone = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")
    date_of_birth = serializers.DateField(required=False, allow_null=True, default=None)
    admission_date = serializers.DateField(required=False, allow_null=True, default=None)
    admission_number = serializers.CharField(max_length=48, required=False, allow_blank=True, default="")
    academic_year_label = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    academic_year_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    primary_course_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    guardian_email = serializers.EmailField(required=False, allow_blank=True, default="")
    guardian_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    guardian_relationship = serializers.ChoiceField(
        choices=GuardianRelationship.RelationshipType.choices,
        default=GuardianRelationship.RelationshipType.LEGAL_GUARDIAN,
    )
    verify_guardian_immediately = serializers.BooleanField(default=False)


class StudentUpdateSerializer(serializers.Serializer):
    primary_branch_id = serializers.UUIDField(required=False)
    full_name = serializers.CharField(max_length=150, required=False)
    contact_phone = serializers.CharField(max_length=24, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    academic_year_label = serializers.CharField(max_length=64, required=False, allow_blank=True)
    academic_year_id = serializers.UUIDField(required=False, allow_null=True)
    primary_course_id = serializers.UUIDField(required=False, allow_null=True)
    status = serializers.ChoiceField(choices=StudentProfile.Status.choices, required=False)
    notes = serializers.CharField(required=False, allow_blank=True)


class StudentHistorySerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)

    class Meta:
        model = StudentAdmissionHistory
        fields = ["id", "event_type", "details", "actor_email", "created_at"]
        read_only_fields = fields


class GuardianRelationshipSerializer(serializers.ModelSerializer):
    guardian_name = serializers.CharField(source="guardian_membership.user.full_name", read_only=True)
    guardian_email = serializers.EmailField(source="guardian_membership.user.email", read_only=True)
    student_name = serializers.CharField(source="student_membership.user.full_name", read_only=True)
    student_email = serializers.EmailField(source="student_membership.user.email", read_only=True)
    student_profile_id = serializers.SerializerMethodField()
    admission_number = serializers.SerializerMethodField()
    verified_by_email = serializers.EmailField(source="verified_by.email", read_only=True, allow_null=True)
    revoked_by_email = serializers.EmailField(source="revoked_by.email", read_only=True, allow_null=True)

    class Meta:
        model = GuardianRelationship
        fields = [
            "id",
            "guardian_membership",
            "guardian_name",
            "guardian_email",
            "student_membership",
            "student_profile_id",
            "admission_number",
            "student_name",
            "student_email",
            "relationship_type",
            "status",
            "is_primary",
            "is_restricted",
            "restriction_notes",
            "effective_from",
            "effective_to",
            "verified_by_email",
            "verified_at",
            "revoked_by_email",
            "revoked_at",
            "revocation_reason",
            "created_at",
        ]
        read_only_fields = fields

    def get_student_profile_id(self, obj: GuardianRelationship) -> str | None:
        prof = getattr(obj.student_membership, "student_profile", None)
        return str(prof.id) if prof else None

    def get_admission_number(self, obj: GuardianRelationship) -> str:
        prof = getattr(obj.student_membership, "student_profile", None)
        return prof.admission_number if prof else ""


class GuardianLinkCreateSerializer(serializers.Serializer):
    student_profile_id = serializers.UUIDField()
    guardian_email = serializers.EmailField()
    guardian_full_name = serializers.CharField(max_length=150)
    relationship_type = serializers.ChoiceField(
        choices=GuardianRelationship.RelationshipType.choices,
        default=GuardianRelationship.RelationshipType.LEGAL_GUARDIAN,
    )
    is_primary = serializers.BooleanField(default=False)
    is_restricted = serializers.BooleanField(default=False)
    restriction_notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    effective_from = serializers.DateField(required=False, allow_null=True, default=None)
    effective_to = serializers.DateField(required=False, allow_null=True, default=None)
    verify_immediately = serializers.BooleanField(default=False)


class GuardianVerifySerializer(serializers.Serializer):
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    effective_from = serializers.DateField(required=False, allow_null=True)
    effective_to = serializers.DateField(required=False, allow_null=True)
    is_restricted = serializers.BooleanField(required=False)
    restriction_notes = serializers.CharField(max_length=255, required=False, allow_blank=True)


class GuardianRevokeSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)


class GuardianVerificationEventSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)

    class Meta:
        model = GuardianVerificationEvent
        fields = ["id", "action", "note", "metadata", "actor_email", "created_at"]
        read_only_fields = fields


class ImportRowSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentImportRow
        fields = [
            "id",
            "row_number",
            "raw_data",
            "status",
            "error_messages",
            "created_student",
        ]
        read_only_fields = fields


class ImportJobSerializer(serializers.ModelSerializer):
    created_by_email = serializers.EmailField(source="created_by.email", read_only=True)

    class Meta:
        model = StudentImportJob
        fields = [
            "id",
            "filename",
            "idempotency_key",
            "status",
            "total_rows",
            "valid_rows",
            "invalid_rows",
            "committed_rows",
            "committed_at",
            "created_by_email",
            "created_at",
        ]
        read_only_fields = fields


class ImportDryRunSerializer(serializers.Serializer):
    filename = serializers.CharField(max_length=255, required=False, default="students.csv")
    csv_content = serializers.CharField(required=False, allow_blank=False)
    file = serializers.FileField(required=False)
    idempotency_key = serializers.CharField(max_length=128)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if not attrs.get("csv_content") and not attrs.get("file"):
            raise serializers.ValidationError("Provide either 'csv_content' or multipart 'file'.")
        return attrs
