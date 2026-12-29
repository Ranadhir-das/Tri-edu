from django.urls import path

from modules.reports.views import (
    AttendanceReportView,
    EnrollmentReportView,
    FinanceReportView,
    ScopedReportCsvExportView,
)

urlpatterns = [
    path("enrollment", EnrollmentReportView.as_view(), name="reports-enrollment"),
    path("attendance", AttendanceReportView.as_view(), name="reports-attendance"),
    path("finance", FinanceReportView.as_view(), name="reports-finance"),
    path("exports/<str:report_type>", ScopedReportCsvExportView.as_view(), name="reports-export-csv"),
]
