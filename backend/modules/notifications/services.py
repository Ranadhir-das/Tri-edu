from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status

from modules.academics.models import Batch, BatchEnrollment
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.identity.models import GuardianRelationship
from modules.notifications.models import (
    Notice,
    NotificationOutboxEvent,
    NotificationPreference,
    UserNotification,
)
from modules.tenants.models import Branch, InstituteMembership, Role
from modules.tenants.policies import require_branch_access, require_staff_permission

# Lock-screen redaction strips currency figures, email addresses, phone numbers, and marks
_SENSITIVE_PATTERNS = [
    re.compile(r"(INR|Rs\.?|₹)\s*[\d,]+(?:\.\d{1,2})?", re.IGNORECASE),
    re.compile(r"\b[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}\b"),
    re.compile(r"\+?\d[\d\s-]{8,15}\d"),
    re.compile(r"\b\d{1,3}\s*(%|marks|score)\b", re.IGNORECASE),
]


def sanitize_lock_screen_payload(text: str, fallback: str = "New institute update available. Open app to view.") -> str:
    """Guarantee sensitive balances, marks, emails, and phone numbers never enter push payloads."""
    cleaned = text.strip()
    for pat in _SENSITIVE_PATTERNS:
        if pat.search(cleaned):
            return fallback
    return cleaned[:160] or fallback


def enqueue_notification_event(
    *,
    institute_id: UUID,
    event_type: str,
    idempotency_key: str,
    in_app_title: str,
    in_app_body: str,
    push_safe_title: str,
    push_safe_body: str,
    category: str = Notice.Category.GENERAL,
    deep_link_path: str = "",
    notice_id: UUID | None = None,
    target_membership_ids: list[str] | None = None,
    audience_spec: dict[str, Any] | None = None,
) -> NotificationOutboxEvent:
    """Idempotently enqueue a transactional outbox event inside the caller's DB transaction."""
    safe_title = sanitize_lock_screen_payload(push_safe_title, fallback="Institute Notification")
    safe_body = sanitize_lock_screen_payload(
        push_safe_body, fallback="Open EdTech Platform to view your authorized update."
    )
    with rls_tenant_context(institute_id):
        existing = NotificationOutboxEvent.objects.filter(
            institute_id=institute_id, idempotency_key=idempotency_key
        ).first()
        if existing is not None:
            return existing
        return NotificationOutboxEvent.objects.create(
            institute_id=institute_id,
            event_type=event_type,
            idempotency_key=idempotency_key,
            notice_id=notice_id,
            target_membership_ids=target_membership_ids or [],
            audience_spec=audience_spec or {},
            category=category,
            in_app_title=in_app_title[:180],
            in_app_body=in_app_body,
            push_safe_title=safe_title[:120],
            push_safe_body=safe_body[:180],
            deep_link_path=deep_link_path[:255],
            status=NotificationOutboxEvent.Status.PENDING,
        )


