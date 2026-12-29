from django.urls import path

from modules.tenants.platform_views import (
    PlatformAuditLogView,
    PlatformInstituteActivateView,
    PlatformInstituteDetailView,
    PlatformInstituteListCreateView,
    PlatformInstituteSuspendView,
    PlatformInviteOwnerView,
    PlatformOverviewView,
    PlatformPlanDetailView,
    PlatformPlanListCreateView,
    PlatformSupportGrantListCreateView,
    PlatformSupportGrantRevokeView,
)

urlpatterns = [
    path("overview", PlatformOverviewView.as_view(), name="platform-overview"),
    path("plans", PlatformPlanListCreateView.as_view(), name="platform-plans"),
    path("plans/<uuid:plan_id>", PlatformPlanDetailView.as_view(), name="platform-plan-detail"),
    path("institutes", PlatformInstituteListCreateView.as_view(), name="platform-institutes"),
    path("institutes/<uuid:institute_id>", PlatformInstituteDetailView.as_view(), name="platform-institute-detail"),
    path(
        "institutes/<uuid:institute_id>/activate",
        PlatformInstituteActivateView.as_view(),
        name="platform-institute-activate",
    ),
    path(
        "institutes/<uuid:institute_id>/suspend",
        PlatformInstituteSuspendView.as_view(),
        name="platform-institute-suspend",
    ),
    path(
        "institutes/<uuid:institute_id>/invite-owner",
        PlatformInviteOwnerView.as_view(),
        name="platform-invite-owner",
    ),
    path("support-grants", PlatformSupportGrantListCreateView.as_view(), name="platform-support-grants"),
    path(
        "support-grants/<uuid:grant_id>/revoke",
        PlatformSupportGrantRevokeView.as_view(),
        name="platform-support-grant-revoke",
    ),
    path("audit-events", PlatformAuditLogView.as_view(), name="platform-audit-events"),
]
