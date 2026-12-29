from django.conf import settings
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from modules.common.views import HealthLiveView, HealthReadyView

urlpatterns = [
    path("health/live", HealthLiveView.as_view(), name="health-live"),
    path("health/ready", HealthReadyView.as_view(), name="health-ready"),
    path("api/v1/auth/", include("modules.identity.urls")),
    path("api/v1/me/", include("modules.identity.me_urls")),
    path("api/v1/platform/", include("modules.tenants.platform_urls")),
    path("api/v1/institutes/current/", include("modules.tenants.institute_urls")),
]

if getattr(settings, "EXPOSE_OPENAPI_SCHEMA", False):
    urlpatterns += [
        path("api/v1/schema/", SpectacularAPIView.as_view(), name="openapi-schema"),
        path("api/v1/docs/", SpectacularSwaggerView.as_view(url_name="openapi-schema"), name="openapi-docs"),
    ]
