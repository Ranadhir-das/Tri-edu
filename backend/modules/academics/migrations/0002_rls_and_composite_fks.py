from django.db import migrations

from modules.common.rls_migration import (
    build_rls_and_fk_forward_sql,
    build_rls_and_fk_reverse_sql,
)

ACADEMICS_RLS_TABLES = [
    "academics_academic_year",
    "academics_course",
    "academics_subject",
    "academics_course_subject",
    "academics_classroom",
    "academics_batch",
    "academics_teacher_profile",
    "academics_teacher_expertise",
    "academics_teacher_assignment",
    "academics_batch_enrollment",
    "academics_timetable_slot",
    "academics_timetable_exception",
    "academics_class_session",
    "academics_class_session_history",
]

ACADEMICS_COMPOSITE_FKS = [
    ("academics_course_subject", "fk_cs_tenant_course", "course_id", "academics_course", "RESTRICT"),
    ("academics_course_subject", "fk_cs_tenant_subject", "subject_id", "academics_subject", "RESTRICT"),
    ("academics_classroom", "fk_room_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("academics_batch", "fk_batch_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("academics_batch", "fk_batch_tenant_ay", "academic_year_id", "academics_academic_year", "RESTRICT"),
    ("academics_batch", "fk_batch_tenant_course", "course_id", "academics_course", "RESTRICT"),
    ("academics_teacher_profile", "fk_tprof_tenant_mem", "membership_id", "tenants_membership", "RESTRICT"),
    ("academics_teacher_expertise", "fk_texp_tenant_prof", "teacher_profile_id", "academics_teacher_profile", "CASCADE"),
    ("academics_teacher_expertise", "fk_texp_tenant_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("academics_teacher_assignment", "fk_tassign_tenant_mem", "teacher_membership_id", "tenants_membership", "RESTRICT"),
    ("academics_teacher_assignment", "fk_tassign_tenant_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("academics_teacher_assignment", "fk_tassign_tenant_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("academics_batch_enrollment", "fk_enr_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("academics_batch_enrollment", "fk_enr_tenant_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("academics_batch_enrollment", "fk_enr_tenant_from", "transferred_from_id", "academics_batch_enrollment", "RESTRICT"),
    ("academics_timetable_slot", "fk_tt_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("academics_timetable_slot", "fk_tt_tenant_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("academics_timetable_slot", "fk_tt_tenant_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("academics_timetable_slot", "fk_tt_tenant_teacher", "teacher_membership_id", "tenants_membership", "RESTRICT"),
    ("academics_timetable_slot", "fk_tt_tenant_room", "classroom_id", "academics_classroom", "RESTRICT"),
    ("academics_timetable_exception", "fk_ttexc_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("academics_timetable_exception", "fk_ttexc_tenant_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("academics_class_session", "fk_sess_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("academics_class_session", "fk_sess_tenant_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("academics_class_session", "fk_sess_tenant_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("academics_class_session", "fk_sess_tenant_slot", "timetable_slot_id", "academics_timetable_slot", "RESTRICT"),
    ("academics_class_session", "fk_sess_tenant_teacher", "teacher_membership_id", "tenants_membership", "RESTRICT"),
    ("academics_class_session", "fk_sess_tenant_sub", "substitute_teacher_membership_id", "tenants_membership", "RESTRICT"),
    ("academics_class_session", "fk_sess_tenant_room", "classroom_id", "academics_classroom", "RESTRICT"),
    ("academics_class_session_history", "fk_sesshist_tenant_sess", "session_id", "academics_class_session", "RESTRICT"),
]

ACADEMICS_APPEND_ONLY_TABLES = [
    "academics_class_session_history",
]


class Migration(migrations.Migration):
    dependencies = [
        ("academics", "0001_initial"),
        ("admissions", "0002_rls_and_composite_fks"),
        ("tenants", "0002_rls_composite_fks_and_audit_immutability"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=ACADEMICS_RLS_TABLES,
                composite_fks=ACADEMICS_COMPOSITE_FKS,
                append_only_tables=ACADEMICS_APPEND_ONLY_TABLES,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=ACADEMICS_RLS_TABLES,
                composite_fks=ACADEMICS_COMPOSITE_FKS,
                append_only_tables=ACADEMICS_APPEND_ONLY_TABLES,
            ),
        ),
    ]
