from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any
from uuid import UUID

import pyotp
from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import status

from modules.audit.models import AuditEvent
from modules.audit.services import record_audit_event
from modules.common.context import rls_platform_context, rls_tenant_context
from modules.common.exceptions import DomainError
from modules.identity.models import (
    AccountInvitation,
    AuthSession,
    MfaDevice,
    PasswordResetToken,
    User,
)
from modules.identity.tokens import (
    generate_opaque_token,
    generate_recovery_codes,
    hash_token,
    mint_access_token,
)

logger = logging.getLogger("edtech.identity")

MAX_FAILED_LOGINS = 5
LOCKOUT_DURATION = timedelta(minutes=15)


def get_client_ip(request: Any) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return str(forwarded.split(",")[0].strip())
    remote = request.META.get("REMOTE_ADDR")
    return str(remote) if remote else None


def _user_requires_mfa_verification(user: User) -> tuple[bool, bool]:
    """Return (mfa_enrolled, mfa_required_for_privileged)."""
    device = MfaDevice.objects.filter(user=user, is_confirmed=True).first()
    if device is not None:
        return (True, True)
    return (False, False)


def _auto_select_membership_id(user: User) -> UUID | None:
    from modules.tenants.models import Institute, InstituteMembership

    with rls_platform_context():
        active_memberships = list(
            InstituteMembership.objects.select_related("institute")
            .filter(
                user=user,
                status=InstituteMembership.Status.ACTIVE,
                institute__status=Institute.Status.ACTIVE,
            )
            .order_by("created_at")[:2]
        )
    if len(active_memberships) == 1 and not user.is_platform_superadmin:
        return active_memberships[0].id
    return None


