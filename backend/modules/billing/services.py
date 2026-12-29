from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework import status

from modules.academics.models import AcademicYear, Course
from modules.admissions.models import StudentProfile
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.billing.models import (
    FeeAgreementSequence,
    FeeConcession,
    FeeInstallment,
    FeeLedgerEntry,
    FeePlan,
    FeePlanComponent,
    FeeReceipt,
    FeeReceiptSequence,
    ManualPayment,
    PaymentAllocation,
    PaymentReversal,
    StudentFeeAgreement,
)
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.tenants.policies import (
    require_branch_access,
    require_staff_permission,
)

TWO_DP = Decimal("0.01")


def _q2(val: Decimal | str | int) -> Decimal:
    return Decimal(str(val)).quantize(TWO_DP, rounding=ROUND_HALF_UP)


def _next_agreement_number(institute_id: UUID, year: int) -> str:
    seq, _ = FeeAgreementSequence.objects.select_for_update().get_or_create(
        institute_id=institute_id, defaults={"last_number": 0}
    )
    seq.last_number += 1
    seq.save(update_fields=["last_number"])
    return f"FEE-{year}-{seq.last_number:05d}"


def _next_receipt_number(institute_id: UUID, year: int) -> str:
    seq, _ = FeeReceiptSequence.objects.select_for_update().get_or_create(
        institute_id=institute_id, defaults={"last_number": 0}
    )
    seq.last_number += 1
    seq.save(update_fields=["last_number"])
    return f"RCPT-{year}-{seq.last_number:05d}"


# ---------------- 7.1 FEE PLANS & STUDENT AGREEMENTS ---------------- #


@transaction.atomic
def create_fee_plan(
    *,
    ctx: RequestContext,
    code: str,
    name: str,
    billing_cycle: str,
    components: list[dict[str, Any]],
    course_id: UUID | None = None,
    academic_year_id: UUID | None = None,
    currency: str = "INR",
) -> FeePlan:
    assert ctx.institute is not None
    require_staff_permission(ctx, "finance.manage")
    if not components:
        raise DomainError("Fee plan must include at least one component.", code="validation_error")

    total = sum((_q2(c["amount"]) for c in components), Decimal("0.00"))
    if total <= Decimal("0.00"):
        raise DomainError("Total fee plan amount must be positive.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        course = (
            Course.objects.filter(institute=ctx.institute, id=course_id).first()
            if course_id
            else None
        )
        ay = (
            AcademicYear.objects.filter(institute=ctx.institute, id=academic_year_id).first()
            if academic_year_id
            else None
        )
        if course_id and course is None:
            raise DomainError("Course not found.", code="validation_error")
        if academic_year_id and ay is None:
            raise DomainError("Academic year not found.", code="validation_error")

        try:
            plan = FeePlan.objects.create(
                institute=ctx.institute,
                course=course,
                academic_year=ay,
                code=code.strip().upper(),
                name=name.strip(),
                currency=currency.upper(),
                billing_cycle=billing_cycle,
                total_amount=total,
                status=FeePlan.Status.ACTIVE,
            )
        except IntegrityError as exc:
            raise DomainError(
                "A fee plan with this code already exists.",
                code="validation_error",
                field_errors={"code": ["Fee plan code must be unique."]},
            ) from exc

        for comp in components:
            amt = _q2(comp["amount"])
            if amt <= Decimal("0.00"):
                raise DomainError("Each fee component amount must be positive.", code="validation_error")
            FeePlanComponent.objects.create(
                institute=ctx.institute,
                fee_plan=plan,
                component_type=comp["component_type"],
                label=str(comp["label"]).strip(),
                amount=amt,
            )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="billing.fee_plan.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="FeePlan",
        target_id=plan.id,
        metadata={"code": plan.code, "total_amount": str(plan.total_amount), "currency": plan.currency},
        ip_address=ctx.ip_address,
    )
    return plan


