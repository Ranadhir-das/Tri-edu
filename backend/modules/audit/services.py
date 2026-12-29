from __future__ import annotations

from typing import Any
from uuid import UUID

from modules.audit.models import AuditEvent
from modules.common.context import get_request_id
from modules.common.logging import redact_value


def record_audit_event(
    *,
    scope: str,
    action: str,
    actor_user_id: UUID | None = None,
    actor_email: str = "",
    institute_id: UUID | None = None,
    support_grant_id: UUID | None = None,
    target_type: str = "",
    target_id: str | UUID = "",
    reason: str = "",
    metadata: dict[str, Any] | None = None,
    ip_address: str | None = None,
    request_id: str | None = None,
) -> AuditEvent:
    safe_metadata = redact_value(metadata or {})
    return AuditEvent.objects.create(
        scope=scope,
        action=action,
        actor_user_id=actor_user_id,
        actor_email=actor_email,
        institute_id=institute_id,
        support_grant_id=support_grant_id,
        target_type=target_type,
        target_id=str(target_id) if target_id else "",
        reason=reason,
        metadata=safe_metadata,
        ip_address=ip_address,
        request_id=request_id or get_request_id(),
    )
