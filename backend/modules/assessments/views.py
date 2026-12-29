from __future__ import annotations

from uuid import UUID

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.admissions.models import StudentProfile
from modules.assessments.models import (
    ExamAttempt,
    ExamResult,
    Question,
    QuestionBank,
)
from modules.assessments.serializers import (
    AmendResultInputSerializer,
    AttemptEventInputSerializer,
    AutosaveRequestSerializer,
    ExamAccommodationInputSerializer,
    ExamAccommodationSerializer,
    ExamCreateSerializer,
    ExamResultStaffSerializer,
    ExamStaffSerializer,
    ExamVersionStaffSerializer,
    ManualGradeInputSerializer,
    PublishResultsInputSerializer,
    QuestionBankCreateSerializer,
    QuestionBankSerializer,
    QuestionCreateSerializer,
    QuestionStaffSerializer,
    QuestionVersionCreateSerializer,
    QuestionVersionStaffSerializer,
    ResultPublicationSerializer,
    ResultRevisionSerializer,
    StaffAttemptQueueSerializer,
    StudentAttemptDetailSerializer,
    StudentExamResultSerializer,
    StudentExamSummarySerializer,
    SubmitAttemptRequestSerializer,
)
from modules.assessments.services import (
    _finalize_and_grade_locked_attempt,
    amend_published_result,
    autosave_attempt_answers,
    build_student_academic_progress,
    create_exam,
    create_question,
    create_question_bank,
    create_question_version,
    grade_descriptive_answer,
    grant_exam_accommodation,
    publish_exam,
    publish_exam_results,
    record_disclosed_attempt_event,
    scoped_exams_queryset,
    start_or_resume_exam_attempt,
    submit_exam_attempt,
)
from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.responses import api_response
from modules.tenants.policies import (
    is_guardian_context,
    is_student_context,
    require_staff_permission,
    require_verified_guardian_for_student,
    resolve_tenant_context,
)


