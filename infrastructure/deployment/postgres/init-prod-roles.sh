#!/bin/sh
set -eu

# PostgreSQL 18 Dual-Role Bootstrap for Tri - Edu Production (Defense-in-Depth RLS)
# - edtech_migrator owns the schema and executes Django migrations exclusively.
# - edtech_app is a non-owner runtime role with NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS.

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v migrator_user="$DATABASE_MIGRATOR_USER" \
  -v migrator_pw="$DATABASE_MIGRATOR_PASSWORD" \
  -v app_user="$DATABASE_APP_USER" \
  -v app_pw="$DATABASE_APP_PASSWORD" \
  -v db_name="$POSTGRES_DB" <<'EOSQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'migrator_user', :'migrator_pw')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'migrator_user')
\gexec

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS', :'app_user', :'app_pw')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'app_user')
\gexec

SELECT format('ALTER DATABASE %I OWNER TO %I', :'db_name', :'migrator_user') \gexec
SELECT format('ALTER SCHEMA public OWNER TO %I', :'migrator_user') \gexec

CREATE EXTENSION IF NOT EXISTS citext;

SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'app_user') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'app_user') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migrator_user', :'app_user') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migrator_user', :'app_user') \gexec
EOSQL
