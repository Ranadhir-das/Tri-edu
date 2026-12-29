from django.db import migrations

from modules.common.rls_migration import build_rls_and_fk_forward_sql, build_rls_and_fk_reverse_sql

G02_RLS_TABLES = [
    "assignments_assignment",
    "assignments_attachment",
    "assignments_submission",
    "assignments_submission_version",
    "assignments_submission_attachment",
    "assignments_grade_event",
]

G02_COMPOSITE_FKS = [
    ("assignments_assignment", "fk_assign_inst_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("assignments_assignment", "fk_assign_inst_course", "course_id", "academics_course", "RESTRICT"),
    ("assignments_assignment", "fk_assign_inst_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("assignments_assignment", "fk_assign_inst_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("assignments_assignment", "fk_assign_inst_teacher", "assigned_teacher_id", "tenants_membership", "RESTRICT"),
    ("assignments_attachment", "fk_assignatt_inst_assign", "assignment_id", "assignments_assignment", "RESTRICT"),
    ("assignments_attachment", "fk_assignatt_inst_file", "file_asset_id", "content_file_asset", "RESTRICT"),
    ("assignments_submission", "fk_sub_inst_assign", "assignment_id", "assignments_assignment", "RESTRICT"),
    ("assignments_submission", "fk_sub_inst_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("assignments_submission", "fk_sub_inst_enr", "enrollment_id", "academics_batch_enrollment", "RESTRICT"),
    ("assignments_submission_version", "fk_subver_inst_sub", "submission_id", "assignments_submission", "RESTRICT"),
    ("assignments_submission_attachment", "fk_subatt_inst_ver", "submission_version_id", "assignments_submission_version", "RESTRICT"),
    ("assignments_submission_attachment", "fk_subatt_inst_file", "file_asset_id", "content_file_asset", "RESTRICT"),
    ("assignments_grade_event", "fk_grev_inst_sub", "submission_id", "assignments_submission", "RESTRICT"),
    ("assignments_grade_event", "fk_grev_inst_ver", "submission_version_id", "assignments_submission_version", "RESTRICT"),
]

G02_APPEND_ONLY_TABLES = [
    "assignments_submission_version",
    "assignments_grade_event",
]


class Migration(migrations.Migration):
    dependencies = [
        ("assignments", "0001_initial"),
        ("content", "0002_rls_and_composite_fks"),
        ("academics", "0002_rls_and_composite_fks"),
        ("admissions", "0002_rls_and_composite_fks"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=G02_RLS_TABLES,
                composite_fks=G02_COMPOSITE_FKS,
                append_only_tables=G02_APPEND_ONLY_TABLES,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=G02_RLS_TABLES,
                composite_fks=G02_COMPOSITE_FKS,
                append_only_tables=G02_APPEND_ONLY_TABLES,
            ),
        ),
    ]
