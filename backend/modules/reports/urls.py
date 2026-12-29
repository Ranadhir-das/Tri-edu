from django.urls import path

from modules.reports.views import (
    AcademicReportView,
    AttendanceReportView,
    EnrollmentReportView,
    FinanceReportView,
    ScopedReportCsvExportView,
)

urlpatterns = [
    path("enrollment", EnrollmentReportView.as_view(), name="reports-enrollment"),
    path("attendance", AttendanceReportView.as_view(), name="reports-attendance"),
    path("finance", FinanceReportView.as_view(), name="reports-finance"),
    path("academics", AcademicReportView.as_view(), name="reports-academics"),
    path("exports/<str:report_type>", ScopedReportCsvExportView.as_view(), name="reports-export-csv"),
]
