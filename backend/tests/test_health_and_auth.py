from __future__ import annotations

import pyotp
import pytest
from rest_framework.test import APIClient

from modules.identity.services import create_password_reset_request


@pytest.mark.django_db
def test_health_live_and_ready(api_client: APIClient):
    live = api_client.get("/health/live")
    assert live.status_code == 200
    assert live.data["status"] == "ok"

    ready = api_client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.data["status"] == "ready"
    assert ready.data["database"] == "connected"


@pytest.mark.django_db
def test_openapi_schema_endpoint_returns_valid_openapi(api_client: APIClient):
    resp = api_client.get("/api/v1/schema/?format=json")
    assert resp.status_code == 200
    assert resp.data["openapi"].startswith("3.")
    assert "/api/v1/auth/login" in resp.data["paths"]
    assert "/api/v1/institutes/current/branches" in resp.data["paths"]


@pytest.mark.django_db
def test_password_reset_flow_and_non_enumeration(api_client: APIClient, synthetic_world):
    # Unknown email returns same generic 200 response
    unknown = api_client.post(
        "/api/v1/auth/password-reset/request",
        {"email": "nonexistent@test.edtech.local"},
        format="json",
    )
    assert unknown.status_code == 200

    # Valid email generates reset token and allows secure password reset
    raw_token = create_password_reset_request(email=synthetic_world["teacher_a"].email)
    assert raw_token is not None

    confirm = api_client.post(
        "/api/v1/auth/password-reset/confirm",
        {"token": raw_token, "new_password": "BrandNewSecurePassword!987"},
        format="json",
    )
    assert confirm.status_code == 200

    # Old password fails, new password succeeds
    old_login = api_client.post(
        "/api/v1/auth/mobile/login",
        {"email": synthetic_world["teacher_a"].email, "password": synthetic_world["password"]},
        format="json",
    )
    assert old_login.status_code == 401

    new_login = api_client.post(
        "/api/v1/auth/mobile/login",
        {"email": synthetic_world["teacher_a"].email, "password": "BrandNewSecurePassword!987"},
        format="json",
    )
    assert new_login.status_code == 200


@pytest.mark.django_db
def test_mfa_enrollment_enforcement_and_recovery_code(api_client: APIClient, synthetic_world):
    ops = synthetic_world["platform_ops"]
    pwd = synthetic_world["password"]

    login_resp = api_client.post(
        "/api/v1/auth/mobile/login", {"email": ops.email, "password": pwd}, format="json"
    )
    assert login_resp.status_code == 200
    token = login_resp.data["data"]["access_token"]
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    setup_resp = api_client.post("/api/v1/auth/mfa/setup", {}, format="json")
    assert setup_resp.status_code == 200
    secret = setup_resp.data["data"]["secret"]
    recovery_codes = setup_resp.data["data"]["recovery_codes"]
    assert len(recovery_codes) == 8

    confirm_resp = api_client.post(
        "/api/v1/auth/mfa/confirm", {"code": pyotp.TOTP(secret).now()}, format="json"
    )
    assert confirm_resp.status_code == 200

    # Fresh login now requires MFA before Platform Ops endpoints succeed
    c2 = APIClient()
    l2 = c2.post("/api/v1/auth/mobile/login", {"email": ops.email, "password": pwd}, format="json")
    assert l2.status_code == 200
    assert l2.data["data"]["mfa_required"] is True
    assert l2.data["data"]["mfa_verified"] is False
    c2.credentials(HTTP_AUTHORIZATION=f"Bearer {l2.data['data']['access_token']}")

    blocked = c2.get("/api/v1/platform/overview")
    assert blocked.status_code == 403
    assert blocked.data["error"]["code"] == "mfa_required"

    # Verify with single-use recovery code
    verify = c2.post("/api/v1/auth/mfa/verify", {"code": recovery_codes[0]}, format="json")
    assert verify.status_code == 200
    assert verify.data["data"]["used_recovery_code"] is True
    c2.credentials(HTTP_AUTHORIZATION=f"Bearer {verify.data['data']['access_token']}")

    allowed = c2.get("/api/v1/platform/overview")
    assert allowed.status_code == 200
