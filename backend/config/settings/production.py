from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403

DJANGO_ENV = "production"
DEBUG = False

if not SECRET_KEY or len(SECRET_KEY) < 50 or "dev-only" in SECRET_KEY:  # noqa: F405
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be a strong >=50-char secret in production.")

if not VALKEY_URL:  # noqa: F405
    raise ImproperlyConfigured("VALKEY_URL is required in production for distributed cache, throttling, and Celery.")

if not ALLOWED_HOSTS or "*" in ALLOWED_HOSTS:  # noqa: F405
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must list explicit hostnames in production.")

if PRIVATE_STORAGE_BACKEND != "s3" or not PRIVATE_S3_BUCKET:  # noqa: F405
    raise ImproperlyConfigured(
        "Production requires PRIVATE_STORAGE_BACKEND='s3' and an explicit private PRIVATE_S3_BUCKET."
    )

if FILE_SCANNER_BACKEND != "clamav" or not CLAMAV_HOST:  # noqa: F405
    raise ImproperlyConfigured(
        "Production requires a real malware scanner (FILE_SCANNER_BACKEND='clamav' and CLAMAV_HOST)."
    )

AUTH_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
EXPOSE_OPENAPI_SCHEMA = False