class QuestionBankListCreateView(APIView):
    @extend_schema(operation_id="assessments_banks_list", responses={200: QuestionBankSerializer(many=True)})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "assessments.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = (
                QuestionBank.objects.select_related("subject", "course")
                .prefetch_related("questions")
                .filter(institute=ctx.institute)
            )
            subject_id = request.query_params.get("subject_id", "").strip()
            if subject_id:
                qs = qs.filter(subject_id=subject_id)
            return api_response(QuestionBankSerializer(qs, many=True).data)

    @extend_schema(
        operation_id="assessments_banks_create",
        request=QuestionBankCreateSerializer,
        responses={201: QuestionBankSerializer},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = QuestionBankCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        bank = create_question_bank(ctx=ctx, **ser.validated_data)
        return api_response(QuestionBankSerializer(bank).data, status_code=status.HTTP_201_CREATED)


class QuestionListCreateView(APIView):
    """Strictly staff-only question bank items (never exposed to students/guardians)."""

    @extend_schema(operation_id="assessments_questions_list", responses={200: QuestionStaffSerializer(many=True)})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "assessments.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = (
                Question.objects.select_related("bank", "subject")
                .prefetch_related("versions")
                .filter(institute=ctx.institute)
            )
            bank_id = request.query_params.get("bank_id", "").strip()
            q_type = request.query_params.get("question_type", "").strip()
            if bank_id:
                try:
                    qs = qs.filter(bank_id=UUID(bank_id))
                except ValueError as exc:
                    raise DomainError("Invalid bank_id filter.", code="validation_error") from exc
            if q_type:
                qs = qs.filter(question_type=q_type)
            return api_response(QuestionStaffSerializer(qs[:200], many=True).data)

    @extend_schema(
        operation_id="assessments_questions_create",
        request=QuestionCreateSerializer,
        responses={201: QuestionStaffSerializer},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = QuestionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        q, _ = create_question(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            q_ref = Question.objects.select_related("bank", "subject").prefetch_related("versions").get(id=q.id)
            return api_response(QuestionStaffSerializer(q_ref).data, status_code=status.HTTP_201_CREATED)


class QuestionVersionCreateView(APIView):
    @extend_schema(
        operation_id="assessments_question_versions_create",
        request=QuestionVersionCreateSerializer,
        responses={201: QuestionVersionStaffSerializer},
    )
    def post(self, request: Request, question_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = QuestionVersionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        qv = create_question_version(ctx=ctx, question_id=question_id, **ser.validated_data)
        return api_response(QuestionVersionStaffSerializer(qv).data, status_code=status.HTTP_201_CREATED)


class ExamListCreateView(APIView):
    @extend_schema(operation_id="assessments_exams_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        if is_guardian_context(ctx):
            raise DomainError(
                "Guardians view children's published results under /wards/{id}/results.",
                code="permission_denied",
                status_code=403,
            )
        if not is_student_context(ctx):
            require_staff_permission(ctx, "assessments.manage")

        with rls_tenant_context(ctx.institute.id):
            qs = scoped_exams_queryset(ctx)
            status_f = request.query_params.get("status", "").strip()
            if status_f:
                qs = qs.filter(status=status_f)
            if is_student_context(ctx) and ctx.membership is not None:
                sp = StudentProfile.objects.filter(institute=ctx.institute, membership=ctx.membership).first()
                return api_response(
                    StudentExamSummarySerializer(qs[:100], many=True, context={"student_profile": sp}).data
                )
            return api_response(ExamStaffSerializer(qs[:100], many=True).data)

    @extend_schema(
        operation_id="assessments_exams_create",
        request=ExamCreateSerializer,
        responses={201: ExamStaffSerializer},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ExamCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        exam = create_exam(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            ref = scoped_exams_queryset(ctx).get(id=exam.id)
            return api_response(ExamStaffSerializer(ref).data, status_code=status.HTTP_201_CREATED)


class ExamDetailView(APIView):
    @extend_schema(operation_id="assessments_exams_retrieve", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, exam_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        if is_guardian_context(ctx):
            raise DomainError(
                "Guardians cannot access live examination papers.",
                code="permission_denied",
                status_code=403,
            )
        if not is_student_context(ctx):
            require_staff_permission(ctx, "assessments.manage")
        with rls_tenant_context(ctx.institute.id):
            exam = scoped_exams_queryset(ctx).filter(id=exam_id).first()
            if exam is None:
                raise DomainError("Examination not found.", code="resource_not_found", status_code=404)
            if is_student_context(ctx) and ctx.membership is not None:
                sp = StudentProfile.objects.filter(institute=ctx.institute, membership=ctx.membership).first()
                return api_response(
                    StudentExamSummarySerializer(exam, context={"student_profile": sp}).data
                )
            return api_response(ExamStaffSerializer(exam).data)


class ExamPublishView(APIView):
    @extend_schema(
        operation_id="assessments_exams_publish",
        request=None,
        responses={200: ExamVersionStaffSerializer},
    )
    def post(self, request: Request, exam_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        exam, ver = publish_exam(ctx=ctx, exam_id=exam_id)
        return api_response(
            {
                "exam_id": str(exam.id),
                "status": exam.status,
                "exam_version": ExamVersionStaffSerializer(ver).data,
            }
        )


class ExamAccommodationListCreateView(APIView):
    @extend_schema(
        operation_id="assessments_accommodations_list",
        responses={200: ExamAccommodationSerializer(many=True)},
    )
    def get(self, request: Request, exam_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "assessments.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            exam = scoped_exams_queryset(ctx).filter(id=exam_id).first()
            if exam is None:
                raise DomainError("Examination not found.", code="resource_not_found", status_code=404)
            accs = exam.accommodations.select_related("student_profile").all()
            return api_response(ExamAccommodationSerializer(accs, many=True).data)

    @extend_schema(
        operation_id="assessments_accommodations_create",
        request=ExamAccommodationInputSerializer,
        responses={201: ExamAccommodationSerializer},
    )
    def post(self, request: Request, exam_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ExamAccommodationInputSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        acc = grant_exam_accommodation(ctx=ctx, exam_id=exam_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            ref = acc.__class__.objects.select_related("student_profile").get(id=acc.id)
            return api_response(ExamAccommodationSerializer(ref).data, status_code=status.HTTP_201_CREATED)


class ExamAttemptsStaffQueueView(APIView):
    """Staff grading queue showing student attempts and descriptive answers."""

    @extend_schema(
        operation_id="assessments_exam_attempts_queue",
        responses={200: StaffAttemptQueueSerializer(many=True)},
    )
    def get(self, request: Request, exam_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "assessments.manage")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            if not scoped_exams_queryset(ctx).filter(id=exam_id).exists():
                raise DomainError("Examination not found.", code="resource_not_found", status_code=404)
            atts = (
                ExamAttempt.objects.select_related("student_profile", "exam_version")
                .prefetch_related(
                    "answers__version_item__question_version__question",
                    "answers__manual_grading_records__graded_by",
                )
                .filter(institute=ctx.institute, exam_id=exam_id)
                .order_by("-started_at")
            )
            return api_response(StaffAttemptQueueSerializer(atts, many=True).data)


class ExamAttemptStartView(APIView):
    @extend_schema(
        operation_id="assessments_attempt_start",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, exam_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        attempt = start_or_resume_exam_attempt(ctx=ctx, exam_id=exam_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            ref = ExamAttempt.objects.select_related("exam_version").get(id=attempt.id)
            return api_response(StudentAttemptDetailSerializer.serialize_attempt(ref))


class ExamAttemptDetailView(APIView):
    @extend_schema(operation_id="assessments_attempt_retrieve", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, attempt_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        if is_student_context(ctx) and ctx.membership is not None:
            with transaction.atomic():
                with rls_tenant_context(ctx.institute.id):
                    attempt = (
                        ExamAttempt.objects.select_for_update(of=("self",))
                        .select_related("student_profile", "exam_version")
                        .filter(institute=ctx.institute, id=attempt_id)
                        .first()
                    )
                    if attempt is None or attempt.student_profile.membership_id != ctx.membership.id:
                        raise DomainError("Attempt not found.", code="resource_not_found", status_code=404)
                    if (
                        attempt.status == ExamAttempt.Status.IN_PROGRESS
                        and timezone.now() > attempt.server_deadline_at
                    ):
                        _finalize_and_grade_locked_attempt(
                            attempt=attempt, actor_user=ctx.user, expired=True, ip_address=ctx.ip_address
                        )
                    return api_response(StudentAttemptDetailSerializer.serialize_attempt(attempt))

        require_staff_permission(ctx, "assessments.manage")
        with rls_tenant_context(ctx.institute.id):
            att = (
                ExamAttempt.objects.select_related("student_profile", "exam_version")
                .prefetch_related(
                    "answers__version_item__question_version__question",
                    "answers__manual_grading_records__graded_by",
                )
                .filter(institute=ctx.institute, id=attempt_id)
                .first()
            )
            if att is None or not scoped_exams_queryset(ctx).filter(id=att.exam_id).exists():
                raise DomainError("Attempt not found.", code="resource_not_found", status_code=404)
            return api_response(StaffAttemptQueueSerializer(att).data)


class ExamAttemptAutosaveView(APIView):
    @extend_schema(
        operation_id="assessments_attempt_autosave",
        request=AutosaveRequestSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def put(self, request: Request, attempt_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = AutosaveRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        attempt, expired_finalized = autosave_attempt_answers(
            ctx=ctx,
            attempt_id=attempt_id,
            answers=ser.validated_data["answers"],
            expected_attempt_version=ser.validated_data.get("expected_attempt_version"),
            client_op_id=ser.validated_data.get("client_op_id", ""),
        )
        now = timezone.now()
        remaining = (
            max(0, int((attempt.server_deadline_at - now).total_seconds()))
            if attempt.status == ExamAttempt.Status.IN_PROGRESS
            else 0
        )
        return api_response(
            {
                "attempt_id": str(attempt.id),
                "status": attempt.status,
                "attempt_version": attempt.attempt_version,
                "expired_finalized": expired_finalized,
                "server_now": now.isoformat(),
                "server_deadline_at": attempt.server_deadline_at.isoformat(),
                "remaining_seconds": remaining,
            }
        )


class ExamAttemptSubmitView(APIView):
    @extend_schema(
        operation_id="assessments_attempt_submit",
        request=SubmitAttemptRequestSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, attempt_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = SubmitAttemptRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        attempt = submit_exam_attempt(
            ctx=ctx,
            attempt_id=attempt_id,
            idempotency_key=ser.validated_data["idempotency_key"],
        )
        # Return locked receipt — intentionally omits unpublished marks & answer keys!
        return api_response(
            {
                "attempt_id": str(attempt.id),
                "exam_id": str(attempt.exam_id),
                "status": attempt.status,
                "attempt_version": attempt.attempt_version,
                "submitted_at": attempt.submitted_at.isoformat() if attempt.submitted_at else None,
                "receipt_reference": f"SUB-{str(attempt.id)[:8].upper()}",
                "results_visibility_note": "Marks and feedback appear once authorized results are published.",
            }
        )


class ExamAttemptEventCreateView(APIView):
    @extend_schema(
        operation_id="assessments_attempt_event_create",
        request=AttemptEventInputSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, attempt_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = AttemptEventInputSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        ev = record_disclosed_attempt_event(
            ctx=ctx,
            attempt_id=attempt_id,
            event_type=ser.validated_data["event_type"],
            metadata=ser.validated_data.get("metadata"),
        )
        return api_response(
            {"id": str(ev.id), "event_type": ev.event_type, "created_at": ev.created_at.isoformat()},
            status_code=status.HTTP_201_CREATED,
        )


class AttemptAnswerManualGradeView(APIView):
    @extend_schema(
        operation_id="assessments_attempt_answer_grade",
        request=ManualGradeInputSerializer,
        responses={200: StaffAttemptQueueSerializer},
    )
    def post(self, request: Request, attempt_answer_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ManualGradeInputSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        attempt = grade_descriptive_answer(
            ctx=ctx,
            attempt_answer_id=attempt_answer_id,
            **ser.validated_data,
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            ref = (
                ExamAttempt.objects.select_related("student_profile", "exam_version")
                .prefetch_related(
                    "answers__version_item__question_version__question",
                    "answers__manual_grading_records__graded_by",
                )
                .get(id=attempt.id)
            )
            return api_response(StaffAttemptQueueSerializer(ref).data)


class ExamResultsPublishView(APIView):
    @extend_schema(
        operation_id="assessments_results_publish",
        request=PublishResultsInputSerializer,
        responses={200: ResultPublicationSerializer},
    )
    def post(self, request: Request, exam_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = PublishResultsInputSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        pub = publish_exam_results(ctx=ctx, exam_id=exam_id, notes=ser.validated_data.get("notes", ""))
        return api_response(ResultPublicationSerializer(pub).data)


class ExamResultStaffListView(APIView):
    @extend_schema(operation_id="assessments_results_list", responses={200: ExamResultStaffSerializer(many=True)})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "assessments.result.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            allowed_exam_ids = scoped_exams_queryset(ctx).values_list("id", flat=True)
            qs = (
                ExamResult.objects.select_related("exam__subject", "exam_version", "student_profile")
                .prefetch_related("revisions__amended_by")
                .filter(institute=ctx.institute, exam_id__in=allowed_exam_ids)
            )
            exam_id = request.query_params.get("exam_id", "").strip()
            res_status = request.query_params.get("result_status", "").strip()
            if exam_id:
                qs = qs.filter(exam_id=exam_id)
            if res_status:
                qs = qs.filter(result_status=res_status)
            return api_response(ExamResultStaffSerializer(qs[:200], many=True).data)


class ExamResultAmendView(APIView):
    @extend_schema(
        operation_id="assessments_results_amend",
        request=AmendResultInputSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, result_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = AmendResultInputSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        res, rev = amend_published_result(ctx=ctx, result_id=result_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            ref = (
                ExamResult.objects.select_related("exam__subject", "exam_version", "student_profile")
                .prefetch_related("revisions__amended_by")
                .get(id=res.id)
            )
            return api_response(
                {
                    "result": ExamResultStaffSerializer(ref).data,
                    "revision": ResultRevisionSerializer(rev).data,
                }
            )


class StudentOwnResultsListView(APIView):
    @extend_schema(operation_id="assessments_my_results_list", responses={200: StudentExamResultSerializer(many=True)})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None and ctx.membership is not None
        if not is_student_context(ctx):
            raise DomainError("Student context required.", code="permission_denied", status_code=403)
        with rls_tenant_context(ctx.institute.id):
            qs = (
                ExamResult.objects.select_related("exam__subject", "exam_version", "student_profile")
                .prefetch_related("revisions__amended_by")
                .filter(
                    institute=ctx.institute,
                    student_profile__membership=ctx.membership,
                    result_status=ExamResult.ResultStatus.PUBLISHED,
                )
            )
            return api_response(StudentExamResultSerializer(qs, many=True).data)


class StudentOwnResultDetailView(APIView):
    @extend_schema(operation_id="assessments_my_results_retrieve", responses={200: StudentExamResultSerializer})
    def get(self, request: Request, result_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None and ctx.membership is not None
        if not is_student_context(ctx):
            raise DomainError("Student context required.", code="permission_denied", status_code=403)
        with rls_tenant_context(ctx.institute.id):
            res = (
                ExamResult.objects.select_related("exam__subject", "exam_version", "student_profile")
                .prefetch_related("revisions__amended_by")
                .filter(institute=ctx.institute, id=result_id)
                .first()
            )
            if res is None or res.student_profile.membership_id != ctx.membership.id:
                raise DomainError("Result not found.", code="resource_not_found", status_code=404)
            if res.result_status != ExamResult.ResultStatus.PUBLISHED:
                raise DomainError(
                    "This result has not been published yet.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            return api_response(StudentExamResultSerializer(res).data)


class StudentOwnProgressView(APIView):
    @extend_schema(operation_id="assessments_my_progress", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.membership is not None
        if not is_student_context(ctx):
            raise DomainError("Student context required.", code="permission_denied", status_code=403)
        return api_response(build_student_academic_progress(ctx=ctx, student_membership_id=ctx.membership.id))


class GuardianWardResultsListView(APIView):
    @extend_schema(
        operation_id="assessments_ward_results_list",
        responses={200: StudentExamResultSerializer(many=True)},
    )
    def get(self, request: Request, student_membership_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        require_verified_guardian_for_student(ctx, student_membership_id)
        with rls_tenant_context(ctx.institute.id):
            qs = (
                ExamResult.objects.select_related("exam__subject", "exam_version", "student_profile")
                .prefetch_related("revisions__amended_by")
                .filter(
                    institute=ctx.institute,
                    student_profile__membership_id=student_membership_id,
                    result_status=ExamResult.ResultStatus.PUBLISHED,
                )
            )
            return api_response(StudentExamResultSerializer(qs, many=True).data)


class GuardianWardResultDetailView(APIView):
    @extend_schema(
        operation_id="assessments_ward_results_retrieve",
        responses={200: StudentExamResultSerializer},
    )
    def get(self, request: Request, student_membership_id: UUID, result_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        require_verified_guardian_for_student(ctx, student_membership_id)
        with rls_tenant_context(ctx.institute.id):
            res = (
                ExamResult.objects.select_related("exam__subject", "exam_version", "student_profile")
                .prefetch_related("revisions__amended_by")
                .filter(institute=ctx.institute, id=result_id)
                .first()
            )
            if res is None or res.student_profile.membership_id != student_membership_id:
                raise DomainError("Result not found.", code="resource_not_found", status_code=404)
            if res.result_status != ExamResult.ResultStatus.PUBLISHED:
                raise DomainError("Unpublished results are not accessible.", code="permission_denied", status_code=403)
            return api_response(StudentExamResultSerializer(res).data)


class GuardianWardProgressView(APIView):
    @extend_schema(operation_id="assessments_ward_progress", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_membership_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        return api_response(build_student_academic_progress(ctx=ctx, student_membership_id=student_membership_id))
