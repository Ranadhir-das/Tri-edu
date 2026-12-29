from django.db import migrations

from modules.common.rls_migration import (
    build_rls_and_fk_forward_sql,
    build_rls_and_fk_reverse_sql,
)

BILLING_RLS_TABLES = [
    "billing_fee_plan",
    "billing_fee_plan_component",
    "billing_agreement_sequence",
    "billing_receipt_sequence",
    "billing_student_agreement",
    "billing_fee_installment",
    "billing_fee_concession",
    "billing_manual_payment",
    "billing_payment_allocation",
    "billing_fee_receipt",
    "billing_payment_reversal",
    "billing_fee_ledger",
]

BILLING_COMPOSITE_FKS = [
    ("billing_fee_plan", "fk_fp_tenant_course", "course_id", "academics_course", "RESTRICT"),
    ("billing_fee_plan", "fk_fp_tenant_ay", "academic_year_id", "academics_academic_year", "RESTRICT"),
    ("billing_fee_plan_component", "fk_fpc_tenant_fp", "fee_plan_id", "billing_fee_plan", "CASCADE"),
    ("billing_student_agreement", "fk_agr_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("billing_student_agreement", "fk_agr_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("billing_student_agreement", "fk_agr_tenant_fp", "fee_plan_id", "billing_fee_plan", "RESTRICT"),
    ("billing_fee_installment", "fk_instl_tenant_agr", "agreement_id", "billing_student_agreement", "RESTRICT"),
    ("billing_fee_concession", "fk_conc_tenant_agr", "agreement_id", "billing_student_agreement", "RESTRICT"),
    ("billing_manual_payment", "fk_pay_tenant_agr", "agreement_id", "billing_student_agreement", "RESTRICT"),
    ("billing_manual_payment", "fk_pay_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("billing_manual_payment", "fk_pay_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
    ("billing_payment_allocation", "fk_alloc_tenant_pay", "payment_id", "billing_manual_payment", "RESTRICT"),
    ("billing_payment_allocation", "fk_alloc_tenant_instl", "installment_id", "billing_fee_installment", "RESTRICT"),
    ("billing_fee_receipt", "fk_rcpt_tenant_pay", "payment_id", "billing_manual_payment", "RESTRICT"),
    ("billing_fee_receipt", "fk_rcpt_tenant_agr", "agreement_id", "billing_student_agreement", "RESTRICT"),
    ("billing_fee_receipt", "fk_rcpt_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("billing_payment_reversal", "fk_rev_tenant_pay", "original_payment_id", "billing_manual_payment", "RESTRICT"),
    ("billing_payment_reversal", "fk_rev_tenant_agr", "agreement_id", "billing_student_agreement", "RESTRICT"),
    ("billing_fee_ledger", "fk_led_tenant_agr", "agreement_id", "billing_student_agreement", "RESTRICT"),
    ("billing_fee_ledger", "fk_led_tenant_stu", "student_profile_id", "admissions_student_profile", "RESTRICT"),
    ("billing_fee_ledger", "fk_led_tenant_branch", "branch_id", "tenants_branch", "RESTRICT"),
]

BILLING_APPEND_ONLY_TABLES = [
    "billing_fee_receipt",
    "billing_payment_reversal",
    "billing_fee_ledger",
]


class Migration(migrations.Migration):
    dependencies = [
        ("billing", "0001_initial"),
        ("academics", "0002_rls_and_composite_fks"),
        ("admissions", "0002_rls_and_composite_fks"),
        ("tenants", "0002_rls_composite_fks_and_audit_immutability"),
    ]

    operations = [
        migrations.RunSQL(
            sql=build_rls_and_fk_forward_sql(
                rls_tables=BILLING_RLS_TABLES,
                composite_fks=BILLING_COMPOSITE_FKS,
                append_only_tables=BILLING_APPEND_ONLY_TABLES,
            ),
            reverse_sql=build_rls_and_fk_reverse_sql(
                rls_tables=BILLING_RLS_TABLES,
                composite_fks=BILLING_COMPOSITE_FKS,
                append_only_tables=BILLING_APPEND_ONLY_TABLES,
            ),
        ),
    ]
