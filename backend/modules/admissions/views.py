from __future__ import annotations

from typing import Any
from uuid import UUID

from django.db.models import Q
from django.http import HttpResponse
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.admissions.models import StudentImportJob
from modules.admissions.selectors import (
    scoped_enquiries_queryset,
    scoped_guardian_links_queryset,
    scoped_students_queryset,
)
from modules.admissions.serializers import (
    EnquiryActivitySerializer,
    EnquiryConvertSerializer,
    EnquiryCreateSerializer,
    EnquiryReopenSerializer,
    EnquirySerializer,
    EnquiryUpdateSerializer,
    GuardianLinkCreateSerializer,
    GuardianRelationshipSerializer,
    GuardianRevokeSerializer,
    GuardianVerificationEventSerializer,
    GuardianVerifySerializer,
    ImportDryRunSerializer,
    ImportJobSerializer,
    ImportRowSerializer,
    StudentCreateSerializer,
    StudentHistorySerializer,
    StudentProfileSerializer,
    StudentUpdateSerializer,
)
from modules.admissions.services import (
    commit_student_import_job,
    convert_enquiry_to_student,
    create_enquiry,
    create_guardian_link,
    create_student_import_dry_run,
    generate_import_error_report_csv,
    get_student_import_template_csv,
    register_student,
    reopen_enquiry,
    revoke_guardian_link,
    update_enquiry,
    update_student_profile,
    verify_guardian_link,
)
from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.common.responses import api_response
from modules.tenants.policies import (
    has_finance_staff_access,
    require_any_staff_permission,
    require_branch_access,
    require_staff_permission,
    resolve_tenant_context,
)


