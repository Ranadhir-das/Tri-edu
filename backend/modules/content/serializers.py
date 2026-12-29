from __future__ import annotations

from rest_framework import serializers

from modules.content.models import (
    FileAsset,
    FileScanRecord,
    Resource,
    ResourceAudience,
    ResourceCategory,
    ResourceVersion,
    UploadIntent,
)


class FileScanRecordSerializer(serializers.ModelSerializer):
    reviewed_by_email = serializers.EmailField(source="reviewed_by.email", read_only=True, allow_null=True)

    class Meta:
        model = FileScanRecord
        fields = [
            "id",
            "scanner_name",
            "scanner_version",
            "verdict",
            "detail",
            "reviewed_by_email",
            "created_at",
        ]
        read_only_fields = fields


class FileAssetSerializer(serializers.ModelSerializer):
    uploaded_by_email = serializers.EmailField(source="uploaded_by.email", read_only=True)
    is_downloadable = serializers.BooleanField(read_only=True)
    scan_records = FileScanRecordSerializer(many=True, read_only=True)

    class Meta:
        model = FileAsset
        # Intentionally NEVER exposes storage_key or local filesystem paths to clients
        fields = [
            "id",
            "original_filename",
            "declared_content_type",
            "detected_content_type",
            "file_extension",
            "file_size_bytes",
            "sha256_checksum",
            "purpose",
            "storage_backend",
            "upload_status",
            "scan_status",
            "scan_detail",
            "is_downloadable",
            "is_dev_fixture",
            "uploaded_by_email",
            "scan_records",
            "created_at",
        ]
        read_only_fields = fields


class UploadIntentCreateSerializer(serializers.Serializer):
    filename = serializers.CharField(max_length=200)
    content_type = serializers.CharField(max_length=120)
    size_bytes = serializers.IntegerField(min_value=1)
    purpose = serializers.ChoiceField(
        choices=FileAsset.Purpose.choices, default=FileAsset.Purpose.RESOURCE
    )


class UploadIntentSerializer(serializers.ModelSerializer):
    file_asset_id = serializers.UUIDField(source="file_asset.id", read_only=True)

    class Meta:
        model = UploadIntent
        fields = [
            "id",
            "file_asset_id",
            "declared_filename",
            "declared_content_type",
            "declared_size_bytes",
            "purpose",
            "status",
            "expires_at",
            "completed_at",
            "created_at",
        ]
        read_only_fields = fields


class QuarantineReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
    reason = serializers.CharField(max_length=255)


class ResourceCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ResourceCategory
        fields = ["id", "code", "name", "display_order"]
        read_only_fields = fields


class ResourceAudienceInputSerializer(serializers.Serializer):
    scope_type = serializers.ChoiceField(choices=ResourceAudience.ScopeType.choices)
    branch_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    course_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    batch_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    class_session_id = serializers.UUIDField(required=False, allow_null=True, default=None)


class ResourceAudienceSerializer(serializers.ModelSerializer):
    batch_name = serializers.SerializerMethodField()
    course_name = serializers.SerializerMethodField()
    branch_code = serializers.SerializerMethodField()

    class Meta:
        model = ResourceAudience
        fields = [
            "id",
            "scope_type",
            "branch",
            "branch_code",
            "course",
            "course_name",
            "batch",
            "batch_name",
            "class_session",
        ]
        read_only_fields = fields

    def get_batch_name(self, obj: ResourceAudience) -> str | None:
        return obj.batch.name if obj.batch else None

    def get_course_name(self, obj: ResourceAudience) -> str | None:
        return obj.course.name if obj.course else None

    def get_branch_code(self, obj: ResourceAudience) -> str | None:
        return obj.branch.code if obj.branch else None


class ResourceVersionSerializer(serializers.ModelSerializer):
    created_by_email = serializers.EmailField(source="created_by.email", read_only=True)
    file_filename = serializers.SerializerMethodField()
    file_scan_status = serializers.SerializerMethodField()

    class Meta:
        model = ResourceVersion
        fields = [
            "id",
            "version_number",
            "file_asset",
            "file_filename",
            "file_scan_status",
            "external_url",
            "change_notes",
            "checksum_snapshot",
            "created_by_email",
            "created_at",
        ]
        read_only_fields = fields

    def get_file_filename(self, obj: ResourceVersion) -> str | None:
        return obj.file_asset.original_filename if obj.file_asset else None

    def get_file_scan_status(self, obj: ResourceVersion) -> str | None:
        return obj.file_asset.scan_status if obj.file_asset else None


class ResourceSerializer(serializers.ModelSerializer):
    subject_code = serializers.CharField(source="subject.code", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    course_name = serializers.SerializerMethodField()
    branch_code = serializers.SerializerMethodField()
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True)
    current_file_summary = serializers.SerializerMethodField()
    audiences = ResourceAudienceSerializer(many=True, read_only=True)
    versions = ResourceVersionSerializer(many=True, read_only=True)

    class Meta:
        model = Resource
        fields = [
            "id",
            "branch",
            "branch_code",
            "course",
            "course_name",
            "subject",
            "subject_code",
            "subject_name",
            "category",
            "class_session",
            "title",
            "description",
            "chapter",
            "topic",
            "resource_type",
            "external_url",
            "current_file",
            "current_file_summary",
            "current_version_number",
            "allow_offline_download",
            "offline_ttl_days",
            "status",
            "created_by_name",
            "published_at",
            "archived_at",
            "audiences",
            "versions",
            "created_at",
        ]
        read_only_fields = fields

    def get_course_name(self, obj: Resource) -> str | None:
        return obj.course.name if obj.course else None

    def get_branch_code(self, obj: Resource) -> str | None:
        return obj.branch.code if obj.branch else None

    def get_current_file_summary(self, obj: Resource) -> dict[str, object] | None:
        f = obj.current_file
        if f is None:
            return None
        return {
            "id": str(f.id),
            "original_filename": f.original_filename,
            "detected_content_type": f.detected_content_type or f.declared_content_type,
            "file_size_bytes": f.file_size_bytes,
            "sha256_checksum": f.sha256_checksum,
            "upload_status": f.upload_status,
            "scan_status": f.scan_status,
            "scan_detail": f.scan_detail,
            "is_downloadable": f.is_downloadable,
        }


class ResourceCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    subject_id = serializers.UUIDField()
    resource_type = serializers.ChoiceField(
        choices=Resource.ResourceType.choices, default=Resource.ResourceType.NOTE
    )
    description = serializers.CharField(required=False, allow_blank=True, default="")
    chapter = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    topic = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    branch_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    course_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    category_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    class_session_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    file_asset_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    external_url = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    allow_offline_download = serializers.BooleanField(default=True)
    offline_ttl_days = serializers.IntegerField(min_value=1, max_value=365, default=30)
    publish_now = serializers.BooleanField(default=False)
    audiences = ResourceAudienceInputSerializer(many=True)


class ResourceVersionCreateSerializer(serializers.Serializer):
    file_asset_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    external_url = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    change_notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
