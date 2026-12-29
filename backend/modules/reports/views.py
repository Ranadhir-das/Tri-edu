from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import Count, F, Q, Sum
from django.http import HttpResponse
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.academics.models import Batch, BatchEnrollment, TeacherAssignment
from modules.admissions.models import Enquiry, StudentProfile
from modules.assessments.models import Exam, ExamAttempt, ExamResult
from modules.assignments.models import Assignment, Submission
from modules.attendance.models import StudentAttendanceRecord, TeacherWorkAttendance
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.billing.models import (
    FeeConcession,
    FeeInstallment,
    ManualPayment,
    PaymentReversal,
    StudentFeeAgreement,
)
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.csv_utils import render_safe_csv
from modules.common.exceptions import DomainError
from modules.common.responses import api_response
from modules.tenants.models import TenantSetting
from modules.tenants.policies import (
    has_finance_staff_access,
    require_branch_access,
    require_staff_permission,
    resolve_tenant_context,
)

MAX_EXPORT_ROWS = 2000


def _parse_optional_date(raw: str) -> date | None:
    val = raw.strip()
    if not val:
        return None
    try:
        return datetime.strptime(val, "%Y-%m-%d").date()
    except ValueError as exc:
        raise DomainError(f"Invalid date filter '{val}' (expected YYYY-MM-DD).", code="validation_error") from exc


def _resolve_branch_filter(ctx: RequestContext, raw_branch_id: str) -> UUID | None:
    val = raw_branch_id.strip()
    if not val:
        return None
    try:
        bid = UUID(val)
    except ValueError as exc:
        raise DomainError("Invalid branch_id filter.", code="validation_error") from exc
    require_branch_access(ctx, bid)
    return bid


class EnrollmentReportView(APIView):
    """Real enrollment, admissions conversion, branch/course breakdown & batch capacity utilization."""

    @extend_schema(operation_id="reports_enrollment", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "reports.read")
        assert ctx.institute is not None

        branch_filter = _resolve_branch_filter(ctx, request.query_params.get("branch_id", ""))
        date_from = _parse_optional_date(request.query_params.get("date_from", ""))
        date_to = _parse_optional_date(request.query_params.get("date_to", ""))

        with rls_tenant_context(ctx.institute.id):
            stu_qs = StudentProfile.objects.filter(institute=ctx.institute)
            enq_qs = Enquiry.objects.filter(institute=ctx.institute)
            batch_qs = Batch.objects.select_related("branch", "course", "academic_year").filter(
                institute=ctx.institute
            )

            if branch_filter is not None:
                stu_qs = stu_qs.filter(primary_branch_id=branch_filter)
                enq_qs = enq_qs.filter(interested_branch_id=branch_filter)
                batch_qs = batch_qs.filter(branch_id=branch_filter)
            elif not ctx.all_branches_access:
                stu_qs = stu_qs.filter(primary_branch_id__in=ctx.allowed_branch_ids)
                enq_qs = enq_qs.filter(interested_branch_id__in=ctx.allowed_branch_ids)
                batch_qs = batch_qs.filter(branch_id__in=ctx.allowed_branch_ids)

            if date_from:
                stu_qs = stu_qs.filter(admission_date__gte=date_from)
                enq_qs = enq_qs.filter(created_at__date__gte=date_from)
            if date_to:
                stu_qs = stu_qs.filter(admission_date__lte=date_to)
                enq_qs = enq_qs.filter(created_at__date__lte=date_to)

            total_enquiries = enq_qs.count()
            converted_enquiries = enq_qs.filter(status=Enquiry.Status.CONVERTED).count()
            conversion_pct = (
                round((converted_enquiries / total_enquiries) * 100, 2) if total_enquiries > 0 else 0.0
            )

            by_branch = list(
                stu_qs.values("primary_branch__code", "primary_branch__name")
                .annotate(
                    total=Count("id"),
                    active=Count("id", filter=Q(status=StudentProfile.Status.ACTIVE)),
                    withdrawn=Count("id", filter=Q(status=StudentProfile.Status.WITHDRAWN)),
                )
                .order_by("primary_branch__code")
            )

            batch_util = []
            for b in batch_qs:
                active_cnt = BatchEnrollment.objects.filter(
                    institute=ctx.institute, batch=b, status=BatchEnrollment.Status.ACTIVE
                ).count()
                util_pct = round((active_cnt / b.capacity) * 100, 1) if b.capacity > 0 else 0.0
                batch_util.append(
                    {
                        "batch_id": str(b.id),
                        "batch_code": b.code,
                        "batch_name": b.name,
                        "branch_code": b.branch.code,
                        "course_name": b.course.name,
                        "capacity": b.capacity,
                        "active_enrollments": active_cnt,
                        "utilization_pct": util_pct,
                    }
                )

            return api_response(
                {
                    "summary": {
                        "total_students": stu_qs.count(),
                        "active_students": stu_qs.filter(status=StudentProfile.Status.ACTIVE).count(),
                        "withdrawn_students": stu_qs.filter(status=StudentProfile.Status.WITHDRAWN).count(),
                        "completed_students": stu_qs.filter(status=StudentProfile.Status.COMPLETED).count(),
                        "total_enquiries": total_enquiries,
                        "converted_enquiries": converted_enquiries,
                        "enquiry_conversion_pct": conversion_pct,
                    },
                    "branch_breakdown": [
                        {
                            "branch_code": r["primary_branch__code"],
                            "branch_name": r["primary_branch__name"],
                            "total": r["total"],
                            "active": r["active"],
                            "withdrawn": r["withdrawn"],
                        }
                        for r in by_branch
                    ],
                    "batch_utilization": batch_util,
                    "marks_reports_note": (
                        "Academic performance reports are active under "
                        "/api/v1/institutes/current/reports/academics."
                    ),
                }
            )


