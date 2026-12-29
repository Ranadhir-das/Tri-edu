from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db.models import Count, F, Sum
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.admissions.models import StudentProfile
from modules.billing.models import (
    FeeConcession,
    FeeInstallment,
    FeeLedgerEntry,
    FeePlan,
    FeeReceipt,
    ManualPayment,
    StudentFeeAgreement,
)
from modules.billing.serializers import (
    AgreementCreateSerializer,
    ConcessionRequestSerializer,
    ConcessionReviewSerializer,
    FeeConcessionSerializer,
    FeeLedgerEntrySerializer,
    FeePlanCreateSerializer,
    FeePlanSerializer,
    FeeReceiptSerializer,
    ManualPaymentCreateSerializer,
    ManualPaymentSerializer,
    PaymentReversalCreateSerializer,
    PaymentReversalSerializer,
    StudentFeeAgreementSerializer,
)
from modules.billing.services import (
    create_fee_plan,
    create_student_fee_agreement,
    get_student_finance_summary_totals,
    record_manual_payment,
    request_fee_concession,
    reverse_manual_payment,
    review_fee_concession,
)
from modules.common.context import rls_tenant_context
from modules.common.exceptions import DomainError
from modules.common.pagination import StandardPageNumberPagination
from modules.common.responses import api_response
from modules.tenants.policies import (
    is_guardian_context,
    is_staff_context,
    is_student_context,
    require_any_staff_permission,
    require_branch_access,
    require_verified_guardian_for_student,
    resolve_tenant_context,
)


def _require_finance_read_staff(ctx) -> None:
    require_any_staff_permission(ctx, "finance.read", "finance.manage")


