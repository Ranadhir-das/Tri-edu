from django.urls import path

from modules.identity.views import (
    CsrfTokenView,
    InvitationAcceptView,
    InvitationDetailView,
    LogoutAllView,
    LogoutView,
    MfaConfirmView,
    MfaSetupView,
    MfaVerifyView,
    MobileLoginView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    RefreshTokenView,
    SelectMembershipView,
    WebLoginView,
)

urlpatterns = [
    path("csrf", CsrfTokenView.as_view(), name="auth-csrf"),
    path("login", WebLoginView.as_view(), name="auth-web-login"),
    path("mobile/login", MobileLoginView.as_view(), name="auth-mobile-login"),
    path("mfa/setup", MfaSetupView.as_view(), name="auth-mfa-setup"),
    path("mfa/confirm", MfaConfirmView.as_view(), name="auth-mfa-confirm"),
    path("mfa/verify", MfaVerifyView.as_view(), name="auth-mfa-verify"),
    path("refresh", RefreshTokenView.as_view(), name="auth-refresh"),
    path("logout", LogoutView.as_view(), name="auth-logout"),
    path("logout-all", LogoutAllView.as_view(), name="auth-logout-all"),
    path("select-membership", SelectMembershipView.as_view(), name="auth-select-membership"),
    path("password-reset/request", PasswordResetRequestView.as_view(), name="auth-password-reset-request"),
    path("password-reset/confirm", PasswordResetConfirmView.as_view(), name="auth-password-reset-confirm"),
    path("invitations/<str:token>", InvitationDetailView.as_view(), name="auth-invitation-detail"),
    path("invitations/<str:token>/accept", InvitationAcceptView.as_view(), name="auth-invitation-accept"),
]