def _resolve_active_audience_membership_ids(
    institute_id: UUID, event: NotificationOutboxEvent
) -> set[UUID]:
    """Resolve currently ACTIVE authorized recipient memberships (excludes revoked/suspended & unverified guardians)."""
    active_mems = InstituteMembership.objects.filter(
        institute_id=institute_id,
        status=InstituteMembership.Status.ACTIVE,
    )
    today = date.today()

    if event.target_membership_ids:
        candidate_ids = [UUID(x) for x in event.target_membership_ids]
        resolved: set[UUID] = set()
        for mem in active_mems.select_related("role").filter(id__in=candidate_ids):
            if mem.role.role_category == Role.Category.GUARDIAN:
                # Re-verify guardian still has at least one VERIFIED, active, date-valid ward link
                has_valid_link = (
                    GuardianRelationship.objects.filter(
                        institute_id=institute_id,
                        guardian_membership=mem,
                        status=GuardianRelationship.Status.VERIFIED,
                        revoked_at__isnull=True,
                        is_restricted=False,
                    )
                    .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
                    .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
                    .exists()
                )
                if not has_valid_link:
                    continue
            resolved.add(mem.id)
        return resolved

    spec = event.audience_spec or {}
    audience = spec.get("audience_type", Notice.AudienceType.INSTITUTE_ALL)
    branch_id = spec.get("branch_id")
    batch_id = spec.get("batch_id")

    if audience == Notice.AudienceType.INSTITUTE_ALL:
        non_guardian = set(
            active_mems.exclude(role__role_category=Role.Category.GUARDIAN).values_list("id", flat=True)
        )
        verified_guardians = set(
            GuardianRelationship.objects.filter(
                institute_id=institute_id,
                guardian_membership__status=InstituteMembership.Status.ACTIVE,
                status=GuardianRelationship.Status.VERIFIED,
                revoked_at__isnull=True,
                is_restricted=False,
            )
            .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
            .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
            .values_list("guardian_membership_id", flat=True)
        )
        return non_guardian | verified_guardians

    if audience == Notice.AudienceType.BRANCH and branch_id:
        b_uuid = UUID(str(branch_id))
        return set(
            active_mems.filter(
                Q(all_branches_access=True) | Q(branch_scopes__branch_id=b_uuid)
            )
            .exclude(role__role_category=Role.Category.GUARDIAN)
            .values_list("id", flat=True)
        )

    if audience == Notice.AudienceType.BATCH and batch_id:
        bt_uuid = UUID(str(batch_id))
        stu_mems = set(
            BatchEnrollment.objects.filter(
                institute_id=institute_id, batch_id=bt_uuid, status=BatchEnrollment.Status.ACTIVE
            ).values_list("student_profile__membership_id", flat=True)
        )
        guard_mems = set(
            GuardianRelationship.objects.filter(
                institute_id=institute_id,
                student_membership_id__in=stu_mems,
                guardian_membership__status=InstituteMembership.Status.ACTIVE,
                status=GuardianRelationship.Status.VERIFIED,
                revoked_at__isnull=True,
                is_restricted=False,
            )
            .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
            .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
            .values_list("guardian_membership_id", flat=True)
        )
        active_stu = set(active_mems.filter(id__in=stu_mems).values_list("id", flat=True))
        return active_stu | guard_mems

    if audience == Notice.AudienceType.TEACHERS:
        qs = active_mems.filter(
            role__role_category__in=[Role.Category.TEACHER, Role.Category.TEACHING_ASSISTANT]
        )
        if branch_id:
            qs = qs.filter(Q(all_branches_access=True) | Q(branch_scopes__branch_id=UUID(str(branch_id))))
        return set(qs.values_list("id", flat=True))

    if audience == Notice.AudienceType.STUDENTS:
        qs = active_mems.filter(role__role_category=Role.Category.STUDENT)
        if branch_id:
            qs = qs.filter(branch_scopes__branch_id=UUID(str(branch_id)))
        return set(qs.values_list("id", flat=True))

    if audience == Notice.AudienceType.GUARDIANS:
        g_qs = (
            GuardianRelationship.objects.filter(
                institute_id=institute_id,
                guardian_membership__status=InstituteMembership.Status.ACTIVE,
                status=GuardianRelationship.Status.VERIFIED,
                revoked_at__isnull=True,
                is_restricted=False,
            )
            .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
            .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
        )
        if branch_id:
            g_qs = g_qs.filter(
                student_membership__student_profile__primary_branch_id=UUID(str(branch_id))
            )
        return set(g_qs.values_list("guardian_membership_id", flat=True))

    if audience == Notice.AudienceType.FINANCE_RECIPIENTS:
        stu_qs = active_mems.filter(role__role_category=Role.Category.STUDENT)
        if branch_id:
            stu_qs = stu_qs.filter(branch_scopes__branch_id=UUID(str(branch_id)))
        stu_ids = set(stu_qs.values_list("id", flat=True))
        guard_ids = set(
            GuardianRelationship.objects.filter(
                institute_id=institute_id,
                student_membership_id__in=stu_ids,
                guardian_membership__status=InstituteMembership.Status.ACTIVE,
                status=GuardianRelationship.Status.VERIFIED,
                revoked_at__isnull=True,
                is_restricted=False,
            )
            .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
            .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
            .values_list("guardian_membership_id", flat=True)
        )
        return stu_ids | guard_ids

    return set()


