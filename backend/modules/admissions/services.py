from __future__ import annotations

import csv
import io
from datetime import date, datetime
from typing import Any
from uuid import UUID

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status

from modules.admissions.models import (
    Enquiry,
    EnquiryActivity,
    GuardianVerificationEvent,
    StudentAdmissionHistory,
    StudentAdmissionSequence,
    StudentImportJob,
    StudentImportRow,
    StudentProfile,
)
from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import RequestContext, rls_tenant_context
from modules.common.csv_utils import render_safe_csv
from modules.common.exceptions import DomainError
from modules.identity.models import AccountInvitation, GuardianRelationship, User
from modules.identity.tokens import generate_opaque_token, hash_token
from modules.tenants.models import Branch, BranchScope, InstituteMembership, Role
from modules.tenants.policies import require_branch_access, require_staff_permission
from modules.tenants.selectors import get_active_subscription
from modules.tenants.services import seed_institute_roles

MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024  # 2 MiB
MAX_IMPORT_ROWS = 500
REQUIRED_IMPORT_COLUMNS = ("full_name", "email", "branch_code")
IMPORT_TEMPLATE_COLUMNS = (
    "full_name",
    "email",
    "branch_code",
    "phone",
    "admission_number",
    "date_of_birth",
    "admission_date",
    "academic_year_label",
    "guardian_name",
    "guardian_email",
    "guardian_phone",
    "guardian_relationship",
)

ENQUIRY_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    Enquiry.Status.NEW: {
        Enquiry.Status.CONTACTED,
        Enquiry.Status.COUNSELLING_SCHEDULED,
        Enquiry.Status.INTERESTED,
        Enquiry.Status.ADMISSION_PENDING,
        Enquiry.Status.CONVERTED,
        Enquiry.Status.CLOSED,
    },
    Enquiry.Status.CONTACTED: {
        Enquiry.Status.COUNSELLING_SCHEDULED,
        Enquiry.Status.INTERESTED,
        Enquiry.Status.ADMISSION_PENDING,
        Enquiry.Status.CONVERTED,
        Enquiry.Status.CLOSED,
    },
    Enquiry.Status.COUNSELLING_SCHEDULED: {
        Enquiry.Status.CONTACTED,
        Enquiry.Status.INTERESTED,
        Enquiry.Status.ADMISSION_PENDING,
        Enquiry.Status.CONVERTED,
        Enquiry.Status.CLOSED,
    },
    Enquiry.Status.INTERESTED: {
        Enquiry.Status.COUNSELLING_SCHEDULED,
        Enquiry.Status.ADMISSION_PENDING,
        Enquiry.Status.CONVERTED,
        Enquiry.Status.CLOSED,
    },
    Enquiry.Status.ADMISSION_PENDING: {
        Enquiry.Status.INTERESTED,
        Enquiry.Status.CONVERTED,
        Enquiry.Status.CLOSED,
    },
    Enquiry.Status.CONVERTED: set(),  # Terminal state — cannot revert or double-convert
    Enquiry.Status.CLOSED: set(),  # Reopen via explicit reopen_enquiry() with reason + audit
}


def _next_admission_number(institute_id: UUID, year: int) -> str:
    seq, _ = StudentAdmissionSequence.objects.select_for_update().get_or_create(
        institute_id=institute_id, defaults={"last_number": 0}
    )
    seq.last_number += 1
    seq.save(update_fields=["last_number"])
    return f"ADM-{year}-{seq.last_number:04d}"


def _get_or_seed_role(institute_id: UUID, role_code: str) -> Role:
    role = Role.objects.filter(institute_id=institute_id, code=role_code, is_active=True).first()
    if role is not None:
        return role
    from modules.tenants.models import Institute

    inst = Institute.objects.get(id=institute_id)
    roles = seed_institute_roles(inst)
    return roles[role_code]


# ---------------- ENQUIRY WORKFLOWS ---------------- #


@transaction.atomic
def create_enquiry(
    *,
    ctx: RequestContext,
    interested_branch_id: UUID,
    student_name: str,
    student_email: str = "",
    student_phone: str = "",
    guardian_name: str = "",
    guardian_phone: str = "",
    guardian_email: str = "",
    source: str = Enquiry.Source.WALK_IN,
    interested_course_name: str = "",
    interested_course_id: UUID | None = None,
    assigned_to_id: UUID | None = None,
    next_follow_up_date: date | None = None,
    notes: str = "",
) -> Enquiry:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")
    require_branch_access(ctx, interested_branch_id)

    with rls_tenant_context(ctx.institute.id):
        branch = Branch.objects.filter(
            institute=ctx.institute, id=interested_branch_id, status=Branch.Status.ACTIVE
        ).first()
        if branch is None:
            raise DomainError(
                "Selected branch does not exist or is inactive.",
                code="validation_error",
                field_errors={"interested_branch_id": ["Invalid or inactive branch."]},
            )
        assigned_mem = None
        if assigned_to_id is not None:
            assigned_mem = InstituteMembership.objects.filter(
                institute=ctx.institute,
                id=assigned_to_id,
                status=InstituteMembership.Status.ACTIVE,
            ).first()
            if assigned_mem is None:
                raise DomainError(
                    "Assigned staff member was not found in this institute.",
                    code="validation_error",
                    field_errors={"assigned_to_id": ["Invalid staff membership."]},
                )

        enquiry = Enquiry.objects.create(
            institute=ctx.institute,
            interested_branch=branch,
            assigned_to=assigned_mem,
            student_name=student_name.strip(),
            student_email=student_email.strip().lower(),
            student_phone=student_phone.strip(),
            guardian_name=guardian_name.strip(),
            guardian_phone=guardian_phone.strip(),
            guardian_email=guardian_email.strip().lower(),
            source=source,
            interested_course_name=interested_course_name.strip(),
            interested_course_id=interested_course_id,
            status=Enquiry.Status.NEW,
            next_follow_up_date=next_follow_up_date,
            notes=notes.strip(),
            created_by=ctx.user,
        )
        EnquiryActivity.objects.create(
            institute=ctx.institute,
            enquiry=enquiry,
            actor=ctx.user,
            event_type=EnquiryActivity.EventType.CREATED,
            new_status=Enquiry.Status.NEW,
            follow_up_date=next_follow_up_date,
            note=notes.strip(),
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.enquiry.created",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Enquiry",
        target_id=enquiry.id,
        metadata={"branch_code": branch.code, "source": enquiry.source},
        ip_address=ctx.ip_address,
    )
    return enquiry


