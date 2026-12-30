import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent

DJANGO_ENV = os.environ.get("DJANGO_ENV", "development")
DEBUG = False

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
ALLOWED_HOSTS = [
    h.strip() for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()
]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "django_filters",
    "drf_spectacular",
    # Modular monolith apps
    "modules.common.apps.CommonConfig",
    "modules.audit.apps.AuditConfig",
    "modules.identity.apps.IdentityConfig",
    "modules.tenants.apps.TenantsConfig",
    # Future domain modules registered cleanly as placeholders (no Gate F–J models migrated yet)
    "modules.admissions.apps.AdmissionsConfig",
    "modules.academics.apps.AcademicsConfig",
    "modules.attendance.apps.AttendanceConfig",
    "modules.billing.apps.BillingConfig",
    "modules.notifications.apps.NotificationsConfig",
    "modules.reports.apps.ReportsConfig",
    "modules.content.apps.ContentConfig",
    "modules.assignments.apps.AssignmentsConfig",
    "modules.assessments.apps.AssessmentsConfig",
    "modules.live_classes.apps.LiveClassesConfig",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "modules.common.middleware.RequestIdMiddleware",
    "modules.common.middleware.SecurityHeadersMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "modules.common.middleware.TenantRlsCleanupMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
            ],
        },
    },
]

# Custom User model from initial migration — NO global user.role for institute permissions
AUTH_USER_MODEL = "identity.User"

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# PostgreSQL 18 Dual-Role Database Configuration
# Runtime defaults to non-owner edtech_app (NOBYPASSRLS). Migrations use edtech_migrator via DJANGO_DB_ROLE=migrator.
_USE_MIGRATOR = os.environ.get("DJANGO_DB_ROLE", "app") == "migrator"
_DB_USER = (
    os.environ.get("DATABASE_MIGRATOR_USER", "edtech_migrator")
    if _USE_MIGRATOR
    else os.environ.get("DATABASE_APP_USER", "edtech_app")
)
_DB_PASSWORD = (
    os.environ.get("DATABASE_MIGRATOR_PASSWORD", "edtech_migrator_local_dev_pw")
    if _USE_MIGRATOR
    else os.environ.get("DATABASE_APP_PASSWORD", "edtech_app_local_dev_pw")
)

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("DATABASE_NAME", "edtech_platform_dev"),
        "USER": _DB_USER,
        "PASSWORD": _DB_PASSWORD,
        "HOST": os.environ.get("DATABASE_HOST", "127.0.0.1"),
        "PORT": os.environ.get("DATABASE_PORT", "5433"),
        "CONN_MAX_AGE": int(os.environ.get("DATABASE_CONN_MAX_AGE", "0")),
        "OPTIONS": {"connect_timeout": 5},
    }
}

VALKEY_URL = os.environ.get("VALKEY_URL", "").strip()
if VALKEY_URL:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": VALKEY_URL,
        }
    }
    CELERY_BROKER_URL = VALKEY_URL
    CELERY_RESULT_BACKEND = VALKEY_URL
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "edtech-local-dev-cache",
        }
    }
    CELERY_BROKER_URL = "memory://"
    CELERY_RESULT_BACKEND = "cache+memory://"

CELERY_TASK_ALWAYS_EAGER = False
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_TIMEZONE = "UTC"

# Auth Cookies & CSRF
AUTH_ACCESS_COOKIE_NAME = "edtech_access"
AUTH_REFRESH_COOKIE_NAME = "edtech_refresh"
AUTH_COOKIE_HTTPONLY = True
AUTH_COOKIE_SECURE = os.environ.get("AUTH_COOKIE_SECURE", "true").lower() == "true"
AUTH_COOKIE_SAMESITE = os.environ.get("AUTH_COOKIE_SAMESITE", "Lax")
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SAMESITE = AUTH_COOKIE_SAMESITE
CSRF_COOKIE_SECURE = AUTH_COOKIE_SECURE
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SECURE = AUTH_COOKIE_SECURE
SESSION_COOKIE_SAMESITE = AUTH_COOKIE_SAMESITE

