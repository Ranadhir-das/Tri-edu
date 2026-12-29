from __future__ import annotations

from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from modules.common.models import TimestampedModel


class FeePlan(TimestampedModel):
    class BillingCycle(models.TextChoices):
        ONE_TIME = "ONE_TIME", "One-Time"
        MONTHLY = "MONTHLY", "Monthly Installments"
        CUSTOM_INSTALLMENTS = "CUSTOM_INSTALLMENTS", "Custom Installments"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        ACTIVE = "ACTIVE", "Active"
        ARCHIVED = "ARCHIVED", "Archived"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="fee_plans"
    )
    course = models.ForeignKey(
        "academics.Course",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="fee_plans",
    )
    academic_year = models.ForeignKey(
        "academics.AcademicYear",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="fee_plans",
    )
    code = models.CharField(max_length=48)
    name = models.CharField(max_length=150)
    currency = models.CharField(max_length=3, default="INR")
    billing_cycle = models.CharField(
        max_length=24, choices=BillingCycle.choices, default=BillingCycle.CUSTOM_INSTALLMENTS
    )
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )

    class Meta:
        db_table = "billing_fee_plan"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_fp_inst_id"),
            models.UniqueConstraint(fields=["institute", "code"], name="uq_fp_inst_code"),
            models.CheckConstraint(condition=Q(total_amount__gte=Decimal("0.00")), name="chk_fp_total_nonneg"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.currency} {self.total_amount})"


class FeePlanComponent(TimestampedModel):
    class ComponentType(models.TextChoices):
        ADMISSION = "ADMISSION", "Admission Fee"
        TUITION = "TUITION", "Tuition Fee"
        STUDY_MATERIAL = "STUDY_MATERIAL", "Study Material"
        LAB = "LAB", "Lab Fee"
        EXAM_FEE = "EXAM_FEE", "Test Series / Exam Fee"
        OTHER = "OTHER", "Other Authorized Fee"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="fee_plan_components"
    )
    fee_plan = models.ForeignKey(FeePlan, on_delete=models.CASCADE, related_name="components")
    component_type = models.CharField(max_length=24, choices=ComponentType.choices)
    label = models.CharField(max_length=120)
    amount = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        db_table = "billing_fee_plan_component"
        ordering = ["component_type", "label"]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=Decimal("0.00")), name="chk_fpc_amt_pos"),
        ]

    def __str__(self) -> str:
        return f"{self.label}: {self.amount}"


class FeeAgreementSequence(models.Model):
    institute = models.OneToOneField(
        "tenants.Institute", on_delete=models.PROTECT, primary_key=True, related_name="fee_agreement_seq"
    )
    last_number = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "billing_agreement_sequence"

    def __str__(self) -> str:
        return f"AgreementSeq({self.institute_id}={self.last_number})"


class FeeReceiptSequence(models.Model):
    institute = models.OneToOneField(
        "tenants.Institute", on_delete=models.PROTECT, primary_key=True, related_name="fee_receipt_seq"
    )
    last_number = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "billing_receipt_sequence"

    def __str__(self) -> str:
        return f"ReceiptSeq({self.institute_id}={self.last_number})"


