from __future__ import annotations

from uuid import UUID

from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.academics.models import (
    AcademicYear,
    BatchEnrollment,
    Course,
    Subject,
    TeacherAssignment,
    TimetableException,
)
from modules.academics.selectors import (
    scoped_batches_queryset,
    scoped_classrooms_queryset,
    scoped_sessions_queryset,
    scoped_timetable_slots_queryset,
)
from modules.academics.serializers import (
    AcademicYearCreateSerializer,
    AcademicYearSerializer,
    BatchCreateSerializer,
    BatchEnrollmentSerializer,
    BatchSerializer,
    ClassroomCreateSerializer,
    ClassroomSerializer,
    ClassSessionActionSerializer,
    ClassSessionCreateSerializer,
    ClassSessionHistorySerializer,
    ClassSessionRescheduleSerializer,
    ClassSessionSerializer,
    ClassSessionSubstituteSerializer,
    CourseCreateSerializer,
    CourseSerializer,
    EnrollmentCreateSerializer,
    EnrollmentStatusSerializer,
    EnrollmentTransferSerializer,
    SessionGenerateSerializer,
    SubjectCreateSerializer,
    SubjectSerializer,
    TeacherAssignmentCreateSerializer,
    TeacherAssignmentSerializer,
    TeacherProfileUpsertSerializer,
    TimetableExceptionCreateSerializer,
    TimetableExceptionSerializer,
    TimetableSlotCreateSerializer,
    TimetableSlotSerializer,
)
from modules.academics.services import (
    assign_substitute_teacher,
    assign_teacher_to_batch,
    create_academic_year,
    create_batch,
    create_class_session,
    create_classroom,
    create_course,
    create_subject,
    create_timetable_exception,
    create_timetable_slot,
    end_teacher_assignment,
    enroll_student_in_batch,
    generate_sessions_from_timetable,
    reschedule_class_session,
    transfer_student_batch,
    transition_class_session,
    update_enrollment_status,
    upsert_teacher_profile,
)
from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.common.responses import api_response
from modules.tenants.models import InstituteMembership, Role
from modules.tenants.policies import (
    is_teacher_context,
    require_permission,
    require_staff_permission,
    require_verified_guardian_for_student,
    resolve_tenant_context,
)