class AttendanceReportView(APIView):
    """Real teacher & student attendance aggregates, daily absences & chronic-absence indicators."""

    @extend_schema(operation_id="reports_attendance", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "reports.read")
        assert ctx.institute is not None

        branch_filter = _resolve_branch_filter(ctx, request.query_params.get("branch_id", ""))
        date_from = _parse_optional_date(request.query_params.get("date_from", ""))
        date_to = _parse_optional_date(request.query_params.get("date_to", ""))

        with rls_tenant_context(ctx.institute.id):
            setting = TenantSetting.objects.filter(institute=ctx.institute).first()
            threshold_pct = setting.default_attendance_threshold_pct if setting else 75

            rec_qs = StudentAttendanceRecord.objects.select_related(
                "student_profile", "session__batch", "register__branch"
            ).filter(institute=ctx.institute)
            staff_qs = TeacherWorkAttendance.objects.filter(institute=ctx.institute)
            assign_qs = TeacherAssignment.objects.filter(
                institute=ctx.institute, status=TeacherAssignment.Status.ACTIVE
            )

            if branch_filter is not None:
                rec_qs = rec_qs.filter(register__branch_id=branch_filter)
                staff_qs = staff_qs.filter(branch_id=branch_filter)
                assign_qs = assign_qs.filter(batch__branch_id=branch_filter)
            elif not ctx.all_branches_access:
                rec_qs = rec_qs.filter(register__branch_id__in=ctx.allowed_branch_ids)
                staff_qs = staff_qs.filter(branch_id__in=ctx.allowed_branch_ids)
                assign_qs = assign_qs.filter(batch__branch_id__in=ctx.allowed_branch_ids)

            if date_from:
                rec_qs = rec_qs.filter(session__scheduled_start_at__date__gte=date_from)
                staff_qs = staff_qs.filter(work_date__gte=date_from)
            if date_to:
                rec_qs = rec_qs.filter(session__scheduled_start_at__date__lte=date_to)
                staff_qs = staff_qs.filter(work_date__lte=date_to)

            agg = rec_qs.aggregate(
                present=Count("id", filter=Q(status=StudentAttendanceRecord.Status.PRESENT)),
                late=Count("id", filter=Q(status=StudentAttendanceRecord.Status.LATE)),
                absent=Count("id", filter=Q(status=StudentAttendanceRecord.Status.ABSENT)),
                excused=Count("id", filter=Q(status=StudentAttendanceRecord.Status.EXCUSED)),
            )
            countable = (agg["present"] or 0) + (agg["late"] or 0) + (agg["absent"] or 0)
            overall_pct = (
                round((((agg["present"] or 0) + (agg["late"] or 0)) / countable) * 100, 2)
                if countable > 0
                else None
            )

            # Daily absences
            absences = list(
                rec_qs.filter(status=StudentAttendanceRecord.Status.ABSENT)
                .order_by("-session__scheduled_start_at")[:50]
            )

            # Chronic absence indicators (< threshold_pct)
            per_student = list(
                rec_qs.values(
                    "student_profile__id",
                    "student_profile__admission_number",
                    "student_profile__full_name",
                ).annotate(
                    present=Count("id", filter=Q(status=StudentAttendanceRecord.Status.PRESENT)),
                    late=Count("id", filter=Q(status=StudentAttendanceRecord.Status.LATE)),
                    absent=Count("id", filter=Q(status=StudentAttendanceRecord.Status.ABSENT)),
                )
            )
            chronic = []
            for row in per_student:
                denom = row["present"] + row["late"] + row["absent"]
                if denom == 0:
                    continue
                pct = round(((row["present"] + row["late"]) / denom) * 100, 2)
                if pct < threshold_pct:
                    chronic.append(
                        {
                            "student_profile_id": str(row["student_profile__id"]),
                            "admission_number": row["student_profile__admission_number"],
                            "full_name": row["student_profile__full_name"],
                            "attended": row["present"] + row["late"],
                            "countable_sessions": denom,
                            "attendance_pct": pct,
                        }
                    )

            return api_response(
                {
                    "student_attendance": {
                        "present": agg["present"] or 0,
                        "late": agg["late"] or 0,
                        "absent": agg["absent"] or 0,
                        "excused": agg["excused"] or 0,
                        "overall_attendance_pct": overall_pct,
                        "chronic_threshold_pct": threshold_pct,
                    },
                    "teacher_summary": {
                        "active_teacher_assignments": assign_qs.count(),
                        "staff_work_checkins": staff_qs.count(),
                        "staff_present_days": staff_qs.filter(
                            status=TeacherWorkAttendance.Status.PRESENT
                        ).count(),
                    },
                    "recent_absences": [
                        {
                            "student_name": a.student_profile.full_name,
                            "admission_number": a.student_profile.admission_number,
                            "batch_name": a.session.batch.name,
                            "branch_code": a.register.branch.code,
                            "session_date": a.session.scheduled_start_at.date().isoformat(),
                        }
                        for a in absences
                    ],
                    "chronic_absence_students": chronic,
                }
            )


