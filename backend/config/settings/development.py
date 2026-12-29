import os

from .base import *  # noqa: F403

DJANGO_ENV = "development"
DEBUG = os.environ.get("DJANGO_DEBUG", "true").lower() == "true"

SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "dev-only-insecure-key-never-use-in-production-edtech-platform-2026",  # noqa: S105
)

AUTH_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
SESSION_COOKIE_SECURE = False

EXPOSE_OPENAPI_SCHEMA = True
