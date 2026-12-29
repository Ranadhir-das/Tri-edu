from django.db import migrations

from modules.common.rls_migration import (
    build_rls_and_fk_forward_sql,
    build_rls_and_fk_reverse_sql,
)

NOTIFICATIONS_RLS_TABLES = [
    "notifications_notice",
    "notifications_outbox_event",
    "notifications_user_inbox",
    "notifications_preference",
]

NOTIFICATIONS_COMPOSITE_FKS = [
    ("notifications_notice", "fk_notice_tenant_branch", "target_branch_id", "tenants_branch", "RESTRICT"),
    ("notifications_notice", "fk_notice_tenant_batch", "target_batch_id", "academics_batch", "RESTRICT"),
    ("notifications_outbox_event", "fk_outbox_tenant_notice", "notice_id", "notifications_notice", "RESTRICT"),
    ("notifications_user_inbox", "fk_inbox_tenant_recip", "recipient_membership_id", "tenants_membership", "RESTRICT"),
    ("notifications_user_inbox", "fk_inbox_tenant_outbox", "outbox_event_id", "notifications_outbox_event", "RESTRICT"),
    ("notifications_user_inbox", "fk_inbox_tenant_notice", "notice_id", "notifications_notice", "RESTRICT"),
    ("notifications_preference", "fk_npref_tenant_mem", "membership_id", "tenants_membership", "RESTRICT"),
]


class Migration(migrations.Migration):
    dependencies = [
        ("notifications", "0001_initial"),
        ("academics", "0002_rls_and_composite_fks"),
        ("tenants", "0002_rls_composite_fks_and_audit_immutability"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=NOTIFICATIONS_RLS_TABLES,
                composite_fks=NOTIFICATIONS_COMPOSITE_FKS,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=NOTIFICATIONS_RLS_TABLES,
                composite_fks=NOTIFICATIONS_COMPOSITE_FKS,
            ),
        ),
    ]
