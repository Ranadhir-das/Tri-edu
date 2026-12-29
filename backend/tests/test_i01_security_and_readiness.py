from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
from datetime import timedelta
from pathlib import Path

import pytest
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from modules.admissions.models import StudentProfile
from modules.audit.models import AuditEvent
from modules.common.context import rls_tenant_context
from modules.common.logging import JsonLogFormatter, SensitiveDataRedactionFilter
from modules.identity.models import AuthSession
from modules.identity.retention import (
    RETENTION_POLICY_REGISTRY,
    apply_ephemeral_auth_hygiene,
    build_student_anonymization_dry_run_plan,
    inspect_ephemeral_hygiene_candidates,
)
from tests.conftest import mobile_client_for

pytestmark = pytest.mark.django_db

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _import_production_settings(env_overrides: dict[str, str]) -> subprocess.CompletedProcess[str]:
    base_env = {
        **os.environ,
        "DJANGO_SETTINGS_MODULE": "config.settings.production",
        "DJANGO_SECRET_KEY": "A" * 64,
        "VALKEY_URL": "redis://127.0.0.1:6379/1",
        "DJANGO_ALLOWED_HOSTS": "api.example.edu",
        "PRIVATE_STORAGE_BACKEND": "s3",
        "PRIVATE_S3_BUCKET": "edtech-prod-private",
        "FILE_SCANNER_BACKEND": "clamav",
        "CLAMAV_HOST": "clamav.internal",
        "LIVEKIT_ENABLED": "true",
        "LIVEKIT_MODE": "livekit_server",
        "LIVEKIT_URL": "https://livekit.internal:7880",
        "LIVEKIT_PUBLIC_WS_URL": "wss://livekit.example.edu",
        "LIVEKIT_API_KEY": "prod_livekit_key_verified",
        "LIVEKIT_API_SECRET": "P" * 40,
    }
    base_env.update(env_overrides)
    return subprocess.run(
        [sys.executable, "-c", "import config.settings.production as p; print('PROD_OK', p.DEBUG)"],
        cwd=str(BACKEND_DIR),
        env=base_env,
        capture_output=True,
        text=True,
        check=False,
    )


def test_i01_production_settings_fail_closed_matrix():
    """Verify production settings refuse startup for every unsafe configuration combination."""
    # Valid hardened baseline imports cleanly with DEBUG=False
    ok = _import_production_settings({})
    assert ok.returncode == 0, ok.stderr
    assert "PROD_OK False" in ok.stdout

    # Each unsafe override MUST fail closed with ImproperlyConfigured (non-zero exit)
    unsafe_cases = [
        {"DJANGO_SECRET_KEY": "short-dev-only-secret"},
        {"VALKEY_URL": ""},
        {"DJANGO_ALLOWED_HOSTS": "*"},
        {"PRIVATE_STORAGE_BACKEND": "local"},
        {"FILE_SCANNER_BACKEND": "strict_quarantine"},
        {"LIVEKIT_MODE": "local_simulation"},
        {"LIVEKIT_PUBLIC_WS_URL": "ws://insecure.example.edu"},
        {"LIVEKIT_API_SECRET": "devsecret_local_only_short"},
    ]
    for override in unsafe_cases:
        res = _import_production_settings(override)
        assert res.returncode != 0, f"Expected production fail-closed for {override}"
        assert "ImproperlyConfigured" in res.stderr


