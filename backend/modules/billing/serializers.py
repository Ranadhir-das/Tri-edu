from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from modules.billing.models import (
    FeeConcession,
    FeeInstallment,
    FeeLedgerEntry,
    FeePlan,
    FeePlanComponent,
    FeeReceipt,
    ManualPayment,
    PaymentReversal,
    StudentFeeAgreement,
)


class FeePlanComponentSerializer(serializers.ModelSerializer):
    class Meta:
        model = FeePlanComponent
        fields = ["id", "component_type", "label", "amount"]
        read_only_fields = fields


class FeePlanSerializer(serializers.ModelSerializer):
    components = FeePlanComponentSerializer(many=True, read_only=True)
    course_name = serializers.SerializerMethodField()
    academic_year_name = serializers.SerializerMethodField()

    class Meta:
        model = FeePlan
        fields = [
            "id",
            "code",
            "name",
            "course",
            "course_name",
            "academic_year",
            "academic_year_name",
            "currency",
            "billing_cycle",
            "total_amount",
            "status",
            "components",
            "created_at",
        ]
        read_only_fields = fields

    def get_course_name(self, obj: FeePlan) -> str | None:
        return obj.course.name if obj.course else None

    def get_academic_year_name(self, obj: FeePlan) -> str | None:
        return obj.academic_year.name if obj.academic_year else None


class FeePlanComponentInputSerializer(serializers.Serializer):
    component_type = serializers.ChoiceField(choices=FeePlanComponent.ComponentType.choices)
    label = serializers.CharField(max_length=120)  # type: ignore[assignment]
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))


class FeePlanCreateSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=48)
    name = serializers.CharField(max_length=150)
    course_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    academic_year_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    currency = serializers.CharField(max_length=3, default="INR")
    billing_cycle = serializers.ChoiceField(
        choices=FeePlan.BillingCycle.choices, default=FeePlan.BillingCycle.CUSTOM_INSTALLMENTS
    )
    components = FeePlanComponentInputSerializer(many=True)


class FeeInstallmentSerializer(serializers.ModelSerializer):
    balance = serializers.SerializerMethodField()

    class Meta:
        model = FeeInstallment
        fields = [
            "id",
            "installment_number",
            "label",
            "due_date",
            "amount_due",
            "amount_paid",
            "balance",
            "status",
        ]
        read_only_fields = fields

    def get_balance(self, obj: FeeInstallment) -> str:
        return str(obj.balance)


class FeeInstallmentInputSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=120, required=False, default="")  # type: ignore[assignment]
    due_date = serializers.DateField()
    amount_due = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))


class StudentFeeAgreementSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)
    branch_code = serializers.CharField(source="branch.code", read_only=True)
    outstanding_balance = serializers.SerializerMethodField()
    installments = FeeInstallmentSerializer(many=True, read_only=True)

    class Meta:
        model = StudentFeeAgreement
        fields = [
            "id",
            "agreement_number",
            "student_profile",
            "student_name",
            "admission_number",
            "branch",
            "branch_code",
            "fee_plan",
            "plan_name_snapshot",
            "components_snapshot",
            "currency",
            "gross_amount",
            "approved_concession_amount",
            "net_payable_amount",
            "paid_amount",
            "outstanding_balance",
            "status",
            "overpayment_policy",
            "notes",
            "installments",
            "created_at",
        ]
        read_only_fields = fields

    def get_outstanding_balance(self, obj: StudentFeeAgreement) -> str:
        return str(obj.outstanding_balance)


class AgreementCreateSerializer(serializers.Serializer):
    student_profile_id = serializers.UUIDField()
    fee_plan_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    plan_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    installments = FeeInstallmentInputSerializer(many=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class FeeConcessionSerializer(serializers.ModelSerializer):
    requested_by_email = serializers.EmailField(source="requested_by.email", read_only=True)
    approved_by_email = serializers.EmailField(source="approved_by.email", read_only=True, allow_null=True)
    agreement_number = serializers.CharField(source="agreement.agreement_number", read_only=True)

    class Meta:
        model = FeeConcession
        fields = [
            "id",
            "agreement",
            "agreement_number",
            "concession_type",
            "requested_value",
            "computed_amount",
            "reason",
            "approval_status",
            "requested_by_email",
            "approved_by_email",
            "approved_at",
            "review_note",
            "created_at",
        ]
        read_only_fields = fields


class ConcessionRequestSerializer(serializers.Serializer):
    agreement_id = serializers.UUIDField()
    concession_type = serializers.ChoiceField(choices=FeeConcession.ConcessionType.choices)
    requested_value = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    reason = serializers.CharField(max_length=255)


class ConcessionReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
    review_note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class ManualPaymentSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student_profile.full_name", read_only=True)
    admission_number = serializers.CharField(source="student_profile.admission_number", read_only=True)
    agreement_number = serializers.CharField(source="agreement.agreement_number", read_only=True)
    receipt_id = serializers.SerializerMethodField()
    receipt_number = serializers.SerializerMethodField()
    recorded_by_email = serializers.EmailField(source="recorded_by.email", read_only=True)

    class Meta:
        model = ManualPayment
        fields = [
            "id",
            "agreement",
            "agreement_number",
            "student_profile",
            "student_name",
            "admission_number",
            "branch",
            "amount",
            "currency",
            "payment_date",
            "payment_method",
            "reference_number",
            "verification_label",
            "status",
            "receipt_id",
            "receipt_number",
            "recorded_by_email",
            "notes",
            "created_at",
        ]
        read_only_fields = fields

    def get_receipt_id(self, obj: ManualPayment) -> str | None:
        rcpt = getattr(obj, "receipt", None)
        return str(rcpt.id) if rcpt else None

    def get_receipt_number(self, obj: ManualPayment) -> str | None:
        rcpt = getattr(obj, "receipt", None)
        return rcpt.receipt_number if rcpt else None


class ManualPaymentCreateSerializer(serializers.Serializer):
    agreement_id = serializers.UUIDField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    payment_date = serializers.DateField()
    payment_method = serializers.ChoiceField(choices=ManualPayment.PaymentMethod.choices)
    reference_number = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    idempotency_key = serializers.CharField(max_length=128)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class PaymentReversalCreateSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)
    idempotency_key = serializers.CharField(max_length=128)


class PaymentReversalSerializer(serializers.ModelSerializer):
    approved_by_email = serializers.EmailField(source="approved_by.email", read_only=True)

    class Meta:
        model = PaymentReversal
        fields = [
            "id",
            "original_payment",
            "agreement",
            "reversed_amount",
            "reason",
            "approved_by_email",
            "reversed_at",
        ]
        read_only_fields = fields


class FeeReceiptSerializer(serializers.ModelSerializer):
    payment_status = serializers.CharField(source="payment.status", read_only=True)

    class Meta:
        model = FeeReceipt
        fields = [
            "id",
            "receipt_number",
            "payment",
            "payment_status",
            "agreement",
            "student_profile",
            "issued_at",
            "receipt_disclaimer",
            "institute_snapshot",
            "student_snapshot",
            "payment_snapshot",
            "allocations_snapshot",
            "outstanding_after_payment",
        ]
        read_only_fields = fields


class FeeLedgerEntrySerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True)
    agreement_number = serializers.CharField(source="agreement.agreement_number", read_only=True)

    class Meta:
        model = FeeLedgerEntry
        fields = [
            "id",
            "agreement",
            "agreement_number",
            "entry_type",
            "debit_amount",
            "credit_amount",
            "running_balance",
            "currency",
            "reference_type",
            "reference_id",
            "description",
            "actor_email",
            "created_at",
        ]
        read_only_fields = fields