@transaction.atomic
def update_enquiry(
    *,
    ctx: RequestContext,
    enquiry_id: UUID,
    data: dict[str, Any],
) -> Enquiry:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    with rls_tenant_context(ctx.institute.id):
        enquiry = (
            Enquiry.objects.select_for_update()
            .filter(institute=ctx.institute, id=enquiry_id)
            .first()
        )
        if enquiry is None:
            raise DomainError(
                "Enquiry not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        require_branch_access(ctx, enquiry.interested_branch_id)

        old_status = enquiry.status
        new_status = data.get("status", old_status)
        if new_status != old_status:
            if new_status == Enquiry.Status.CONVERTED:
                raise DomainError(
                    "Use the dedicated enquiry conversion workflow to convert an enquiry to a student.",
                    code="validation_error",
                )
            allowed = ENQUIRY_ALLOWED_TRANSITIONS.get(old_status, set())
            if new_status not in allowed:
                raise DomainError(
                    f"Cannot transition enquiry from {old_status} to {new_status}.",
                    code="invalid_state_transition",
                )
            enquiry.status = new_status
            if new_status == Enquiry.Status.CLOSED:
                enquiry.closed_reason = str(data.get("closed_reason", "")).strip() or "Closed by staff"

        if "interested_branch_id" in data and data["interested_branch_id"] is not None:
            new_branch_id = data["interested_branch_id"]
            require_branch_access(ctx, new_branch_id)
            branch = Branch.objects.filter(
                institute=ctx.institute, id=new_branch_id, status=Branch.Status.ACTIVE
            ).first()
            if branch is None:
                raise DomainError("Target branch is invalid or inactive.", code="validation_error")
            enquiry.interested_branch = branch

        if "assigned_to_id" in data:
            aid = data["assigned_to_id"]
            if aid is None:
                enquiry.assigned_to = None
            else:
                mem = InstituteMembership.objects.filter(
                    institute=ctx.institute, id=aid, status=InstituteMembership.Status.ACTIVE
                ).first()
                if mem is None:
                    raise DomainError("Assigned staff member not found.", code="validation_error")
                enquiry.assigned_to = mem

        for field in (
            "student_name",
            "student_email",
            "student_phone",
            "guardian_name",
            "guardian_phone",
            "guardian_email",
            "source",
            "interested_course_name",
            "interested_course_id",
            "next_follow_up_date",
            "notes",
            "closed_reason",
        ):
            if field in data:
                val = data[field]
                if isinstance(val, str):
                    val = val.strip().lower() if "email" in field else val.strip()
                setattr(enquiry, field, val)

        enquiry.save()

        follow_up_note = str(data.get("follow_up_note", "")).strip()
        if new_status != old_status or follow_up_note or "next_follow_up_date" in data:
            EnquiryActivity.objects.create(
                institute=ctx.institute,
                enquiry=enquiry,
                actor=ctx.user,
                event_type=(
                    EnquiryActivity.EventType.STATUS_CHANGED
                    if new_status != old_status
                    else EnquiryActivity.EventType.FOLLOW_UP
                ),
                previous_status=old_status,
                new_status=enquiry.status,
                follow_up_date=enquiry.next_follow_up_date,
                note=follow_up_note or enquiry.closed_reason,
            )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.enquiry.updated",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Enquiry",
        target_id=enquiry.id,
        metadata={"previous_status": old_status, "new_status": enquiry.status},
        ip_address=ctx.ip_address,
    )
    return enquiry


