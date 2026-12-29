from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from modules.common.models import TimestampedModel


class StorageUsage(TimestampedModel):
    """Per-institute private storage accounting for quota enforcement."""

    institute = models.OneToOneField(
        "tenants.Institute", on_delete=models.PROTECT, related_name="storage_usage"
    )
    used_bytes = models.BigIntegerField(default=0)
    file_count = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "content_storage_usage"
        constraints = [
            models.CheckConstraint(condition=Q(used_bytes__gte=0), name="chk_storage_used_nonneg"),
        ]

    def __str__(self) -> str:
        return f"StorageUsage({self.institute_id}: {self.used_bytes} bytes)"


class FileAsset(TimestampedModel):
    """Tenant-owned private file metadata with mandatory quarantine & scanning lifecycle."""

    class UploadStatus(models.TextChoices):
        UPLOAD_PENDING = "UPLOAD_PENDING", "Upload Pending"
        UPLOADED = "UPLOADED", "Uploaded"
        FAILED = "FAILED", "Failed"
        ARCHIVED = "ARCHIVED", "Archived"
        DELETED = "DELETED", "Deleted"

    class ScanStatus(models.TextChoices):
        PENDING = "PENDING", "Pending Scan"
        QUARANTINED = "QUARANTINED", "Quarantined"
        SCANNING = "SCANNING", "Scanning"
        CLEAN = "CLEAN", "Clean"
        REJECTED = "REJECTED", "Rejected"

    class Purpose(models.TextChoices):
        RESOURCE = "RESOURCE", "Learning Resource"
        ASSIGNMENT_PROMPT = "ASSIGNMENT_PROMPT", "Assignment Attachment"
        ASSIGNMENT_SUBMISSION = "ASSIGNMENT_SUBMISSION", "Student Submission"
        QUESTION_ATTACHMENT = "QUESTION_ATTACHMENT", "Question Attachment"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="file_assets"
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="uploaded_file_assets"
    )
    storage_backend = models.CharField(max_length=24, default="LOCAL_PRIVATE")
    storage_key = models.CharField(max_length=255, unique=True)
    original_filename = models.CharField(max_length=200)
    declared_content_type = models.CharField(max_length=120)
    detected_content_type = models.CharField(max_length=120, blank=True, default="")
    file_extension = models.CharField(max_length=16, blank=True, default="")
    file_size_bytes = models.BigIntegerField(default=0)
    sha256_checksum = models.CharField(max_length=64, blank=True, default="")
    purpose = models.CharField(max_length=32, choices=Purpose.choices, default=Purpose.RESOURCE)
    upload_status = models.CharField(
        max_length=20, choices=UploadStatus.choices, default=UploadStatus.UPLOAD_PENDING, db_index=True
    )
    scan_status = models.CharField(
        max_length=20, choices=ScanStatus.choices, default=ScanStatus.PENDING, db_index=True
    )
    scan_detail = models.TextField(blank=True, default="")
    is_dev_fixture = models.BooleanField(default=False)
    retention_until = models.DateField(null=True, blank=True)

    class Meta:
        db_table = "content_file_asset"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_file_asset_inst_id"),
            models.CheckConstraint(condition=Q(file_size_bytes__gte=0), name="chk_file_size_nonneg"),
        ]
        indexes = [
            models.Index(fields=["institute", "scan_status", "upload_status"], name="idx_file_inst_scan"),
        ]

    @property
    def is_downloadable(self) -> bool:
        return (
            self.upload_status == self.UploadStatus.UPLOADED
            and self.scan_status == self.ScanStatus.CLEAN
        )

    def __str__(self) -> str:
        return f"FileAsset({self.original_filename} [{self.scan_status}])"


class UploadIntent(TimestampedModel):
    """Backend-authorized short-lived upload intent bound to a single tenant FileAsset."""

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        COMPLETED = "COMPLETED", "Completed"
        EXPIRED = "EXPIRED", "Expired"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="upload_intents"
    )
    file_asset = models.OneToOneField(
        FileAsset, on_delete=models.PROTECT, related_name="upload_intent"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_upload_intents"
    )
    upload_token_hash = models.CharField(max_length=64, unique=True)
    declared_filename = models.CharField(max_length=200)
    declared_content_type = models.CharField(max_length=120)
    declared_size_bytes = models.BigIntegerField()
    purpose = models.CharField(max_length=32, choices=FileAsset.Purpose.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.OPEN, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "content_upload_intent"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(declared_size_bytes__gt=0), name="chk_intent_size_pos"),
        ]


class FileScanRecord(TimestampedModel):
    """Immutable append-only history of malware/signature scan & quarantine review verdicts."""

    class Verdict(models.TextChoices):
        QUARANTINED = "QUARANTINED", "Quarantined"
        CLEAN = "CLEAN", "Clean"
        REJECTED = "REJECTED", "Rejected"
        ERROR = "ERROR", "Error"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="file_scan_records"
    )
    file_asset = models.ForeignKey(
        FileAsset, on_delete=models.PROTECT, related_name="scan_records"
    )
    scanner_name = models.CharField(max_length=64)
    scanner_version = models.CharField(max_length=64, blank=True, default="")
    verdict = models.CharField(max_length=16, choices=Verdict.choices)
    detail = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="file_scan_reviews",
    )

    class Meta:
        db_table = "content_file_scan_record"
        ordering = ["-created_at"]