class StudentFeeAgreement(TimestampedModel):
    """Student-specific fee agreement with immutable plan snapshot.

    Updating an institute FeePlan later never mutates existing student fee agreements.
    Overpayment policy: REJECT_OVERPAYMENT until credit-balance support is explicitly added.
    """

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        SETTLED = "SETTLED", "Settled"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="student_fee_agreements"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="fee_agreements"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="student_fee_agreements"
    )
    fee_plan = models.ForeignKey(
        FeePlan, on_delete=models.PROTECT, null=True, blank=True, related_name="student_agreements"
    )
    agreement_number = models.CharField(max_length=48)
    plan_name_snapshot = models.CharField(max_length=150)
    components_snapshot = models.JSONField(default=list, blank=True)
    currency = models.CharField(max_length=3, default="INR")
    gross_amount = models.DecimalField(max_digits=12, decimal_places=2)
    approved_concession_amount = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    net_payable_amount = models.DecimalField(max_digits=12, decimal_places=2)
    paid_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    overpayment_policy = models.CharField(max_length=32, default="REJECT_OVERPAYMENT")
    notes = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_fee_agreements"
    )

    class Meta:
        db_table = "billing_student_agreement"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_agr_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "agreement_number"], name="uq_agr_inst_num"
            ),
            models.CheckConstraint(condition=Q(gross_amount__gt=Decimal("0.00")), name="chk_agr_gross_pos"),
            models.CheckConstraint(
                condition=Q(approved_concession_amount__gte=Decimal("0.00")), name="chk_agr_conc_nonneg"
            ),
            models.CheckConstraint(
                condition=Q(net_payable_amount__gte=Decimal("0.00")), name="chk_agr_net_nonneg"
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__gte=Decimal("0.00")), name="chk_agr_paid_nonneg"
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__lte=F("net_payable_amount")), name="chk_agr_paid_le_net"
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "branch", "status"], name="idx_agr_inst_br_st"),
            models.Index(fields=["institute", "student_profile"], name="idx_agr_inst_stu"),
        ]

    @property
    def outstanding_balance(self) -> Decimal:
        return Decimal(self.net_payable_amount) - Decimal(self.paid_amount)

    def __str__(self) -> str:
        return f"{self.agreement_number} ({self.currency} {self.net_payable_amount})"


class FeeInstallment(TimestampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        PARTIAL = "PARTIAL", "Partially Paid"
        PAID = "PAID", "Paid"
        CANCELLED = "CANCELLED", "Cancelled"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="fee_installments"
    )
    agreement = models.ForeignKey(
        StudentFeeAgreement, on_delete=models.PROTECT, related_name="installments"
    )
    installment_number = models.PositiveSmallIntegerField()
    label = models.CharField(max_length=120)
    due_date = models.DateField(db_index=True)
    amount_due = models.DecimalField(max_digits=12, decimal_places=2)
    amount_paid = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.PENDING, db_index=True
    )

    class Meta:
        db_table = "billing_fee_installment"
        ordering = ["installment_number", "due_date"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_instl_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "agreement", "installment_number"],
                name="uq_instl_inst_agr_num",
            ),
            models.CheckConstraint(condition=Q(amount_due__gte=Decimal("0.00")), name="chk_instl_due_nonneg"),
            models.CheckConstraint(condition=Q(amount_paid__gte=Decimal("0.00")), name="chk_instl_paid_nonneg"),
            models.CheckConstraint(condition=Q(amount_paid__lte=F("amount_due")), name="chk_instl_paid_le_due"),
        ]
        indexes = [
            models.Index(fields=["institute", "due_date", "status"], name="idx_instl_due_st"),
        ]

    @property
    def balance(self) -> Decimal:
        return Decimal(self.amount_due) - Decimal(self.amount_paid)

    def __str__(self) -> str:
        return f"Installment #{self.installment_number} ({self.amount_paid}/{self.amount_due})"


class FeeConcession(TimestampedModel):
    class ConcessionType(models.TextChoices):
        FIXED = "FIXED", "Fixed Amount"
        PERCENTAGE = "PERCENTAGE", "Percentage"

    class ApprovalStatus(models.TextChoices):
        PENDING = "PENDING", "Pending Approval"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="fee_concessions"
    )
    agreement = models.ForeignKey(
        StudentFeeAgreement, on_delete=models.PROTECT, related_name="concessions"
    )
    concession_type = models.CharField(max_length=16, choices=ConcessionType.choices)
    requested_value = models.DecimalField(max_digits=12, decimal_places=2)
    computed_amount = models.DecimalField(max_digits=12, decimal_places=2)
    reason = models.CharField(max_length=255)
    approval_status = models.CharField(
        max_length=16, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING, db_index=True
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="requested_concessions"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="approved_concessions",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    review_note = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "billing_fee_concession"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=Q(requested_value__gt=Decimal("0.00")), name="chk_conc_val_pos"),
            models.CheckConstraint(condition=Q(computed_amount__gt=Decimal("0.00")), name="chk_conc_amt_pos"),
        ]

    def __str__(self) -> str:
        return f"Concession({self.computed_amount} [{self.approval_status}])"