@transaction.atomic
def reopen_enquiry(*, ctx: RequestContext, enquiry_id: UUID, reason: str) -> Enquiry:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")
    clean_reason = reason.strip()
    if len(clean_reason) < 3:
        raise DomainError(
            "A clear reason is required to reopen a closed enquiry.",
            code="validation_error",
            field_errors={"reason": ["Provide a reason (at least 3 characters)."]},
        )

    with rls_tenant_context(ctx.institute.id):
        enquiry = (
            Enquiry.objects.select_for_update()
            .filter(institute=ctx.institute, id=enquiry_id)
            .first()
        )
        if enquiry is None:
            raise DomainError(
                "Enquiry not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        require_branch_access(ctx, enquiry.interested_branch_id)
        if enquiry.status != Enquiry.Status.CLOSED:
            raise DomainError(
                "Only CLOSED enquiries can be reopened.",
                code="invalid_state_transition",
            )
        enquiry.status = Enquiry.Status.CONTACTED
        enquiry.closed_reason = ""
        enquiry.reopened_count += 1
        enquiry.save(update_fields=["status", "closed_reason", "reopened_count", "updated_at"])

        EnquiryActivity.objects.create(
            institute=ctx.institute,
            enquiry=enquiry,
            actor=ctx.user,
            event_type=EnquiryActivity.EventType.REOPENED,
            previous_status=Enquiry.Status.CLOSED,
            new_status=Enquiry.Status.CONTACTED,
            note=clean_reason,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.enquiry.reopened",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="Enquiry",
        target_id=enquiry.id,
        reason=clean_reason,
        ip_address=ctx.ip_address,
    )
    return enquiry


# ---------------- STUDENT REGISTRATION & CONVERSION ---------------- #


def _register_student_inner(
    *,
    ctx: RequestContext,
    branch: Branch,
    full_name: str,
    email: str,
    phone: str = "",
    date_of_birth: date | None = None,
    admission_date: date | None = None,
    admission_number: str = "",
    academic_year_label: str = "",
    academic_year_id: UUID | None = None,
    primary_course_id: UUID | None = None,
    notes: str = "",
    source_enquiry: Enquiry | None = None,
    history_event_type: str = StudentAdmissionHistory.EventType.ADMITTED,
    send_invite: bool = True,
) -> tuple[StudentProfile, str | None]:
    assert ctx.institute is not None
    clean_email = email.strip().lower()
    clean_name = full_name.strip()
    adm_date = admission_date or date.today()

    # Check manual student quota
    sub = get_active_subscription(ctx.institute.id)
    if sub is not None:
        active_students = StudentProfile.objects.filter(
            institute=ctx.institute, status=StudentProfile.Status.ACTIVE
        ).count()
        if active_students >= sub.max_students:
            raise DomainError(
                f"Institute student quota exceeded (limit: {sub.max_students}).",
                code="quota_exceeded",
                status_code=status.HTTP_403_FORBIDDEN,
            )

    student_role = _get_or_seed_role(ctx.institute.id, "STUDENT")

    # Identity separation rule: look up global User WITHOUT revealing or merging another institute's data.
    # Never overwrite an existing global user's name/password/phone from another institute's admission form.
    user = User.objects.filter(email__iexact=clean_email).first()
    if user is None:
        user = User.objects.create_user(
            email=clean_email,
            password=None,
            full_name=clean_name,
            phone_e164=None,  # Keep institute contact phone on StudentProfile to avoid cross-tenant phone collision
            is_active=True,
        )

    # Reject duplicate student membership within THIS institute only
    existing_mem = InstituteMembership.objects.filter(
        institute=ctx.institute,
        user=user,
        role__role_category=Role.Category.STUDENT,
        status__in=[
            InstituteMembership.Status.INVITED,
            InstituteMembership.Status.ACTIVE,
            InstituteMembership.Status.SUSPENDED,
        ],
    ).first()
    if existing_mem is not None or StudentProfile.objects.filter(
        institute=ctx.institute, contact_email__iexact=clean_email
    ).exists():
        raise DomainError(
            "A student with this email is already registered in this institute.",
            code="duplicate_student",
            field_errors={"email": ["Student email already exists in this institute."]},
        )

    adm_no = admission_number.strip().upper() or _next_admission_number(ctx.institute.id, adm_date.year)
    if StudentProfile.objects.filter(institute=ctx.institute, admission_number__iexact=adm_no).exists():
        raise DomainError(
            "This admission number is already assigned in this institute.",
            code="validation_error",
            field_errors={"admission_number": ["Admission number must be unique per institute."]},
        )

    membership = InstituteMembership.objects.create(
        institute=ctx.institute,
        user=user,
        role=student_role,
        all_branches_access=False,
        status=InstituteMembership.Status.ACTIVE,
        member_code=adm_no,
        invited_by=ctx.user,
        joined_at=timezone.now(),
    )
    BranchScope.objects.create(institute=ctx.institute, membership=membership, branch=branch)

    try:
        profile = StudentProfile.objects.create(
            institute=ctx.institute,
            membership=membership,
            primary_branch=branch,
            admission_number=adm_no,
            full_name=clean_name,
            contact_email=clean_email,
            contact_phone=phone.strip(),
            date_of_birth=date_of_birth,
            admission_date=adm_date,
            academic_year_label=academic_year_label.strip(),
            academic_year_id=academic_year_id,
            primary_course_id=primary_course_id,
            status=StudentProfile.Status.ACTIVE,
            source_enquiry=source_enquiry,
            notes=notes.strip(),
            admitted_by=ctx.user,
        )
    except IntegrityError as exc:
        raise DomainError(
            "Could not register student due to a duplicate identifier.",
            code="duplicate_student",
        ) from exc

    StudentAdmissionHistory.objects.create(
        institute=ctx.institute,
        student_profile=profile,
        actor=ctx.user,
        event_type=history_event_type,
        details={
            "admission_number": profile.admission_number,
            "branch_code": branch.code,
            "source_enquiry_id": str(source_enquiry.id) if source_enquiry else None,
        },
    )

    invite_token: str | None = None
    if send_invite and not user.has_usable_password():
        invite_token = generate_opaque_token(32)
        AccountInvitation.objects.create(
            institute=ctx.institute,
            email=clean_email,
            full_name=clean_name,
            role=student_role,
            all_branches_access=False,
            branch_ids=[str(branch.id)],
            token_hash=hash_token(invite_token),
            invited_by=ctx.user,
            status=AccountInvitation.Status.PENDING,
            expires_at=timezone.now() + settings.INVITATION_TTL,
        )

    from modules.notifications.events import emit_admission_completed

    emit_admission_completed(profile)

    return profile, invite_token


@transaction.atomic
def register_student(
    *,
    ctx: RequestContext,
    primary_branch_id: UUID,
    full_name: str,
    email: str,
    phone: str = "",
    date_of_birth: date | None = None,
    admission_date: date | None = None,
    admission_number: str = "",
    academic_year_label: str = "",
    academic_year_id: UUID | None = None,
    primary_course_id: UUID | None = None,
    notes: str = "",
    guardian_email: str = "",
    guardian_name: str = "",
    guardian_relationship: str = GuardianRelationship.RelationshipType.LEGAL_GUARDIAN,
    verify_guardian_immediately: bool = False,
) -> dict[str, Any]:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")
    require_branch_access(ctx, primary_branch_id)

    with rls_tenant_context(ctx.institute.id):
        branch = Branch.objects.filter(
            institute=ctx.institute, id=primary_branch_id, status=Branch.Status.ACTIVE
        ).first()
        if branch is None:
            raise DomainError(
                "Selected branch does not exist or is inactive.",
                code="validation_error",
                field_errors={"primary_branch_id": ["Invalid or inactive branch."]},
            )
        profile, student_invite_token = _register_student_inner(
            ctx=ctx,
            branch=branch,
            full_name=full_name,
            email=email,
            phone=phone,
            date_of_birth=date_of_birth,
            admission_date=admission_date,
            admission_number=admission_number,
            academic_year_label=academic_year_label,
            academic_year_id=academic_year_id,
            primary_course_id=primary_course_id,
            notes=notes,
        )

    guardian_result: dict[str, Any] | None = None
    if guardian_email.strip():
        guardian_result = create_guardian_link(
            ctx=ctx,
            student_profile_id=profile.id,
            guardian_email=guardian_email.strip(),
            guardian_full_name=guardian_name.strip() or f"Guardian of {profile.full_name}",
            relationship_type=guardian_relationship,
            is_primary=True,
            verify_immediately=verify_guardian_immediately,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.student.registered",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentProfile",
        target_id=profile.id,
        metadata={"admission_number": profile.admission_number, "branch_code": branch.code},
        ip_address=ctx.ip_address,
    )
    return {
        "student": profile,
        "student_invite_token": student_invite_token,
        "guardian_link": guardian_result["relationship"] if guardian_result else None,
        "guardian_invite_token": guardian_result["invite_token"] if guardian_result else None,
    }


@transaction.atomic
def convert_enquiry_to_student(
    *,
    ctx: RequestContext,
    enquiry_id: UUID,
    primary_branch_id: UUID | None = None,
    email: str | None = None,
    phone: str | None = None,
    date_of_birth: date | None = None,
    admission_date: date | None = None,
    admission_number: str = "",
    academic_year_label: str = "",
    academic_year_id: UUID | None = None,
    primary_course_id: UUID | None = None,
    notes: str = "",
    invite_guardian: bool = False,
    guardian_email: str = "",
    guardian_name: str = "",
    guardian_relationship: str = GuardianRelationship.RelationshipType.LEGAL_GUARDIAN,
) -> dict[str, Any]:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    with rls_tenant_context(ctx.institute.id):
        enquiry = (
            Enquiry.objects.select_for_update()
            .select_related("interested_branch")
            .filter(institute=ctx.institute, id=enquiry_id)
            .first()
        )
        if enquiry is None:
            raise DomainError(
                "Enquiry not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        require_branch_access(ctx, enquiry.interested_branch_id)
        if enquiry.status == Enquiry.Status.CONVERTED:
            raise DomainError(
                "This enquiry has already been converted to a student.",
                code="invalid_state_transition",
            )
        if enquiry.status == Enquiry.Status.CLOSED:
            raise DomainError(
                "Reopen a closed enquiry before converting it to an admission.",
                code="invalid_state_transition",
            )

        target_branch_id = primary_branch_id or enquiry.interested_branch_id
        require_branch_access(ctx, target_branch_id)
        branch = Branch.objects.filter(
            institute=ctx.institute, id=target_branch_id, status=Branch.Status.ACTIVE
        ).first()
        if branch is None:
            raise DomainError("Target branch is invalid or inactive.", code="validation_error")

        resolved_email = (email or enquiry.student_email or "").strip().lower()
        if not resolved_email:
            raise DomainError(
                "A valid student email address is required to complete admission.",
                code="validation_error",
                field_errors={"email": ["Student email is required."]},
            )

        prev_status = enquiry.status
        profile, student_invite_token = _register_student_inner(
            ctx=ctx,
            branch=branch,
            full_name=enquiry.student_name,
            email=resolved_email,
            phone=phone if phone is not None else enquiry.student_phone,
            date_of_birth=date_of_birth,
            admission_date=admission_date,
            admission_number=admission_number,
            academic_year_label=academic_year_label,
            academic_year_id=academic_year_id,
            primary_course_id=primary_course_id or enquiry.interested_course_id,
            notes=notes or enquiry.notes,
            source_enquiry=enquiry,
            history_event_type=StudentAdmissionHistory.EventType.ENQUIRY_CONVERTED,
        )

        enquiry.status = Enquiry.Status.CONVERTED
        enquiry.save(update_fields=["status", "updated_at"])
        EnquiryActivity.objects.create(
            institute=ctx.institute,
            enquiry=enquiry,
            actor=ctx.user,
            event_type=EnquiryActivity.EventType.CONVERTED,
            previous_status=prev_status,
            new_status=Enquiry.Status.CONVERTED,
            note=f"Converted to student {profile.admission_number}",
        )

    guardian_res = None
    g_email = (guardian_email or enquiry.guardian_email or "").strip()
    if invite_guardian and g_email:
        guardian_res = create_guardian_link(
            ctx=ctx,
            student_profile_id=profile.id,
            guardian_email=g_email,
            guardian_full_name=(guardian_name or enquiry.guardian_name or "Guardian").strip(),
            relationship_type=guardian_relationship,
            is_primary=True,
            verify_immediately=False,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.enquiry.converted",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentProfile",
        target_id=profile.id,
        metadata={
            "enquiry_id": str(enquiry.id),
            "admission_number": profile.admission_number,
        },
        ip_address=ctx.ip_address,
    )
    return {
        "enquiry": enquiry,
        "student": profile,
        "student_invite_token": student_invite_token,
        "guardian_link": guardian_res["relationship"] if guardian_res else None,
        "guardian_invite_token": guardian_res["invite_token"] if guardian_res else None,
    }


@transaction.atomic
def update_student_profile(
    *,
    ctx: RequestContext,
    student_profile_id: UUID,
    data: dict[str, Any],
) -> StudentProfile:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    with rls_tenant_context(ctx.institute.id):
        profile = (
            StudentProfile.objects.select_for_update()
            .select_related("primary_branch", "membership")
            .filter(institute=ctx.institute, id=student_profile_id)
            .first()
        )
        if profile is None:
            raise DomainError(
                "Student profile not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        require_branch_access(ctx, profile.primary_branch_id)

        old_status = profile.status
        old_branch_id = profile.primary_branch_id
        changed: dict[str, Any] = {}

        if "primary_branch_id" in data and data["primary_branch_id"] is not None:
            new_bid = data["primary_branch_id"]
            if new_bid != old_branch_id:
                require_branch_access(ctx, new_bid)
                new_branch = Branch.objects.filter(
                    institute=ctx.institute, id=new_bid, status=Branch.Status.ACTIVE
                ).first()
                if new_branch is None:
                    raise DomainError("Target branch is invalid or inactive.", code="validation_error")
                profile.primary_branch = new_branch
                BranchScope.objects.get_or_create(
                    institute=ctx.institute, membership=profile.membership, branch=new_branch
                )
                changed["primary_branch_code"] = new_branch.code

        for field in (
            "full_name",
            "contact_phone",
            "date_of_birth",
            "academic_year_label",
            "academic_year_id",
            "primary_course_id",
            "status",
            "notes",
        ):
            if field in data:
                val = data[field].strip() if isinstance(data[field], str) else data[field]
                setattr(profile, field, val)
                changed[field] = str(val) if val is not None else None

        profile.save()

        event_type = StudentAdmissionHistory.EventType.PROFILE_UPDATED
        if "status" in data and profile.status != old_status:
            event_type = StudentAdmissionHistory.EventType.STATUS_CHANGED
        elif "primary_branch_code" in changed:
            event_type = StudentAdmissionHistory.EventType.BRANCH_CHANGED

        StudentAdmissionHistory.objects.create(
            institute=ctx.institute,
            student_profile=profile,
            actor=ctx.user,
            event_type=event_type,
            details=changed,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.student.updated",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentProfile",
        target_id=profile.id,
        metadata={"changed_fields": sorted(changed.keys())},
        ip_address=ctx.ip_address,
    )
    return profile


# ---------------- GUARDIAN VERIFICATION & REVOCATION ---------------- #


@transaction.atomic
def create_guardian_link(
    *,
    ctx: RequestContext,
    student_profile_id: UUID,
    guardian_email: str,
    guardian_full_name: str,
    relationship_type: str = GuardianRelationship.RelationshipType.LEGAL_GUARDIAN,
    is_primary: bool = False,
    is_restricted: bool = False,
    restriction_notes: str = "",
    effective_from: date | None = None,
    effective_to: date | None = None,
    verify_immediately: bool = False,
) -> dict[str, Any]:
    """Create a pending (or institute-verified) GuardianRelationship + invite if needed.

    Strictly restricted to staff with `admissions.manage` and branch access to the student.
    Students and guardians can NEVER invoke this endpoint.
    """
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    if effective_from and effective_to and effective_to < effective_from:
        raise DomainError(
            "Effective end date cannot precede effective start date.",
            code="validation_error",
            field_errors={"effective_to": ["Must be on or after effective_from."]},
        )

    clean_email = guardian_email.strip().lower()
    clean_name = guardian_full_name.strip() or clean_email.split("@")[0]

    with rls_tenant_context(ctx.institute.id):
        student = (
            StudentProfile.objects.select_related("membership", "primary_branch")
            .filter(institute=ctx.institute, id=student_profile_id)
            .first()
        )
        if student is None:
            raise DomainError(
                "Student profile not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        require_branch_access(ctx, student.primary_branch_id)

        guardian_role = _get_or_seed_role(ctx.institute.id, "GUARDIAN")

        # Global user lookup without revealing cross-tenant details
        guardian_user = User.objects.filter(email__iexact=clean_email).first()
        if guardian_user is None:
            guardian_user = User.objects.create_user(
                email=clean_email, password=None, full_name=clean_name, is_active=True
            )

        if guardian_user.id == student.membership.user_id:
            raise DomainError(
                "A student cannot be linked as their own guardian.",
                code="validation_error",
            )

        guardian_mem = InstituteMembership.objects.filter(
            institute=ctx.institute,
            user=guardian_user,
            role__role_category=Role.Category.GUARDIAN,
            status__in=[InstituteMembership.Status.ACTIVE, InstituteMembership.Status.INVITED],
        ).first()
        if guardian_mem is None:
            guardian_mem = InstituteMembership.objects.create(
                institute=ctx.institute,
                user=guardian_user,
                role=guardian_role,
                all_branches_access=False,
                status=InstituteMembership.Status.ACTIVE,
                invited_by=ctx.user,
                joined_at=timezone.now(),
            )
        BranchScope.objects.get_or_create(
            institute=ctx.institute, membership=guardian_mem, branch=student.primary_branch
        )

        if GuardianRelationship.objects.filter(
            institute=ctx.institute,
            guardian_membership=guardian_mem,
            student_membership=student.membership,
            status__in=[
                GuardianRelationship.Status.PENDING_VERIFICATION,
                GuardianRelationship.Status.VERIFIED,
            ],
        ).exists():
            raise DomainError(
                "An active or pending guardian link already exists between this guardian and student.",
                code="duplicate_guardian_link",
            )

        now = timezone.now()
        initial_status = (
            GuardianRelationship.Status.VERIFIED
            if verify_immediately
            else GuardianRelationship.Status.PENDING_VERIFICATION
        )
        rel = GuardianRelationship.objects.create(
            institute=ctx.institute,
            guardian_membership=guardian_mem,
            student_membership=student.membership,
            relationship_type=relationship_type,
            status=initial_status,
            is_primary=is_primary,
            is_restricted=is_restricted,
            restriction_notes=restriction_notes.strip(),
            effective_from=effective_from or date.today(),
            effective_to=effective_to,
            verified_by=ctx.user if verify_immediately else None,
            verified_at=now if verify_immediately else None,
        )

        GuardianVerificationEvent.objects.create(
            institute=ctx.institute,
            relationship=rel,
            actor=ctx.user,
            action=(
                GuardianVerificationEvent.Action.VERIFIED
                if verify_immediately
                else GuardianVerificationEvent.Action.LINKED
            ),
            note="Verified during admission/linking" if verify_immediately else "Awaiting institute verification",
            metadata={"relationship_type": relationship_type},
        )

        invite_token: str | None = None
        if not guardian_user.has_usable_password():
            invite_token = generate_opaque_token(32)
            AccountInvitation.objects.create(
                institute=ctx.institute,
                email=clean_email,
                full_name=clean_name,
                role=guardian_role,
                all_branches_access=False,
                branch_ids=[str(student.primary_branch_id)],
                token_hash=hash_token(invite_token),
                invited_by=ctx.user,
                status=AccountInvitation.Status.PENDING,
                expires_at=now + settings.INVITATION_TTL,
            )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.guardian.linked",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="GuardianRelationship",
        target_id=rel.id,
        metadata={
            "student_profile_id": str(student.id),
            "status": rel.status,
            "relationship_type": rel.relationship_type,
        },
        ip_address=ctx.ip_address,
    )
    return {"relationship": rel, "invite_token": invite_token}


@transaction.atomic
def verify_guardian_link(
    *,
    ctx: RequestContext,
    relationship_id: UUID,
    note: str = "",
    effective_from: date | None = None,
    effective_to: date | None = None,
    is_restricted: bool | None = None,
    restriction_notes: str | None = None,
) -> GuardianRelationship:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    with rls_tenant_context(ctx.institute.id):
        rel = (
            GuardianRelationship.objects.select_for_update(of=("self",))
            .select_related("student_membership__student_profile")
            .filter(institute=ctx.institute, id=relationship_id)
            .first()
        )
        if rel is None:
            raise DomainError(
                "Guardian relationship not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        stu_profile = getattr(rel.student_membership, "student_profile", None)
        if stu_profile is not None:
            require_branch_access(ctx, stu_profile.primary_branch_id)

        if rel.status not in {
            GuardianRelationship.Status.PENDING_VERIFICATION,
            GuardianRelationship.Status.VERIFIED,
        }:
            raise DomainError(
                f"Cannot verify guardian link in status {rel.status}.",
                code="invalid_state_transition",
            )

        if effective_from is not None:
            rel.effective_from = effective_from
        if effective_to is not None:
            rel.effective_to = effective_to
        if rel.effective_from and rel.effective_to and rel.effective_to < rel.effective_from:
            raise DomainError("Effective end date cannot precede start date.", code="validation_error")
        if is_restricted is not None:
            rel.is_restricted = is_restricted
        if restriction_notes is not None:
            rel.restriction_notes = restriction_notes.strip()

        rel.status = GuardianRelationship.Status.VERIFIED
        rel.verified_by = ctx.user
        rel.verified_at = timezone.now()
        rel.save()

        GuardianVerificationEvent.objects.create(
            institute=ctx.institute,
            relationship=rel,
            actor=ctx.user,
            action=GuardianVerificationEvent.Action.VERIFIED,
            note=note.strip() or "Verified by institute staff",
        )
        from modules.notifications.events import emit_guardian_verified

        emit_guardian_verified(rel)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.guardian.verified",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="GuardianRelationship",
        target_id=rel.id,
        reason=note.strip(),
        ip_address=ctx.ip_address,
    )
    return rel


@transaction.atomic
def revoke_guardian_link(
    *,
    ctx: RequestContext,
    relationship_id: UUID,
    reason: str,
) -> GuardianRelationship:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")
    clean_reason = reason.strip()
    if len(clean_reason) < 3:
        raise DomainError(
            "Provide a clear revocation reason (at least 3 characters).",
            code="validation_error",
            field_errors={"reason": ["Revocation reason is required."]},
        )

    with rls_tenant_context(ctx.institute.id):
        rel = (
            GuardianRelationship.objects.select_for_update(of=("self",))
            .select_related("student_membership__student_profile")
            .filter(institute=ctx.institute, id=relationship_id)
            .first()
        )
        if rel is None:
            raise DomainError(
                "Guardian relationship not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        stu_profile = getattr(rel.student_membership, "student_profile", None)
        if stu_profile is not None:
            require_branch_access(ctx, stu_profile.primary_branch_id)

        if rel.status == GuardianRelationship.Status.REVOKED:
            return rel

        rel.status = GuardianRelationship.Status.REVOKED
        rel.revoked_by = ctx.user
        rel.revoked_at = timezone.now()
        rel.revocation_reason = clean_reason
        rel.save(
            update_fields=["status", "revoked_by", "revoked_at", "revocation_reason", "updated_at"]
        )

        GuardianVerificationEvent.objects.create(
            institute=ctx.institute,
            relationship=rel,
            actor=ctx.user,
            action=GuardianVerificationEvent.Action.REVOKED,
            note=clean_reason,
        )

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.guardian.revoked",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="GuardianRelationship",
        target_id=rel.id,
        reason=clean_reason,
        ip_address=ctx.ip_address,
    )
    return rel


# ---------------- BOUNDED CSV BULK STUDENT IMPORT ---------------- #


def get_student_import_template_csv() -> str:
    sample = [
        [
            "Aarav Demo Student",
            "aarav.sample@demo.edtech.local",
            "MAIN",
            "+919800000001",
            "",
            "2009-05-14",
            date.today().isoformat(),
            "2026-2027",
            "Rajesh Demo Guardian",
            "rajesh.sample@demo.edtech.local",
            "+919800000002",
            "FATHER",
        ]
    ]
    return render_safe_csv(IMPORT_TEMPLATE_COLUMNS, sample)


def _parse_iso_date(raw: str) -> date | None:
    val = raw.strip()
    if not val:
        return None
    try:
        return datetime.strptime(val, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError(f"Invalid ISO date '{val}' (expected YYYY-MM-DD).") from exc


@transaction.atomic
def create_student_import_dry_run(
    *,
    ctx: RequestContext,
    filename: str,
    csv_bytes: bytes,
    idempotency_key: str,
) -> StudentImportJob:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    if len(csv_bytes) == 0:
        raise DomainError("Uploaded CSV file is empty.", code="validation_error")
    if len(csv_bytes) > MAX_IMPORT_FILE_BYTES:
        raise DomainError(
            f"CSV file exceeds maximum allowed size ({MAX_IMPORT_FILE_BYTES // (1024 * 1024)} MiB).",
            code="validation_error",
        )

    clean_key = idempotency_key.strip()
    if not clean_key:
        raise DomainError(
            "An Idempotency-Key is required for bulk student imports.",
            code="validation_error",
            field_errors={"idempotency_key": ["Idempotency key is required."]},
        )

    with rls_tenant_context(ctx.institute.id):
        existing_job = StudentImportJob.objects.filter(
            institute=ctx.institute, idempotency_key=clean_key
        ).first()
        if existing_job is not None:
            return existing_job

        try:
            text = csv_bytes.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise DomainError("CSV file must be UTF-8 encoded.", code="validation_error") from exc

        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise DomainError("CSV header row is missing.", code="validation_error")

        normalized_headers = {h.strip().lower() for h in reader.fieldnames if h}
        missing_cols = [c for c in REQUIRED_IMPORT_COLUMNS if c not in normalized_headers]
        if missing_cols:
            raise DomainError(
                f"Missing required CSV columns: {', '.join(missing_cols)}.",
                code="validation_error",
                field_errors={"columns": [f"Missing required columns: {', '.join(missing_cols)}"]},
            )

        raw_rows = list(reader)
        if len(raw_rows) == 0:
            raise DomainError("CSV contains no data rows.", code="validation_error")
        if len(raw_rows) > MAX_IMPORT_ROWS:
            raise DomainError(
                f"CSV exceeds maximum allowed row count ({MAX_IMPORT_ROWS} rows per batch).",
                code="validation_error",
            )

        branches_by_code = {
            b.code.upper(): b
            for b in Branch.objects.filter(institute=ctx.institute, status=Branch.Status.ACTIVE)
        }
        existing_emails = {
            e.lower()
            for e in StudentProfile.objects.filter(institute=ctx.institute).values_list(
                "contact_email", flat=True
            )
        }
        existing_adm_nos = {
            a.upper()
            for a in StudentProfile.objects.filter(institute=ctx.institute).values_list(
                "admission_number", flat=True
            )
        }

        job = StudentImportJob.objects.create(
            institute=ctx.institute,
            created_by=ctx.user,
            filename=filename[:255] or "students.csv",
            idempotency_key=clean_key,
            status=StudentImportJob.Status.DRY_RUN_READY,
            total_rows=len(raw_rows),
        )

        seen_emails: set[str] = set()
        seen_adm_nos: set[str] = set()
        valid_count = 0
        invalid_count = 0
        row_objects: list[StudentImportRow] = []

        for idx, raw in enumerate(raw_rows, start=2):
            row_map = {
                (k.strip().lower() if k else ""): (v.strip() if isinstance(v, str) else "")
                for k, v in raw.items()
            }
            errors: list[str] = []

            full_name = row_map.get("full_name", "")
            email = row_map.get("email", "").lower()
            branch_code = row_map.get("branch_code", "").upper()
            phone = row_map.get("phone", "")
            adm_no = row_map.get("admission_number", "").upper()
            dob_str = row_map.get("date_of_birth", "")
            adm_date_str = row_map.get("admission_date", "")
            ay_label = row_map.get("academic_year_label", "")
            g_name = row_map.get("guardian_name", "")
            g_email = row_map.get("guardian_email", "").lower()
            g_rel = row_map.get("guardian_relationship", "LEGAL_GUARDIAN").upper() or "LEGAL_GUARDIAN"

            if not full_name:
                errors.append("full_name is required.")
            if not email:
                errors.append("email is required.")
            else:
                try:
                    validate_email(email)
                except DjangoValidationError:
                    errors.append(f"Invalid email format: '{email}'.")
                if email in existing_emails:
                    errors.append("Student email already registered in this institute.")
                elif email in seen_emails:
                    errors.append("Duplicate email within this CSV file.")

            branch = branches_by_code.get(branch_code)
            if not branch_code:
                errors.append("branch_code is required.")
            elif branch is None:
                errors.append(f"Unknown or inactive branch_code '{branch_code}'.")
            elif not ctx.can_access_branch(branch.id):
                errors.append(f"Not authorized to admit students into branch '{branch_code}'.")

            if adm_no:
                if adm_no in existing_adm_nos:
                    errors.append(f"admission_number '{adm_no}' already exists.")
                elif adm_no in seen_adm_nos:
                    errors.append(f"Duplicate admission_number '{adm_no}' within CSV.")

            dob_iso = None
            try:
                parsed_dob = _parse_iso_date(dob_str)
                dob_iso = parsed_dob.isoformat() if parsed_dob else None
            except ValueError as err:
                errors.append(str(err))

            adm_date_iso = date.today().isoformat()
            try:
                parsed_adm = _parse_iso_date(adm_date_str)
                if parsed_adm:
                    adm_date_iso = parsed_adm.isoformat()
            except ValueError as err:
                errors.append(str(err))

            if g_email:
                try:
                    validate_email(g_email)
                except DjangoValidationError:
                    errors.append(f"Invalid guardian_email '{g_email}'.")
                if g_email == email:
                    errors.append("guardian_email cannot be the same as student email.")
                if g_rel not in GuardianRelationship.RelationshipType.values:
                    errors.append(f"Invalid guardian_relationship '{g_rel}'.")

            if errors:
                invalid_count += 1
                row_status = StudentImportRow.RowStatus.INVALID
                norm: dict[str, Any] = {}
            else:
                valid_count += 1
                seen_emails.add(email)
                if adm_no:
                    seen_adm_nos.add(adm_no)
                row_status = StudentImportRow.RowStatus.VALID
                norm = {
                    "full_name": full_name,
                    "email": email,
                    "branch_id": str(branch.id) if branch else "",
                    "branch_code": branch_code,
                    "phone": phone,
                    "admission_number": adm_no,
                    "date_of_birth": dob_iso,
                    "admission_date": adm_date_iso,
                    "academic_year_label": ay_label,
                    "guardian_name": g_name,
                    "guardian_email": g_email,
                    "guardian_relationship": g_rel,
                }

            row_objects.append(
                StudentImportRow(
                    institute=ctx.institute,
                    job=job,
                    row_number=idx,
                    raw_data=row_map,
                    normalized_data=norm,
                    status=row_status,
                    error_messages=errors,
                )
            )

        StudentImportRow.objects.bulk_create(row_objects)
        job.valid_rows = valid_count
        job.invalid_rows = invalid_count
        job.save(update_fields=["valid_rows", "invalid_rows", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.import.dry_run",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentImportJob",
        target_id=job.id,
        metadata={
            "filename": job.filename,
            "total_rows": job.total_rows,
            "valid_rows": job.valid_rows,
            "invalid_rows": job.invalid_rows,
        },
        ip_address=ctx.ip_address,
    )
    return job


@transaction.atomic
def commit_student_import_job(*, ctx: RequestContext, job_id: UUID) -> StudentImportJob:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    with rls_tenant_context(ctx.institute.id):
        job = (
            StudentImportJob.objects.select_for_update()
            .filter(institute=ctx.institute, id=job_id)
            .first()
        )
        if job is None:
            raise DomainError(
                "Import job not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if job.status == StudentImportJob.Status.COMMITTED:
            # Idempotent replay protection: return committed state cleanly without duplicating students
            return job
        if job.status != StudentImportJob.Status.DRY_RUN_READY:
            raise DomainError(
                f"Import job cannot be committed from status {job.status}.",
                code="invalid_state_transition",
            )

        valid_rows = list(
            job.rows.filter(status=StudentImportRow.RowStatus.VALID).order_by("row_number")
        )
        if not valid_rows:
            raise DomainError(
                "No valid rows available to commit in this import batch.",
                code="validation_error",
            )

        sub = get_active_subscription(ctx.institute.id)
        if sub is not None:
            active_students = StudentProfile.objects.filter(
                institute=ctx.institute, status=StudentProfile.Status.ACTIVE
            ).count()
            if active_students + len(valid_rows) > sub.max_students:
                raise DomainError(
                    f"Importing {len(valid_rows)} students would exceed institute quota ({sub.max_students}).",
                    code="quota_exceeded",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        branches_by_id = {
            str(b.id): b for b in Branch.objects.filter(institute=ctx.institute, status=Branch.Status.ACTIVE)
        }
        committed_count = 0

        for row in valid_rows:
            nd = row.normalized_data
            branch = branches_by_id.get(nd["branch_id"])
            if branch is None or not ctx.can_access_branch(branch.id):
                row.status = StudentImportRow.RowStatus.INVALID
                row.error_messages = ["Branch no longer active or authorized."]
                row.save(update_fields=["status", "error_messages", "updated_at"])
                continue
            try:
                with transaction.atomic():
                    profile, _ = _register_student_inner(
                        ctx=ctx,
                        branch=branch,
                        full_name=nd["full_name"],
                        email=nd["email"],
                        phone=nd.get("phone", ""),
                        date_of_birth=_parse_iso_date(nd["date_of_birth"])
                        if nd.get("date_of_birth")
                        else None,
                        admission_date=_parse_iso_date(nd["admission_date"])
                        if nd.get("admission_date")
                        else date.today(),
                        admission_number=nd.get("admission_number", ""),
                        academic_year_label=nd.get("academic_year_label", ""),
                        history_event_type=StudentAdmissionHistory.EventType.BULK_IMPORTED,
                    )
                    if nd.get("guardian_email"):
                        create_guardian_link(
                            ctx=ctx,
                            student_profile_id=profile.id,
                            guardian_email=nd["guardian_email"],
                            guardian_full_name=nd.get("guardian_name") or f"Guardian of {profile.full_name}",
                            relationship_type=nd.get("guardian_relationship", "LEGAL_GUARDIAN"),
                            is_primary=True,
                            verify_immediately=False,
                        )
                    row.status = StudentImportRow.RowStatus.IMPORTED
                    row.created_student = profile
                    row.save(update_fields=["status", "created_student", "updated_at"])
                    committed_count += 1
            except DomainError as exc:
                row.status = StudentImportRow.RowStatus.INVALID
                row.error_messages = [exc.message]
                row.save(update_fields=["status", "error_messages", "updated_at"])

        job.status = StudentImportJob.Status.COMMITTED
        job.committed_rows = committed_count
        job.invalid_rows = job.rows.filter(status=StudentImportRow.RowStatus.INVALID).count()
        job.committed_at = timezone.now()
        job.save(update_fields=["status", "committed_rows", "invalid_rows", "committed_at", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.import.committed",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentImportJob",
        target_id=job.id,
        metadata={"committed_rows": job.committed_rows, "invalid_rows": job.invalid_rows},
        ip_address=ctx.ip_address,
    )
    return job


def generate_import_error_report_csv(*, ctx: RequestContext, job_id: UUID) -> tuple[str, str]:
    assert ctx.institute is not None
    require_staff_permission(ctx, "admissions.manage")

    with rls_tenant_context(ctx.institute.id):
        job = StudentImportJob.objects.filter(institute=ctx.institute, id=job_id).first()
        if job is None:
            raise DomainError(
                "Import job not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        invalid_rows = list(
            job.rows.filter(status=StudentImportRow.RowStatus.INVALID).order_by("row_number")
        )
        headers = ["row_number", "full_name", "email", "branch_code", "errors"]
        data_rows = [
            [
                r.row_number,
                r.raw_data.get("full_name", ""),
                r.raw_data.get("email", ""),
                r.raw_data.get("branch_code", ""),
                "; ".join(r.error_messages),
            ]
            for r in invalid_rows
        ]
        csv_text = render_safe_csv(headers, data_rows)

    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=ctx.institute.id,
        action="admissions.import.error_report_exported",
        actor_user_id=ctx.user.id,
        actor_email=ctx.user.email,
        target_type="StudentImportJob",
        target_id=job.id,
        metadata={"error_row_count": len(data_rows)},
        ip_address=ctx.ip_address,
    )
    return f"import-errors-{job.id}.csv", csv_text