class EnquiryListCreateView(APIView):
    @extend_schema(operation_id="admissions_enquiries_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "admissions.read", "admissions.manage")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            qs = scoped_enquiries_queryset(ctx).select_related("converted_student")
            search = request.query_params.get("search", "").strip()
            status_f = request.query_params.get("status", "").strip()
            branch_f = request.query_params.get("branch_id", "").strip()
            if search:
                qs = qs.filter(
                    Q(student_name__icontains=search)
                    | Q(student_email__icontains=search)
                    | Q(student_phone__icontains=search)
                    | Q(guardian_name__icontains=search)
                    | Q(interested_course_name__icontains=search)
                )
            if status_f:
                qs = qs.filter(status=status_f)
            if branch_f:
                qs = qs.filter(interested_branch_id=UUID(branch_f))

            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(EnquirySerializer(page, many=True).data)

    @extend_schema(
        operation_id="admissions_enquiries_create",
        request=EnquiryCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = EnquiryCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        enquiry = create_enquiry(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            data = EnquirySerializer(enquiry).data
        return api_response(data, status_code=status.HTTP_201_CREATED)


class EnquiryDetailView(APIView):
    @extend_schema(operation_id="admissions_enquiry_retrieve", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, enquiry_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "admissions.read", "admissions.manage")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            enq = scoped_enquiries_queryset(ctx).prefetch_related("activities__actor").filter(id=enquiry_id).first()
            if enq is None:
                raise DomainError(
                    "Enquiry not found.",
                    code="resource_not_found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            return api_response(
                {
                    "enquiry": EnquirySerializer(enq).data,
                    "activities": EnquiryActivitySerializer(enq.activities.all(), many=True).data,
                }
            )

    @extend_schema(
        operation_id="admissions_enquiry_update",
        request=EnquiryUpdateSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request, enquiry_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = EnquiryUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        enq = update_enquiry(ctx=ctx, enquiry_id=enquiry_id, data=ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(EnquirySerializer(enq).data)


class EnquiryReopenView(APIView):
    @extend_schema(
        operation_id="admissions_enquiry_reopen",
        request=EnquiryReopenSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, enquiry_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = EnquiryReopenSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        enq = reopen_enquiry(ctx=ctx, enquiry_id=enquiry_id, reason=ser.validated_data["reason"])
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(EnquirySerializer(enq).data)


class EnquiryConvertView(APIView):
    @extend_schema(
        operation_id="admissions_enquiry_convert",
        request=EnquiryConvertSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, enquiry_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = EnquiryConvertSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        result = convert_enquiry_to_student(ctx=ctx, enquiry_id=enquiry_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            payload = {
                "enquiry": EnquirySerializer(result["enquiry"]).data,
                "student": StudentProfileSerializer(result["student"]).data,
                "student_invite_token": result["student_invite_token"],
                "guardian_link": (
                    GuardianRelationshipSerializer(result["guardian_link"]).data
                    if result["guardian_link"]
                    else None
                ),
                "guardian_invite_token": result["guardian_invite_token"],
            }
        return api_response(payload, status_code=status.HTTP_201_CREATED)


class StudentListCreateView(APIView):
    @extend_schema(operation_id="admissions_students_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "admissions.read", "admissions.manage", "academics.read")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            qs = scoped_students_queryset(ctx)
            search = request.query_params.get("search", "").strip()
            branch_f = request.query_params.get("branch_id", "").strip()
            status_f = request.query_params.get("status", "").strip()
            course_f = request.query_params.get("course_id", "").strip()
            if search:
                qs = qs.filter(
                    Q(full_name__icontains=search)
                    | Q(admission_number__icontains=search)
                    | Q(contact_email__icontains=search)
                    | Q(contact_phone__icontains=search)
                )
            if branch_f:
                qs = qs.filter(primary_branch_id=UUID(branch_f))
            if status_f:
                qs = qs.filter(status=status_f)
            if course_f:
                qs = qs.filter(primary_course_id=course_f)

            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(StudentProfileSerializer(page, many=True).data)

    @extend_schema(
        operation_id="admissions_students_create",
        request=StudentCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = StudentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        res = register_student(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "student": StudentProfileSerializer(res["student"]).data,
                    "student_invite_token": res["student_invite_token"],
                    "guardian_link": (
                        GuardianRelationshipSerializer(res["guardian_link"]).data
                        if res["guardian_link"]
                        else None
                    ),
                    "guardian_invite_token": res["guardian_invite_token"],
                },
                status_code=status.HTTP_201_CREATED,
            )


class StudentDetailView(APIView):
    @extend_schema(operation_id="admissions_student_retrieve", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "admissions.read", "admissions.manage", "academics.read")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            student = (
                scoped_students_queryset(ctx)
                .prefetch_related("history_events__actor")
                .filter(id=student_id)
                .first()
            )
            if student is None:
                raise DomainError(
                    "Student profile not found.",
                    code="resource_not_found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            require_branch_access(ctx, student.primary_branch_id)
            guardians = scoped_guardian_links_queryset(ctx).filter(
                student_membership=student.membership
            )

            # Financial details are strictly hidden unless actor holds explicit finance staff permissions
            finance_summary: dict[str, Any] | None = None
            if has_finance_staff_access(ctx):
                finance_summary = {
                    "permitted": True,
                    "total_payable": "0.00",
                    "total_paid": "0.00",
                    "outstanding_balance": "0.00",
                    "currency": ctx.institute.currency,
                }

            return api_response(
                {
                    "student": StudentProfileSerializer(student).data,
                    "guardians": GuardianRelationshipSerializer(guardians, many=True).data,
                    "history": StudentHistorySerializer(student.history_events.all(), many=True).data,
                    "finance_summary": finance_summary,
                }
            )

    @extend_schema(
        operation_id="admissions_student_update",
        request=StudentUpdateSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request: Request, student_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = StudentUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        student = update_student_profile(
            ctx=ctx, student_profile_id=student_id, data=ser.validated_data
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(StudentProfileSerializer(student).data)


class GuardianLinkListCreateView(APIView):
    @extend_schema(operation_id="admissions_guardians_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "admissions.read", "admissions.manage")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            qs = scoped_guardian_links_queryset(ctx)
            status_f = request.query_params.get("status", "").strip()
            student_f = request.query_params.get("student_profile_id", "").strip()
            if status_f:
                qs = qs.filter(status=status_f)
            if student_f:
                qs = qs.filter(student_membership__student_profile__id=student_f)

            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(
                GuardianRelationshipSerializer(page, many=True).data
            )

    @extend_schema(
        operation_id="admissions_guardians_create",
        request=GuardianLinkCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = GuardianLinkCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        res = create_guardian_link(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "relationship": GuardianRelationshipSerializer(res["relationship"]).data,
                    "invite_token": res["invite_token"],
                },
                status_code=status.HTTP_201_CREATED,
            )


class GuardianLinkVerifyView(APIView):
    @extend_schema(
        operation_id="admissions_guardian_verify",
        request=GuardianVerifySerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, relationship_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = GuardianVerifySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        rel = verify_guardian_link(ctx=ctx, relationship_id=relationship_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(GuardianRelationshipSerializer(rel).data)


class GuardianLinkRevokeView(APIView):
    @extend_schema(
        operation_id="admissions_guardian_revoke",
        request=GuardianRevokeSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, relationship_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = GuardianRevokeSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        rel = revoke_guardian_link(
            ctx=ctx, relationship_id=relationship_id, reason=ser.validated_data["reason"]
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(GuardianRelationshipSerializer(rel).data)


class GuardianLinkHistoryView(APIView):
    @extend_schema(operation_id="admissions_guardian_history", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, relationship_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "admissions.read", "admissions.manage")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            rel = scoped_guardian_links_queryset(ctx).filter(id=relationship_id).first()
            if rel is None:
                raise DomainError(
                    "Guardian link not found.",
                    code="resource_not_found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            events = rel.verification_events.select_related("actor").all()
            return api_response(GuardianVerificationEventSerializer(events, many=True).data)


class StudentImportTemplateView(APIView):
    @extend_schema(operation_id="admissions_import_template", responses={200: OpenApiTypes.STR})
    def get(self, request: Request) -> HttpResponse:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "admissions.manage")
        csv_text = get_student_import_template_csv()
        resp = HttpResponse(csv_text, content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="student-import-template.csv"'
        return resp


class StudentImportJobListCreateView(APIView):
    @extend_schema(operation_id="admissions_imports_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "admissions.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            jobs = StudentImportJob.objects.select_related("created_by").filter(
                institute=ctx.institute
            )[:50]
            return api_response(ImportJobSerializer(jobs, many=True).data)

    @extend_schema(
        operation_id="admissions_imports_dry_run",
        request=ImportDryRunSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ImportDryRunSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        uploaded = ser.validated_data.get("file")
        if uploaded is not None:
            raw_bytes = uploaded.read()
            fname = getattr(uploaded, "name", "students.csv")
        else:
            raw_bytes = str(ser.validated_data["csv_content"]).encode("utf-8")
            fname = ser.validated_data.get("filename", "students.csv")

        job = create_student_import_dry_run(
            ctx=ctx,
            filename=fname,
            csv_bytes=raw_bytes,
            idempotency_key=ser.validated_data["idempotency_key"],
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            rows = job.rows.all()[:100]
            return api_response(
                {
                    "job": ImportJobSerializer(job).data,
                    "rows": ImportRowSerializer(rows, many=True).data,
                },
                status_code=status.HTTP_201_CREATED,
            )


class StudentImportJobDetailView(APIView):
    @extend_schema(operation_id="admissions_import_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, job_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "admissions.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            job = (
                StudentImportJob.objects.select_related("created_by")
                .filter(institute=ctx.institute, id=job_id)
                .first()
            )
            if job is None:
                raise DomainError(
                    "Import job not found.",
                    code="resource_not_found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            return api_response(
                {
                    "job": ImportJobSerializer(job).data,
                    "rows": ImportRowSerializer(job.rows.all()[:200], many=True).data,
                }
            )


class StudentImportJobCommitView(APIView):
    @extend_schema(operation_id="admissions_import_commit", responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, job_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        job = commit_student_import_job(ctx=ctx, job_id=job_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "job": ImportJobSerializer(job).data,
                    "rows": ImportRowSerializer(job.rows.all()[:200], many=True).data,
                }
            )


class StudentImportErrorReportView(APIView):
    @extend_schema(operation_id="admissions_import_error_report", responses={200: OpenApiTypes.STR})
    def get(self, request: Request, job_id: UUID) -> HttpResponse:
        ctx = resolve_tenant_context(request)
        filename, csv_text = generate_import_error_report_csv(ctx=ctx, job_id=job_id)
        resp = HttpResponse(csv_text, content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        return resp