ACCESS_TOKEN_TTL = timedelta(minutes=15)
REFRESH_TOKEN_TTL = timedelta(days=14)
INVITATION_TTL = timedelta(hours=72)
PASSWORD_RESET_TTL = timedelta(hours=2)
SUPPORT_GRANT_MAX_HOURS = 4

CORS_ALLOW_CREDENTIALS = True
CORS_ALLOWED_ORIGINS = [
    o.strip()
    for o in os.environ.get("CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]
CSRF_TRUSTED_ORIGINS = [
    o.strip()
    for o in os.environ.get("CSRF_TRUSTED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "modules.identity.authentication.EdTechTokenAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_PAGINATION_CLASS": "modules.common.pagination.StandardPageNumberPagination",
    "PAGE_SIZE": 25,
    "EXCEPTION_HANDLER": "modules.common.exceptions.api_exception_handler",
    "DEFAULT_THROTTLE_RATES": {
        "auth_login": "20/minute",
        "auth_sensitive": "15/minute",
        "api_default": "300/minute",
    },
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Tri - Edu API",
    "DESCRIPTION": (
        "Commercial Multi-Tenant Coaching ERP + LMS + Assessments + LiveKit "
        "Interactive Classrooms API (Gate I Hardened)"
    ),
    "VERSION": "1.4.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SCHEMA_PATH_PREFIX": "/api/v1",
    "COMPONENT_SPLIT_REQUEST": True,
    "ENUM_NAME_OVERRIDES": {
        "EnquiryStatusEnum": "modules.admissions.models.Enquiry.Status",
        "StudentStatusEnum": "modules.admissions.models.StudentProfile.Status",
        "LifecycleStatusEnum": "modules.academics.models.AcademicYear.Status",
        "BatchStatusEnum": "modules.academics.models.Batch.Status",
        "EnrollmentStatusEnum": "modules.academics.models.BatchEnrollment.Status",
        "GuardianRelationshipTypeEnum": "modules.identity.models.GuardianRelationship.RelationshipType",
        "MembershipStatusEnum": "modules.tenants.models.InstituteMembership.Status",
        "BranchStatusEnum": "modules.tenants.models.Branch.Status",
        "TeacherWorkStatusEnum": "modules.attendance.models.TeacherWorkAttendance.Status",
        "StudentAttendanceStatusEnum": "modules.attendance.models.StudentAttendanceRecord.Status",
        "FileScanStatusEnum": "modules.content.models.FileAsset.ScanStatus",
        "ResourceStatusEnum": "modules.content.models.Resource.Status",
        "AssignmentStatusEnum": "modules.assignments.models.Assignment.Status",
        "SubmissionStatusEnum": "modules.assignments.models.Submission.Status",
        "QuestionTypeEnum": "modules.assessments.models.Question.QuestionType",
        "QuestionDifficultyEnum": "modules.assessments.models.Question.Difficulty",
        "MultiSelectRuleEnum": "modules.assessments.models.QuestionVersion.MultiSelectRule",
        "ExamTypeEnum": "modules.assessments.models.Exam.ExamType",
        "ExamStatusEnum": "modules.assessments.models.Exam.Status",
        "ExamAttemptStatusEnum": "modules.assessments.models.ExamAttempt.Status",
        "AttemptEventTypeEnum": "modules.assessments.models.AttemptEvent.EventType",
        "ExamResultStatusEnum": "modules.assessments.models.ExamResult.ResultStatus",
        "ExamResultOutcomeEnum": "modules.assessments.models.ExamResult.Outcome",
        "LiveRoomStatusEnum": "modules.live_classes.models.LiveRoom.Status",
        "LiveParticipantRoleEnum": "modules.live_classes.models.LiveJoinGrant.ParticipantRole",
        "LiveHandRaiseStatusEnum": "modules.live_classes.models.LiveHandRaise.Status",
        "LiveModerationActionEnum": "modules.live_classes.models.LiveModerationEvent.ActionType",
    },
}

# Private File Storage & Malware Scanning Configuration (Gate G)
# Local storage lives strictly in non-public .local/private_storage and is allowed ONLY in dev/test.
PRIVATE_STORAGE_BACKEND = os.environ.get("PRIVATE_STORAGE_BACKEND", "local")
PRIVATE_MEDIA_ROOT = Path(
    os.environ.get("PRIVATE_MEDIA_ROOT", str(BASE_DIR.parent / ".local" / "private_storage"))
)
PRIVATE_S3_BUCKET = os.environ.get("PRIVATE_S3_BUCKET", "")
PRIVATE_S3_ENDPOINT_URL = os.environ.get("PRIVATE_S3_ENDPOINT_URL", "")
PRIVATE_S3_REGION = os.environ.get("PRIVATE_S3_REGION", "ap-south-1")
PRIVATE_S3_ACCESS_KEY_ID = os.environ.get("PRIVATE_S3_ACCESS_KEY_ID", "").strip()
PRIVATE_S3_SECRET_ACCESS_KEY = os.environ.get("PRIVATE_S3_SECRET_ACCESS_KEY", "").strip()
PRIVATE_S3_SSE_MODE = os.environ.get("PRIVATE_S3_SSE_MODE", "AES256").strip()

# Real external AV scanner (ClamAV daemon) or fail-closed strict quarantine (NEVER fake auto-clean)
FILE_SCANNER_BACKEND = os.environ.get("FILE_SCANNER_BACKEND", "strict_quarantine")
CLAMAV_HOST = os.environ.get("CLAMAV_HOST", "")
CLAMAV_PORT = int(os.environ.get("CLAMAV_PORT", "3310"))
FILE_UPLOAD_MAX_BYTES = int(os.environ.get("FILE_UPLOAD_MAX_BYTES", str(25 * 1024 * 1024)))
FILE_UPLOAD_INTENT_TTL_SECONDS = int(os.environ.get("FILE_UPLOAD_INTENT_TTL_SECONDS", "900"))
FILE_SIGNED_GRANT_TTL_SECONDS = int(os.environ.get("FILE_SIGNED_GRANT_TTL_SECONDS", "60"))

# LiveKit Interactive Classroom Configuration (Gate H)
# Production fails closed unless LIVEKIT_MODE='livekit_server' and real credentials are supplied.
LIVEKIT_ENABLED = os.environ.get("LIVEKIT_ENABLED", "true").lower() == "true"
LIVEKIT_MODE = os.environ.get("LIVEKIT_MODE", "local_simulation").strip().lower()
LIVEKIT_URL = os.environ.get("LIVEKIT_URL", "").strip()
LIVEKIT_PUBLIC_WS_URL = os.environ.get("LIVEKIT_PUBLIC_WS_URL", "ws://127.0.0.1:7880").strip()
LIVEKIT_API_KEY = os.environ.get("LIVEKIT_API_KEY", "devkey_edtech_local_only").strip()
LIVEKIT_API_SECRET = os.environ.get(
    "LIVEKIT_API_SECRET", "devsecret_edtech_local_only_32bytes_min_key"
).strip()
LIVEKIT_TOKEN_TTL_SECONDS = int(os.environ.get("LIVEKIT_TOKEN_TTL_SECONDS", "300"))
LIVEKIT_WEBHOOK_CLOCK_SKEW_SECONDS = int(os.environ.get("LIVEKIT_WEBHOOK_CLOCK_SKEW_SECONDS", "120"))

# Security Headers
X_FRAME_OPTIONS = "DENY"
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"

# Structured JSON Logging with Sensitive Field Redaction
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "redact_sensitive": {
            "()": "modules.common.logging.SensitiveDataRedactionFilter",
        }
    },
    "formatters": {
        "json": {
            "()": "modules.common.logging.JsonLogFormatter",
        }
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "filters": ["redact_sensitive"],
            "formatter": "json",
        }
    },
    "root": {
        "handlers": ["console"],
        "level": os.environ.get("DJANGO_LOG_LEVEL", "INFO"),
    },
    "loggers": {
        "edtech": {
            "handlers": ["console"],
            "level": os.environ.get("DJANGO_LOG_LEVEL", "INFO"),
            "propagate": False,
        }
    },
}
