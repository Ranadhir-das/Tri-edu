from django.urls import path

from modules.identity.views import (
    MeMembershipsView,
    MeSessionRevokeView,
    MeSessionsView,
)

urlpatterns = [
    path("memberships", MeMembershipsView.as_view(), name="me-memberships"),
    path("sessions", MeSessionsView.as_view(), name="me-sessions"),
    path("sessions/<uuid:session_id>", MeSessionRevokeView.as_view(), name="me-session-revoke"),
]