class ManualPayment(TimestampedModel):
    """Manually recorded offline fee payment (NEVER labeled gateway-verified)."""

    class PaymentMethod(models.TextChoices):
        CASH = "CASH", "Cash"
        MANUAL_UPI_REF = "MANUAL_UPI_REF", "Manual UPI Reference (Offline)"
        BANK_TRANSFER_REF = "BANK_TRANSFER_REF", "Manual Bank Transfer Reference"
        CHEQUE = "CHEQUE", "Cheque"
        OTHER_OFFLINE = "OTHER_OFFLINE", "Other Offline Method"

    class Status(models.TextChoices):
        SETTLED = "SETTLED", "Settled"
        REVERSED = "REVERSED", "Reversed"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="manual_payments"
    )
    agreement = models.ForeignKey(
        StudentFeeAgreement, on_delete=models.PROTECT, related_name="payments"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="payments"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="manual_payments"
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    payment_date = models.DateField(db_index=True)
    payment_method = models.CharField(max_length=24, choices=PaymentMethod.choices)
    reference_number = models.CharField(max_length=120, blank=True, default="")
    verification_label = models.CharField(
        max_length=64, default="MANUALLY_RECORDED_NOT_GATEWAY_VERIFIED"
    )
    idempotency_key = models.CharField(max_length=128)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.SETTLED, db_index=True
    )
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="recorded_payments"
    )
    notes = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "billing_manual_payment"
        ordering = ["-payment_date", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_pay_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "idempotency_key"], name="uq_pay_inst_idem"
            ),
            models.CheckConstraint(condition=Q(amount__gt=Decimal("0.00")), name="chk_pay_amt_pos"),
        ]
        indexes = [
            models.Index(fields=["institute", "branch", "payment_date"], name="idx_pay_br_date"),
            models.Index(fields=["institute", "payment_method", "status"], name="idx_pay_method_st"),
        ]

    def __str__(self) -> str:
        return f"Payment({self.currency} {self.amount} via {self.payment_method} [{self.status}])"


class PaymentAllocation(TimestampedModel):
    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="payment_allocations"
    )
    payment = models.ForeignKey(ManualPayment, on_delete=models.PROTECT, related_name="allocations")
    installment = models.ForeignKey(
        FeeInstallment, on_delete=models.PROTECT, related_name="allocations"
    )
    allocated_amount = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        db_table = "billing_payment_allocation"
        constraints = [
            models.CheckConstraint(
                condition=Q(allocated_amount__gt=Decimal("0.00")), name="chk_alloc_amt_pos"
            )
        ]

    def __str__(self) -> str:
        return f"Alloc({self.payment_id} -> {self.installment_id}: {self.allocated_amount})"


class FeeReceipt(TimestampedModel):
    """Immutable finalized fee payment receipt snapshot (append-only via PG trigger).

    Explicitly labeled as a Fee Receipt and NOT a GST Tax Invoice.
    """

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="fee_receipts"
    )
    payment = models.OneToOneField(ManualPayment, on_delete=models.PROTECT, related_name="receipt")
    agreement = models.ForeignKey(
        StudentFeeAgreement, on_delete=models.PROTECT, related_name="receipts"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="receipts"
    )
    receipt_number = models.CharField(max_length=48)
    issued_at = models.DateTimeField()
    receipt_disclaimer = models.CharField(
        max_length=160,
        default="Manual Fee Payment Receipt (Not a GST Tax Invoice). Offline reference recorded by institute staff.",
    )
    institute_snapshot = models.JSONField(default=dict)
    student_snapshot = models.JSONField(default=dict)
    payment_snapshot = models.JSONField(default=dict)
    allocations_snapshot = models.JSONField(default=list)
    outstanding_after_payment = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        db_table = "billing_fee_receipt"
        ordering = ["-issued_at"]
        constraints = [
            models.UniqueConstraint(fields=["institute", "id"], name="uq_rcpt_inst_id"),
            models.UniqueConstraint(
                fields=["institute", "receipt_number"], name="uq_rcpt_inst_num"
            ),
        ]

    def __str__(self) -> str:
        return f"Receipt({self.receipt_number})"


