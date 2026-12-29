from django.db import migrations

from modules.common.rls_migration import (
    build_rls_and_fk_forward_sql,
    build_rls_and_fk_reverse_sql,
)

ADMISSIONS_RLS_TABLES = [
    "admissions_student_sequence",
    "admissions_enquiry",
    "admissions_enquiry_activity",
    "admissions_student_profile",
    "admissions_student_history",
    "admissions_guardian_verification_event",
    "admissions_import_job",
    "admissions_import_row",
]

ADMISSIONS_COMPOSITE_FKS = [
    ("admissions_enquiry", "fk_enq_tenant_branch", "interested_branch_id", "tenants_branch", "RESTRICT"),
    ("admissions_enquiry", "fk_enq_tenant_assignee", "assigned_to_id", "tenants_membership", "RESTRICT"),
    ("admissions_enquiry_activity", "fk_enq_act_tenant_enq", "enquiry_id", "admissions_enquiry", "RESTRICT"),
    ("admissions_student_profile", "fk_stu_tenant_membership", "membership_id", "tenants_membership", "RESTRICT"),
    ("admissions_student_profile", "fk_stu_tenant_branch", "primary_branch_id", "tenants_branch", "RESTRICT"),
    ("admissions_student_profile", "fk_stu_tenant_enquiry", "source_enquiry_id", "admissions_enquiry", "RESTRICT"),
    ("admissions_student_history", "fk_stu_hist_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("admissions_guardian_verification_event", "fk_gve_tenant_rel", "relationship_id", "identity_guardian_relationship", "RESTRICT"),
    ("admissions_import_row", "fk_imp_row_tenant_job", "job_id", "admissions_import_job", "CASCADE"),
    ("admissions_import_row", "fk_imp_row_tenant_stu", "created_student_id", "admissions_student_profile", "RESTRICT"),
]

ADMISSIONS_APPEND_ONLY_TABLES = [
    "admissions_enquiry_activity",
    "admissions_student_history",
    "admissions_guardian_verification_event",
]


class Migration(migrations.Migration):
    dependencies = [
        ("admissions", "0001_initial"),
        ("identity", "0003_guardianrelationship_is_primary_and_more"),
        ("tenants", "0002_rls_composite_fks_and_audit_immutability"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=ADMISSIONS_RLS_TABLES,
                composite_fks=ADMISSIONS_COMPOSITE_FKS,
                append_only_tables=ADMISSIONS_APPEND_ONLY_TABLES,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=ADMISSIONS_RLS_TABLES,
                composite_fks=ADMISSIONS_COMPOSITE_FKS,
                append_only_tables=ADMISSIONS_APPEND_ONLY_TABLES,
            ),
        ),
    ]
