import os

from .base import *  # noqa: F403

DJANGO_ENV = "test"
DEBUG = False
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "test-only-deterministic-key-edtech-platform-2026-secure-len-64xx")

# Tests MUST run against real PostgreSQL 18 (NEVER SQLite!)
DATABASES["default"]["NAME"] = os.environ.get("DATABASE_TEST_NAME", "edtech_platform_test")  # noqa: F405
DATABASES["default"]["TEST"] = {"NAME": os.environ.get("DATABASE_TEST_NAME", "edtech_platform_test")}  # noqa: F405

# Fast password hashing for tests while preserving real hashing logic
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

AUTH_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
SESSION_COOKIE_SECURE = False
EXPOSE_OPENAPI_SCHEMA = True
CELERY_TASK_ALWAYS_EAGER = True

# High default throttle in tests except when explicitly overridden in rate-limit tests
REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"] = {  # noqa: F405
    "auth_login": "1000/minute",
    "auth_sensitive": "1000/minute",
    "api_default": "10000/minute",
}