class FileAccessEvent(TimestampedModel):
    """Immutable append-only access audit trail for private file download grants and streams."""

    class AccessType(models.TextChoices):
        STREAM_DOWNLOAD = "STREAM_DOWNLOAD", "Authenticated Stream"
        SIGNED_GRANT_ISSUED = "SIGNED_GRANT_ISSUED", "Short-Lived Grant Issued"
        SIGNED_DOWNLOAD = "SIGNED_DOWNLOAD", "Signed Grant Download"
        DENIED = "DENIED", "Access Denied"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="file_access_events"
    )
    file_asset = models.ForeignKey(
        FileAsset, on_delete=models.PROTECT, related_name="access_events"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="file_access_events"
    )
    membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="file_access_events",
    )
    access_type = models.CharField(max_length=24, choices=AccessType.choices)
    outcome = models.CharField(max_length=16, default="ALLOWED")
    reason = models.CharField(max_length=255, blank=True, default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        db_table = "content_file_access_event"
        ordering = ["-created_at"]


class ResourceCategory(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="resource_categories"
    )
    code = models.CharField(max_length=48)
    name = models.CharField(max_length=120)
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        db_table = "content_resource_category"
        ordering = ["display_order", "name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_res_cat_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_res_cat_inst_code"),
        ]


class Resource(TimestampedModel):
    """Scoped learning resource with version history, publication lifecycle, and offline policy."""

    class ResourceType(models.TextChoices):
        NOTE = "NOTE", "Study Notes"
        PDF = "PDF", "PDF Document"
        WORKSHEET = "WORKSHEET", "Worksheet"
        IMAGE = "IMAGE", "Diagram / Image"
        DOCUMENT = "DOCUMENT", "Document"
        EXTERNAL_LINK = "EXTERNAL_LINK", "Validated External Link"
        REFERENCE = "REFERENCE", "Reference Material"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        PUBLISHED = "PUBLISHED", "Published"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="learning_resources"
    )
    branch = models.ForeignKey(
        "tenants.Branch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="learning_resources",
    )
    course = models.ForeignKey(
        "academics.Course",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="learning_resources",
    )
    subject = models.ForeignKey(
        "academics.Subject", on_delete=models.PROTECT, related_name="learning_resources"
    )
    category = models.ForeignKey(
        ResourceCategory,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resources",
    )
    class_session = models.ForeignKey(
        "academics.ClassSession",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="learning_resources",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    chapter = models.CharField(max_length=140, blank=True, default="")
    topic = models.CharField(max_length=140, blank=True, default="")
    resource_type = models.CharField(
        max_length=20, choices=ResourceType.choices, default=ResourceType.NOTE
    )
    external_url = models.URLField(max_length=500, blank=True, default="")
    current_file = models.ForeignKey(
        FileAsset,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="primary_resources",
    )
    current_version_number = models.PositiveIntegerField(default=1)
    allow_offline_download = models.BooleanField(default=True)
    offline_ttl_days = models.PositiveSmallIntegerField(default=30)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_resources"
    )
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="published_resources",
    )
    published_at = models.DateTimeField(null=True, blank=True)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "content_resource"
        ordering = ["-published_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_resource_inst_id"),
            models.CheckConstraint(
                condition=Q(current_version_number__gte=1), name="chk_resource_ver_pos"
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "status", "subject"], name="idx_res_inst_st_subj"),
        ]

    def __str__(self) -> str:
        return f"Resource({self.title} v{self.current_version_number} [{self.status}])"


class ResourceVersion(TimestampedModel):
    """Immutable append-only version history of a learning resource."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="resource_versions"
    )
    resource = models.ForeignKey(Resource, on_delete=models.PROTECT, related_name="versions")
    version_number = models.PositiveIntegerField()
    file_asset = models.ForeignKey(
        FileAsset,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resource_versions",
    )
    external_url = models.URLField(max_length=500, blank=True, default="")
    change_notes = models.CharField(max_length=255, blank=True, default="")
    checksum_snapshot = models.CharField(max_length=64, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_resource_versions"
    )

    class Meta:
        db_table = "content_resource_version"
        ordering = ["-version_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "resource", "version_number"],
                name="uq_res_ver_inst_res_num",
            )
        ]


class ResourceAudience(TimestampedModel):
    """Explicit audience binding (Branch, Course, Batch, or ClassSession) for a learning resource."""

    class ScopeType(models.TextChoices):
        BRANCH = "BRANCH", "Branch"
        COURSE = "COURSE", "Course"
        BATCH = "BATCH", "Batch"
        CLASS_SESSION = "CLASS_SESSION", "Class Session"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="resource_audiences"
    )
    resource = models.ForeignKey(Resource, on_delete=models.PROTECT, related_name="audiences")
    scope_type = models.CharField(max_length=20, choices=ScopeType.choices)
    branch = models.ForeignKey(
        "tenants.Branch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resource_audiences",
    )
    course = models.ForeignKey(
        "academics.Course",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resource_audiences",
    )
    batch = models.ForeignKey(
        "academics.Batch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resource_audiences",
    )
    class_session = models.ForeignKey(
        "academics.ClassSession",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resource_audiences",
    )

    class Meta:
        db_table = "content_resource_audience"
        indexes = [
            models.Index(fields=["institute", "resource", "scope_type"], name="idx_res_aud_lookup"),
        ]


class ResourceEntitlement(TimestampedModel):
    """Tracks per-student offline download entitlements and explicit revocations."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="resource_entitlements"
    )
    resource = models.ForeignKey(Resource, on_delete=models.PROTECT, related_name="entitlements")
    student_membership = models.ForeignKey(
        "tenants.InstituteMembership",
        on_delete=models.PROTECT,
        related_name="resource_entitlements",
    )
    offline_allowed = models.BooleanField(default=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    last_synced_version = models.PositiveIntegerField(default=1)

    class Meta:
        db_table = "content_resource_entitlement"
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "resource", "student_membership"],
                name="uq_res_ent_inst_res_stu",
            )
        ]