class FinanceReportView(APIView):
    """Scoped financial collections, dues, overdue installments, concessions & reversals report."""

    @extend_schema(operation_id="reports_finance", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "reports.read")
        if not has_finance_staff_access(ctx):
            raise DomainError(
                "Financial reports require explicit finance read authorization.",
                code="permission_denied",
                status_code=403,
            )
        assert ctx.institute is not None

        branch_filter = _resolve_branch_filter(ctx, request.query_params.get("branch_id", ""))
        date_from = _parse_optional_date(request.query_params.get("date_from", ""))
        date_to = _parse_optional_date(request.query_params.get("date_to", ""))

        with rls_tenant_context(ctx.institute.id):
            agrs = StudentFeeAgreement.objects.filter(institute=ctx.institute).exclude(
                status=StudentFeeAgreement.Status.CANCELLED
            )
            pays = ManualPayment.objects.filter(
                institute=ctx.institute, status=ManualPayment.Status.SETTLED
            )
            revs = PaymentReversal.objects.filter(institute=ctx.institute)
            concs = FeeConcession.objects.filter(
                institute=ctx.institute, approval_status=FeeConcession.ApprovalStatus.APPROVED
            )
            overdue = FeeInstallment.objects.filter(
                institute=ctx.institute,
                status__in=[FeeInstallment.Status.PENDING, FeeInstallment.Status.PARTIAL],
                due_date__lt=date.today(),
            )

            if branch_filter is not None:
                agrs = agrs.filter(branch_id=branch_filter)
                pays = pays.filter(branch_id=branch_filter)
                revs = revs.filter(agreement__branch_id=branch_filter)
                concs = concs.filter(agreement__branch_id=branch_filter)
                overdue = overdue.filter(agreement__branch_id=branch_filter)
            elif not ctx.all_branches_access:
                agrs = agrs.filter(branch_id__in=ctx.allowed_branch_ids)
                pays = pays.filter(branch_id__in=ctx.allowed_branch_ids)
                revs = revs.filter(agreement__branch_id__in=ctx.allowed_branch_ids)
                concs = concs.filter(agreement__branch_id__in=ctx.allowed_branch_ids)
                overdue = overdue.filter(agreement__branch_id__in=ctx.allowed_branch_ids)

            if date_from:
                pays = pays.filter(payment_date__gte=date_from)
                revs = revs.filter(reversed_at__date__gte=date_from)
            if date_to:
                pays = pays.filter(payment_date__lte=date_to)
                revs = revs.filter(reversed_at__date__lte=date_to)

            a_agg = agrs.aggregate(
                net_payable=Sum("net_payable_amount"),
                paid=Sum("paid_amount"),
                concessions=Sum("approved_concession_amount"),
            )
            p_agg = pays.aggregate(collected=Sum("amount"), count=Count("id"))
            r_agg = revs.aggregate(reversed_total=Sum("reversed_amount"), count=Count("id"))
            o_agg = overdue.aggregate(
                count=Count("id"), total=Sum(F("amount_due") - F("amount_paid"))
            )

            net_payable = a_agg["net_payable"] or Decimal("0.00")
            total_paid = a_agg["paid"] or Decimal("0.00")
            return api_response(
                {
                    "currency": ctx.institute.currency or "INR",
                    "total_payable": str(net_payable),
                    "total_paid": str(total_paid),
                    "outstanding_dues": str(net_payable - total_paid),
                    "period_collected": str(p_agg["collected"] or Decimal("0.00")),
                    "period_payment_count": p_agg["count"] or 0,
                    "approved_concessions_total": str(a_agg["concessions"] or Decimal("0.00")),
                    "approved_concession_count": concs.count(),
                    "reversals_total": str(r_agg["reversed_total"] or Decimal("0.00")),
                    "reversals_count": r_agg["count"] or 0,
                    "overdue_installments_count": o_agg["count"] or 0,
                    "overdue_amount": str(o_agg["total"] or Decimal("0.00")),
                }
            )


