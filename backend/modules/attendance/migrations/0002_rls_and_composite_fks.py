from django.db import migrations

from modules.common.rls_migration import (
    build_rls_and_fk_forward_sql,
    build_rls_and_fk_reverse_sql,
)

ATTENDANCE_RLS_TABLES = [
    "attendance_teacher_work",
    "attendance_teacher_correction",
    "attendance_student_register",
    "attendance_student_record",
    "attendance_qr_token",
    "attendance_qr_checkin",
    "attendance_student_correction",
]

ATTENDANCE_COMPOSITE_FKS = [
    ("attendance_teacher_work", "fk_twa_tenant_staff", "staff_membership_id", "tenants_membership", "RESTRICT"),
    ("attendance_teacher_work", "fk_twa_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("attendance_teacher_correction", "fk_twc_tenant_twa", "work_attendance_id", "attendance_teacher_work", "RESTRICT"),
    ("attendance_student_register", "fk_reg_tenant_sess", "session_id", "academics_class_session", "RESTRICT"),
    ("attendance_student_register", "fk_reg_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("attendance_student_register", "fk_reg_tenant_teacher", "responsible_teacher_id", "tenants_membership", "RESTRICT"),
    ("attendance_student_record", "fk_sar_tenant_reg", "register_id", "attendance_student_register", "RESTRICT"),
    ("attendance_student_record", "fk_sar_tenant_sess", "session_id", "academics_class_session", "RESTRICT"),
    ("attendance_student_record", "fk_sar_tenant_enr", "enrollment_id", "academics_batch_enrollment", "RESTRICT"),
    ("attendance_student_record", "fk_sar_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("attendance_qr_token", "fk_qrt_tenant_sess", "session_id", "academics_class_session", "RESTRICT"),
    ("attendance_qr_checkin", "fk_qrc_tenant_sess", "session_id", "academics_class_session", "RESTRICT"),
    ("attendance_qr_checkin", "fk_qrc_tenant_tok", "qr_token_id", "attendance_qr_token", "RESTRICT"),
    ("attendance_qr_checkin", "fk_qrc_tenant_enr", "enrollment_id", "academics_batch_enrollment", "RESTRICT"),
    ("attendance_qr_checkin", "fk_qrc_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("attendance_student_correction", "fk_stc_tenant_rec", "record_id", "attendance_student_record", "RESTRICT"),
]


class Migration(migrations.Migration):
    dependencies = [
        ("attendance", "0001_initial"),
        ("academics", "0002_rls_and_composite_fks"),
        ("admissions", "0002_rls_and_composite_fks"),
        ("tenants", "0002_rls_composite_fks_and_audit_immutability"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=ATTENDANCE_RLS_TABLES,
                composite_fks=ATTENDANCE_COMPOSITE_FKS,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=ATTENDANCE_RLS_TABLES,
                composite_fks=ATTENDANCE_COMPOSITE_FKS,
            ),
        ),
    ]
