from django.urls import path

from modules.identity.views import (
    MeMembershipsView,
    MeProfileView,
    MeSessionRevokeView,
    MeSessionsView,
)

urlpatterns = [
    path("", MeProfileView.as_view(), name="me-profile"),
    path("memberships", MeMembershipsView.as_view(), name="me-memberships"),
    path("sessions", MeSessionsView.as_view(), name="me-sessions"),
    path("sessions/<uuid:session_id>", MeSessionRevokeView.as_view(), name="me-session-revoke"),
]
