from django.urls import path

from modules.attendance.views import (
    GuardianWardAttendanceView,
    SessionQrTokenView,
    SessionRegisterFinalizeView,
    SessionRegisterView,
    StaffCheckInView,
    StaffCheckOutView,
    StaffCorrectionListCreateView,
    StaffCorrectionReviewView,
    StaffStudentAttendanceHistoryView,
    StaffWorkAttendanceListView,
    StudentCorrectionListCreateView,
    StudentCorrectionReviewView,
    StudentMyAttendanceView,
    StudentQrCheckInView,
)

urlpatterns = [
    path("staff", StaffWorkAttendanceListView.as_view(), name="attendance-staff-list"),
    path("staff/check-in", StaffCheckInView.as_view(), name="attendance-staff-checkin"),
    path(
        "staff/<uuid:work_attendance_id>/check-out",
        StaffCheckOutView.as_view(),
        name="attendance-staff-checkout",
    ),
    path("staff/corrections", StaffCorrectionListCreateView.as_view(), name="attendance-staff-corrections"),
    path(
        "staff/corrections/<uuid:correction_id>/review",
        StaffCorrectionReviewView.as_view(),
        name="attendance-staff-correction-review",
    ),
    path(
        "sessions/<uuid:session_id>/register",
        SessionRegisterView.as_view(),
        name="attendance-session-register",
    ),
    path(
        "sessions/<uuid:session_id>/register/finalize",
        SessionRegisterFinalizeView.as_view(),
        name="attendance-session-register-finalize",
    ),
    path(
        "sessions/<uuid:session_id>/qr-token",
        SessionQrTokenView.as_view(),
        name="attendance-session-qr",
    ),
    path("qr-checkin", StudentQrCheckInView.as_view(), name="attendance-qr-checkin"),
    path("corrections", StudentCorrectionListCreateView.as_view(), name="attendance-student-corrections"),
    path(
        "corrections/<uuid:correction_id>/review",
        StudentCorrectionReviewView.as_view(),
        name="attendance-student-correction-review",
    ),
    path("my", StudentMyAttendanceView.as_view(), name="attendance-student-my"),
    path(
        "wards/<uuid:student_membership_id>",
        GuardianWardAttendanceView.as_view(),
        name="attendance-guardian-ward",
    ),
    path(
        "students/<uuid:student_profile_id>",
        StaffStudentAttendanceHistoryView.as_view(),
        name="attendance-staff-student",
    ),
]