class FinanceOverviewView(APIView):
    """Real calculated finance dashboard metrics reconciled against agreements, payments & installments."""

    @extend_schema(operation_id="billing_finance_overview", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        _require_finance_read_staff(ctx)
        assert ctx.institute is not None

        today = date.today()
        with rls_tenant_context(ctx.institute.id):
            agrs = StudentFeeAgreement.objects.filter(institute=ctx.institute).exclude(
                status=StudentFeeAgreement.Status.CANCELLED
            )
            pays = ManualPayment.objects.filter(
                institute=ctx.institute, status=ManualPayment.Status.SETTLED
            )
            instls = FeeInstallment.objects.filter(
                institute=ctx.institute,
                status__in=[FeeInstallment.Status.PENDING, FeeInstallment.Status.PARTIAL],
                due_date__lt=today,
            )
            if not ctx.all_branches_access:
                agrs = agrs.filter(branch_id__in=ctx.allowed_branch_ids)
                pays = pays.filter(branch_id__in=ctx.allowed_branch_ids)
                instls = instls.filter(agreement__branch_id__in=ctx.allowed_branch_ids)

            agr_agg = agrs.aggregate(
                gross=Sum("gross_amount"),
                concessions=Sum("approved_concession_amount"),
                net_payable=Sum("net_payable_amount"),
                paid=Sum("paid_amount"),
            )
            net_payable = agr_agg["net_payable"] or Decimal("0.00")
            paid = agr_agg["paid"] or Decimal("0.00")
            concessions = agr_agg["concessions"] or Decimal("0.00")
            outstanding = net_payable - paid

            overdue_agg = instls.aggregate(
                cnt=Count("id"),
                overdue_amt=Sum(F("amount_due") - F("amount_paid")),
            )

            by_method = list(
                pays.values("payment_method")
                .annotate(total=Sum("amount"), count=Count("id"))
                .order_by("payment_method")
            )
            by_branch = list(
                pays.values("branch__code", "branch__name")
                .annotate(total=Sum("amount"), count=Count("id"))
                .order_by("branch__code")
            )
            by_date = list(
                pays.values("payment_date")
                .annotate(total=Sum("amount"), count=Count("id"))
                .order_by("-payment_date")[:30]
            )

            return api_response(
                {
                    "currency": ctx.institute.currency or "INR",
                    "total_payable_fees": str(net_payable),
                    "total_recorded_collections": str(paid),
                    "outstanding_dues": str(outstanding),
                    "approved_concessions": str(concessions),
                    "overdue_installment_count": overdue_agg["cnt"] or 0,
                    "overdue_amount": str(overdue_agg["overdue_amt"] or Decimal("0.00")),
                    "collections_by_method": [
                        {
                            "payment_method": row["payment_method"],
                            "total": str(row["total"] or Decimal("0.00")),
                            "count": row["count"],
                        }
                        for row in by_method
                    ],
                    "collections_by_branch": [
                        {
                            "branch_code": row["branch__code"],
                            "branch_name": row["branch__name"],
                            "total": str(row["total"] or Decimal("0.00")),
                            "count": row["count"],
                        }
                        for row in by_branch
                    ],
                    "collections_by_date": [
                        {
                            "payment_date": row["payment_date"].isoformat(),
                            "total": str(row["total"] or Decimal("0.00")),
                            "count": row["count"],
                        }
                        for row in by_date
                    ],
                }
            )


class FeePlanListCreateView(APIView):
    @extend_schema(operation_id="billing_fee_plans_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        _require_finance_read_staff(ctx)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            plans = FeePlan.objects.prefetch_related("components").select_related(
                "course", "academic_year"
            ).filter(institute=ctx.institute)
            return api_response(FeePlanSerializer(plans, many=True).data)

    @extend_schema(
        operation_id="billing_fee_plans_create",
        request=FeePlanCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = FeePlanCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        plan = create_fee_plan(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(FeePlanSerializer(plan).data, status_code=status.HTTP_201_CREATED)


class AgreementListCreateView(APIView):
    @extend_schema(operation_id="billing_agreements_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        _require_finance_read_staff(ctx)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = StudentFeeAgreement.objects.select_related(
                "student_profile", "branch"
            ).prefetch_related("installments").filter(institute=ctx.institute)
            if not ctx.all_branches_access:
                qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
            stu_f = request.query_params.get("student_profile_id", "").strip()
            status_f = request.query_params.get("status", "").strip()
            if stu_f:
                qs = qs.filter(student_profile_id=UUID(stu_f))
            if status_f:
                qs = qs.filter(status=status_f)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(
                StudentFeeAgreementSerializer(page, many=True).data
            )

    @extend_schema(
        operation_id="billing_agreements_create",
        request=AgreementCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = AgreementCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        agr = create_student_fee_agreement(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                StudentFeeAgreementSerializer(agr).data, status_code=status.HTTP_201_CREATED
            )


class StudentLedgerView(APIView):
    """Full reconciled student fee ledger (agreements, installments, payments, receipts, concessions, journal)."""

    @extend_schema(operation_id="billing_student_ledger", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_profile_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        _require_finance_read_staff(ctx)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            student = StudentProfile.objects.filter(
                institute=ctx.institute, id=student_profile_id
            ).first()
            if student is None:
                raise DomainError("Student not found.", code="resource_not_found", status_code=404)
            require_branch_access(ctx, student.primary_branch_id)
            return api_response(_build_student_ledger_payload(ctx.institute.id, student.id))


def _build_student_ledger_payload(institute_id: UUID, student_profile_id: UUID) -> dict:
    agrs = list(
        StudentFeeAgreement.objects.select_related("student_profile", "branch")
        .prefetch_related("installments")
        .filter(institute_id=institute_id, student_profile_id=student_profile_id)
    )
    pays = list(
        ManualPayment.objects.select_related(
            "student_profile", "agreement", "recorded_by", "receipt"
        ).filter(institute_id=institute_id, student_profile_id=student_profile_id)
    )
    concs = list(
        FeeConcession.objects.select_related("agreement", "requested_by", "approved_by").filter(
            institute_id=institute_id, agreement__student_profile_id=student_profile_id
        )
    )
    ledger = list(
        FeeLedgerEntry.objects.select_related("agreement", "actor").filter(
            institute_id=institute_id, student_profile_id=student_profile_id
        )
    )
    return {
        "summary": get_student_finance_summary_totals(institute_id, student_profile_id),
        "agreements": StudentFeeAgreementSerializer(agrs, many=True).data,
        "payments": ManualPaymentSerializer(pays, many=True).data,
        "concessions": FeeConcessionSerializer(concs, many=True).data,
        "ledger": FeeLedgerEntrySerializer(ledger, many=True).data,
    }


class ConcessionListCreateView(APIView):
    @extend_schema(operation_id="billing_concessions_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        _require_finance_read_staff(ctx)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = FeeConcession.objects.select_related(
                "agreement", "requested_by", "approved_by"
            ).filter(institute=ctx.institute)
            if not ctx.all_branches_access:
                qs = qs.filter(agreement__branch_id__in=ctx.allowed_branch_ids)
            return api_response(FeeConcessionSerializer(qs[:100], many=True).data)

    @extend_schema(
        operation_id="billing_concessions_request",
        request=ConcessionRequestSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ConcessionRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        conc = request_fee_concession(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(FeeConcessionSerializer(conc).data, status_code=status.HTTP_201_CREATED)


class ConcessionReviewView(APIView):
    @extend_schema(
        operation_id="billing_concession_review",
        request=ConcessionReviewSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, concession_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ConcessionReviewSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        conc = review_fee_concession(ctx=ctx, concession_id=concession_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(FeeConcessionSerializer(conc).data)


class PaymentListCreateView(APIView):
    @extend_schema(operation_id="billing_payments_list", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        _require_finance_read_staff(ctx)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            qs = ManualPayment.objects.select_related(
                "student_profile", "agreement", "recorded_by", "receipt"
            ).filter(institute=ctx.institute)
            if not ctx.all_branches_access:
                qs = qs.filter(branch_id__in=ctx.allowed_branch_ids)
            paginator = StandardPageNumberPagination()
            page = paginator.paginate_queryset(qs, request)
            return paginator.get_paginated_response(ManualPaymentSerializer(page, many=True).data)

    @extend_schema(
        operation_id="billing_payments_record",
        request=ManualPaymentCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = ManualPaymentCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        pay, receipt = record_manual_payment(ctx=ctx, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(
                {
                    "payment": ManualPaymentSerializer(pay).data,
                    "receipt": FeeReceiptSerializer(receipt).data,
                },
                status_code=status.HTTP_201_CREATED,
            )


class PaymentReverseView(APIView):
    @extend_schema(
        operation_id="billing_payment_reverse",
        request=PaymentReversalCreateSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request: Request, payment_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = PaymentReversalCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        rev = reverse_manual_payment(ctx=ctx, payment_id=payment_id, **ser.validated_data)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            return api_response(PaymentReversalSerializer(rev).data, status_code=status.HTTP_201_CREATED)


class ReceiptDetailView(APIView):
    """Authorized immutable fee receipt view (finance staff, own student, or verified guardian only)."""

    @extend_schema(operation_id="billing_receipt_detail", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, receipt_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            receipt = (
                FeeReceipt.objects.select_related("payment", "student_profile", "agreement")
                .filter(institute=ctx.institute, id=receipt_id)
                .first()
            )
            if receipt is None:
                raise DomainError("Receipt not found.", code="resource_not_found", status_code=404)

            if is_student_context(ctx) and ctx.membership:
                if receipt.student_profile.membership_id != ctx.membership.id:
                    raise DomainError(
                        "Cannot access another student's receipt.",
                        code="permission_denied",
                        status_code=403,
                    )
            elif is_guardian_context(ctx):
                require_verified_guardian_for_student(ctx, receipt.student_profile.membership_id)
            elif is_staff_context(ctx):
                _require_finance_read_staff(ctx)
                require_branch_access(ctx, receipt.agreement.branch_id)
            else:
                raise DomainError("Not authorized to view receipt.", code="permission_denied", status_code=403)

            return api_response(FeeReceiptSerializer(receipt).data)


class StudentMyFeesView(APIView):
    """Student self-scoped fee agreements, dues, and receipts."""

    @extend_schema(operation_id="billing_student_my_fees", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        if not is_student_context(ctx) or ctx.membership is None:
            raise DomainError("Student context required.", code="permission_denied", status_code=403)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            student = StudentProfile.objects.filter(
                institute=ctx.institute, membership=ctx.membership
            ).first()
            if student is None:
                return api_response(
                    {"summary": None, "agreements": [], "payments": [], "concessions": [], "ledger": []}
                )
            return api_response(_build_student_ledger_payload(ctx.institute.id, student.id))


class GuardianWardFeesView(APIView):
    """Verified-guardian-scoped fee dues and receipts for a linked child."""

    @extend_schema(operation_id="billing_guardian_ward_fees", responses={200: OpenApiTypes.OBJECT})
    def get(self, request: Request, student_membership_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        require_verified_guardian_for_student(ctx, student_membership_id)
        assert ctx.institute is not None
        with rls_tenant_context(ctx.institute.id):
            student = StudentProfile.objects.filter(
                institute=ctx.institute, membership_id=student_membership_id
            ).first()
            if student is None:
                return api_response(
                    {"summary": None, "agreements": [], "payments": [], "concessions": [], "ledger": []}
                )
            return api_response(_build_student_ledger_payload(ctx.institute.id, student.id))