class PaymentReversal(TimestampedModel):
    """Append-only compensating reversal linked 1:1 to a settled ManualPayment (prevents double reversal)."""

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="payment_reversals"
    )
    original_payment = models.OneToOneField(
        ManualPayment, on_delete=models.PROTECT, related_name="reversal"
    )
    agreement = models.ForeignKey(
        StudentFeeAgreement, on_delete=models.PROTECT, related_name="reversals"
    )
    reversed_amount = models.DecimalField(max_digits=12, decimal_places=2)
    reason = models.CharField(max_length=255)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="approved_payment_reversals"
    )
    reversed_at = models.DateTimeField()
    idempotency_key = models.CharField(max_length=128)

    class Meta:
        db_table = "billing_payment_reversal"
        ordering = ["-reversed_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "idempotency_key"], name="uq_rev_inst_idem"
            ),
            models.CheckConstraint(
                condition=Q(reversed_amount__gt=Decimal("0.00")), name="chk_rev_amt_pos"
            ),
        ]

    def __str__(self) -> str:
        return f"Reversal({self.original_payment_id}: {self.reversed_amount})"


class FeeLedgerEntry(TimestampedModel):
    """Append-only transactional accounting ledger — reconciles every paisa across agreements & reports."""

    class EntryType(models.TextChoices):
        AGREEMENT_CHARGE = "AGREEMENT_CHARGE", "Fee Agreement Charge"
        CONCESSION_CREDIT = "CONCESSION_CREDIT", "Approved Concession Credit"
        PAYMENT_CREDIT = "PAYMENT_CREDIT", "Manual Payment Credit"
        REVERSAL_DEBIT = "REVERSAL_DEBIT", "Payment Reversal Debit"

    institute = models.ForeignKey(
        "tenants.Institute", on_delete=models.PROTECT, related_name="fee_ledger_entries"
    )
    agreement = models.ForeignKey(
        StudentFeeAgreement, on_delete=models.PROTECT, related_name="ledger_entries"
    )
    student_profile = models.ForeignKey(
        "admissions.StudentProfile", on_delete=models.PROTECT, related_name="fee_ledger_entries"
    )
    branch = models.ForeignKey(
        "tenants.Branch", on_delete=models.PROTECT, related_name="fee_ledger_entries"
    )
    entry_type = models.CharField(max_length=24, choices=EntryType.choices, db_index=True)
    debit_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    credit_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    running_balance = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    reference_type = models.CharField(max_length=48)
    reference_id = models.UUIDField()
    description = models.CharField(max_length=255)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="fee_ledger_actions"
    )

    class Meta:
        db_table = "billing_fee_ledger"
        ordering = ["created_at", "id"]
        constraints = [
            models.CheckConstraint(condition=Q(debit_amount__gte=Decimal("0.00")), name="chk_led_dr_nonneg"),
            models.CheckConstraint(condition=Q(credit_amount__gte=Decimal("0.00")), name="chk_led_cr_nonneg"),
            models.CheckConstraint(
                condition=Q(running_balance__gte=Decimal("0.00")), name="chk_led_bal_nonneg"
            ),
        ]
        indexes = [
            models.Index(fields=["institute", "agreement", "created_at"], name="idx_led_agr_dt"),
            models.Index(fields=["institute", "student_profile"], name="idx_led_stu"),
        ]

    def __str__(self) -> str:
        return f"Ledger({self.entry_type}: Dr={self.debit_amount} Cr={self.credit_amount} Bal={self.running_balance})"