def test_i01_security_headers_deep_readiness_and_log_redaction(synthetic_world):
    """Verify OWASP security headers, NOBYPASSRLS readiness probe, and structured JSON log redaction."""
    anon = APIClient()
    live = anon.get("/health/live")
    assert live.status_code == 200
    assert live.json()["status"] == "ok"

    ready = anon.get("/health/ready")
    assert ready.status_code == 200
    body = ready.json()
    assert body["status"] == "ready"
    assert body["database"] == "connected"
    assert body["rls_role_safe"] is True
    assert "subsystems" in body
    assert "password" not in json.dumps(body).lower()

    # Authenticated API response MUST carry strict no-store, CSP, nosniff, DENY, and Request-ID
    owner_client, _ = mobile_client_for(synthetic_world["owner_a"].email, synthetic_world["password"])
    me_res = owner_client.get("/api/v1/me")
    assert me_res.status_code == 200
    assert me_res["X-Content-Type-Options"] == "nosniff"
    assert me_res["X-Frame-Options"] == "DENY"
    assert me_res["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "geolocation=()" in me_res["Permissions-Policy"]
    assert "default-src 'none'" in me_res["Content-Security-Policy"]
    assert "no-store" in me_res["Cache-Control"]
    assert me_res["X-Request-ID"]

    # Structured log redaction audit across auth/LiveKit/MFA secrets
    filt = SensitiveDataRedactionFilter()
    fmt = JsonLogFormatter()
    rec = logging.LogRecord(
        name="edtech.security.audit",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg=(
            "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.secretpayload.sig "
            "password=MySecretPassword! totp_secret=JBSWY3DPEHPK3PXP"
        ),
        args=(),
        exc_info=None,
    )
    rec.extra_data = {
        "refresh_token": "rt_raw_value_123",
        "recovery_code": "REC-9999",
        "livekit_api_secret": "super_secret_livekit_key",
        "safe_field": "visible_value",
    }
    assert filt.filter(rec) is True
    formatted = fmt.format(rec)
    leaked_tokens = (
        "secretpayload",
        "MySecretPassword!",
        "JBSWY3DPEHPK3PXP",
        "rt_raw_value_123",
        "REC-9999",
        "super_secret_livekit_key",
    )
    for leaked in leaked_tokens:
        assert leaked not in formatted
    assert "visible_value" in formatted


def test_i01_dpdp_retention_hygiene_and_non_destructive_anonymization_preview(synthetic_world, capsys):
    """Verify ephemeral auth hygiene purges only >90d expired tokens while preserving audit & academic records."""
    assert len(RETENTION_POLICY_REGISTRY) >= 6
    now = timezone.now()
    old_cutoff = now - timedelta(days=120)

    # Create one expired >90d session and one active session
    old_sess = AuthSession.objects.create(
        user=synthetic_world["student_a1"],
        client_type=AuthSession.ClientType.WEB,
        refresh_token_hash="a" * 64,
        expires_at=old_cutoff,
        revoked_at=old_cutoff,
        revoked_reason="expired_for_retention_test",
    )
    active_sess = AuthSession.objects.create(
        user=synthetic_world["student_a1"],
        client_type=AuthSession.ClientType.WEB,
        refresh_token_hash="b" * 64,
        expires_at=now + timedelta(days=7),
    )

    audit_before = AuditEvent.objects.count()
    preview = inspect_ephemeral_hygiene_candidates(older_than_days=90)
    assert preview["eligible_ephemeral_auth_sessions"] >= 1
    assert "audit_and_security_events" in preview["immutable_protected_tables"]

    # Management command dry-run outputs valid JSON without deleting anything
    call_command("check_retention_readiness")
    cmd_out = json.loads(capsys.readouterr().out)
    assert cmd_out["applied"] is False
    assert AuthSession.objects.filter(id=old_sess.id).exists()

    # Apply ephemeral hygiene -> removes ONLY >90d expired session; keeps active session & all AuditEvents!
    res = apply_ephemeral_auth_hygiene(older_than_days=90)
    assert res["deleted_sessions"] >= 1
    assert not AuthSession.objects.filter(id=old_sess.id).exists()
    assert AuthSession.objects.filter(id=active_sess.id).exists()
    assert AuditEvent.objects.count() == audit_before

    # Verify non-destructive DPDP student anonymization dry-run plan
    inst_a = synthetic_world["inst_a"]
    with rls_tenant_context(inst_a.id):
        sp = StudentProfile.objects.create(
            institute=inst_a,
            membership=synthetic_world["student_a1_mem"],
            primary_branch=synthetic_world["a_b1"],
            admission_number="ADM-DPDP-001",
            full_name="Retention Preview Student",
            contact_email=synthetic_world["student_a1"].email,
            admission_date=now.date(),
            academic_year_label="2026-27",
            admitted_by=synthetic_world["owner_a"],
        )
    plan = build_student_anonymization_dry_run_plan(institute_id=inst_a.id, student_profile_id=sp.id)
    assert plan["dry_run"] is True
    assert plan["hard_delete_executed"] is False
    assert plan["legal_signoff_required"] is True
