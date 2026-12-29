from django.db import models

from modules.common.models import generate_uuid7


class AuditEvent(models.Model):
    """Append-only security and operational audit log.

    Database-level trigger + restricted runtime privileges prevent UPDATE/DELETE.
    """

    class Scope(models.TextChoices):
        PLATFORM = "PLATFORM", "Platform"
        TENANT = "TENANT", "Tenant"

    id = models.UUIDField(primary_key=True, default=generate_uuid7, editable=False)
    institute_id = models.UUIDField(null=True, blank=True, db_index=True)
    actor_user_id = models.UUIDField(null=True, blank=True, db_index=True)
    actor_email = models.CharField(max_length=255, blank=True, default="")
    support_grant_id = models.UUIDField(null=True, blank=True)
    scope = models.CharField(max_length=16, choices=Scope.choices, db_index=True)
    action = models.CharField(max_length=100, db_index=True)
    target_type = models.CharField(max_length=64, blank=True, default="")
    target_id = models.CharField(max_length=64, blank=True, default="")
    reason = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    request_id = models.CharField(max_length=64, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "audit_event"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["scope", "-created_at"], name="idx_audit_scope_created"),
            models.Index(fields=["institute_id", "-created_at"], name="idx_audit_inst_created"),
            models.Index(fields=["institute_id", "action", "-created_at"], name="idx_audit_inst_action"),
        ]

    def __str__(self) -> str:
        return f"{self.scope}:{self.action} ({self.id})"
