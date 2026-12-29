from django.urls import path

from modules.tenants.institute_views import (
    CurrentInstituteDetailView,
    GuardianMyWardsView,
    GuardianWardDetailView,
    InstituteAuditExportView,
    InstituteAuditLogView,
    InstituteBranchDetailView,
    InstituteBranchListCreateView,
    InstituteInvitationListCreateView,
    InstituteInvitationRevokeView,
    InstituteMembershipDetailView,
    InstituteMembershipListView,
    InstitutePermissionCatalogView,
    InstituteRoleDetailView,
    InstituteRoleListCreateView,
)

urlpatterns = [
    path("", CurrentInstituteDetailView.as_view(), name="institute-current"),
    path("branches", InstituteBranchListCreateView.as_view(), name="institute-branches"),
    path("branches/<uuid:branch_id>", InstituteBranchDetailView.as_view(), name="institute-branch-detail"),
    path("permissions", InstitutePermissionCatalogView.as_view(), name="institute-permissions"),
    path("roles", InstituteRoleListCreateView.as_view(), name="institute-roles"),
    path("roles/<uuid:role_id>", InstituteRoleDetailView.as_view(), name="institute-role-detail"),
    path("memberships", InstituteMembershipListView.as_view(), name="institute-memberships"),
    path(
        "memberships/<uuid:membership_id>",
        InstituteMembershipDetailView.as_view(),
        name="institute-membership-detail",
    ),
    path("invitations", InstituteInvitationListCreateView.as_view(), name="institute-invitations"),
    path(
        "invitations/<uuid:invitation_id>/revoke",
        InstituteInvitationRevokeView.as_view(),
        name="institute-invitation-revoke",
    ),
    path("audit-events", InstituteAuditLogView.as_view(), name="institute-audit-events"),
    path("exports/audit", InstituteAuditExportView.as_view(), name="institute-audit-export"),
    path("guardian-links/my-wards", GuardianMyWardsView.as_view(), name="guardian-my-wards"),
    path(
        "guardian-links/wards/<uuid:student_membership_id>",
        GuardianWardDetailView.as_view(),
        name="guardian-ward-detail",
    ),
]
