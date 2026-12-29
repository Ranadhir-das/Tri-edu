-- PostgreSQL 18 Dual-Role Bootstrap for Defense-in-Depth RLS
-- edtech_migrator owns schema & runs migrations; edtech_app is runtime non-owner with NOBYPASSRLS.

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'edtech_migrator') THEN
        CREATE ROLE edtech_migrator LOGIN PASSWORD 'replace_in_local_env_migrator' CREATEDB;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'edtech_app') THEN
        CREATE ROLE edtech_app LOGIN PASSWORD 'replace_in_local_env_app'
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
END
$$;

CREATE EXTENSION IF NOT EXISTS citext;
GRANT CONNECT ON DATABASE edtech_platform_dev TO edtech_app;
GRANT USAGE ON SCHEMA public TO edtech_app;
ALTER DEFAULT PRIVILEGES FOR ROLE edtech_migrator IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO edtech_app;
ALTER DEFAULT PRIVILEGES FOR ROLE edtech_migrator IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO edtech_app;