@transaction.atomic
def login_user(
    *,
    email: str,
    password: str,
    client_type: str,
    device_name: str = "",
    ip_address: str | None = None,
    user_agent: str = "",
) -> dict[str, Any]:
    normalized = email.strip().lower()
    user = User.objects.filter(email__iexact=normalized).first()

    if user is None:
        logger.warning("Failed login attempt for unknown email")
        raise DomainError(
            "Invalid email or password.",
            code="invalid_credentials",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    now = timezone.now()
    if user.locked_until and user.locked_until > now:
        raise DomainError(
            "Account is temporarily locked due to repeated failed attempts. Try again later.",
            code="account_locked",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    if not user.is_active:
        raise DomainError(
            "User account is deactivated.",
            code="account_deactivated",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    if not user.check_password(password):
        user.failed_login_count += 1
        if user.failed_login_count >= MAX_FAILED_LOGINS:
            user.locked_until = now + LOCKOUT_DURATION
        user.save(update_fields=["failed_login_count", "locked_until", "updated_at"])
        record_audit_event(
            scope=AuditEvent.Scope.PLATFORM,
            action="auth.login.failed",
            actor_user_id=user.id,
            actor_email=user.email,
            target_type="User",
            target_id=user.id,
            metadata={"failed_count": user.failed_login_count},
            ip_address=ip_address,
        )
        raise DomainError(
            "Invalid email or password.",
            code="invalid_credentials",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    user.failed_login_count = 0
    user.locked_until = None
    user.last_login = now
    user.save(update_fields=["failed_login_count", "locked_until", "last_login", "updated_at"])

    mfa_enrolled, _ = _user_requires_mfa_verification(user)
    active_membership_id = _auto_select_membership_id(user)

    raw_refresh = generate_opaque_token(40)
    session = AuthSession.objects.create(
        user=user,
        client_type=client_type,
        refresh_token_hash=hash_token(raw_refresh),
        active_membership_id=active_membership_id,
        mfa_verified_at=None if mfa_enrolled else now,
        device_name=device_name[:120],
        ip_address=ip_address,
        user_agent=user_agent[:512],
        expires_at=now + settings.REFRESH_TOKEN_TTL,
    )

    access_token = mint_access_token(
        user_id=user.id,
        session_id=session.id,
        token_version=user.token_version,
        mfa_verified=session.mfa_verified_at is not None,
        active_membership_id=session.active_membership_id,
    )

    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.login.succeeded",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="AuthSession",
        target_id=session.id,
        metadata={"client_type": client_type, "mfa_required": mfa_enrolled},
        ip_address=ip_address,
    )

    return {
        "user": user,
        "session": session,
        "access_token": access_token,
        "refresh_token": raw_refresh,
        "mfa_required": mfa_enrolled,
        "mfa_verified": session.mfa_verified_at is not None,
    }


@transaction.atomic
def setup_mfa_for_user(*, user: User, ip_address: str | None = None) -> dict[str, Any]:
    secret = pyotp.random_base32()
    raw_codes, hashed_codes = generate_recovery_codes(8)
    device, _ = MfaDevice.objects.update_or_create(
        user=user,
        defaults={
            "totp_secret": secret,
            "is_confirmed": False,
            "recovery_code_hashes": hashed_codes,
            "confirmed_at": None,
            "last_used_step": None,
        },
    )
    totp = pyotp.TOTP(secret)
    provisioning_uri = totp.provisioning_uri(name=user.email, issuer_name="EdTech Platform")
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.mfa.setup_initiated",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="MfaDevice",
        target_id=device.id,
        ip_address=ip_address,
    )
    return {
        "secret": secret,
        "provisioning_uri": provisioning_uri,
        "recovery_codes": raw_codes,
    }


@transaction.atomic
def confirm_mfa_for_user(
    *,
    user: User,
    session: AuthSession,
    code: str,
    ip_address: str | None = None,
) -> dict[str, Any]:
    device = MfaDevice.objects.select_for_update().filter(user=user).first()
    if device is None:
        raise DomainError("MFA setup has not been initiated.", code="mfa_not_setup")

    totp = pyotp.TOTP(device.totp_secret)
    cleaned = code.strip().replace(" ", "")
    if not totp.verify(cleaned, valid_window=1):
        raise DomainError("Invalid TOTP verification code.", code="mfa_invalid")

    now = timezone.now()
    current_step = int(now.timestamp()) // 30
    device.is_confirmed = True
    device.confirmed_at = now
    device.last_used_step = current_step
    device.save(update_fields=["is_confirmed", "confirmed_at", "last_used_step", "updated_at"])

    session.mfa_verified_at = now
    session.save(update_fields=["mfa_verified_at", "updated_at"])

    access_token = mint_access_token(
        user_id=user.id,
        session_id=session.id,
        token_version=user.token_version,
        mfa_verified=True,
        active_membership_id=session.active_membership_id,
    )
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.mfa.confirmed",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="MfaDevice",
        target_id=device.id,
        ip_address=ip_address,
    )
    return {"access_token": access_token, "mfa_enabled": True, "mfa_verified": True}


@transaction.atomic
def verify_mfa_challenge(
    *,
    user: User,
    session: AuthSession,
    code: str,
    ip_address: str | None = None,
) -> dict[str, Any]:
    device = MfaDevice.objects.select_for_update().filter(user=user, is_confirmed=True).first()
    if device is None:
        raise DomainError("MFA is not configured on this account.", code="mfa_not_setup")

    cleaned = code.strip().upper()
    now = timezone.now()
    used_recovery = False

    # Check recovery codes first if formatted with hyphen or 8+ hex chars
    code_hash = hash_token(cleaned)
    hashes = list(device.recovery_code_hashes or [])
    if code_hash in hashes:
        hashes.remove(code_hash)
        device.recovery_code_hashes = hashes
        device.save(update_fields=["recovery_code_hashes", "updated_at"])
        used_recovery = True
    else:
        totp = pyotp.TOTP(device.totp_secret)
        digits = cleaned.replace(" ", "")
        current_step = int(now.timestamp()) // 30
        if not totp.verify(digits, valid_window=1):
            record_audit_event(
                scope=AuditEvent.Scope.PLATFORM,
                action="auth.mfa.failed",
                actor_user_id=user.id,
                actor_email=user.email,
                target_type="AuthSession",
                target_id=session.id,
                ip_address=ip_address,
            )
            raise DomainError("Invalid MFA code.", code="mfa_invalid")
        if device.last_used_step is not None and current_step <= device.last_used_step:
            raise DomainError("This verification code has already been used.", code="mfa_invalid")
        device.last_used_step = current_step
        device.save(update_fields=["last_used_step", "updated_at"])

    session.mfa_verified_at = now
    session.save(update_fields=["mfa_verified_at", "updated_at"])

    access_token = mint_access_token(
        user_id=user.id,
        session_id=session.id,
        token_version=user.token_version,
        mfa_verified=True,
        active_membership_id=session.active_membership_id,
    )
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.mfa.recovery_used" if used_recovery else "auth.mfa.verified",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="AuthSession",
        target_id=session.id,
        metadata={"remaining_recovery_codes": len(device.recovery_code_hashes or [])},
        ip_address=ip_address,
    )
    return {
        "access_token": access_token,
        "mfa_verified": True,
        "used_recovery_code": used_recovery,
        "remaining_recovery_codes": len(device.recovery_code_hashes or []),
    }


