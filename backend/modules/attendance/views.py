from __future__ import annotations

from uuid import UUID

from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from modules.attendance.models import (
    StudentAttendanceCorrection,
    StudentAttendanceRecord,
    TeacherAttendanceCorrection,
    TeacherWorkAttendance,
)
from modules.attendance.serializers import (
    CorrectionReviewSerializer,
    QrCheckInSerializer,
    QrCheckInSubmitSerializer,
    QrTokenCreateSerializer,
    RegisterSaveDraftSerializer,
    StaffCheckInSerializer,
    StaffCheckOutSerializer,
    StaffCorrectionCreateSerializer,
    StudentAttendanceCorrectionSerializer,
    StudentAttendanceRecordSerializer,
    StudentAttendanceRegisterSerializer,
    StudentCorrectionCreateSerializer,
    TeacherAttendanceCorrectionSerializer,
    TeacherWorkAttendanceSerializer,
)
from modules.attendance.services import (
    compute_attendance_summary,
    finalize_session_register,
    generate_rotating_qr_token,
    get_or_open_session_register,
    request_staff_attendance_correction,
    request_student_attendance_correction,
    review_staff_attendance_correction,
    review_student_attendance_correction,
    save_register_draft,
    staff_check_in,
    staff_check_out,
    submit_student_qr_checkin,
)
from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.common.responses import api_response
from modules.tenants.policies import (
    is_student_context,
    require_any_staff_permission,
    require_staff_permission,
    require_verified_guardian_for_student,
    resolve_tenant_context,
)


