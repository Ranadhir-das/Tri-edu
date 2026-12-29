from __future__ import annotations

from datetime import date
from uuid import UUID

from django.db.models import Q

from modules.academics.models import BatchEnrollment, ClassSession
from modules.admissions.models import StudentProfile
from modules.attendance.models import StudentAttendanceRecord
from modules.billing.models import FeeReceipt
from modules.identity.models import GuardianRelationship
from modules.notifications.models import Notice, NotificationOutboxEvent
from modules.notifications.services import enqueue_notification_event
from modules.tenants.models import InstituteMembership


def _verified_guardian_membership_ids(institute_id: UUID, student_membership_id: UUID) -> list[str]:
    today = date.today()
    ids = (
        GuardianRelationship.objects.filter(
            institute_id=institute_id,
            student_membership_id=student_membership_id,
            guardian_membership__status=InstituteMembership.Status.ACTIVE,
            status=GuardianRelationship.Status.VERIFIED,
            revoked_at__isnull=True,
            is_restricted=False,
        )
        .filter(Q(effective_from__isnull=True) | Q(effective_from__lte=today))
        .filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
        .values_list("guardian_membership_id", flat=True)
    )
    return [str(x) for x in ids]


def emit_admission_completed(student: StudentProfile) -> None:
    enqueue_notification_event(
        institute_id=student.institute_id,
        event_type=NotificationOutboxEvent.EventType.ADMISSION_COMPLETED,
        idempotency_key=f"admission-done-{student.id}",
        in_app_title="Admission Confirmed",
        in_app_body=f"Welcome {student.full_name}. Your admission number is {student.admission_number}.",
        push_safe_title="Admission Confirmed",
        push_safe_body="Your institute admission has been completed. Open app for details.",
        category=Notice.Category.ACADEMIC,
        deep_link_path="/(student)/today",
        target_membership_ids=[str(student.membership_id)],
    )


def emit_guardian_verified(rel: GuardianRelationship) -> None:
    enqueue_notification_event(
        institute_id=rel.institute_id,
        event_type=NotificationOutboxEvent.EventType.GUARDIAN_VERIFIED,
        idempotency_key=f"guardian-verified-{rel.id}",
        in_app_title="Guardian Access Verified",
        in_app_body="Your guardian relationship has been verified by the institute.",
        push_safe_title="Guardian Access Verified",
        push_safe_body="Your guardian account link is now verified. Open app to view updates.",
        category=Notice.Category.GENERAL,
        deep_link_path="/(guardian)/home",
        target_membership_ids=[str(rel.guardian_membership_id)],
    )


def emit_session_schedule_change(session: ClassSession, *, cancelled: bool, reason: str) -> None:
    stu_mems = list(
        BatchEnrollment.objects.filter(
            institute_id=session.institute_id,
            batch_id=session.batch_id,
            status=BatchEnrollment.Status.ACTIVE,
        ).values_list("student_profile__membership_id", flat=True)
    )
    targets = {str(session.effective_teacher_membership_id)} | {str(m) for m in stu_mems}
    for sm in stu_mems:
        targets.update(_verified_guardian_membership_ids(session.institute_id, sm))

    ev_type = (
        NotificationOutboxEvent.EventType.SESSION_CANCELLED
        if cancelled
        else NotificationOutboxEvent.EventType.SESSION_RESCHEDULED
    )
    label = "Class Cancelled" if cancelled else "Class Rescheduled"
    enqueue_notification_event(
        institute_id=session.institute_id,
        event_type=ev_type,
        idempotency_key=f"session-{ev_type.lower()}-{session.id}-{session.reschedule_count}",
        in_app_title=f"{label}: {session.batch.name}",
        in_app_body=f"{session.subject.name} class update ({reason or 'Schedule updated'}).",
        push_safe_title=label,
        push_safe_body="A scheduled class has been updated. Open app to check timetable.",
        category=Notice.Category.ACADEMIC,
        deep_link_path="/(student)/classes",
        target_membership_ids=sorted(targets),
    )


def emit_student_absence_alerts(absent_records: list[StudentAttendanceRecord]) -> None:
    for rec in absent_records:
        targets = [str(rec.student_profile.membership_id)] + _verified_guardian_membership_ids(
            rec.institute_id, rec.student_profile.membership_id
        )
        enqueue_notification_event(
            institute_id=rec.institute_id,
            event_type=NotificationOutboxEvent.EventType.STUDENT_ABSENT,
            idempotency_key=f"student-absent-{rec.id}",
            in_app_title="Absence Recorded",
            in_app_body=f"{rec.student_profile.full_name} was marked absent for a class session.",
            push_safe_title="Attendance Update",
            push_safe_body="An attendance update has been posted. Open app to review.",
            category=Notice.Category.ATTENDANCE,
            deep_link_path="/(guardian)/attendance",
            target_membership_ids=targets,
        )


def emit_payment_receipt_issued(receipt: FeeReceipt) -> None:
    targets = [str(receipt.student_profile.membership_id)] + _verified_guardian_membership_ids(
        receipt.institute_id, receipt.student_profile.membership_id
    )
    enqueue_notification_event(
        institute_id=receipt.institute_id,
        event_type=NotificationOutboxEvent.EventType.PAYMENT_RECEIPT_ISSUED,
        idempotency_key=f"receipt-issued-{receipt.id}",
        in_app_title=f"Fee Receipt Issued ({receipt.receipt_number})",
        in_app_body=f"Manual fee receipt {receipt.receipt_number} is now available in your fee ledger.",
        push_safe_title="Fee Receipt Available",
        push_safe_body="A new fee payment receipt has been issued. Open app to view.",
        category=Notice.Category.FINANCE,
        deep_link_path=f"/finance/receipts/{receipt.id}",
        target_membership_ids=targets,
    )


