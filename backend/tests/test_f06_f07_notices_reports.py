from __future__ import annotations

from datetime import date

import pytest
from django.db import connection
from rest_framework.test import APIClient

from modules.admissions.models import StudentProfile
from modules.common.context import rls_tenant_context
from modules.notifications.models import NotificationOutboxEvent, UserNotification
from modules.notifications.services import (
    enqueue_notification_event,
    process_outbox_events_for_institute,
    sanitize_lock_screen_payload,
)
from modules.tenants.models import InstituteMembership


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
def test_f06_notices_outbox_audience_revocation_retry_and_lockscreen_redaction(synthetic_world):
    pwd = synthetic_world["password"]
    inst_a = synthetic_world["inst_a"]
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    student_a1 = _auth_client(synthetic_world["student_a1"].email, pwd)
    guardian_v = _auth_client(synthetic_world["guardian_verified"].email, pwd)
    guardian_p = _auth_client(synthetic_world["guardian_pending"].email, pwd)

    # 1. Sensitive lock-screen redaction strips INR balances, marks, emails, and phones
    redacted_fee = sanitize_lock_screen_payload("Your balance is INR 24,500.00 due tomorrow")
    assert "24,500" not in redacted_fee and "INR" not in redacted_fee
    redacted_marks = sanitize_lock_screen_payload("Scored 42 marks in Physics")
    assert "42" not in redacted_marks

    # 2. Deactivate student_a2 membership -> must NEVER receive published notices
    with rls_tenant_context(inst_a.id):
        InstituteMembership.objects.filter(id=synthetic_world["student_a2_mem"].id).update(
            status=InstituteMembership.Status.DEACTIVATED
        )

    # 3. Publish guardian-targeted notice -> ONLY verified guardian receives it; pending guardian excluded!
    n_resp = owner_a.post(
        "/api/v1/institutes/current/notices",
        {
            "title": "Parent Orientation Saturday",
            "body": "Join us at 10 AM for academic calendar review.",
            "category": "ACADEMIC",
            "audience_type": "GUARDIANS",
            "publish_now": True,
        },
        format="json",
    )
    assert n_resp.status_code == 201, n_resp.data

    gv_inbox = guardian_v.get("/api/v1/institutes/current/notices/inbox")
    assert gv_inbox.status_code == 200
    assert any(n["title"] == "Parent Orientation Saturday" for n in gv_inbox.data["data"]["notifications"])
    nid = gv_inbox.data["data"]["notifications"][0]["id"]
    assert guardian_v.post(f"/api/v1/institutes/current/notices/inbox/{nid}/read").status_code == 200

    # Pending guardian gets ZERO items from GUARDIANS notice
    gp_inbox = guardian_p.get("/api/v1/institutes/current/notices/inbox")
    assert gp_inbox.status_code == 200
    assert not any(n["title"] == "Parent Orientation Saturday" for n in gp_inbox.data["data"]["notifications"])

    # 4. Deactivated student_a2 received zero deliveries even for INSTITUTE_ALL notice
    owner_a.post(
        "/api/v1/institutes/current/notices",
        {
            "title": "Campus Open House",
            "body": "Open house scheduled.",
            "audience_type": "INSTITUTE_ALL",
            "publish_now": True,
        },
        format="json",
    )
    with rls_tenant_context(inst_a.id):
        assert not UserNotification.objects.filter(
            recipient_membership_id=synthetic_world["student_a2_mem"].id
        ).exists()

    # 5. Outbox duplicate prevention & retry tracking
    ev = enqueue_notification_event(
        institute_id=inst_a.id,
        event_type=NotificationOutboxEvent.EventType.FEE_DUE_UPCOMING,
        idempotency_key="retry-test-001",
        in_app_title="Upcoming Fee Reminder",
        in_app_body="Installment due soon.",
        push_safe_title="INR 15000 due!",
        push_safe_body="Call +919876543210",
        target_membership_ids=[str(synthetic_world["student_a1_mem"].id)],
    )
    assert "15000" not in ev.push_safe_title
    assert "9876543210" not in ev.push_safe_body

    # Duplicate idempotency_key returns same event (no duplicate outbox row)
    ev_dup = enqueue_notification_event(
        institute_id=inst_a.id,
        event_type=NotificationOutboxEvent.EventType.FEE_DUE_UPCOMING,
        idempotency_key="retry-test-001",
        in_app_title="Dup",
        in_app_body="Dup",
        push_safe_title="Dup",
        push_safe_body="Dup",
    )
    assert ev_dup.id == ev.id

    # Simulate transient failure -> moves to RETRYING, then succeeds on next run
    r_fail = process_outbox_events_for_institute(institute_id=inst_a.id, simulate_failure_event_id=ev.id)
    assert r_fail["retried_events"] == 1
    with rls_tenant_context(inst_a.id):
        ev.refresh_from_db()
        assert ev.status == NotificationOutboxEvent.Status.RETRYING
        ev.next_retry_at = None
        ev.save(update_fields=["next_retry_at"])

    r_ok = process_outbox_events_for_institute(institute_id=inst_a.id)
    assert r_ok["processed_events"] == 1
    assert student_a1.get("/api/v1/institutes/current/notices/inbox").data["data"]["unread_count"] >= 1


