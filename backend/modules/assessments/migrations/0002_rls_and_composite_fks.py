from django.db import migrations

from modules.common.rls_migration import build_rls_and_fk_forward_sql, build_rls_and_fk_reverse_sql

G03_G04_RLS_TABLES = [
    "assessments_question_bank",
    "assessments_question",
    "assessments_question_version",
    "assessments_exam",
    "assessments_exam_item",
    "assessments_exam_audience",
    "assessments_exam_accommodation",
    "assessments_exam_version",
    "assessments_exam_version_item",
    "assessments_exam_attempt",
    "assessments_attempt_answer",
    "assessments_attempt_event",
    "assessments_manual_grading_record",
    "assessments_exam_result",
    "assessments_result_publication",
    "assessments_result_revision",
]

G03_G04_COMPOSITE_FKS = [
    ("assessments_question_bank", "fk_qbank_inst_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("assessments_question_bank", "fk_qbank_inst_crs", "course_id", "academics_course", "RESTRICT"),
    ("assessments_question", "fk_q_inst_bank", "bank_id", "assessments_question_bank", "RESTRICT"),
    ("assessments_question", "fk_q_inst_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("assessments_question_version", "fk_qver_inst_q", "question_id", "assessments_question", "RESTRICT"),
    ("assessments_question_version", "fk_qver_inst_file", "attachment_file_id", "content_file_asset", "RESTRICT"),
    ("assessments_exam", "fk_exam_inst_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("assessments_exam", "fk_exam_inst_crs", "course_id", "academics_course", "RESTRICT"),
    ("assessments_exam", "fk_exam_inst_subj", "subject_id", "academics_subject", "RESTRICT"),
    ("assessments_exam_item", "fk_exitem_inst_exam", "exam_id", "assessments_exam", "RESTRICT"),
    ("assessments_exam_item", "fk_exitem_inst_qver", "question_version_id", "assessments_question_version", "RESTRICT"),
    ("assessments_exam_audience", "fk_exaud_inst_exam", "exam_id", "assessments_exam", "RESTRICT"),
    ("assessments_exam_audience", "fk_exaud_inst_batch", "batch_id", "academics_batch", "RESTRICT"),
    ("assessments_exam_accommodation", "fk_exacc_inst_exam", "exam_id", "assessments_exam", "RESTRICT"),
    ("assessments_exam_accommodation", "fk_exacc_inst_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("assessments_exam_version", "fk_exver_inst_exam", "exam_id", "assessments_exam", "RESTRICT"),
    ("assessments_exam_version_item", "fk_exvi_inst_ver", "exam_version_id", "assessments_exam_version", "RESTRICT"),
    ("assessments_exam_version_item", "fk_exvi_inst_qver", "question_version_id", "assessments_question_version", "RESTRICT"),
    ("assessments_exam_attempt", "fk_att_inst_exam", "exam_id", "assessments_exam", "RESTRICT"),
    ("assessments_exam_attempt", "fk_att_inst_ver", "exam_version_id", "assessments_exam_version", "RESTRICT"),
    ("assessments_exam_attempt", "fk_att_inst_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("assessments_exam_attempt", "fk_att_inst_enr", "enrollment_id", "academics_batch_enrollment", "RESTRICT"),
    ("assessments_attempt_answer", "fk_attans_inst_att", "attempt_id", "assessments_exam_attempt", "RESTRICT"),
    ("assessments_attempt_answer", "fk_attans_inst_vi", "version_item_id", "assessments_exam_version_item", "RESTRICT"),
    ("assessments_attempt_event", "fk_attev_inst_att", "attempt_id", "assessments_exam_attempt", "RESTRICT"),
    ("assessments_manual_grading_record", "fk_mgr_inst_att", "attempt_id", "assessments_exam_attempt", "RESTRICT"),
    ("assessments_manual_grading_record", "fk_mgr_inst_ans", "attempt_answer_id", "assessments_attempt_answer", "RESTRICT"),
    ("assessments_exam_result", "fk_exres_inst_exam", "exam_id", "assessments_exam", "RESTRICT"),
    ("assessments_exam_result", "fk_exres_inst_ver", "exam_version_id", "assessments_exam_version", "RESTRICT"),
    ("assessments_exam_result", "fk_exres_inst_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("assessments_exam_result", "fk_exres_inst_att", "attempt_id", "assessments_exam_attempt", "RESTRICT"),
    ("assessments_result_publication", "fk_respub_inst_exam", "exam_id", "assessments_exam", "RESTRICT"),
    ("assessments_result_publication", "fk_respub_inst_ver", "exam_version_id", "assessments_exam_version", "RESTRICT"),
    ("assessments_result_revision", "fk_resrev_inst_res", "result_id", "assessments_exam_result", "RESTRICT"),
]

G03_G04_APPEND_ONLY_TABLES = [
    "assessments_question_version",
    "assessments_exam_version",
    "assessments_exam_version_item",
    "assessments_attempt_event",
    "assessments_manual_grading_record",
    "assessments_result_publication",
    "assessments_result_revision",
]


class Migration(migrations.Migration):
    dependencies = [
        ("assessments", "0001_initial"),
        ("content", "0002_rls_and_composite_fks"),
        ("academics", "0002_rls_and_composite_fks"),
        ("admissions", "0002_rls_and_composite_fks"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=G03_G04_RLS_TABLES,
                composite_fks=G03_G04_COMPOSITE_FKS,
                append_only_tables=G03_G04_APPEND_ONLY_TABLES,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=G03_G04_RLS_TABLES,
                composite_fks=G03_G04_COMPOSITE_FKS,
                append_only_tables=G03_G04_APPEND_ONLY_TABLES,
            ),
        ),
    ]
