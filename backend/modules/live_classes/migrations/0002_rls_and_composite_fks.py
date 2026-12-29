from django.db import migrations

from modules.common.rls_migration import build_rls_and_fk_forward_sql, build_rls_and_fk_reverse_sql

H01_RLS_TABLES = [
    "live_classes_room",
    "live_classes_join_grant",
    "live_classes_participant_session",
    "live_classes_chat_message",
    "live_classes_hand_raise",
    "live_classes_moderation_event",
]

H01_COMPOSITE_FKS = [
    ("live_classes_room", "fk_lroom_inst_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("live_classes_room", "fk_lroom_inst_sess", "class_session_id", "academics_class_session", "RESTRICT"),
    ("live_classes_room", "fk_lroom_inst_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("live_classes_room", "fk_lroom_inst_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("live_classes_room", "fk_lroom_inst_host", "host_teacher_membership_id", "tenants_membership", "RESTRICT"),
    ("live_classes_join_grant", "fk_lgrant_inst_room", "room_id", "live_classes_room", "RESTRICT"),
    ("live_classes_join_grant", "fk_lgrant_inst_mem", "membership_id", "tenants_membership", "RESTRICT"),
    ("live_classes_participant_session", "fk_lpsess_inst_room", "room_id", "live_classes_room", "RESTRICT"),
    ("live_classes_participant_session", "fk_lpsess_inst_mem", "membership_id", "tenants_membership", "RESTRICT"),
    ("live_classes_chat_message", "fk_lchat_inst_room", "room_id", "live_classes_room", "RESTRICT"),
    ("live_classes_chat_message", "fk_lchat_inst_sender", "sender_membership_id", "tenants_membership", "RESTRICT"),
    ("live_classes_hand_raise", "fk_lhand_inst_room", "room_id", "live_classes_room", "RESTRICT"),
    ("live_classes_hand_raise", "fk_lhand_inst_part", "participant_membership_id", "tenants_membership", "RESTRICT"),
    ("live_classes_moderation_event", "fk_lmod_inst_room", "room_id", "live_classes_room", "RESTRICT"),
    ("live_classes_moderation_event", "fk_lmod_inst_target", "target_membership_id", "tenants_membership", "RESTRICT"),
]

H01_APPEND_ONLY_TABLES = [
    "live_classes_join_grant",
    "live_classes_moderation_event",
    "live_classes_webhook_event",
]


class Migration(migrations.Migration):
    dependencies = [
        ("live_classes", "0001_initial"),
        ("academics", "0002_rls_and_composite_fks"),
        ("tenants", "0002_rls_composite_fks_and_audit_immutability"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=H01_RLS_TABLES,
                composite_fks=H01_COMPOSITE_FKS,
                append_only_tables=H01_APPEND_ONLY_TABLES,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=H01_RLS_TABLES,
                composite_fks=H01_COMPOSITE_FKS,
                append_only_tables=H01_APPEND_ONLY_TABLES,
            ),
        ),
    ]
