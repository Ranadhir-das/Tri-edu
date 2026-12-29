from django.db import migrations

TENANT_RLS_TABLES = [
    "tenants_branch",
    "tenants_role",
    "tenants_role_grant",
    "tenants_membership",
    "tenants_branch_scope",
    "tenants_tenant_subscription",
    "tenants_feature_entitlement",
    "tenants_tenant_setting",
    "tenants_support_grant",
    "identity_guardian_relationship",
]


def _build_forward_sql() -> str:
    statements: list[str] = [
        # 1. Composite tenant-consistent foreign keys (cross-tenant links impossible at DB layer)
        """
        ALTER TABLE tenants_role_grant
            ADD CONSTRAINT fk_role_grant_tenant_role
            FOREIGN KEY (institute_id, role_id)
            REFERENCES tenants_role (institute_id, id)
            ON DELETE CASCADE;
        """,
        """
        ALTER TABLE tenants_membership
            ADD CONSTRAINT fk_membership_tenant_role
            FOREIGN KEY (institute_id, role_id)
            REFERENCES tenants_role (institute_id, id)
            ON DELETE RESTRICT;
        """,
        """
        ALTER TABLE tenants_branch_scope
            ADD CONSTRAINT fk_branch_scope_tenant_membership
            FOREIGN KEY (institute_id, membership_id)
            REFERENCES tenants_membership (institute_id, id)
            ON DELETE CASCADE;
        """,
        """
        ALTER TABLE tenants_branch_scope
            ADD CONSTRAINT fk_branch_scope_tenant_branch
            FOREIGN KEY (institute_id, branch_id)
            REFERENCES tenants_branch (institute_id, id)
            ON DELETE RESTRICT;
        """,
        """
        ALTER TABLE identity_guardian_relationship
            ADD CONSTRAINT fk_guardian_rel_tenant_guardian
            FOREIGN KEY (institute_id, guardian_membership_id)
            REFERENCES tenants_membership (institute_id, id)
            ON DELETE RESTRICT;
        """,
        """
        ALTER TABLE identity_guardian_relationship
            ADD CONSTRAINT fk_guardian_rel_tenant_student
            FOREIGN KEY (institute_id, student_membership_id)
            REFERENCES tenants_membership (institute_id, id)
            ON DELETE RESTRICT;
        """,
        # 2. Runtime privileges for non-owner edtech_app role
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edtech_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO edtech_app;
                GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO edtech_app;
                REVOKE UPDATE, DELETE ON TABLE audit_event FROM edtech_app;
            END IF;
        END $$;
        """,
        # 3. Append-only immutability trigger on audit_event
        """
        CREATE OR REPLACE FUNCTION prevent_audit_event_mutation()
        RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'audit_event is immutable and append-only';
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS trg_prevent_audit_event_mutation ON audit_event;
        CREATE TRIGGER trg_prevent_audit_event_mutation
            BEFORE UPDATE OR DELETE ON audit_event
            FOR EACH ROW
            EXECUTE FUNCTION prevent_audit_event_mutation();
        """,
    ]

    # 4. PostgreSQL Row-Level Security (FORCE ROW LEVEL SECURITY, fail-closed when context absent)
    for table in TENANT_RLS_TABLES:
        statements.append(
            f"""
            ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
            ALTER TABLE {table} FORCE ROW LEVEL SECURITY;
            DROP POLICY IF EXISTS tenant_isolation_{table} ON {table};
            CREATE POLICY tenant_isolation_{table} ON {table}
                FOR ALL
                TO edtech_app
                USING (
                    current_setting('app.platform_bypass', true) = 'on'
                    OR institute_id = NULLIF(current_setting('app.current_institute_id', true), '')::uuid
                )
                WITH CHECK (
                    current_setting('app.platform_bypass', true) = 'on'
                    OR institute_id = NULLIF(current_setting('app.current_institute_id', true), '')::uuid
                );
            """
        )

    return "\n".join(statements)


def _build_reverse_sql() -> str:
    statements: list[str] = [
        "DROP TRIGGER IF EXISTS trg_prevent_audit_event_mutation ON audit_event;",
        "DROP FUNCTION IF EXISTS prevent_audit_event_mutation();",
        "ALTER TABLE identity_guardian_relationship DROP CONSTRAINT IF EXISTS fk_guardian_rel_tenant_student;",
        "ALTER TABLE identity_guardian_relationship DROP CONSTRAINT IF EXISTS fk_guardian_rel_tenant_guardian;",
        "ALTER TABLE tenants_branch_scope DROP CONSTRAINT IF EXISTS fk_branch_scope_tenant_branch;",
        "ALTER TABLE tenants_branch_scope DROP CONSTRAINT IF EXISTS fk_branch_scope_tenant_membership;",
        "ALTER TABLE tenants_membership DROP CONSTRAINT IF EXISTS fk_membership_tenant_role;",
        "ALTER TABLE tenants_role_grant DROP CONSTRAINT IF EXISTS fk_role_grant_tenant_role;",
    ]
    for table in TENANT_RLS_TABLES:
        statements.append(
            f"""
            DROP POLICY IF EXISTS tenant_isolation_{table} ON {table};
            ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;
            """
        )
    return "\n".join(statements)


class Migration(migrations.Migration):
    dependencies = [
        ("audit", "0001_initial"),
        ("identity", "0002_initial"),
        ("tenants", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(sql=_build_forward_sql(), reverse_sql=_build_reverse_sql()),
    ]