def emit_assignment_published(assignment: object) -> None:
    inst_id = assignment.institute_id  # type: ignore[attr-defined]
    batch_id = assignment.batch_id  # type: ignore[attr-defined]
    stu_mems = list(
        BatchEnrollment.objects.filter(
            institute_id=inst_id,
            batch_id=batch_id,
            status=BatchEnrollment.Status.ACTIVE,
        ).values_list("student_profile__membership_id", flat=True)
    )
    targets = {str(m) for m in stu_mems}
    for sm in stu_mems:
        targets.update(_verified_guardian_membership_ids(inst_id, sm))
    enqueue_notification_event(
        institute_id=inst_id,
        event_type=NotificationOutboxEvent.EventType.ASSIGNMENT_PUBLISHED,
        idempotency_key=f"assignment-published-{assignment.id}",  # type: ignore[attr-defined]
        in_app_title=f"New Homework: {assignment.title}",  # type: ignore[attr-defined]
        in_app_body=f"New assignment posted for {assignment.batch.name}. Check due date and instructions.",  # type: ignore[attr-defined]
        push_safe_title="New Homework Assigned",
        push_safe_body="A new homework assignment has been published. Open app to view details.",
        category=Notice.Category.ACADEMIC,
        deep_link_path="/(student)/learn",
        target_membership_ids=sorted(targets),
    )


def emit_submission_event(
    *,
    submission: object,
    event_type: str,
    idempotency_key: str,
    in_app_title: str,
    in_app_body: str,
    push_safe_title: str,
    push_safe_body: str,
    include_guardians: bool = True,
) -> None:
    inst_id = submission.institute_id  # type: ignore[attr-defined]
    stu_mem_id = submission.student_profile.membership_id  # type: ignore[attr-defined]
    targets = [str(stu_mem_id)]
    if include_guardians:
        targets += _verified_guardian_membership_ids(inst_id, stu_mem_id)
    enqueue_notification_event(
        institute_id=inst_id,
        event_type=event_type,
        idempotency_key=idempotency_key,
        in_app_title=in_app_title,
        in_app_body=in_app_body,
        push_safe_title=push_safe_title,
        push_safe_body=push_safe_body,
        category=Notice.Category.ACADEMIC,
        deep_link_path="/(student)/learn",
        target_membership_ids=targets,
    )


def emit_result_published_event(
    *,
    institute_id: UUID,
    student_membership_id: UUID,
    result_id: UUID,
    exam_title: str,
    is_revision: bool = False,
) -> None:
    targets = [str(student_membership_id)] + _verified_guardian_membership_ids(
        institute_id, student_membership_id
    )
    ev_type = (
        NotificationOutboxEvent.EventType.RESULT_REVISED
        if is_revision
        else NotificationOutboxEvent.EventType.RESULT_PUBLISHED
    )
    label = "Result Updated" if is_revision else "Result Published"
    # Strictly exclude marks/scores from lock-screen push_safe_body!
    enqueue_notification_event(
        institute_id=institute_id,
        event_type=ev_type,
        idempotency_key=f"result-{'rev' if is_revision else 'pub'}-{result_id}-{timezone_stamp()}",
        in_app_title=f"{label}: {exam_title}",
        in_app_body=f"Your published assessment result for {exam_title} is ready to view.",
        push_safe_title=label,
        push_safe_body="An assessment result update is available. Open app to view securely.",
        category=Notice.Category.ACADEMIC,
        deep_link_path="/(student)/results",
        target_membership_ids=targets,
    )


def emit_live_class_event(
    *,
    institute_id: UUID,
    batch_id: UUID,
    room_id: UUID,
    room_title: str,
    started: bool,
    reason: str = "",
) -> None:
    """Emit lock-screen-safe live classroom lifecycle notifications (zero tokens or PII)."""
    stu_mems = list(
        BatchEnrollment.objects.filter(
            institute_id=institute_id,
            batch_id=batch_id,
            status=BatchEnrollment.Status.ACTIVE,
        ).values_list("student_profile__membership_id", flat=True)
    )
    targets = {str(m) for m in stu_mems}
    if not started:
        for sm in stu_mems:
            targets.update(_verified_guardian_membership_ids(institute_id, sm))

    if not targets:
        return
    ev_type = (
        NotificationOutboxEvent.EventType.LIVE_CLASS_STARTED
        if started
        else NotificationOutboxEvent.EventType.LIVE_CLASS_CANCELLED
    )
    label = "Live Class Started" if started else "Live Class Cancelled"
    body = (
        f"Live classroom '{room_title}' is now open for enrolled students."
        if started
        else f"Live classroom '{room_title}' was cancelled ({reason or 'Schedule updated'})."
    )
    enqueue_notification_event(
        institute_id=institute_id,
        event_type=ev_type,
        idempotency_key=f"live-room-{'started' if started else 'cancelled'}-{room_id}",
        in_app_title=f"{label}: {room_title}",
        in_app_body=body,
        push_safe_title=label,
        push_safe_body="A scheduled live classroom status has changed. Open app for details.",
        category=Notice.Category.ACADEMIC,
        deep_link_path="/(student)/classes",
        target_membership_ids=sorted(targets),
    )


def timezone_stamp() -> str:
    from django.utils import timezone

    return timezone.now().strftime("%Y%m%d%H%M%S%f")
