from django.conf import settings
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from modules.assignments.views import AssignmentListCreateView
from modules.common.views import HealthLiveView, HealthReadyView, MobileAppReleaseView
from modules.identity.views import MeProfileView
from modules.live_classes.views import LiveKitWebhookView
from modules.notifications.views import NoticeListCreateView
from modules.tenants.institute_views import CurrentInstituteDetailView

urlpatterns = [
    path("health/live", HealthLiveView.as_view(), name="health-live"),
    path("health/ready", HealthReadyView.as_view(), name="health-ready"),
    path("api/v1/mobile/app-release", MobileAppReleaseView.as_view(), name="mobile-app-release"),
    path("api/v1/auth/", include("modules.identity.urls")),
    path("api/v1/me", MeProfileView.as_view(), name="me-profile"),
    path("api/v1/me/", include("modules.identity.me_urls")),
    path("api/v1/platform/", include("modules.tenants.platform_urls")),
    path("api/v1/institutes/current", CurrentInstituteDetailView.as_view(), name="institute-current"),
    path("api/v1/institutes/current/", include("modules.tenants.institute_urls")),
    path("api/v1/institutes/current/admissions/", include("modules.admissions.urls")),
    path("api/v1/institutes/current/academics/", include("modules.academics.urls")),
    path("api/v1/institutes/current/attendance/", include("modules.attendance.urls")),
    path("api/v1/institutes/current/finance/", include("modules.billing.urls")),
    path("api/v1/institutes/current/notices", NoticeListCreateView.as_view(), name="notifications-notices"),
    path("api/v1/institutes/current/notices/", include("modules.notifications.urls")),
    path("api/v1/institutes/current/content/", include("modules.content.urls")),
    path("api/v1/institutes/current/assignments", AssignmentListCreateView.as_view(), name="assignments-root"),
    path("api/v1/institutes/current/assignments/", include("modules.assignments.urls")),
    path("api/v1/institutes/current/assessments/", include("modules.assessments.urls")),
    path("api/v1/institutes/current/live-classes/", include("modules.live_classes.urls")),
    path("api/v1/institutes/current/reports/", include("modules.reports.urls")),
    path("api/v1/webhooks/livekit", LiveKitWebhookView.as_view(), name="livekit-webhook"),
]

if getattr(settings, "EXPOSE_OPENAPI_SCHEMA", False):
    urlpatterns += [
        path("api/v1/schema", SpectacularAPIView.as_view(), name="openapi-schema"),
        path("api/v1/docs", SpectacularSwaggerView.as_view(url_name="openapi-schema"), name="openapi-docs"),
    ]
