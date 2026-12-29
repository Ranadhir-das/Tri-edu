from django.db import migrations

from modules.common.rls_migration import build_rls_and_fk_forward_sql, build_rls_and_fk_reverse_sql

G01_RLS_TABLES = [
    "content_storage_usage",
    "content_file_asset",
    "content_upload_intent",
    "content_file_scan_record",
    "content_file_access_event",
    "content_resource_category",
    "content_resource",
    "content_resource_version",
    "content_resource_audience",
    "content_resource_entitlement",
]

G01_COMPOSITE_FKS = [
    ("content_upload_intent", "fk_intent_inst_file", "file_asset_id", "content_file_asset", "RESTRICT"),
    ("content_file_scan_record", "fk_scan_inst_file", "file_asset_id", "content_file_asset", "RESTRICT"),
    ("content_file_access_event", "fk_acc_inst_file", "file_asset_id", "content_file_asset", "RESTRICT"),
    ("content_file_access_event", "fk_acc_inst_mem", "membership_id", "tenants_membership", "RESTRICT"),
    ("content_resource", "fk_res_inst_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("content_resource", "fk_res_inst_course", "course_id", "academics_course", "RESTRICT"),
    ("content_resource", "fk_res_inst_subject", "subject_id", "academics_subject", "RESTRICT"),
    ("content_resource", "fk_res_inst_cat", "category_id", "content_resource_category", "RESTRICT"),
    ("content_resource", "fk_res_inst_sess", "class_session_id", "academics_class_session", "RESTRICT"),
    ("content_resource", "fk_res_inst_file", "current_file_id", "content_file_asset", "RESTRICT"),
    ("content_resource_version", "fk_resver_inst_res", "resource_id", "content_resource", "RESTRICT"),
    ("content_resource_version", "fk_resver_inst_file", "file_asset_id", "content_file_asset", "RESTRICT"),
    ("content_resource_audience", "fk_resaud_inst_res", "resource_id", "content_resource", "RESTRICT"),
    ("content_resource_audience", "fk_resaud_inst_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("content_resource_audience", "fk_resaud_inst_course", "course_id", "academics_course", "RESTRICT"),
    ("content_resource_audience", "fk_resaud_inst_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("content_resource_audience", "fk_resaud_inst_sess", "class_session_id", "academics_class_session", "RESTRICT"),
    ("content_resource_entitlement", "fk_resent_inst_res", "resource_id", "content_resource", "RESTRICT"),
    ("content_resource_entitlement", "fk_resent_inst_stu", "student_membership_id", "tenants_membership", "RESTRICT"),
]

G01_APPEND_ONLY_TABLES = [
    "content_file_scan_record",
    "content_file_access_event",
    "content_resource_version",
]


class Migration(migrations.Migration):
    dependencies = [
        ("content", "0001_initial"),
        ("academics", "0002_rls_and_composite_fks"),
        ("tenants", "0002_rls_composite_fks_and_audit_immutability"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=G01_RLS_TABLES,
                composite_fks=G01_COMPOSITE_FKS,
                append_only_tables=G01_APPEND_ONLY_TABLES,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=G01_RLS_TABLES,
                composite_fks=G01_COMPOSITE_FKS,
                append_only_tables=G01_APPEND_ONLY_TABLES,
            ),
        ),
    ]