@transaction.atomic
def create_student_fee_agreement(
    *,
    ctx: RequestContext,
    student_profile_id: UUID,
    fee_plan_id: UUID | None = None,
    plan_name: str = "",
    installments: list[dict[str, Any]],
    notes: str = "",
) -> StudentFeeAgreement:
    """Assign a student fee agreement with frozen component snapshot and installment schedule."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "finance.manage")
    if not installments:
        raise DomainError("At least one fee installment is required.", code="validation_error")

    installment_sum = sum((_q2(i["amount_due"]) for i in installments), Decimal("0.00"))
    if installment_sum <= Decimal("0.00"):
        raise DomainError("Total installment obligation must be positive.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        student = (
            StudentProfile.objects.select_related("primary_branch")
            .filter(institute=ctx.institute, id=student_profile_id)
            .first()
        )
        if student is None:
            raise DomainError("Student profile not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, student.primary_branch_id)

        fee_plan = None
        comp_snapshot: list[dict[str, str]] = []
        resolved_plan_name = plan_name.strip() or "Custom Fee Agreement"
        currency = ctx.institute.currency or "INR"

        if fee_plan_id is not None:
            fee_plan = (
                FeePlan.objects.prefetch_related("components")
                .filter(institute=ctx.institute, id=fee_plan_id)
                .first()
            )
            if fee_plan is None:
                raise DomainError("Fee plan not found.", code="resource_not_found", status_code=404)
            resolved_plan_name = plan_name.strip() or fee_plan.name
            currency = fee_plan.currency
            comp_snapshot = [
                {
                    "component_type": c.component_type,
                    "label": c.label,
                    "amount": str(c.amount),
                }
                for c in fee_plan.components.all()
            ]
            if installment_sum != fee_plan.total_amount:
                raise DomainError(
                    f"Installment sum ({installment_sum}) must equal fee plan total ({fee_plan.total_amount}).",
                    code="validation_error",
                    field_errors={"installments": ["Sum of installments must match plan total."]},
                )

        agr_no = _next_agreement_number(ctx.institute.id, date.today().year)
        agreement = StudentFeeAgreement.objects.create(
            institute=ctx.institute,
            student_profile=student,
            branch=student.primary_branch,
            fee_plan=fee_plan,
            agreement_number=agr_no,
            plan_name_snapshot=resolved_plan_name,
            components_snapshot=comp_snapshot,
            currency=currency,
            gross_amount=installment_sum,
            approved_concession_amount=Decimal("0.00"),
            net_payable_amount=installment_sum,
            paid_amount=Decimal("0.00"),
            status=StudentFeeAgreement.Status.ACTIVE,
            notes=notes.strip(),
            created_by=ctx.user,
        )

        for idx, instl in enumerate(installments, start=1):
            amt = _q2(instl["amount_due"])
            if amt <= Decimal("0.00"):
                raise DomainError("Each installment amount must be positive.", code="validation_error")
            FeeInstallment.objects.create(
                institute=ctx.institute,
                agreement=agreement,
                installment_number=idx,
                label=str(instl.get("label") or f"Installment {idx}").strip(),
                due_date=instl["due_date"],
                amount_due=amt,
                amount_paid=Decimal("0.00"),
                status=FeeInstallment.Status.PENDING,
            )

        FeeLedgerEntry.objects.create(
            institute=ctx.institute,
            agreement=agreement,
            student_profile=student,
            branch=student.primary_branch,
            entry_type=FeeLedgerEntry.EntryType.AGREEMENT_CHARGE,
            debit_amount=installment_sum,
            credit_amount=Decimal("0.00"),
            running_balance=installment_sum,
            currency=currency,
            reference_type="StudentFeeAgreement",
            reference_id=agreement.id,
            description=f"Fee agreement {agr_no} ({resolved_plan_name})",
            actor=ctx.user,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="billing.agreement.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentFeeAgreement",
        target_id=agreement.id,
        metadata={
            "agreement_number": agreement.agreement_number,
            "gross_amount": str(agreement.gross_amount),
            "installment_count": len(installments),
        },
        ip_address=ctx.ip_address,
    )
    return agreement


# ---------------- 7.2 CONCESSIONS ---------------- #


@transaction.atomic
def request_fee_concession(
    *,
    ctx: RequestContext,
    agreement_id: UUID,
    concession_type: str,
    requested_value: Decimal,
    reason: str,
) -> FeeConcession:
    assert ctx.institute is not None
    require_staff_permission(ctx, "finance.manage")
    val = _q2(requested_value)
    if val <= Decimal("0.00"):
        raise DomainError("Concession value must be positive.", code="validation_error")
    if concession_type == FeeConcession.ConcessionType.PERCENTAGE and val > Decimal("100.00"):
        raise DomainError("Percentage concession cannot exceed 100%.", code="validation_error")
    if len(reason.strip()) < 3:
        raise DomainError("Concession reason is required.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        agreement = (
            StudentFeeAgreement.objects.select_for_update()
            .filter(institute=ctx.institute, id=agreement_id)
            .first()
        )
        if agreement is None:
            raise DomainError("Fee agreement not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, agreement.branch_id)
        if agreement.status != StudentFeeAgreement.Status.ACTIVE:
            raise DomainError(
                "Concessions can only be requested on ACTIVE agreements.",
                code="invalid_state_transition",
            )

        computed = (
            _q2(agreement.gross_amount * val / Decimal("100.00"))
            if concession_type == FeeConcession.ConcessionType.PERCENTAGE
            else val
        )
        if computed <= Decimal("0.00"):
            raise DomainError("Computed concession amount must be positive.", code="validation_error")
        if computed > agreement.outstanding_balance:
            raise DomainError(
                f"Concession ({computed}) exceeds current outstanding balance ({agreement.outstanding_balance}); "
                "negative payable amounts are prohibited.",
                code="concession_exceeds_balance",
            )

        conc = FeeConcession.objects.create(
            institute=ctx.institute,
            agreement=agreement,
            concession_type=concession_type,
            requested_value=val,
            computed_amount=computed,
            reason=reason.strip(),
            approval_status=FeeConcession.ApprovalStatus.PENDING,
            requested_by=ctx.user,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="billing.concession.requested",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="FeeConcession",
        target_id=conc.id,
        reason=reason.strip(),
        metadata={"computed_amount": str(computed), "type": concession_type},
        ip_address=ctx.ip_address,
    )
    return conc


@transaction.atomic
def review_fee_concession(
    *,
    ctx: RequestContext,
    concession_id: UUID,
    approve: bool,
    review_note: str = "",
) -> FeeConcession:
    assert ctx.institute is not None
    require_staff_permission(ctx, "finance.concession.approve")

    with rls_tenant_context(ctx.institute.id):
        conc = (
            FeeConcession.objects.select_for_update(of=("self",))
            .select_related("agreement")
            .filter(institute=ctx.institute, id=concession_id)
            .first()
        )
        if conc is None:
            raise DomainError("Concession not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, conc.agreement.branch_id)
        if conc.approval_status != FeeConcession.ApprovalStatus.PENDING:
            raise DomainError("Concession has already been reviewed.", code="invalid_state_transition")

        now = timezone.now()
        if not approve:
            conc.approval_status = FeeConcession.ApprovalStatus.REJECTED
            conc.approved_by = ctx.user
            conc.approved_at = now
            conc.review_note = review_note.strip()
            conc.save(update_fields=["approval_status", "approved_by", "approved_at", "review_note", "updated_at"])
        else:
            agreement = StudentFeeAgreement.objects.select_for_update().get(id=conc.agreement_id)
            if conc.computed_amount > agreement.outstanding_balance:
                raise DomainError(
                    "Approved concession would reduce payable amount below already-collected payments.",
                    code="concession_exceeds_balance",
                )

            # Reduce unpaid installment obligations from last installment backward so installments stay reconciled
            remaining_to_reduce = conc.computed_amount
            installments = list(
                FeeInstallment.objects.select_for_update()
                .filter(institute=ctx.institute, agreement=agreement)
                .exclude(status=FeeInstallment.Status.CANCELLED)
                .order_by("-installment_number")
            )
            for instl in installments:
                if remaining_to_reduce <= Decimal("0.00"):
                    break
                reducible = instl.balance
                if reducible <= Decimal("0.00"):
                    continue
                delta = min(reducible, remaining_to_reduce)
                instl.amount_due = _q2(instl.amount_due - delta)
                if instl.amount_paid == instl.amount_due:
                    instl.status = FeeInstallment.Status.PAID
                elif instl.amount_paid > Decimal("0.00"):
                    instl.status = FeeInstallment.Status.PARTIAL
                instl.save(update_fields=["amount_due", "status", "updated_at"])
                remaining_to_reduce = _q2(remaining_to_reduce - delta)

            agreement.approved_concession_amount = _q2(
                agreement.approved_concession_amount + conc.computed_amount
            )
            agreement.net_payable_amount = _q2(agreement.net_payable_amount - conc.computed_amount)
            if agreement.outstanding_balance == Decimal("0.00"):
                agreement.status = StudentFeeAgreement.Status.SETTLED
            agreement.save(
                update_fields=[
                    "approved_concession_amount",
                    "net_payable_amount",
                    "status",
                    "updated_at",
                ]
            )

            conc.approval_status = FeeConcession.ApprovalStatus.APPROVED
            conc.approved_by = ctx.user
            conc.approved_at = now
            conc.review_note = review_note.strip()
            conc.save(update_fields=["approval_status", "approved_by", "approved_at", "review_note", "updated_at"])

            FeeLedgerEntry.objects.create(
                institute=ctx.institute,
                agreement=agreement,
                student_profile_id=agreement.student_profile_id,
                branch_id=agreement.branch_id,
                entry_type=FeeLedgerEntry.EntryType.CONCESSION_CREDIT,
                debit_amount=Decimal("0.00"),
                credit_amount=conc.computed_amount,
                running_balance=agreement.outstanding_balance,
                currency=agreement.currency,
                reference_type="FeeConcession",
                reference_id=conc.id,
                description=f"Approved concession: {conc.reason}",
                actor=ctx.user,
            )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="billing.concession.reviewed",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="FeeConcession",
        target_id=conc.id,
        reason=review_note.strip(),
        metadata={"approved": approve, "amount": str(conc.computed_amount)},
        ip_address=ctx.ip_address,
    )
    return conc


# ---------------- 7.3 & 7.4 MANUAL PAYMENT RECORDING & IMMUTABLE RECEIPTS ---------------- #


@transaction.atomic
def record_manual_payment(
    *,
    ctx: RequestContext,
    agreement_id: UUID,
    amount: Decimal,
    payment_date: date,
    payment_method: str,
    idempotency_key: str,
    reference_number: str = "",
    notes: str = "",
) -> tuple[ManualPayment, FeeReceipt]:
    """Record an offline manual fee payment with strict row locks, idempotency, and receipt snapshot.

    Overpayment policy: strictly rejects payments exceeding current outstanding balance.
    """
    assert ctx.institute is not None
    require_staff_permission(ctx, "finance.manage")

    pay_amt = _q2(amount)
    if pay_amt <= Decimal("0.00"):
        raise DomainError("Payment amount must be greater than zero.", code="validation_error")
    clean_key = idempotency_key.strip()
    if not clean_key:
        raise DomainError(
            "An idempotency_key is required when recording payments.",
            code="validation_error",
            field_errors={"idempotency_key": ["Idempotency key is required."]},
        )

    with rls_tenant_context(ctx.institute.id):
        # Idempotent replay check before mutating anything
        existing_pay = (
            ManualPayment.objects.select_related("receipt")
            .filter(institute=ctx.institute, idempotency_key=clean_key)
            .first()
        )
        if existing_pay is not None:
            return existing_pay, existing_pay.receipt

        # Lock StudentFeeAgreement row to serialize concurrent payments on the same student account
        agreement = (
            StudentFeeAgreement.objects.select_for_update(of=("self",))
            .select_related("student_profile", "branch")
            .filter(institute=ctx.institute, id=agreement_id)
            .first()
        )
        if agreement is None:
            raise DomainError("Fee agreement not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, agreement.branch_id)
        if agreement.status == StudentFeeAgreement.Status.CANCELLED:
            raise DomainError("Cannot record payments on a CANCELLED fee agreement.", code="invalid_state_transition")

        outstanding = agreement.outstanding_balance
        if pay_amt > outstanding:
            raise DomainError(
                f"Payment amount ({agreement.currency} {pay_amt}) exceeds outstanding balance "
                f"({agreement.currency} {outstanding}). Overpayments are rejected under current policy.",
                code="overpayment_not_supported",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        payment = ManualPayment.objects.create(
            institute=ctx.institute,
            agreement=agreement,
            student_profile=agreement.student_profile,
            branch=agreement.branch,
            amount=pay_amt,
            currency=agreement.currency,
            payment_date=payment_date,
            payment_method=payment_method,
            reference_number=reference_number.strip(),
            verification_label="MANUALLY_RECORDED_NOT_GATEWAY_VERIFIED",
            idempotency_key=clean_key,
            status=ManualPayment.Status.SETTLED,
            recorded_by=ctx.user,
            notes=notes.strip(),
        )

        # Allocate payment sequentially across oldest unpaid installments (FIFO)
        remaining = pay_amt
        alloc_snapshots: list[dict[str, str]] = []
        installments = list(
            FeeInstallment.objects.select_for_update()
            .filter(
                institute=ctx.institute,
                agreement=agreement,
                status__in=[FeeInstallment.Status.PENDING, FeeInstallment.Status.PARTIAL],
            )
            .order_by("installment_number", "due_date")
        )
        for instl in installments:
            if remaining <= Decimal("0.00"):
                break
            open_bal = instl.balance
            if open_bal <= Decimal("0.00"):
                continue
            alloc = min(open_bal, remaining)
            instl.amount_paid = _q2(instl.amount_paid + alloc)
            instl.status = (
                FeeInstallment.Status.PAID
                if instl.amount_paid >= instl.amount_due
                else FeeInstallment.Status.PARTIAL
            )
            instl.save(update_fields=["amount_paid", "status", "updated_at"])
            PaymentAllocation.objects.create(
                institute=ctx.institute,
                payment=payment,
                installment=instl,
                allocated_amount=alloc,
            )
            alloc_snapshots.append(
                {
                    "installment_number": str(instl.installment_number),
                    "label": instl.label,
                    "due_date": instl.due_date.isoformat(),
                    "allocated_amount": str(alloc),
                }
            )
            remaining = _q2(remaining - alloc)

        agreement.paid_amount = _q2(agreement.paid_amount + pay_amt)
        new_outstanding = agreement.outstanding_balance
        if new_outstanding == Decimal("0.00"):
            agreement.status = StudentFeeAgreement.Status.SETTLED
        agreement.save(update_fields=["paid_amount", "status", "updated_at"])

        rcpt_no = _next_receipt_number(ctx.institute.id, payment_date.year)
        now = timezone.now()
        receipt = FeeReceipt.objects.create(
            institute=ctx.institute,
            payment=payment,
            agreement=agreement,
            student_profile=agreement.student_profile,
            receipt_number=rcpt_no,
            issued_at=now,
            institute_snapshot={
                "name": ctx.institute.name,
                "legal_name": ctx.institute.legal_name,
                "branch_name": agreement.branch.name,
                "branch_code": agreement.branch.code,
                "currency": agreement.currency,
            },
            student_snapshot={
                "full_name": agreement.student_profile.full_name,
                "admission_number": agreement.student_profile.admission_number,
                "contact_email": agreement.student_profile.contact_email,
            },
            payment_snapshot={
                "amount": str(pay_amt),
                "currency": agreement.currency,
                "payment_date": payment_date.isoformat(),
                "payment_method": payment_method,
                "reference_number": payment.reference_number,
                "verification_label": payment.verification_label,
                "recorded_by_email": ctx.user.email,
            },
            allocations_snapshot=alloc_snapshots,
            outstanding_after_payment=new_outstanding,
        )

        FeeLedgerEntry.objects.create(
            institute=ctx.institute,
            agreement=agreement,
            student_profile=agreement.student_profile,
            branch=agreement.branch,
            entry_type=FeeLedgerEntry.EntryType.PAYMENT_CREDIT,
            debit_amount=Decimal("0.00"),
            credit_amount=pay_amt,
            running_balance=new_outstanding,
            currency=agreement.currency,
            reference_type="ManualPayment",
            reference_id=payment.id,
            description=f"Receipt {rcpt_no} ({payment_method} — manually recorded)",
            actor=ctx.user,
        )
        from modules.notifications.events import emit_payment_receipt_issued

        emit_payment_receipt_issued(receipt)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="billing.payment.recorded",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="ManualPayment",
        target_id=payment.id,
        metadata={
            "receipt_number": receipt.receipt_number,
            "amount": str(pay_amt),
            "method": payment_method,
            "outstanding_after": str(new_outstanding),
        },
        ip_address=ctx.ip_address,
    )
    return payment, receipt


# ---------------- 7.5 APPROVAL-GATED COMPENSATING REVERSALS ---------------- #


@transaction.atomic
def reverse_manual_payment(
    *,
    ctx: RequestContext,
    payment_id: UUID,
    reason: str,
    idempotency_key: str,
) -> PaymentReversal:
    """Reverse a settled manual payment via compensating ledger entry without deleting the original payment."""
    assert ctx.institute is not None
    require_staff_permission(ctx, "finance.payment.reverse")
    clean_reason = reason.strip()
    if len(clean_reason) < 3:
        raise DomainError(
            "Provide a clear reversal reason.",
            code="validation_error",
            field_errors={"reason": ["Reversal reason is required."]},
        )
    clean_key = idempotency_key.strip()
    if not clean_key:
        raise DomainError("idempotency_key is required for payment reversal.", code="validation_error")

    with rls_tenant_context(ctx.institute.id):
        existing_rev = PaymentReversal.objects.filter(
            institute=ctx.institute, idempotency_key=clean_key
        ).first()
        if existing_rev is not None:
            return existing_rev

        payment = (
            ManualPayment.objects.select_for_update()
            .filter(institute=ctx.institute, id=payment_id)
            .first()
        )
        if payment is None:
            raise DomainError("Payment not found.", code="resource_not_found", status_code=404)
        require_branch_access(ctx, payment.branch_id)
        if payment.status == ManualPayment.Status.REVERSED or PaymentReversal.objects.filter(
            institute=ctx.institute, original_payment=payment
        ).exists():
            raise DomainError(
                "This payment has already been reversed; repeated reversals are strictly prohibited.",
                code="already_reversed",
                status_code=status.HTTP_409_CONFLICT,
            )

        agreement = StudentFeeAgreement.objects.select_for_update().get(id=payment.agreement_id)

        # Reverse installment allocations accurately
        allocs = list(
            PaymentAllocation.objects.select_related("installment").filter(
                institute=ctx.institute, payment=payment
            )
        )
        for alloc in allocs:
            instl = FeeInstallment.objects.select_for_update().get(id=alloc.installment_id)
            instl.amount_paid = _q2(max(Decimal("0.00"), instl.amount_paid - alloc.allocated_amount))
            if instl.amount_paid == Decimal("0.00"):
                instl.status = FeeInstallment.Status.PENDING
            elif instl.amount_paid < instl.amount_due:
                instl.status = FeeInstallment.Status.PARTIAL
            instl.save(update_fields=["amount_paid", "status", "updated_at"])

        agreement.paid_amount = _q2(agreement.paid_amount - payment.amount)
        if agreement.outstanding_balance > Decimal("0.00") and agreement.status == StudentFeeAgreement.Status.SETTLED:
            agreement.status = StudentFeeAgreement.Status.ACTIVE
        agreement.save(update_fields=["paid_amount", "status", "updated_at"])

        payment.status = ManualPayment.Status.REVERSED
        payment.save(update_fields=["status", "updated_at"])

        reversal = PaymentReversal.objects.create(
            institute=ctx.institute,
            original_payment=payment,
            agreement=agreement,
            reversed_amount=payment.amount,
            reason=clean_reason,
            approved_by=ctx.user,
            reversed_at=timezone.now(),
            idempotency_key=clean_key,
        )

        FeeLedgerEntry.objects.create(
            institute=ctx.institute,
            agreement=agreement,
            student_profile_id=agreement.student_profile_id,
            branch_id=agreement.branch_id,
            entry_type=FeeLedgerEntry.EntryType.REVERSAL_DEBIT,
            debit_amount=payment.amount,
            credit_amount=Decimal("0.00"),
            running_balance=agreement.outstanding_balance,
            currency=agreement.currency,
            reference_type="PaymentReversal",
            reference_id=reversal.id,
            description=f"Payment reversal ({clean_reason})",
            actor=ctx.user,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="billing.payment.reversed",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="PaymentReversal",
        target_id=reversal.id,
        reason=clean_reason,
        metadata={
            "original_payment_id": str(payment.id),
            "reversed_amount": str(reversal.reversed_amount),
            "restored_outstanding": str(agreement.outstanding_balance),
        },
        ip_address=ctx.ip_address,
    )
    return reversal


def get_student_finance_summary_totals(institute_id: UUID, student_profile_id: UUID) -> dict[str, Any]:
    """Reconciled totals from StudentFeeAgreement + FeeLedgerEntry for a student."""
    agrs = list(
        StudentFeeAgreement.objects.filter(
            institute_id=institute_id,
            student_profile_id=student_profile_id,
        ).exclude(status=StudentFeeAgreement.Status.CANCELLED)
    )
    total_payable = sum((a.net_payable_amount for a in agrs), Decimal("0.00"))
    total_paid = sum((a.paid_amount for a in agrs), Decimal("0.00"))
    total_concessions = sum((a.approved_concession_amount for a in agrs), Decimal("0.00"))
    outstanding = total_payable - total_paid

    ledger_agg = FeeLedgerEntry.objects.filter(
        institute_id=institute_id, student_profile_id=student_profile_id
    ).aggregate(dr=Sum("debit_amount"), cr=Sum("credit_amount"))
    ledger_balance = (ledger_agg["dr"] or Decimal("0.00")) - (ledger_agg["cr"] or Decimal("0.00"))

    return {
        "permitted": True,
        "currency": agrs[0].currency if agrs else "INR",
        "agreement_count": len(agrs),
        "total_payable": str(_q2(total_payable)),
        "total_concessions": str(_q2(total_concessions)),
        "total_paid": str(_q2(total_paid)),
        "outstanding_balance": str(_q2(outstanding)),
        "ledger_reconciled": _q2(ledger_balance) == _q2(outstanding),
    }
