from rest_framework import serializers

from modules.audit.models import AuditEvent


class AuditEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditEvent
        fields = [
            "id",
            "institute_id",
            "actor_user_id",
            "actor_email",
            "support_grant_id",
            "scope",
            "action",
            "target_type",
            "target_id",
            "reason",
            "metadata",
            "ip_address",
            "request_id",
            "created_at",
        ]
        read_only_fields = fields