def rotate_refresh_session(
    *,
    raw_refresh_token: str,
    ip_address: str | None = None,
    user_agent: str = "",
) -> dict[str, Any]:
    token_digest = hash_token(raw_refresh_token)
    reuse_error = False
    expired_error = False

    with transaction.atomic():
        session = (
            AuthSession.objects.select_for_update(of=("self",))
            .select_related("user")
            .filter(refresh_token_hash=token_digest)
            .first()
        )
        if session is None:
            raise DomainError(
                "Invalid refresh token.",
                code="invalid_credentials",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        now = timezone.now()
        # Refresh-token reuse detection: commit family revocation & audit BEFORE raising!
        if session.rotated_at is not None or session.revoked_at is not None:
            AuthSession.objects.filter(family_id=session.family_id, revoked_at__isnull=True).update(
                revoked_at=now,
                revoked_reason="refresh_reuse_detected",
            )
            record_audit_event(
                scope=AuditEvent.Scope.PLATFORM,
                action="auth.refresh.reuse_detected",
                actor_user_id=session.user_id,
                actor_email=session.user.email,
                target_type="AuthSession",
                target_id=session.id,
                metadata={"family_id": str(session.family_id)},
                ip_address=ip_address,
            )
            reuse_error = True
        elif session.expires_at <= now:
            session.revoked_at = now
            session.revoked_reason = "expired"
            session.save(update_fields=["revoked_at", "revoked_reason", "updated_at"])
            expired_error = True
        else:
            user = session.user
            if not user.is_active:
                raise DomainError(
                    "User account is deactivated.",
                    code="account_deactivated",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

            active_membership_id = session.active_membership_id
            if active_membership_id is not None:
                from modules.tenants.models import Institute, InstituteMembership

                with rls_platform_context():
                    membership = (
                        InstituteMembership.objects.select_related("institute")
                        .filter(id=active_membership_id, user=user)
                        .first()
                    )
                    if (
                        membership is None
                        or membership.status != InstituteMembership.Status.ACTIVE
                        or membership.institute.status != Institute.Status.ACTIVE
                    ):
                        active_membership_id = None

            session.rotated_at = now
            session.save(update_fields=["rotated_at", "updated_at"])

            new_raw_refresh = generate_opaque_token(40)
            new_session = AuthSession.objects.create(
                user=user,
                client_type=session.client_type,
                family_id=session.family_id,
                refresh_token_hash=hash_token(new_raw_refresh),
                active_membership_id=active_membership_id,
                mfa_verified_at=session.mfa_verified_at,
                device_name=session.device_name,
                ip_address=ip_address or session.ip_address,
                user_agent=user_agent[:512] or session.user_agent,
                expires_at=now + settings.REFRESH_TOKEN_TTL,
            )

            access_token = mint_access_token(
                user_id=user.id,
                session_id=new_session.id,
                token_version=user.token_version,
                mfa_verified=new_session.mfa_verified_at is not None,
                active_membership_id=new_session.active_membership_id,
            )

    if reuse_error:
        raise DomainError(
            "Refresh token reuse detected. All sessions in this device chain have been revoked.",
            code="session_revoked",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    if expired_error:
        raise DomainError(
            "Refresh token has expired.",
            code="token_expired",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    return {
        "user": user,
        "session": new_session,
        "access_token": access_token,
        "refresh_token": new_raw_refresh,
    }


@transaction.atomic
def logout_session(
    *, session: AuthSession, reason: str = "user_logout", ip_address: str | None = None
) -> None:
    now = timezone.now()
    AuthSession.objects.filter(family_id=session.family_id, revoked_at__isnull=True).update(
        revoked_at=now,
        revoked_reason=reason,
    )
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.logout",
        actor_user_id=session.user_id,
        actor_email=session.user.email,
        target_type="AuthSession",
        target_id=session.id,
        metadata={"reason": reason},
        ip_address=ip_address,
    )


@transaction.atomic
def revoke_all_sessions(*, user: User, reason: str = "logout_all", ip_address: str | None = None) -> int:
    now = timezone.now()
    count = AuthSession.objects.filter(user=user, revoked_at__isnull=True).update(
        revoked_at=now,
        revoked_reason=reason,
    )
    user.token_version += 1
    user.save(update_fields=["token_version", "updated_at"])
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.sessions.revoked_all",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="User",
        target_id=user.id,
        metadata={"revoked_count": count, "reason": reason},
        ip_address=ip_address,
    )
    return count


@transaction.atomic
def select_membership_for_session(
    *,
    user: User,
    session: AuthSession,
    membership_id: UUID,
    ip_address: str | None = None,
) -> dict[str, Any]:
    from modules.tenants.models import Institute, InstituteMembership

    with rls_platform_context():
        membership = (
            InstituteMembership.objects.select_related("institute", "role")
            .filter(id=membership_id, user=user)
            .first()
        )
        if membership is None:
            raise DomainError(
                "Membership not found for this account.",
                code="tenant_access_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if membership.institute.status != Institute.Status.ACTIVE:
            raise DomainError(
                "This institute is currently suspended or inactive.",
                code="institute_suspended",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if membership.status != InstituteMembership.Status.ACTIVE:
            raise DomainError(
                "This institute membership is not active.",
                code="permission_denied",
                status_code=status.HTTP_403_FORBIDDEN,
            )

    session.active_membership_id = membership.id
    session.save(update_fields=["active_membership_id", "updated_at"])

    access_token = mint_access_token(
        user_id=user.id,
        session_id=session.id,
        token_version=user.token_version,
        mfa_verified=session.mfa_verified_at is not None,
        active_membership_id=membership.id,
    )
    record_audit_event(
        scope=AuditEvent.Scope.TENANT,
        institute_id=membership.institute_id,
        action="auth.membership.selected",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="InstituteMembership",
        target_id=membership.id,
        ip_address=ip_address,
    )
    return {
        "membership": membership,
        "access_token": access_token,
    }


@transaction.atomic
def create_password_reset_request(*, email: str, ip_address: str | None = None) -> str | None:
    user = User.objects.filter(email__iexact=email.strip().lower(), is_active=True).first()
    if user is None:
        return None
    raw_token = generate_opaque_token(32)
    PasswordResetToken.objects.create(
        user=user,
        token_hash=hash_token(raw_token),
        expires_at=timezone.now() + settings.PASSWORD_RESET_TTL,
    )
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.password_reset.requested",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="User",
        target_id=user.id,
        ip_address=ip_address,
    )
    return raw_token


@transaction.atomic
def complete_password_reset(*, raw_token: str, new_password: str, ip_address: str | None = None) -> None:
    reset = (
        PasswordResetToken.objects.select_for_update()
        .select_related("user")
        .filter(token_hash=hash_token(raw_token))
        .first()
    )
    now = timezone.now()
    if reset is None or reset.used_at is not None or reset.expires_at <= now:
        raise DomainError("Password reset link is invalid or has expired.", code="invalid_reset_token")

    user = reset.user
    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        raise DomainError(
            "Password does not meet security requirements.",
            code="validation_error",
            field_errors={"new_password": list(exc.messages)},
        ) from exc

    user.set_password(new_password)
    user.token_version += 1
    user.failed_login_count = 0
    user.locked_until = None
    user.save(update_fields=["password", "token_version", "failed_login_count", "locked_until", "updated_at"])

    reset.used_at = now
    reset.save(update_fields=["used_at", "updated_at"])
    AuthSession.objects.filter(user=user, revoked_at__isnull=True).update(
        revoked_at=now,
        revoked_reason="password_reset",
    )
    record_audit_event(
        scope=AuditEvent.Scope.PLATFORM,
        action="auth.password_reset.completed",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="User",
        target_id=user.id,
        ip_address=ip_address,
    )


def inspect_invitation(*, raw_token: str) -> AccountInvitation:
    with rls_platform_context():
        invite = (
            AccountInvitation.objects.select_related("institute", "role")
            .filter(token_hash=hash_token(raw_token))
            .first()
        )
        if invite is None:
            raise DomainError(
                "Invitation not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if invite.status != AccountInvitation.Status.PENDING:
            raise DomainError(
                f"Invitation is no longer valid (status: {invite.status}).",
                code="invalid_state_transition",
                status_code=status.HTTP_409_CONFLICT,
            )
        if invite.expires_at <= timezone.now():
            invite.status = AccountInvitation.Status.EXPIRED
            invite.save(update_fields=["status", "updated_at"])
            raise DomainError(
                "Invitation has expired.",
                code="invitation_expired",
                status_code=status.HTTP_410_GONE,
            )
        return invite


@transaction.atomic
def accept_account_invitation(
    *,
    raw_token: str,
    full_name: str,
    password: str,
    ip_address: str | None = None,
) -> dict[str, Any]:
    from modules.tenants.models import Branch, BranchScope, Institute, InstituteMembership

    with rls_platform_context():
        invite = (
            AccountInvitation.objects.select_for_update(of=("self",))
            .select_related("institute", "role")
            .filter(token_hash=hash_token(raw_token))
            .first()
        )
        if invite is None:
            raise DomainError(
                "Invitation not found.",
                code="resource_not_found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if invite.status != AccountInvitation.Status.PENDING:
            raise DomainError(
                "Invitation has already been used or revoked.",
                code="invalid_state_transition",
                status_code=status.HTTP_409_CONFLICT,
            )
        now = timezone.now()
        if invite.expires_at <= now:
            invite.status = AccountInvitation.Status.EXPIRED
            invite.save(update_fields=["status", "updated_at"])
            raise DomainError(
                "Invitation has expired.",
                code="invitation_expired",
                status_code=status.HTTP_410_GONE,
            )
        if invite.institute and invite.institute.status != Institute.Status.ACTIVE:
            raise DomainError(
                "Target institute is not active.",
                code="institute_suspended",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        user = User.objects.filter(email__iexact=invite.email.lower()).first()
        if user is None:
            user = User(
                email=invite.email.lower(),
                full_name=full_name.strip() or invite.full_name or invite.email.split("@")[0],
                is_email_verified=True,
                is_active=True,
            )
            try:
                validate_password(password, user=user)
            except DjangoValidationError as exc:
                raise DomainError(
                    "Password does not meet security requirements.",
                    code="validation_error",
                    field_errors={"password": list(exc.messages)},
                ) from exc
            user.set_password(password)
            user.save()
        else:
            if not user.has_usable_password():
                try:
                    validate_password(password, user=user)
                except DjangoValidationError as exc:
                    raise DomainError(
                        "Password does not meet security requirements.",
                        code="validation_error",
                        field_errors={"password": list(exc.messages)},
                    ) from exc
                user.set_password(password)
            if full_name.strip():
                user.full_name = full_name.strip()
            user.is_email_verified = True
            user.save()

    membership = None
    if invite.institute_id and invite.role_id:
        with rls_tenant_context(invite.institute_id):
            membership, _ = InstituteMembership.objects.update_or_create(
                institute_id=invite.institute_id,
                user=user,
                role_id=invite.role_id,
                defaults={
                    "all_branches_access": invite.all_branches_access,
                    "status": InstituteMembership.Status.ACTIVE,
                    "invited_by_id": invite.invited_by_id,
                    "joined_at": now,
                    "deactivated_at": None,
                },
            )
            if not invite.all_branches_access and invite.branch_ids:
                valid_branches = Branch.objects.filter(
                    institute_id=invite.institute_id, id__in=invite.branch_ids
                )
                for br in valid_branches:
                    BranchScope.objects.get_or_create(
                        institute_id=invite.institute_id,
                        membership=membership,
                        branch=br,
                    )

    with rls_platform_context():
        invite.status = AccountInvitation.Status.ACCEPTED
        invite.accepted_at = now
        invite.accepted_by = user
        invite.save(update_fields=["status", "accepted_at", "accepted_by", "updated_at"])

    record_audit_event(
        scope=AuditEvent.Scope.TENANT if invite.institute_id else AuditEvent.Scope.PLATFORM,
        institute_id=invite.institute_id,
        action="membership.invitation.accepted",
        actor_user_id=user.id,
        actor_email=user.email,
        target_type="AccountInvitation",
        target_id=invite.id,
        metadata={"role_id": str(invite.role_id) if invite.role_id else None},
        ip_address=ip_address,
    )

    return {"user": user, "membership": membership, "invitation": invite}