class AcademicYearListCreateView(APIView):
    @extend_schema(operation_id="academics_years_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            rows = AcademicYear.objects.filter(institute=ctx.institute)
            return api_response(AcademicYearSerializer(rows, many=True).data)

    @extend_schema(
        operation_id="academics_years_create",
        request=AcademicYearCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = AcademicYearCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        ay = create_academic_year(
            ctx=ctx,
            code=d["code"],
            name=d["name"],
            start_date=d["start_date"],
            end_date=d["end_date"],
            status_val=d["status"],
        )
        return api_response(AcademicYearSerializer(ay).data, status_code=status.HTTP_201_CREATED)


class SubjectListCreateView(APIView):
    @extend_schema(operation_id="academics_subjects_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            rows = Subject.objects.filter(institute=ctx.institute)
            return api_response(SubjectSerializer(rows, many=True).data)

    @extend_schema(
        operation_id="academics_subjects_create",
        request=SubjectCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = SubjectCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        subj = create_subject(ctx=ctx, **ser.validated_data)
        return api_response(SubjectSerializer(subj).data, status_code=status.HTTP_201_CREATED)


class CourseListCreateView(APIView):
    @extend_schema(operation_id="academics_courses_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            rows = Course.objects.prefetch_related("course_subjects__subject").filter(
                institute=ctx.institute
            )
            return api_response(CourseSerializer(rows, many=True).data)

    @extend_schema(
        operation_id="academics_courses_create",
        request=CourseCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = CourseCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        course = create_course(
            ctx=ctx,
            code=d["code"],
            name=d["name"],
            academic_level=d["academic_level"],
            description=d["description"],
            status_val=d["status"],
            subject_ids=d["subject_ids"],
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(CourseSerializer(course).data, status_code=status.HTTP_201_CREATED)


class ClassroomListCreateView(APIView):
    @extend_schema(operation_id="academics_classrooms_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = scoped_classrooms_queryset(ctx)
            branch_f = request.query_params.get("branch_id", "").strip()
            if branch_f:
                qs = qs.filter(branch_id=UUID(branch_f))
            return api_response(ClassroomSerializer(qs, many=True).data)

    @extend_schema(
        operation_id="academics_classrooms_create",
        request=ClassroomCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ClassroomCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        room = create_classroom(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(ClassroomSerializer(room).data, status_code=status.HTTP_201_CREATED)


class BatchListCreateView(APIView):
    @extend_schema(operation_id="academics_batches_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = scoped_batches_queryset(ctx)
            branch_f = request.query_params.get("branch_id", "").strip()
            course_f = request.query_params.get("course_id", "").strip()
            if branch_f:
                qs = qs.filter(branch_id=UUID(branch_f))
            if course_f:
                qs = qs.filter(course_id=UUID(course_f))
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(BatchSerializer(page, many=True).data)

    @extend_schema(
        operation_id="academics_batches_create",
        request=BatchCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = BatchCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        batch = create_batch(
            ctx=ctx,
            branch_id=d["branch_id"],
            academic_year_id=d["academic_year_id"],
            course_id=d["course_id"],
            code=d["code"],
            name=d["name"],
            capacity=d["capacity"],
            start_date=d["start_date"],
            end_date=d["end_date"],
            status_val=d["status"],
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(BatchSerializer(batch).data, status_code=status.HTTP_201_CREATED)


class BatchRosterView(APIView):
    """Authorized batch student roster & assigned teachers."""

    @extend_schema(operation_id="academics_batch_roster", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, batch_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "academics.read")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            batch = scoped_batches_queryset(ctx).filter(id=batch_id).first()
            if batch is None:
                raise DomainError(
                    "Batch not found or not within your authorized teaching/branch scope.",
                    code="permission_denied",
                    status_code=status.HTTP_403_FORBIDDEN,
                )
            enrollments = (
                BatchEnrollment.objects.select_related("student_profile", "batch")
                .filter(institute=ctx.institute, batch=batch)
                .order_by("status", "student_profile__full_name")
            )
            teachers = (
                TeacherAssignment.objects.select_related("teacher_membership__user", "subject", "batch")
                .filter(institute=ctx.institute, batch=batch, status=TeacherAssignment.Status.ACTIVE)
            )
            return api_response(
                {
                    "batch": BatchSerializer(batch).data,
                    "enrollments": BatchEnrollmentSerializer(enrollments, many=True).data,
                    "teachers": TeacherAssignmentSerializer(teachers, many=True).data,
                }
            )


class TeacherDirectoryView(APIView):
    @extend_schema(operation_id="academics_teachers_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "academics.read")
        assert ctx.institute is not None

        with rls_tenant_context(ctx.institute.id):
            qs = (
                InstituteMembership.objects.select_related("user", "role", "teacher_profile")
                .prefetch_related(
                    "branch_scopes__branch",
                    "teaching_assignments__batch",
                    "teaching_assignments__subject",
                )
                .filter(
                    institute=ctx.institute,
                    status=InstituteMembership.Status.ACTIVE,
                    role__role_category__in=[Role.Category.TEACHER, Role.Category.TEACHING_ASSISTANT],
                )
            )
            if not ctx.all_branches_access:
                qs = qs.filter(branch_scopes__branch_id__in=ctx.allowed_branch_ids).distinct()
            if is_teacher_context(ctx) and not ctx.has_permission("academics.manage") and ctx.membership:
                qs = qs.filter(id=ctx.membership.id)

            payload = []
            for mem in qs:
                prof = getattr(mem, "teacher_profile", None)
                active_assigns = [
                    a for a in mem.teaching_assignments.all() if a.status == TeacherAssignment.Status.ACTIVE
                ]
                payload.append(
                    {
                        "membership_id": str(mem.id),
                        "full_name": mem.user.full_name,
                        "email": mem.user.email,
                        "role_name": mem.role.name,
                        "employee_code": prof.employee_code if prof else "",
                        "qualification": prof.qualification if prof else "",
                        "specialization": prof.specialization if prof else "",
                        "branches": [
                            {"id": str(bs.branch_id), "code": bs.branch.code, "name": bs.branch.name}
                            for bs in mem.branch_scopes.all()
                        ],
                        "active_assignment_count": len(active_assigns),
                        "assignments": TeacherAssignmentSerializer(active_assigns, many=True).data,
                    }
                )
            return api_response(payload)

    @extend_schema(
        operation_id="academics_teacher_profile_upsert",
        request=TeacherProfileUpsertSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = TeacherProfileUpsertSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        prof = upsert_teacher_profile(ctx=ctx, **ser.validated_data)
        return api_response(
            {
                "id": str(prof.id),
                "membership_id": str(prof.membership_id),
                "employee_code": prof.employee_code,
                "qualification": prof.qualification,
                "specialization": prof.specialization,
            }
        )


class TeacherAssignmentListCreateView(APIView):
    @extend_schema(operation_id="academics_teacher_assignments_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = TeacherAssignment.objects.select_related(
                "teacher_membership__user", "batch", "subject"
            ).filter(institute=ctx.institute)
            if is_teacher_context(ctx) and not ctx.has_permission("academics.manage") and ctx.membership:
                qs = qs.filter(teacher_membership=ctx.membership)
            elif not ctx.all_branches_access:
                qs = qs.filter(batch__branch_id__in=ctx.allowed_branch_ids)
            return api_response(TeacherAssignmentSerializer(qs, many=True).data)

    @extend_schema(
        operation_id="academics_teacher_assignments_create",
        request=TeacherAssignmentCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = TeacherAssignmentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        assign = assign_teacher_to_batch(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                TeacherAssignmentSerializer(assign).data, status_code=status.HTTP_201_CREATED
            )


class TeacherAssignmentEndView(APIView):
    @extend_schema(
        operation_id="academics_teacher_assignment_end",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, assignment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assign = end_teacher_assignment(ctx=ctx, assignment_id=assignment_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(TeacherAssignmentSerializer(assign).data)


class EnrollmentListCreateView(APIView):
    @extend_schema(operation_id="academics_enrollments_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            batch_ids = scoped_batches_queryset(ctx).values_list("id", flat=True)
            qs = BatchEnrollment.objects.select_related("student_profile", "batch").filter(
                institute=ctx.institute, batch_id__in=batch_ids
            )
            stu_f = request.query_params.get("student_profile_id", "").strip()
            batch_f = request.query_params.get("batch_id", "").strip()
            if stu_f:
                qs = qs.filter(student_profile_id=UUID(stu_f))
            if batch_f:
                qs = qs.filter(batch_id=UUID(batch_f))
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(BatchEnrollmentSerializer(page, many=True).data)

    @extend_schema(
        operation_id="academics_enrollments_create",
        request=EnrollmentCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = EnrollmentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        enr = enroll_student_in_batch(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                BatchEnrollmentSerializer(enr).data, status_code=status.HTTP_201_CREATED
            )


class EnrollmentTransferView(APIView):
    @extend_schema(
        operation_id="academics_enrollment_transfer",
        request=EnrollmentTransferSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, enrollment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = EnrollmentTransferSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        old_enr, new_enr = transfer_student_batch(
            ctx=ctx, enrollment_id=enrollment_id, **ser.validated_data
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "previous_enrollment": BatchEnrollmentSerializer(old_enr).data,
                    "new_enrollment": BatchEnrollmentSerializer(new_enr).data,
                },
                status_code=status.HTTP_201_CREATED,
            )


class EnrollmentStatusUpdateView(APIView):
    @extend_schema(
        operation_id="academics_enrollment_status",
        request=EnrollmentStatusSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, enrollment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = EnrollmentStatusSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        enr = update_enrollment_status(
            ctx=ctx,
            enrollment_id=enrollment_id,
            new_status=ser.validated_data["status"],
            reason=ser.validated_data["reason"],
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(BatchEnrollmentSerializer(enr).data)


# ---------------- F03: TIMETABLE & CLASS SESSIONS ---------------- #


class TimetableSlotListCreateView(APIView):
    @extend_schema(operation_id="academics_timetable_slots_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = scoped_timetable_slots_queryset(ctx)
            batch_f = request.query_params.get("batch_id", "").strip()
            ward_f = request.query_params.get("ward_student_membership_id", "").strip()
            if ward_f:
                require_verified_guardian_for_student(ctx, UUID(ward_f))
                ward_batches = BatchEnrollment.objects.filter(
                    institute=ctx.institute,
                    student_profile__membership_id=UUID(ward_f),
                    status=BatchEnrollment.Status.ACTIVE,
                ).values_list("batch_id", flat=True)
                qs = qs.filter(batch_id__in=ward_batches)
            if batch_f:
                qs = qs.filter(batch_id=UUID(batch_f))
            return api_response(TimetableSlotSerializer(qs, many=True).data)

    @extend_schema(
        operation_id="academics_timetable_slots_create",
        request=TimetableSlotCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = TimetableSlotCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        slot = create_timetable_slot(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(TimetableSlotSerializer(slot).data, status_code=status.HTTP_201_CREATED)


class TimetableExceptionListCreateView(APIView):
    @extend_schema(operation_id="academics_timetable_exceptions_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            rows = TimetableException.objects.filter(institute=ctx.institute)[:100]
            return api_response(TimetableExceptionSerializer(rows, many=True).data)

    @extend_schema(
        operation_id="academics_timetable_exceptions_create",
        request=TimetableExceptionCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = TimetableExceptionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        exc_obj = create_timetable_exception(ctx=ctx, **ser.validated_data)
        return api_response(
            TimetableExceptionSerializer(exc_obj).data, status_code=status.HTTP_201_CREATED
        )


class TimetableGenerateSessionsView(APIView):
    @extend_schema(
        operation_id="academics_timetable_generate_sessions",
        request=SessionGenerateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = SessionGenerateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sessions = generate_sessions_from_timetable(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "created_count": len(sessions),
                    "sessions": ClassSessionSerializer(sessions, many=True).data,
                },
                status_code=status.HTTP_201_CREATED,
            )


class ClassSessionListCreateView(APIView):
    @extend_schema(operation_id="academics_sessions_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = scoped_sessions_queryset(ctx)
            batch_f = request.query_params.get("batch_id", "").strip()
            status_f = request.query_params.get("status", "").strip()
            ward_f = request.query_params.get("ward_student_membership_id", "").strip()
            if ward_f:
                require_verified_guardian_for_student(ctx, UUID(ward_f))
                ward_batches = BatchEnrollment.objects.filter(
                    institute=ctx.institute,
                    student_profile__membership_id=UUID(ward_f),
                    status=BatchEnrollment.Status.ACTIVE,
                ).values_list("batch_id", flat=True)
                qs = qs.filter(batch_id__in=ward_batches)
            if batch_f:
                qs = qs.filter(batch_id=UUID(batch_f))
            if status_f:
                qs = qs.filter(status=status_f)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(ClassSessionSerializer(page, many=True).data)

    @extend_schema(
        operation_id="academics_sessions_create",
        request=ClassSessionCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ClassSessionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sess = create_class_session(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(ClassSessionSerializer(sess).data, status_code=status.HTTP_201_CREATED)


class ClassSessionDetailView(APIView):
    @extend_schema(operation_id="academics_session_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_permission(ctx, "academics.read")
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            sess = (
                scoped_sessions_queryset(ctx)
                .prefetch_related("history_events__actor")
                .filter(id=session_id)
                .first()
            )
            if sess is None:
                raise DomainError("Class session not found.", code="resource_not_found", status_code=404)
            return api_response(
                {
                    "session": ClassSessionSerializer(sess).data,
                    "history": ClassSessionHistorySerializer(sess.history_events.all(), many=True).data,
                }
            )


class ClassSessionRescheduleView(APIView):
    @extend_schema(
        operation_id="academics_session_reschedule",
        request=ClassSessionRescheduleSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ClassSessionRescheduleSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sess = reschedule_class_session(ctx=ctx, session_id=session_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(ClassSessionSerializer(sess).data)


class ClassSessionSubstituteView(APIView):
    @extend_schema(
        operation_id="academics_session_substitute",
        request=ClassSessionSubstituteSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ClassSessionSubstituteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sess = assign_substitute_teacher(ctx=ctx, session_id=session_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(ClassSessionSerializer(sess).data)


class ClassSessionLifecycleActionView(APIView):
    action_name: str = "start"

    @extend_schema(
        operation_id="academics_session_action",
        request=ClassSessionActionSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ClassSessionActionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        sess = transition_class_session(
            ctx=ctx,
            session_id=session_id,
            action=self.action_name,
            notes=ser.validated_data["notes"],
            reason=ser.validated_data["reason"],
        )
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(ClassSessionSerializer(sess).data)


class ClassSessionStartView(ClassSessionLifecycleActionView):
    action_name = "start"

    @extend_schema(
        operation_id="academics_session_start",
        request=ClassSessionActionSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        return super().post(request, session_id)


class ClassSessionCompleteView(ClassSessionLifecycleActionView):
    action_name = "complete"

    @extend_schema(
        operation_id="academics_session_complete",
        request=ClassSessionActionSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        return super().post(request, session_id)


class ClassSessionCancelView(ClassSessionLifecycleActionView):
    action_name = "cancel"

    @extend_schema(
        operation_id="academics_session_cancel",
        request=ClassSessionActionSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, session_id: UUID) -> Response:
        return super().post(request, session_id)
