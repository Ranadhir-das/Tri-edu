from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import DatabaseError, connection
from django.utils import timezone
from rest_framework.test import APIClient

from modules.admissions.models import StudentProfile
from modules.billing.models import FeeLedgerEntry, FeeReceipt
from modules.common.context import rls_tenant_context
from modules.identity.models import User
from modules.tenants.models import BranchScope, InstituteMembership, Role


def _auth_client(email: str, password: str) -> APIClient:
    client = APIClient()
    resp = client.post(
        "/api/v1/auth/mobile/login",
        {"email": email, "password": password, "client_type": "MOBILE_ANDROID"},
        format="json",
    )
    assert resp.status_code == 200, resp.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['data']['access_token']}")
    return client


@pytest.mark.django_db
def test_f05_manual_fee_ledger_payments_receipts_concessions_reversals_and_rbac(synthetic_world):
    pwd = synthetic_world["password"]
    inst_a = synthetic_world["inst_a"]
    branch_a1 = synthetic_world["a_b1"]

    # Create Accountant in Institute A
    acc_user = User.objects.create_user(
        email="accountant.a@test.edtech.local", password=pwd, full_name="Accountant A", is_email_verified=True
    )
    with rls_tenant_context(inst_a.id):
        acc_role = Role.objects.get(institute=inst_a, code="ACCOUNTANT")
        acc_mem = InstituteMembership.objects.create(
            institute=inst_a, user=acc_user, role=acc_role, all_branches_access=True
        )
        BranchScope.objects.create(institute=inst_a, membership=acc_mem, branch=branch_a1)
        sp1 = StudentProfile.objects.create(
            institute=inst_a,
            membership=synthetic_world["student_a1_mem"],
            primary_branch=branch_a1,
            admission_number="ADM-FIN-001",
            full_name=synthetic_world["student_a1"].full_name,
            contact_email=synthetic_world["student_a1"].email,
            admission_date=date.today(),
        )

    accountant = _auth_client(acc_user.email, pwd)
    teacher_a = _auth_client(synthetic_world["teacher_a"].email, pwd)
    student_a1 = _auth_client(synthetic_world["student_a1"].email, pwd)
    student_a2 = _auth_client(synthetic_world["student_a2"].email, pwd)
    guardian_v = _auth_client(synthetic_world["guardian_verified"].email, pwd)
    guardian_p = _auth_client(synthetic_world["guardian_pending"].email, pwd)
    owner_b = _auth_client(synthetic_world["owner_b"].email, pwd)

    # Teacher has ZERO finance permissions by default
    assert teacher_a.get("/api/v1/institutes/current/finance/overview").status_code == 403
    assert teacher_a.get("/api/v1/institutes/current/finance/plans").status_code == 403
    assert student_a1.get("/api/v1/institutes/current/finance/overview").status_code == 403

    # 1. Create Fee Plan (INR 60,000.00)
    plan_resp = accountant.post(
        "/api/v1/institutes/current/finance/plans",
        {
            "code": "JEE-26-STD",
            "name": "JEE Standard Annual Fee",
            "currency": "INR",
            "billing_cycle": "CUSTOM_INSTALLMENTS",
            "components": [
                {"component_type": "ADMISSION", "label": "Admission Fee", "amount": "10000.00"},
                {"component_type": "TUITION", "label": "Tuition Fee", "amount": "50000.00"},
            ],
        },
        format="json",
    )
    assert plan_resp.status_code == 201, plan_resp.data
    plan_id = plan_resp.data["data"]["id"]
    assert plan_resp.data["data"]["total_amount"] == "60000.00"

    # 2. Assign Student Fee Agreement (2 installments of 30,000 each)
    due1 = (date.today() - timedelta(days=5)).isoformat()  # Overdue for dashboard reporting
    due2 = (date.today() + timedelta(days=60)).isoformat()
    agr_resp = accountant.post(
        "/api/v1/institutes/current/finance/agreements",
        {
            "student_profile_id": str(sp1.id),
            "fee_plan_id": plan_id,
            "installments": [
                {"label": "Term 1", "due_date": due1, "amount_due": "30000.00"},
                {"label": "Term 2", "due_date": due2, "amount_due": "30000.00"},
            ],
        },
        format="json",
    )
    assert agr_resp.status_code == 201, agr_resp.data
    agr_id = agr_resp.data["data"]["id"]

    # 3. Request & Approve 10% concession (INR 6,000.00 -> net payable INR 54,000.00)
    conc_req = accountant.post(
        "/api/v1/institutes/current/finance/concessions",
        {
            "agreement_id": agr_id,
            "concession_type": "PERCENTAGE",
            "requested_value": "10.00",
            "reason": "Merit scholarship top 5%",
        },
        format="json",
    )
    assert conc_req.status_code == 201
    conc_id = conc_req.data["data"]["id"]
    assert conc_req.data["data"]["computed_amount"] == "6000.00"

    conc_app = accountant.post(
        f"/api/v1/institutes/current/finance/concessions/{conc_id}/review",
        {"approve": True, "review_note": "Approved per scholarship committee"},
        format="json",
    )
    assert conc_app.status_code == 200

    # Concession exceeding remaining balance rejected (cannot make payable negative)
    bad_conc = accountant.post(
        "/api/v1/institutes/current/finance/concessions",
        {
            "agreement_id": agr_id,
            "concession_type": "FIXED",
            "requested_value": "99999.00",
            "reason": "Invalid negative balance attempt",
        },
        format="json",
    )
    assert bad_conc.status_code == 400

    # 4. Overpayment (> 54,000.00) strictly rejected
    overpay = accountant.post(
        "/api/v1/institutes/current/finance/payments",
        {
            "agreement_id": agr_id,
            "amount": "55000.00",
            "payment_date": date.today().isoformat(),
            "payment_method": "MANUAL_UPI_REF",
            "reference_number": "UPI-OVER-1",
            "idempotency_key": "pay-over-001",
        },
        format="json",
    )
    assert overpay.status_code == 400
    assert overpay.data["error"]["code"] == "overpayment_not_supported"

    # 5. Record partial manual payment (INR 20,000.00) + verify idempotent duplicate submission
    pay_payload = {
        "agreement_id": agr_id,
        "amount": "20000.00",
        "payment_date": date.today().isoformat(),
        "payment_method": "MANUAL_UPI_REF",
        "reference_number": "UPI-REF-882910",
        "idempotency_key": "pay-idem-001",
    }
    p1 = accountant.post("/api/v1/institutes/current/finance/payments", pay_payload, format="json")
    assert p1.status_code == 201, p1.data
    pay_id = p1.data["data"]["payment"]["id"]
    rcpt_id = p1.data["data"]["receipt"]["id"]
    rcpt_no = p1.data["data"]["receipt"]["receipt_number"]
    assert rcpt_no.startswith("RCPT-")
    assert p1.data["data"]["payment"]["verification_label"] == "MANUALLY_RECORDED_NOT_GATEWAY_VERIFIED"
    assert "Not a GST Tax Invoice" in p1.data["data"]["receipt"]["receipt_disclaimer"]
    assert p1.data["data"]["receipt"]["outstanding_after_payment"] == "34000.00"

    # Replay same idempotency_key -> returns same payment/receipt, zero double debit!
    p1_dup = accountant.post("/api/v1/institutes/current/finance/payments", pay_payload, format="json")
    assert p1_dup.status_code == 201
    assert p1_dup.data["data"]["payment"]["id"] == pay_id
    assert p1_dup.data["data"]["receipt"]["receipt_number"] == rcpt_no

    # 6. Verify ledger reconciliation, finance dashboard, and strict receipt/ward access
    ledger = accountant.get(f"/api/v1/institutes/current/finance/students/{sp1.id}/ledger")
    assert ledger.status_code == 200
    assert ledger.data["data"]["summary"]["total_payable"] == "54000.00"
    assert ledger.data["data"]["summary"]["total_paid"] == "20000.00"
    assert ledger.data["data"]["summary"]["outstanding_balance"] == "34000.00"
    assert ledger.data["data"]["summary"]["ledger_reconciled"] is True

    overview = accountant.get("/api/v1/institutes/current/finance/overview")
    assert overview.status_code == 200
    assert overview.data["data"]["total_recorded_collections"] == "20000.00"
    assert overview.data["data"]["outstanding_dues"] == "34000.00"
    assert overview.data["data"]["overdue_installment_count"] == 1

    # Student A1 sees own fees & receipt; Student A2 CANNOT view Student A1 receipt; Teacher CANNOT view receipt
    my_fees = student_a1.get("/api/v1/institutes/current/finance/my")
    assert my_fees.data["data"]["summary"]["outstanding_balance"] == "34000.00"
    assert student_a1.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 200
    assert student_a2.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 403
    assert teacher_a.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 403

    # Verified Guardian sees ward fees & receipt; Pending Guardian denied; Cross-tenant Owner B denied (404)
    stu_a1_mem_id = str(synthetic_world["student_a1_mem"].id)
    assert guardian_v.get(f"/api/v1/institutes/current/finance/wards/{stu_a1_mem_id}").status_code == 200
    assert guardian_v.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 200
    assert guardian_p.get(f"/api/v1/institutes/current/finance/wards/{stu_a1_mem_id}").status_code == 403
    assert guardian_p.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 403
    assert owner_b.get(f"/api/v1/institutes/current/finance/receipts/{rcpt_id}").status_code == 404

    # 7. Append-only PG trigger protects FeeReceipt & FeeLedgerEntry from UPDATE/DELETE even via ORM
    with rls_tenant_context(inst_a.id):
        with pytest.raises(DatabaseError):
            FeeReceipt.objects.filter(id=rcpt_id).delete()
        with pytest.raises(DatabaseError):
            FeeLedgerEntry.objects.filter(student_profile=sp1).update(debit_amount=Decimal("0.00"))

    # 8. Compensating payment reversal restores exact balance (54,000.00) & blocks double reversal!
    rev = accountant.post(
        f"/api/v1/institutes/current/finance/payments/{pay_id}/reverse",
        {"reason": "Cheque/UPI reference bounced upon bank reconciliation", "idempotency_key": "rev-001"},
        format="json",
    )
    assert rev.status_code == 201, rev.data

    # Repeated reversal with different idempotency_key strictly rejected (409 already_reversed)
    rev2 = accountant.post(
        f"/api/v1/institutes/current/finance/payments/{pay_id}/reverse",
        {"reason": "Duplicate reversal attempt", "idempotency_key": "rev-002"},
        format="json",
    )
    assert rev2.status_code == 409

    ledger_after = accountant.get(f"/api/v1/institutes/current/finance/students/{sp1.id}/ledger")
    assert ledger_after.data["data"]["summary"]["total_paid"] == "0.00"
    assert ledger_after.data["data"]["summary"]["outstanding_balance"] == "54000.00"
    assert ledger_after.data["data"]["summary"]["ledger_reconciled"] is True
    # Original payment preserved in history as REVERSED (never deleted)
    assert ledger_after.data["data"]["payments"][0]["status"] == "REVERSED"

    # Direct PG18 RLS verification on billing_manual_payment
    with connection.cursor() as cur:
        cur.execute("SELECT count(*) FROM billing_manual_payment;")
        assert cur.fetchone()[0] == 0
    assert timezone.now() is not None
