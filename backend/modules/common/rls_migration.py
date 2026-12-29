from __future__ import annotations

import re
from collections.abc import Sequence

_IDENT_RE = re.compile(r"^[a-z][a-z0-9_]*$")


def _safe_ident(name: str) -> str:
    if not _IDENT_RE.match(name):
        raise ValueError(f"Unsafe SQL identifier in migration DDL: {name!r}")
    return name


def build_rls_and_fk_forward_sql(
    *,
    rls_tables: Sequence[str],
    composite_fks: Sequence[tuple[str, str, str, str, str]],
    append_only_tables: Sequence[str] = (),
) -> str:
    """Build deterministic PostgreSQL 18 DDL for Gate F–H tenant-owned tables.

    Args:
        rls_tables: Tenant-owned table names with an `institute_id` column.
        composite_fks: Tuples of `(table, constraint_name, fk_column, ref_table, on_delete)`.
        append_only_tables: Tables where `edtech_app` must NOT update or delete rows.
    """
    statements: list[str] = []

    for table, constraint_name, fk_column, ref_table, on_delete in composite_fks:
        t = _safe_ident(table)
        cn = _safe_ident(constraint_name)
        fc = _safe_ident(fk_column)
        rt = _safe_ident(ref_table)
        if on_delete not in {"RESTRICT", "CASCADE", "SET NULL", "NO ACTION"}:
            raise ValueError(f"Unsupported ON DELETE action: {on_delete!r}")
        statements.append(
            f"""
            ALTER TABLE {t}
                DROP CONSTRAINT IF EXISTS {cn};
            ALTER TABLE {t}
                ADD CONSTRAINT {cn}
                FOREIGN KEY (institute_id, {fc})
                REFERENCES {rt} (institute_id, id)
                ON DELETE {on_delete};
            """
        )

    statements.append(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edtech_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO edtech_app;
                GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO edtech_app;
            END IF;
        END $$;
        """
    )

    for table in append_only_tables:
        t = _safe_ident(table)
        trigger_name = _safe_ident(f"trg_prevent_{t}_mutation")
        statements.append(
            f"""
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edtech_app') THEN
                    REVOKE UPDATE, DELETE ON TABLE {t} FROM edtech_app;
                END IF;
            END $$;

            DROP TRIGGER IF EXISTS {trigger_name} ON {t};
            CREATE TRIGGER {trigger_name}
                BEFORE UPDATE OR DELETE ON {t}
                FOR EACH ROW
                EXECUTE FUNCTION prevent_audit_event_mutation();
            """  # noqa: S608  # nosec B608
        )

    for table in rls_tables:
        t = _safe_ident(table)
        pol = _safe_ident(f"tenant_isolation_{t}")
        statements.append(
            f"""
            ALTER TABLE {t} ENABLE ROW LEVEL SECURITY;
            ALTER TABLE {t} FORCE ROW LEVEL SECURITY;
            DROP POLICY IF EXISTS {pol} ON {t};
            CREATE POLICY {pol} ON {t}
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


def build_rls_and_fk_reverse_sql(
    *,
    rls_tables: Sequence[str],
    composite_fks: Sequence[tuple[str, str, str, str, str]],
    append_only_tables: Sequence[str] = (),
) -> str:
    statements: list[str] = []
    for table in reversed(rls_tables):
        statements.append(
            f"""
            DROP POLICY IF EXISTS tenant_isolation_{table} ON {table};
            ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;
            """
        )
    for table in reversed(append_only_tables):
        trigger_name = f"trg_prevent_{table}_mutation"
        statements.append(f"DROP TRIGGER IF EXISTS {trigger_name} ON {table};")
    for table, constraint_name, _fk_column, _ref_table, _on_delete in reversed(composite_fks):
        statements.append(f"ALTER TABLE {table} DROP CONSTRAINT IF EXISTS {constraint_name};")
    return "\n".join(statements)