class ScopedReportCsvExportView(APIView):
    """Scoped, formula-injection-protected, audited CSV report export."""

    @extend_schema(operation_id="reports_export_csv", responses={200: OpenApiTypes.STR})
    def get(self, request: Request, report_type: str) -> HttpResponse:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "reports.export")
        assert ctx.institute is not None

        branch_filter = _resolve_branch_filter(ctx, request.query_params.get("branch_id", ""))
        headers: list[str]
        rows: list[list[Any]] = []

        with rls_tenant_context(ctx.institute.id):
            if report_type == "enrollment":
                qs = StudentProfile.objects.select_related("primary_branch").filter(
                    institute=ctx.institute
                )
                if branch_filter:
                    qs = qs.filter(primary_branch_id=branch_filter)
                elif not ctx.all_branches_access:
                    qs = qs.filter(primary_branch_id__in=ctx.allowed_branch_ids)
                headers = ["admission_number", "full_name", "branch_code", "admission_date", "status"]
                for s in qs[:MAX_EXPORT_ROWS]:
                    rows.append(
                        [
                            s.admission_number,
                            s.full_name,
                            s.primary_branch.code,
                            s.admission_date.isoformat(),
                            s.status,
                        ]
                    )

            elif report_type == "attendance":
                qs_att = StudentAttendanceRecord.objects.select_related(
                    "student_profile", "session__batch", "register__branch"
                ).filter(institute=ctx.institute)
                if branch_filter:
                    qs_att = qs_att.filter(register__branch_id=branch_filter)
                elif not ctx.all_branches_access:
                    qs_att = qs_att.filter(register__branch_id__in=ctx.allowed_branch_ids)
                headers = ["session_date", "branch_code", "batch_code", "admission_number", "student_name", "status"]
                for r in qs_att[:MAX_EXPORT_ROWS]:
                    rows.append(
                        [
                            r.session.scheduled_start_at.date().isoformat(),
                            r.register.branch.code,
                            r.session.batch.code,
                            r.student_profile.admission_number,
                            r.student_profile.full_name,
                            r.status,
                        ]
                    )

            elif report_type == "finance":
                if not has_finance_staff_access(ctx):
                    raise DomainError(
                        "Finance exports require explicit finance read authorization.",
                        code="permission_denied",
                        status_code=403,
                    )
                qs_pay = ManualPayment.objects.select_related(
                    "student_profile", "agreement", "branch", "receipt"
                ).filter(institute=ctx.institute)
                if branch_filter:
                    qs_pay = qs_pay.filter(branch_id=branch_filter)
                elif not ctx.all_branches_access:
                    qs_pay = qs_pay.filter(branch_id__in=ctx.allowed_branch_ids)
                headers = [
                    "payment_date",
                    "receipt_number",
                    "branch_code",
                    "admission_number",
                    "student_name",
                    "payment_method",
                    "reference_number",
                    "currency",
                    "amount",
                    "status",
                ]
                for p in qs_pay[:MAX_EXPORT_ROWS]:
                    rcpt = getattr(p, "receipt", None)
                    rows.append(
                        [
                            p.payment_date.isoformat(),
                            rcpt.receipt_number if rcpt else "",
                            p.branch.code,
                            p.student_profile.admission_number,
                            p.student_profile.full_name,
                            p.payment_method,
                            p.reference_number,
                            p.currency,
                            str(p.amount),
                            p.status,
                        ]
                    )
            elif report_type == "academics":
                qs_res = ExamResult.objects.select_related(
                    "exam__branch", "exam__subject", "exam_version", "student_profile"
                ).filter(
                    institute=ctx.institute,
                    result_status=ExamResult.ResultStatus.PUBLISHED,
                )
                if branch_filter:
                    qs_res = qs_res.filter(exam__branch_id=branch_filter)
                elif not ctx.all_branches_access:
                    qs_res = qs_res.filter(exam__branch_id__in=ctx.allowed_branch_ids)
                headers = [
                    "published_date",
                    "branch_code",
                    "subject_name",
                    "exam_title",
                    "admission_number",
                    "student_name",
                    "max_marks",
                    "obtained_marks",
                    "percentage",
                    "grade_label",
                    "outcome",
                ]
                for res in qs_res[:MAX_EXPORT_ROWS]:
                    rows.append(
                        [
                            res.published_at.date().isoformat() if res.published_at else "",
                            res.exam.branch.code,
                            res.exam.subject.name,
                            res.exam_version.title_snapshot,
                            res.student_profile.admission_number,
                            res.student_profile.full_name,
                            str(res.max_marks),
                            str(res.obtained_marks) if res.obtained_marks is not None else "",
                            str(res.percentage) if res.percentage is not None else "",
                            res.grade_label,
                            res.outcome,
                        ]
                    )
            else:
                raise DomainError(
                    "Unsupported report_type. Choose enrollment, attendance, finance, or academics.",
                    code="validation_error",
                )

        record_audit_event(
            scope=AuditEvent.Scope.TENANT,
            institute_id=ctx.institute.id,
            action="reports.csv.exported",
            actor_user_id=ctx.user.id,
            actor_email=ctx.user.email,
            metadata={"report_type": report_type, "row_count": len(rows)},
            ip_address=ctx.ip_address,
        )

        csv_body = render_safe_csv(headers, rows)
        resp = HttpResponse(csv_body, content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = (
            f'attachment; filename="report-{report_type}-{ctx.institute.slug}.csv"'
        )
        return resp


class AcademicReportView(APIView):
    """Real scoped examination participation, subject/batch performance, marks distribution & homework completion."""

    @extend_schema(operation_id="reports_academics", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        require_staff_permission(ctx, "reports.read")
        assert ctx.institute is not None

        branch_filter = _resolve_branch_filter(ctx, request.query_params.get("branch_id", ""))
        date_from = _parse_optional_date(request.query_params.get("date_from", ""))
        date_to = _parse_optional_date(request.query_params.get("date_to", ""))

        with rls_tenant_context(ctx.institute.id):
            exam_qs = Exam.objects.select_related("branch", "subject").filter(institute=ctx.institute)
            res_qs = ExamResult.objects.select_related(
                "exam__branch", "exam__subject", "attempt__enrollment__batch"
            ).filter(
                institute=ctx.institute,
                result_status=ExamResult.ResultStatus.PUBLISHED,
            )
            att_qs = ExamAttempt.objects.filter(institute=ctx.institute)
            hw_qs = Assignment.objects.filter(
                institute=ctx.institute,
                status__in=[Assignment.Status.PUBLISHED, Assignment.Status.CLOSED],
            )
            sub_qs = Submission.objects.filter(institute=ctx.institute, current_version_number__gte=1)

            if branch_filter is not None:
                exam_qs = exam_qs.filter(branch_id=branch_filter)
                res_qs = res_qs.filter(exam__branch_id=branch_filter)
                att_qs = att_qs.filter(exam__branch_id=branch_filter)
                hw_qs = hw_qs.filter(branch_id=branch_filter)
                sub_qs = sub_qs.filter(assignment__branch_id=branch_filter)
            elif not ctx.all_branches_access:
                exam_qs = exam_qs.filter(branch_id__in=ctx.allowed_branch_ids)
                res_qs = res_qs.filter(exam__branch_id__in=ctx.allowed_branch_ids)
                att_qs = att_qs.filter(exam__branch_id__in=ctx.allowed_branch_ids)
                hw_qs = hw_qs.filter(branch_id__in=ctx.allowed_branch_ids)
                sub_qs = sub_qs.filter(assignment__branch_id__in=ctx.allowed_branch_ids)

            if date_from:
                exam_qs = exam_qs.filter(opens_at__date__gte=date_from)
                res_qs = res_qs.filter(published_at__date__gte=date_from)
                hw_qs = hw_qs.filter(due_at__date__gte=date_from)
            if date_to:
                exam_qs = exam_qs.filter(opens_at__date__lte=date_to)
                res_qs = res_qs.filter(published_at__date__lte=date_to)
                hw_qs = hw_qs.filter(due_at__date__lte=date_to)

            pub_results = list(res_qs)
            scored = [r for r in pub_results if r.percentage is not None]
            passed = sum(1 for r in pub_results if r.outcome == ExamResult.Outcome.PASSED)
            failed = sum(1 for r in pub_results if r.outcome == ExamResult.Outcome.FAILED)
            not_attempted = sum(1 for r in pub_results if r.outcome == ExamResult.Outcome.NOT_ATTEMPTED)
            avg_pct = (
                str(
                    (
                        sum((r.percentage for r in scored if r.percentage is not None), Decimal("0.00"))
                        / Decimal(len(scored))
                    ).quantize(Decimal("0.01"))
                )
                if scored
                else None
            )
            pass_denom = passed + failed
            pass_rate = round((passed / pass_denom) * 100, 2) if pass_denom > 0 else None

            dist = {"90_100": 0, "75_89": 0, "60_74": 0, "35_59": 0, "below_35": 0}
            by_subj: dict[str, list[Decimal]] = {}
            by_batch: dict[str, list[Decimal]] = {}
            for r in scored:
                assert r.percentage is not None
                p = r.percentage
                if p >= Decimal("90.00"):
                    dist["90_100"] += 1
                elif p >= Decimal("75.00"):
                    dist["75_89"] += 1
                elif p >= Decimal("60.00"):
                    dist["60_74"] += 1
                elif p >= Decimal("35.00"):
                    dist["35_59"] += 1
                else:
                    dist["below_35"] += 1
                by_subj.setdefault(r.exam.subject.name, []).append(p)
                if r.attempt and r.attempt.enrollment:
                    by_batch.setdefault(r.attempt.enrollment.batch.name, []).append(p)

            hw_list = list(hw_qs)
            expected_hw_subs = 0
            for hw in hw_list:
                expected_hw_subs += BatchEnrollment.objects.filter(
                    institute=ctx.institute,
                    batch_id=hw.batch_id,
                    status=BatchEnrollment.Status.ACTIVE,
                ).count()
            submitted_hw = sub_qs.count()
            missing_hw = max(0, expected_hw_subs - submitted_hw)
            hw_completion = round((submitted_hw / expected_hw_subs) * 100, 2) if expected_hw_subs > 0 else None

            return api_response(
                {
                    "scope": {
                        "date_from": date_from.isoformat() if date_from else None,
                        "date_to": date_to.isoformat() if date_to else None,
                        "published_assessment_count": exam_qs.filter(
                            status=Exam.Status.RESULTS_PUBLISHED
                        ).count(),
                    },
                    "examination_participation": {
                        "total_exams": exam_qs.count(),
                        "total_attempts": att_qs.count(),
                        "pending_manual_grading": att_qs.filter(
                            status=ExamAttempt.Status.PENDING_MANUAL_GRADING
                        ).count(),
                    },
                    "published_results": {
                        "total_records": len(pub_results),
                        "scored_records": len(scored),
                        "passed": passed,
                        "failed": failed,
                        "not_attempted": not_attempted,
                        "average_percentage": avg_pct,
                        "pass_rate_pct": pass_rate,
                    },
                    "marks_distribution": dist,
                    "subject_performance": [
                        {
                            "subject_name": sname,
                            "scored_count": len(vals),
                            "average_percentage": str(
                                (sum(vals, Decimal("0.00")) / Decimal(len(vals))).quantize(Decimal("0.01"))
                            ),
                        }
                        for sname, vals in sorted(by_subj.items())
                    ],
                    "batch_performance": [
                        {
                            "batch_name": bname,
                            "scored_count": len(vals),
                            "average_percentage": str(
                                (sum(vals, Decimal("0.00")) / Decimal(len(vals))).quantize(Decimal("0.01"))
                            ),
                        }
                        for bname, vals in sorted(by_batch.items())
                    ],
                    "homework_completion": {
                        "published_assignments": len(hw_list),
                        "expected_submissions": expected_hw_subs,
                        "submitted_count": submitted_hw,
                        "missing_count": missing_hw,
                        "completion_pct": hw_completion,
                        "pending_grading": sub_qs.filter(
                            status=Submission.Status.SUBMITTED
                        ).count(),
                    },
                }
            )
