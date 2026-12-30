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

if LIVEKIT_ENABLED:  # noqa: F405
    if LIVEKIT_MODE != "livekit_server":  # noqa: F405
        raise ImproperlyConfigured(
            "Production requires LIVEKIT_MODE='livekit_server' (local simulation is forbidden in production)."
        )
    if not LIVEKIT_URL or not LIVEKIT_PUBLIC_WS_URL.startswith("wss://"):  # noqa: F405
        raise ImproperlyConfigured(
            "Production requires LIVEKIT_URL and a TLS LIVEKIT_PUBLIC_WS_URL (wss://...) when LIVEKIT_ENABLED=true."
        )
    if (
        not LIVEKIT_API_KEY  # noqa: F405
        or len(LIVEKIT_API_SECRET) < 32  # noqa: F405
        or "local_only" in LIVEKIT_API_KEY  # noqa: F405
        or "local_only" in LIVEKIT_API_SECRET  # noqa: F405
    ):
        raise ImproperlyConfigured(
            "Production requires non-default LIVEKIT_API_KEY and >=32-char LIVEKIT_API_SECRET."
        )

AUTH_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_SECURE = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
SECURE_SSL_REDIRECT = True
SECURE_REDIRECT_EXEMPT = [r"^health/live$", r"^health/ready$"]
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
EXPOSE_OPENAPI_SCHEMA = False