@pytest.mark.django_db
def test_f07_reports_branch_scoping_finance_denial_and_csv_formula_protection(synthetic_world):
    pwd = synthetic_world["password"]
    inst_a = synthetic_world["inst_a"]
    owner_a = _auth_client(synthetic_world["owner_a"].email, pwd)
    bm_a1 = _auth_client(synthetic_world["bm_a1"].email, pwd)
    teacher_a = _auth_client(synthetic_world["teacher_a"].email, pwd)
    owner_b = _auth_client(synthetic_world["owner_b"].email, pwd)

    # Create student in Branch A1 with a formula-like name + student in Branch A2
    with rls_tenant_context(inst_a.id):
        StudentProfile.objects.create(
            institute=inst_a,
            membership=synthetic_world["student_a1_mem"],
            primary_branch=synthetic_world["a_b1"],
            admission_number="ADM-REP-A1",
            full_name="=SUM(A1:A5) Student A1",
            contact_email=synthetic_world["student_a1"].email,
            admission_date=date.today(),
        )
        StudentProfile.objects.create(
            institute=inst_a,
            membership=synthetic_world["student_a2_mem"],
            primary_branch=synthetic_world["a_b2"],
            admission_number="ADM-REP-A2",
            full_name="Branch A2 Student",
            contact_email=synthetic_world["student_a2"].email,
            admission_date=date.today(),
        )

    # Owner sees 2 students; Branch Manager A1 sees ONLY 1 (Branch A1) and cannot filter by Branch A2
    o_rep = owner_a.get("/api/v1/institutes/current/reports/enrollment")
    assert o_rep.status_code == 200
    assert o_rep.data["data"]["summary"]["total_students"] == 2

    bm_rep = bm_a1.get("/api/v1/institutes/current/reports/enrollment")
    assert bm_rep.status_code == 200
    assert bm_rep.data["data"]["summary"]["total_students"] == 1
    assert (
        bm_a1.get(
            f"/api/v1/institutes/current/reports/enrollment?branch_id={synthetic_world['a_b2'].id}"
        ).status_code
        == 403
    )

    # Teacher denied finance report & denied CSV export (`reports.export` not granted to teachers)
    assert teacher_a.get("/api/v1/institutes/current/reports/finance").status_code == 403
    assert teacher_a.get("/api/v1/institutes/current/reports/exports/enrollment").status_code == 403
    assert teacher_a.get("/api/v1/institutes/current/reports/exports/finance").status_code == 403

    # Owner CSV export neutralizes spreadsheet formula injection (`=SUM(...)` -> `'=SUM(...)`)
    exp = owner_a.get("/api/v1/institutes/current/reports/exports/enrollment")
    assert exp.status_code == 200
    csv_text = exp.content.decode("utf-8")
    assert "'=SUM(A1:A5) Student A1" in csv_text
    assert ",=SUM(" not in csv_text

    # Institute B export contains ZERO Institute A students
    exp_b = owner_b.get("/api/v1/institutes/current/reports/exports/enrollment")
    assert exp_b.status_code == 200
    assert "ADM-REP-A1" not in exp_b.content.decode("utf-8")

    # Direct PG18 RLS verification on notifications_notice
    with connection.cursor() as cur:
        cur.execute("SELECT count(*) FROM notifications_notice;")
        assert cur.fetchone()[0] == 0