class StaffWorkAttendanceListView(APIView):
    @extend_schema(operation_id="attendance_staff_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "attendance.staff.submit", "attendance.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = TeacherWorkAttendance.objects.select_related(
                "staff_membership__user", "branch"
            ).filter(institute=ctx.institute)
            if not ctx.has_permission("attendance.correction.approve") and ctx.membership is not None:
                qs = qs.filter(staff_membership=ctx.membership)
            elif not ctx.all_branches_access:
                qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(
                TeacherWorkAttendanceSerializer(page, many=True).data
            )


class StaffCheckInView(APIView):
    @extend_schema(
        operation_id="attendance_staff_checkin",
        request=StaffCheckInSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = StaffCheckInSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        rec = staff_check_in(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                TeacherWorkAttendanceSerializer(rec).data, status_code=status.HTTP_201_CREATED
            )


class StaffCheckOutView(APIView):
    @extend_schema(
        operation_id="attendance_staff_checkout",
        request=StaffCheckOutSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, work_attendance_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = StaffCheckOutSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        rec = staff_check_out(
            ctx=ctx, work_attendance_id=work_attendance_id, notes=ser.validated_data["notes"]
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(TeacherWorkAttendanceSerializer(rec).data)


class StaffCorrectionListCreateView(APIView):
    @extend_schema(operation_id="attendance_staff_corrections_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "attendance.staff.submit", "attendance.correction.approve")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = TeacherAttendanceCorrection.objects.select_related(
                "requested_by", "reviewed_by", "work_attendance"
            ).filter(institute=ctx.institute)
            if not ctx.has_permission("attendance.correction.approve"):
                qs = qs.filter(requested_by=ctx.user)
            elif not ctx.all_branches_access:
                qs = qs.filter(work_attendance__branch_id__in=ctx.allowed_branch_ids)
            return api_response(TeacherAttendanceCorrectionSerializer(qs[:100], many=True).data)

    @extend_schema(
        operation_id="attendance_staff_corrections_create",
        request=StaffCorrectionCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = StaffCorrectionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        corr = request_staff_attendance_correction(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                TeacherAttendanceCorrectionSerializer(corr).data,
                status_code=status.HTTP_201_CREATED,
            )


class StaffCorrectionReviewView(APIView):
    @extend_schema(
        operation_id="attendance_staff_correction_review",
        request=CorrectionReviewSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, correction_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = CorrectionReviewSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        corr = review_staff_attendance_correction(
            ctx=ctx, correction_id=correction_id, **ser.validated_data
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(TeacherAttendanceCorrectionSerializer(corr).data)


class SessionRegisterView(APIView):
    @extend_schema(operation_id="attendance_session_register_get", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        reg = get_or_open_session_register(ctx=ctx, session_id=session_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            records = list(
                StudentAttendanceRecord.objects.select_related(
                    "student_profile", "session__batch", "session__subject"
                ).filter(institute=ctx.institute, register=reg)
            )
            return api_response(
                {
                    "register": StudentAttendanceRegisterSerializer(reg).data,
                    "records": StudentAttendanceRecordSerializer(records, many=True).data,
                    "summary": compute_attendance_summary(records),
                }
            )

    @extend_schema(
        operation_id="attendance_session_register_save_draft",
        request=RegisterSaveDraftSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def put(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = RegisterSaveDraftSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        reg = save_register_draft(ctx=ctx, session_id=session_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            records = list(
                StudentAttendanceRecord.objects.select_related(
                    "student_profile", "session__batch", "session__subject"
                ).filter(institute=ctx.institute, register=reg)
            )
            return api_response(
                {
                    "register": StudentAttendanceRegisterSerializer(reg).data,
                    "records": StudentAttendanceRecordSerializer(records, many=True).data,
                    "summary": compute_attendance_summary(records),
                }
            )


class SessionRegisterFinalizeView(APIView):
    @extend_schema(
        operation_id="attendance_session_register_finalize",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        reg, absent_records = finalize_session_register(ctx=ctx, session_id=session_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            records = list(
                StudentAttendanceRecord.objects.select_related(
                    "student_profile", "session__batch", "session__subject"
                ).filter(institute=ctx.institute, register=reg)
            )
            return api_response(
                {
                    "register": StudentAttendanceRegisterSerializer(reg).data,
                    "records": StudentAttendanceRecordSerializer(records, many=True).data,
                    "summary": compute_attendance_summary(records),
                    "absent_count": len(absent_records),
                }
            )


class SessionQrTokenView(APIView):
    @extend_schema(
        operation_id="attendance_session_qr_generate",
        request=QrTokenCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = QrTokenCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        tok, raw_token = generate_rotating_qr_token(
            ctx=ctx, session_id=session_id, ttl_seconds=ser.validated_data["ttl_seconds"]
        )
        return api_response(
            {
                "token": raw_token,
                "session_id": str(tok.session_id),
                "expires_at": tok.expires_at.isoformat(),
                "note": "Rotating opaque check-in token (evidence only — teacher review required).",
            },
            status_code=status.HTTP_201_CREATED,
        )


class StudentQrCheckInView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_sensitive"

    @extend_schema(
        operation_id="attendance_student_qr_checkin",
        request=QrCheckInSubmitSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = QrCheckInSubmitSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        ci = submit_student_qr_checkin(ctx=ctx, token=ser.validated_data["token"])
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(QrCheckInSerializer(ci).data, status_code=status.HTTP_201_CREATED)


class StudentCorrectionListCreateView(APIView):
    @extend_schema(operation_id="attendance_student_corrections_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_any_staff_permission(ctx, "attendance.manage", "attendance.correction.approve")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = StudentAttendanceCorrection.objects.select_related(
                "record__student_profile", "requested_by", "reviewed_by", "record__register"
            ).filter(institute=ctx.institute)
            if not ctx.has_permission("attendance.correction.approve"):
                qs = qs.filter(requested_by=ctx.user)
            elif not ctx.all_branches_access:
                qs = qs.filter(record__register__branch_id__in=ctx.allowed_branch_ids)
            return api_response(StudentAttendanceCorrectionSerializer(qs[:100], many=True).data)

    @extend_schema(
        operation_id="attendance_student_corrections_create",
        request=StudentCorrectionCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = StudentCorrectionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        corr = request_student_attendance_correction(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                StudentAttendanceCorrectionSerializer(corr).data,
                status_code=status.HTTP_201_CREATED,
            )


class StudentCorrectionReviewView(APIView):
    @extend_schema(
        operation_id="attendance_student_correction_review",
        request=CorrectionReviewSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, correction_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = CorrectionReviewSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        corr = review_student_attendance_correction(
            ctx=ctx, correction_id=correction_id, **ser.validated_data
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(StudentAttendanceCorrectionSerializer(corr).data)


class StudentMyAttendanceView(APIView):
    """Student self-scoped attendance history and percentage."""

    @extend_schema(operation_id="attendance_student_my", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        if not is_student_context(ctx) or ctx.membership is None:
            raise DomainError("Student context required.", code="permission_denied", status_code=403)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            records = list(
                StudentAttendanceRecord.objects.select_related(
                    "student_profile", "session__batch", "session__subject"
                )
                .filter(
                    institute=ctx.institute,
                    student_profile__membership=ctx.membership,
                )
                .order_by("-session__scheduled_start_at")[:100]
            )
            return api_response(
                {
                    "summary": compute_attendance_summary(records),
                    "records": StudentAttendanceRecordSerializer(records, many=True).data,
                }
            )


class GuardianWardAttendanceView(APIView):
    """Verified-guardian-scoped attendance view for a single linked child."""

    @extend_schema(operation_id="attendance_guardian_ward", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_membership_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_verified_guardian_for_student(ctx, student_membership_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            records = list(
                StudentAttendanceRecord.objects.select_related(
                    "student_profile", "session__batch", "session__subject"
                )
                .filter(
                    institute=ctx.institute,
                    student_profile__membership_id=student_membership_id,
                )
                .order_by("-session__scheduled_start_at")[:100]
            )
            return api_response(
                {
                    "summary": compute_attendance_summary(records),
                    "records": StudentAttendanceRecordSerializer(records, many=True).data,
                }
            )


class StaffStudentAttendanceHistoryView(APIView):
    """Authorized staff lookup of a specific student's attendance history."""

    @extend_schema(operation_id="attendance_staff_student_history", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_profile_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "attendance.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = (
                StudentAttendanceRecord.objects.select_related(
                    "student_profile", "session__batch", "session__subject"
                )
                .filter(institute=ctx.institute, student_profile_id=student_profile_id)
                .order_by("-session__scheduled_start_at")
            )
            if not ctx.all_branches_access:
                qs = qs.filter(register__branch_id__in=ctx.allowed_branch_ids)
            records = list(qs[:100])
            return api_response(
                {
                    "summary": compute_attendance_summary(records),
                    "records": StudentAttendanceRecordSerializer(records, many=True).data,
                }
            )
