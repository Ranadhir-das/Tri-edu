# Deployment Templates (Non-Provisioned)

Deployment manifests for staging and production will be finalized in Gate I upon explicit infrastructure authorization.

- **No cloud services, domains, SSL certificates, Apple Developer accounts, or remote databases have been provisioned.**
- Production deployments must enforce:
  - `DJANGO_SETTINGS_MODULE=config.settings.production`
  - Distinct PostgreSQL `edtech_migrator` (migration job only) and `edtech_app` (`NOBYPASSRLS`, runtime only)
  - Managed Valkey / Redis TLS endpoint (`VALKEY_URL`)
  - Private S3 bucket (`BlockPublicAcls`, `BlockPublicPolicy`)
  - Secret manager injection (zero committed `.env` files)