@transaction.atomic
def process_outbox_events_for_institute(
    *, institute_id: UUID, simulate_failure_event_id: UUID | None = None
) -> dict[str, int]:
    """Process due PENDING/RETRYING outbox events idempotently for a single tenant.

    Safe project-local transactional outbox processor (distributed Valkey/Celery delivery
    is documented for container/production environments and not claimed verified locally).
    """
    now = timezone.now()
    processed = 0
    retried = 0
    failed = 0
    delivered_rows = 0

    with rls_tenant_context(institute_id):
        # First auto-publish any SCHEDULED notices whose scheduled_for <= now
        due_notices = list(
            Notice.objects.select_for_update().filter(
                institute_id=institute_id,
                status=Notice.Status.SCHEDULED,
                scheduled_for__lte=now,
            )
        )
        for notice in due_notices:
            notice.status = Notice.Status.PUBLISHED
            notice.published_at = now
            notice.save(update_fields=["status", "published_at", "updated_at"])
            enqueue_notification_event(
                institute_id=institute_id,
                event_type=NotificationOutboxEvent.EventType.NOTICE_PUBLISHED,
                idempotency_key=f"notice-pub-{notice.id}",
                in_app_title=notice.title,
                in_app_body=notice.body,
                push_safe_title=f"New {notice.get_category_display()} Notice",
                push_safe_body="A new notice has been posted by your institute.",
                category=notice.category,
                deep_link_path=f"/notices/{notice.id}",
                notice_id=notice.id,
                audience_spec={
                    "audience_type": notice.audience_type,
                    "branch_id": str(notice.target_branch_id) if notice.target_branch_id else None,
                    "batch_id": str(notice.target_batch_id) if notice.target_batch_id else None,
                },
            )

        events = list(
            NotificationOutboxEvent.objects.select_for_update()
            .filter(
                institute_id=institute_id,
                status__in=[
                    NotificationOutboxEvent.Status.PENDING,
                    NotificationOutboxEvent.Status.RETRYING,
                ],
            )
            .filter(Q(next_retry_at__isnull=True) | Q(next_retry_at__lte=now))
            .order_by("created_at")[:50]
        )

        for ev in events:
            ev.attempt_count += 1
            try:
                if simulate_failure_event_id is not None and ev.id == simulate_failure_event_id:
                    raise RuntimeError("Simulated transient delivery error")

                recipients = _resolve_active_audience_membership_ids(institute_id, ev)
                prefs = {
                    p.membership_id: p
                    for p in NotificationPreference.objects.filter(
                        institute_id=institute_id, membership_id__in=recipients
                    )
                }

                for recip_id in recipients:
                    pref = prefs.get(recip_id)
                    if pref is not None:
                        if not pref.in_app_enabled:
                            continue
                        if ev.category in (pref.muted_categories or []):
                            continue
                    _, created = UserNotification.objects.get_or_create(
                        institute_id=institute_id,
                        outbox_event=ev,
                        recipient_membership_id=recip_id,
                        defaults={
                            "notice_id": ev.notice_id,
                            "category": ev.category,
                            "title": ev.in_app_title,
                            "body": ev.in_app_body,
                            "push_safe_preview": ev.push_safe_body,
                            "deep_link_path": ev.deep_link_path,
                        },
                    )
                    if created:
                        delivered_rows += 1

                ev.status = NotificationOutboxEvent.Status.PROCESSED
                ev.processed_at = now
                ev.last_error = ""
                ev.next_retry_at = None
                ev.save(
                    update_fields=[
                        "attempt_count",
                        "status",
                        "processed_at",
                        "last_error",
                        "next_retry_at",
                        "updated_at",
                    ]
                )
                processed += 1
            except Exception as exc:
                ev.last_error = str(exc)[:500]
                if ev.attempt_count >= ev.max_attempts:
                    ev.status = NotificationOutboxEvent.Status.FAILED
                    ev.next_retry_at = None
                    failed += 1
                else:
                    ev.status = NotificationOutboxEvent.Status.RETRYING
                    ev.next_retry_at = now + timedelta(minutes=2 * ev.attempt_count)
                    retried += 1
                ev.save(
                    update_fields=[
                        "attempt_count",
                        "status",
                        "last_error",
                        "next_retry_at",
                        "updated_at",
                    ]
                )

    return {
        "processed_events": processed,
        "retried_events": retried,
        "failed_events": failed,
        "delivered_inbox_items": delivered_rows,
    }


# ---------------- NOTICE CRUD & LIFECYCLE ---------------- #


