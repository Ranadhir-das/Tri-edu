from django.urls import path

from modules.admissions.views import (
    EnquiryConvertView,
    EnquiryDetailView,
    EnquiryListCreateView,
    EnquiryReopenView,
    GuardianLinkHistoryView,
    GuardianLinkListCreateView,
    GuardianLinkRevokeView,
    GuardianLinkVerifyView,
    StudentDetailView,
    StudentImportErrorReportView,
    StudentImportJobCommitView,
    StudentImportJobDetailView,
    StudentImportJobListCreateView,
    StudentImportTemplateView,
    StudentListCreateView,
)

urlpatterns = [
    path("enquiries", EnquiryListCreateView.as_view(), name="admissions-enquiries"),
    path("enquiries/<uuid:enquiry_id>", EnquiryDetailView.as_view(), name="admissions-enquiry-detail"),
    path("enquiries/<uuid:enquiry_id>/reopen", EnquiryReopenView.as_view(), name="admissions-enquiry-reopen"),
    path("enquiries/<uuid:enquiry_id>/convert", EnquiryConvertView.as_view(), name="admissions-enquiry-convert"),
    path("students", StudentListCreateView.as_view(), name="admissions-students"),
    path("students/<uuid:student_id>", StudentDetailView.as_view(), name="admissions-student-detail"),
    path("guardians", GuardianLinkListCreateView.as_view(), name="admissions-guardians"),
    path(
        "guardians/<uuid:relationship_id>/verify",
        GuardianLinkVerifyView.as_view(),
        name="admissions-guardian-verify",
    ),
    path(
        "guardians/<uuid:relationship_id>/revoke",
        GuardianLinkRevokeView.as_view(),
        name="admissions-guardian-revoke",
    ),
    path(
        "guardians/<uuid:relationship_id>/history",
        GuardianLinkHistoryView.as_view(),
        name="admissions-guardian-history",
    ),
    path("imports/template", StudentImportTemplateView.as_view(), name="admissions-import-template"),
    path("imports", StudentImportJobListCreateView.as_view(), name="admissions-imports"),
    path("imports/<uuid:job_id>", StudentImportJobDetailView.as_view(), name="admissions-import-detail"),
    path("imports/<uuid:job_id>/commit", StudentImportJobCommitView.as_view(), name="admissions-import-commit"),
    path(
        "imports/<uuid:job_id>/error-report",
        StudentImportErrorReportView.as_view(),
        name="admissions-import-error-report",
    ),
]
