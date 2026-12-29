from __future__ import annotations

from uuid import UUID

from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.academics.models import BatchEnrollment
from modules.assignments.models import Submission
from modules.assignments.serializers import (
    AssignmentCreateSerializer,
    AssignmentSerializer,
    StudentSubmissionSerializer,
    SubmissionDraftSerializer,
    SubmissionGradeSerializer,
    SubmissionReturnSerializer,
    SubmissionSubmitSerializer,
    SubmissionVersionSerializer,
    TeacherSubmissionSerializer,
)
from modules.assignments.services import (
    create_assignment,
    get_guardian_ward_homework,
    grade_submission,
    publish_submission_feedback,
    return_submission_for_correction,
    save_student_draft_submission,
    scoped_assignments_queryset,
    submit_student_assignment,
    transition_assignment_status,
)
from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.common.responses import api_response
from modules.tenants.policies import (
    is_student_context,
    require_permission,
    require_staff_permission,
    resolve_tenant_context,
)


class AssignmentListCreateView(APIView):
    @extend_schema(operation_id="assignments_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "lms.content.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = scoped_assignments_queryset(ctx)
            batch_f = request.query_params.get("batch_id", "").strip()
            status_f = request.query_params.get("status", "").strip()
            if batch_f:
                qs = qs.filter(batch_id=UUID(batch_f))
            if status_f and not is_student_context(ctx):
                qs = qs.filter(status=status_f)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(AssignmentSerializer(page, many=True).data)

    @extend_schema(
        operation_id="assignments_create",
        request=AssignmentCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = AssignmentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        assign = create_assignment(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            assign = scoped_assignments_queryset(ctx).get(id=assign.id)
            return api_response(AssignmentSerializer(assign).data, status_code=status.HTTP_201_CREATED)


class AssignmentDetailView(APIView):
    @extend_schema(operation_id="assignments_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, assignment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "lms.content.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            assign = scoped_assignments_queryset(ctx).filter(id=assignment_id).first()
            if assign is None:
                raise DomainError("Assignment not found.", code="resource_not_found", status_code=404)
            return api_response(AssignmentSerializer(assign).data)


class AssignmentLifecycleView(APIView):
    action_name = "publish"

    @extend_schema(operation_id="assignments_action", request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, assignment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assign = transition_assignment_status(ctx=ctx, assignment_id=assignment_id, action=self.action_name)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            assign = scoped_assignments_queryset(ctx).get(id=assign.id)
            return api_response(AssignmentSerializer(assign).data)


class AssignmentPublishView(AssignmentLifecycleView):
    action_name = "publish"

    @extend_schema(operation_id="assignments_publish", request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, assignment_id: UUID) -> Response:
        return super().post(request, assignment_id)


class AssignmentCloseView(AssignmentLifecycleView):
    action_name = "close"

    @extend_schema(operation_id="assignments_close", request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, assignment_id: UUID) -> Response:
        return super().post(request, assignment_id)


class AssignmentArchiveView(AssignmentLifecycleView):
    action_name = "archive"

    @extend_schema(operation_id="assignments_archive", request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request: Request, assignment_id: UUID) -> Response:
        return super().post(request, assignment_id)


class AssignmentSubmissionsQueueView(APIView):
    """Teacher/Staff grading queue with submitted, late, graded, and missing-submission rosters."""

    @extend_schema(operation_id="assignments_submissions_queue", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, assignment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "lms.content.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            assign = scoped_assignments_queryset(ctx).filter(id=assignment_id).first()
            if assign is None:
                raise DomainError("Assignment not found.", code="resource_not_found", status_code=404)
            subs = list(
                Submission.objects.select_related("student_profile", "graded_by")
                .prefetch_related("versions__attachments__file_asset")
                .filter(institute=ctx.institute, assignment=assign)
            )
            status_f = request.query_params.get("status", "").strip()
            filtered_subs = [s for s in subs if not status_f or s.status == status_f]
            submitted_student_ids = {s.student_profile_id for s in subs if s.current_version_number > 0}
            active_enrs = list(
                BatchEnrollment.objects.select_related("student_profile").filter(
                    institute=ctx.institute,
                    batch=assign.batch,
                    status=BatchEnrollment.Status.ACTIVE,
                )
            )
            not_submitted = [
                {
                    "student_profile_id": str(e.student_profile_id),
                    "admission_number": e.student_profile.admission_number,
                    "full_name": e.student_profile.full_name,
                }
                for e in active_enrs
                if e.student_profile_id not in submitted_student_ids
            ]
            return api_response(
                {
                    "assignment": AssignmentSerializer(assign).data,
                    "submissions": TeacherSubmissionSerializer(filtered_subs, many=True).data,
                    "not_submitted_students": not_submitted,
                }
            )


class StudentMySubmissionView(APIView):
    """Student own submission detail & draft saving (zero private grader notes exposed)."""

    @extend_schema(operation_id="assignments_my_submission_get", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, assignment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        if not is_student_context(ctx) or ctx.membership is None:
            raise DomainError("Student context required.", code="permission_denied", status_code=403)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            assign = scoped_assignments_queryset(ctx).filter(id=assignment_id).first()
            if assign is None:
                raise DomainError("Assignment not found.", code="resource_not_found", status_code=404)
            sub = (
                Submission.objects.prefetch_related("versions__attachments__file_asset")
                .filter(
                    institute=ctx.institute,
                    assignment=assign,
                    student_profile__membership=ctx.membership,
                )
                .first()
            )
            return api_response(
                {
                    "assignment": AssignmentSerializer(assign).data,
                    "submission": StudentSubmissionSerializer(sub).data if sub else None,
                }
            )

    @extend_schema(
        operation_id="assignments_my_submission_draft",
        request=SubmissionDraftSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def put(self, request: Request, assignment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = SubmissionDraftSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sub = save_student_draft_submission(
            ctx=ctx, assignment_id=assignment_id, answer_text=ser.validated_data["answer_text"]
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(StudentSubmissionSerializer(sub).data)


class StudentSubmitAssignmentView(APIView):
    @extend_schema(
        operation_id="assignments_submit",
        request=SubmissionSubmitSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, assignment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = SubmissionSubmitSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sub, ver = submit_student_assignment(ctx=ctx, assignment_id=assignment_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "submission": StudentSubmissionSerializer(sub).data,
                    "receipt_version": SubmissionVersionSerializer(ver).data,
                },
                status_code=status.HTTP_201_CREATED,
            )


class TeacherGradeSubmissionView(APIView):
    @extend_schema(
        operation_id="assignments_submission_grade",
        request=SubmissionGradeSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, submission_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = SubmissionGradeSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sub = grade_submission(ctx=ctx, submission_id=submission_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(TeacherSubmissionSerializer(sub).data)


class TeacherReturnSubmissionView(APIView):
    @extend_schema(
        operation_id="assignments_submission_return",
        request=SubmissionReturnSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, submission_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = SubmissionReturnSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sub = return_submission_for_correction(
            ctx=ctx, submission_id=submission_id, **ser.validated_data
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(TeacherSubmissionSerializer(sub).data)


class TeacherPublishFeedbackView(APIView):
    @extend_schema(
        operation_id="assignments_submission_publish_feedback",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, submission_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        sub = publish_submission_feedback(ctx=ctx, submission_id=submission_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(TeacherSubmissionSerializer(sub).data)


class GuardianWardHomeworkView(APIView):
    @extend_schema(operation_id="assignments_guardian_ward", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_membership_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        rows = get_guardian_ward_homework(ctx=ctx, student_membership_id=student_membership_id)
        return api_response({"homework": rows})