@transaction.atomic
def create_notice(
    *,
    ctx: RequestContext,
    title: str,
    body: str,
    category: str = Notice.Category.GENERAL,
    audience_type: str = Notice.AudienceType.INSTITUTE_ALL,
    target_branch_id: UUID | None = None,
    target_batch_id: UUID | None = None,
    publish_now: bool = False,
    scheduled_for: datetime | None = None,
) -> Notice:
    assert ctx.institute is not None
    require_staff_permission(ctx, "notifications.manage")

    if audience_type == Notice.AudienceType.INSTITUTE_ALL and not ctx.all_branches_access:
        raise DomainError(
            "Branch-scoped staff cannot publish institute-wide notices; target your branch or batch.",
            code="branch_scope_denied",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    with rls_tenant_context(ctx.institute.id):
        branch = None
        batch = None
        if target_branch_id is not None:
            require_branch_access(ctx, target_branch_id)
            branch = Branch.objects.filter(institute=ctx.institute, id=target_branch_id).first()
            if branch is None:
                raise DomainError("Target branch not found.", code="validation_error")
        if target_batch_id is not None:
            batch = Batch.objects.filter(institute=ctx.institute, id=target_batch_id).first()
            if batch is None:
                raise DomainError("Target batch not found.", code="validation_error")
            require_branch_access(ctx, batch.branch_id)
            branch = batch.branch

        if audience_type == Notice.AudienceType.BRANCH and branch is None:
            raise DomainError("target_branch_id is required for BRANCH notices.", code="validation_error")
        if audience_type == Notice.AudienceType.BATCH and batch is None:
            raise DomainError("target_batch_id is required for BATCH notices.", code="validation_error")

        now = timezone.now()
        if publish_now:
            status_val = Notice.Status.PUBLISHED
            pub_at = now
        elif scheduled_for is not None:
            status_val = Notice.Status.SCHEDULED
            pub_at = None
        else:
            status_val = Notice.Status.DRAFT
            pub_at = None

        notice = Notice.objects.create(
            institute=ctx.institute,
            title=title.strip(),
            body=body.strip(),
            category=category,
            audience_type=audience_type,
            target_branch=branch,
            target_batch=batch,
            status=status_val,
            scheduled_for=scheduled_for,
            published_at=pub_at,
            created_by=ctx.user,
        )

        if publish_now:
            enqueue_notification_event(
                institute_id=ctx.institute.id,
                event_type=NotificationOutboxEvent.EventType.NOTICE_PUBLISHED,
                idempotency_key=f"notice-pub-{notice.id}",
                in_app_title=notice.title,
                in_app_body=notice.body,
                push_safe_title=f"New {notice.get_category_display()} Notice",
                push_safe_body="A new notice was published by your institute.",
                category=notice.category,
                deep_link_path=f"/notices/{notice.id}",
                notice_id=notice.id,
                audience_spec={
                    "audience_type": notice.audience_type,
                    "branch_id": str(branch.id) if branch else None,
                    "batch_id": str(batch.id) if batch else None,
                },
            )
            # Process synchronously in local single-process mode so inbox updates immediately
            process_outbox_events_for_institute(institute_id=ctx.institute.id)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="notifications.notice.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Notice",
        target_id=notice.id,
        metadata={"status": notice.status, "audience_type": notice.audience_type},
        ip_address=ctx.ip_address,
    )
    return notice


@transaction.atomic
def publish_or_archive_notice(*, ctx: RequestContext, notice_id: UUID, action: str) -> Notice:
    assert ctx.institute is not None
    require_staff_permission(ctx, "notifications.manage")

    with rls_tenant_context(ctx.institute.id):
        notice = (
            Notice.objects.select_for_update()
            .filter(institute=ctx.institute, id=notice_id)
            .first()
        )
        if notice is None:
            raise DomainError("Notice not found.", code="resource_not_found", status_code=404)
        if notice.target_branch_id:
            require_branch_access(ctx, notice.target_branch_id)

        if action == "publish":
            if notice.status not in {Notice.Status.DRAFT, Notice.Status.SCHEDULED}:
                raise DomainError(f"Cannot publish notice in status {notice.status}.", code="invalid_state_transition")
            notice.status = Notice.Status.PUBLISHED
            notice.published_at = timezone.now()
            notice.save(update_fields=["status", "published_at", "updated_at"])
            enqueue_notification_event(
                institute_id=ctx.institute.id,
                event_type=NotificationOutboxEvent.EventType.NOTICE_PUBLISHED,
                idempotency_key=f"notice-pub-{notice.id}",
                in_app_title=notice.title,
                in_app_body=notice.body,
                push_safe_title=f"New {notice.get_category_display()} Notice",
                push_safe_body="A new notice was published by your institute.",
                category=notice.category,
                deep_link_path=f"/notices/{notice.id}",
                notice_id=notice.id,
                audience_spec={
                    "audience_type": notice.audience_type,
                    "branch_id": str(notice.target_branch_id) if notice.target_branch_id else None,
                    "batch_id": str(notice.target_batch_id) if notice.target_batch_id else None,
                },
            )
            process_outbox_events_for_institute(institute_id=ctx.institute.id)
        elif action == "archive":
            notice.status = Notice.Status.ARCHIVED
            notice.save(update_fields=["status", "updated_at"])
        else:
            raise DomainError("Unsupported notice action.", code="validation_error")

    return notice
