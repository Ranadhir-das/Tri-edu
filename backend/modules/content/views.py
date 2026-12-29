from __future__ import annotations

from uuid import UUID

from django.conf import settings
from django.http import HttpResponse
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.common.responses import api_response
from modules.content.models import FileAsset, StorageUsage
from modules.content.serializers import (
    FileAssetSerializer,
    QuarantineReviewSerializer,
    ResourceCreateSerializer,
    ResourceSerializer,
    ResourceVersionCreateSerializer,
    ResourceVersionSerializer,
    UploadIntentCreateSerializer,
    UploadIntentSerializer,
)
from modules.content.services import (
    _get_storage_quota_bytes,
    add_resource_version,
    authorize_and_read_file_bytes,
    complete_upload_intent,
    create_resource,
    create_upload_intent,
    get_student_offline_sync_manifest,
    issue_signed_download_grant,
    resolve_signed_download,
    review_quarantined_file,
    scoped_resources_queryset,
    transition_resource_status,
)
from modules.identity.services import get_client_ip
from modules.tenants.policies import (
    is_student_context,
    require_permission,
    require_staff_permission,
    resolve_tenant_context,
)


class StorageUsageView(APIView):
    """Real institute private storage usage, quota & active scanner/adapter status."""

    @extend_schema(operation_id="content_storage_usage", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "lms.content.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            usage, _ = StorageUsage.objects.get_or_create(institute=ctx.institute)
            quota_bytes = _get_storage_quota_bytes(ctx.institute.id)
            quarantined_cnt = FileAsset.objects.filter(
                institute=ctx.institute, scan_status=FileAsset.ScanStatus.QUARANTINED
            ).count()
            rejected_cnt = FileAsset.objects.filter(
                institute=ctx.institute, scan_status=FileAsset.ScanStatus.REJECTED
            ).count()
            clean_cnt = FileAsset.objects.filter(
                institute=ctx.institute, scan_status=FileAsset.ScanStatus.CLEAN
            ).count()
            return api_response(
                {
                    "used_bytes": usage.used_bytes,
                    "quota_bytes": quota_bytes,
                    "used_pct": round((usage.used_bytes / max(1, quota_bytes)) * 100, 2),
                    "file_count": usage.file_count,
                    "clean_count": clean_cnt,
                    "quarantined_count": quarantined_cnt,
                    "rejected_count": rejected_cnt,
                    "storage_backend": getattr(settings, "PRIVATE_STORAGE_BACKEND", "local").upper(),
                    "scanner_backend": getattr(settings, "FILE_SCANNER_BACKEND", "strict_quarantine").upper(),
                    "max_upload_bytes": int(getattr(settings, "FILE_UPLOAD_MAX_BYTES", 25 * 1024 * 1024)),
                }
            )


class FileAssetListView(APIView):
    """List tenant private FileAssets with quarantine/scan audit metadata."""

    @extend_schema(operation_id="content_files_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "lms.content.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = FileAsset.objects.select_related("uploaded_by").prefetch_related(
                "scan_records__reviewed_by"
            ).filter(institute=ctx.institute)
            scan_f = request.query_params.get("scan_status", "").strip()
            if scan_f:
                qs = qs.filter(scan_status=scan_f)
            if not ctx.has_permission("lms.file.approve_quarantine"):
                qs = qs.filter(uploaded_by=ctx.user)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(FileAssetSerializer(page, many=True).data)


class UploadIntentCreateView(APIView):
    """Initiate a backend-authorized private file upload intent."""

    @extend_schema(
        operation_id="content_upload_intents_create",
        request=UploadIntentCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = UploadIntentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        intent, raw_token = create_upload_intent(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "intent": UploadIntentSerializer(intent).data,
                    "upload_token": raw_token,
                    "upload_endpoint": f"/api/v1/institutes/current/content/upload-intents/{intent.id}/upload",
                },
                status_code=status.HTTP_201_CREATED,
            )


class UploadIntentCompleteView(APIView):
    """Complete a private upload intent via multipart file upload, running binary & scanner checks."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @extend_schema(
        operation_id="content_upload_intent_complete",
        request=OpenApiTypes.BINARY,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, intent_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        raw_data = request.data
        body_token = raw_data.get("upload_token", "") if isinstance(raw_data, dict) else ""
        upload_token = (request.META.get("HTTP_X_UPLOAD_TOKEN") or str(body_token)).strip()
        if not upload_token:
            raise DomainError("Missing X-Upload-Token header or upload_token field.", code="validation_error")

        uploaded = request.FILES.get("file")
        if uploaded is None:
            raise DomainError("Missing multipart 'file' upload field.", code="validation_error")

        raw_bytes = uploaded.read()
        asset = complete_upload_intent(
            ctx=ctx,
            intent_id=intent_id,
            upload_token=upload_token,
            raw_bytes=raw_bytes,
            override_filename=uploaded.name,
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            asset = FileAsset.objects.select_related("uploaded_by").prefetch_related(
                "scan_records__reviewed_by"
            ).get(id=asset.id)
            return api_response(FileAssetSerializer(asset).data)


class FileQuarantineReviewView(APIView):
    """Privileged audited quarantine review (Owner/Admin with lms.file.approve_quarantine only)."""

    @extend_schema(
        operation_id="content_file_quarantine_review",
        request=QuarantineReviewSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, file_asset_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = QuarantineReviewSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        asset = review_quarantined_file(ctx=ctx, file_asset_id=file_asset_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            asset = FileAsset.objects.select_related("uploaded_by").prefetch_related(
                "scan_records__reviewed_by"
            ).get(id=asset.id)
            return api_response(FileAssetSerializer(asset).data)


class FileDownloadStreamView(APIView):
    """Authenticated streaming download endpoint enforcing live membership & instant revocation."""

    @extend_schema(operation_id="content_file_download", responses={200: OpenApiTypes.BINARY})
    def get(self, request: Request, file_asset_id: UUID) -> HttpResponse:
        ctx = resolve_tenant_context(request)
        asset, data = authorize_and_read_file_bytes(ctx=ctx, file_asset_id=file_asset_id)
        resp = HttpResponse(data, content_type=asset.detected_content_type or "application/octet-stream")
        resp["Content-Disposition"] = f'attachment; filename="{asset.original_filename}"'
        resp["X-Content-Type-Options"] = "nosniff"
        resp["Cache-Control"] = "private, no-store"
        resp["X-File-SHA256"] = asset.sha256_checksum
        return resp


class FileSignedDownloadGrantView(APIView):
    """Issue a short-lived HMAC signed download grant (60s TTL) after verifying live authorization."""

    @extend_schema(
        operation_id="content_file_download_grant",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, file_asset_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        grant = issue_signed_download_grant(ctx=ctx, file_asset_id=file_asset_id)
        return api_response(grant)


class FileSignedDownloadResolveView(APIView):
    """Serve private file for a valid short-lived HMAC grant (rechecks live scan/membership/archive)."""

    permission_classes = [AllowAny]
    authentication_classes: list[type] = []

    @extend_schema(operation_id="content_file_signed_download", responses={200: OpenApiTypes.BINARY})
    def get(self, request: Request, grant_token: str) -> HttpResponse:
        asset, data = resolve_signed_download(
            grant_token=grant_token, ip_address=get_client_ip(request)
        )
        resp = HttpResponse(data, content_type=asset.detected_content_type or "application/octet-stream")
        resp["Content-Disposition"] = f'attachment; filename="{asset.original_filename}"'
        resp["X-Content-Type-Options"] = "nosniff"
        resp["Cache-Control"] = "private, no-store"
        resp["X-File-SHA256"] = asset.sha256_checksum
        return resp


class ResourceListCreateView(APIView):
    @extend_schema(operation_id="content_resources_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "lms.content.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = scoped_resources_queryset(ctx)
            subject_f = request.query_params.get("subject_id", "").strip()
            status_f = request.query_params.get("status", "").strip()
            search_f = request.query_params.get("search", "").strip()
            if subject_f:
                qs = qs.filter(subject_id=UUID(subject_f))
            if status_f and not is_student_context(ctx):
                qs = qs.filter(status=status_f)
            if search_f:
                qs = qs.filter(title__icontains=search_f)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(ResourceSerializer(page, many=True).data)

    @extend_schema(
        operation_id="content_resources_create",
        request=ResourceCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ResourceCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        res = create_resource(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            res = scoped_resources_queryset(ctx).get(id=res.id)
            return api_response(ResourceSerializer(res).data, status_code=status.HTTP_201_CREATED)


class ResourceDetailView(APIView):
    @extend_schema(operation_id="content_resource_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, resource_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "lms.content.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            res = scoped_resources_queryset(ctx).filter(id=resource_id).first()
            if res is None:
                raise DomainError("Resource not found or unauthorized.", code="resource_not_found", status_code=404)
            versions = list(res.versions.select_related("file_asset", "created_by").all())
            return api_response(
                {
                    "resource": ResourceSerializer(res).data,
                    "versions": ResourceVersionSerializer(versions, many=True).data,
                }
            )


class ResourceVersionCreateView(APIView):
    @extend_schema(
        operation_id="content_resource_versions_create",
        request=ResourceVersionCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, resource_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ResourceVersionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        ver = add_resource_version(ctx=ctx, resource_id=resource_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(ResourceVersionSerializer(ver).data, status_code=status.HTTP_201_CREATED)


class ResourcePublishView(APIView):
    @extend_schema(operation_id="content_resource_publish", request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, resource_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        res = transition_resource_status(ctx=ctx, resource_id=resource_id, action="publish")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            res = scoped_resources_queryset(ctx).get(id=res.id)
            return api_response(ResourceSerializer(res).data)


class ResourceArchiveView(APIView):
    @extend_schema(operation_id="content_resource_archive", request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, resource_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        res = transition_resource_status(ctx=ctx, resource_id=resource_id, action="archive")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            res = scoped_resources_queryset(ctx).get(id=res.id)
            return api_response(ResourceSerializer(res).data)


class StudentOfflineManifestView(APIView):
    """Server-authoritative offline download manifest & entitlement revalidation for mobile students."""

    @extend_schema(operation_id="content_student_offline_manifest", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        manifest = get_student_offline_sync_manifest(ctx=ctx)
        return api_response({"items": manifest})
