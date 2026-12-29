from django.urls import path

from modules.assignments.views import (
    AssignmentArchiveView,
    AssignmentCloseView,
    AssignmentDetailView,
    AssignmentListCreateView,
    AssignmentPublishView,
    AssignmentSubmissionsQueueView,
    GuardianWardHomeworkView,
    StudentMySubmissionView,
    StudentSubmitAssignmentView,
    TeacherGradeSubmissionView,
    TeacherPublishFeedbackView,
    TeacherReturnSubmissionView,
)

urlpatterns = [
    path("", AssignmentListCreateView.as_view(), name="assignments-list"),
    path("<uuid:assignment_id>", AssignmentDetailView.as_view(), name="assignments-detail"),
    path("<uuid:assignment_id>/publish", AssignmentPublishView.as_view(), name="assignments-publish"),
    path("<uuid:assignment_id>/close", AssignmentCloseView.as_view(), name="assignments-close"),
    path("<uuid:assignment_id>/archive", AssignmentArchiveView.as_view(), name="assignments-archive"),
    path(
        "<uuid:assignment_id>/submissions",
        AssignmentSubmissionsQueueView.as_view(),
        name="assignments-submissions-queue",
    ),
    path(
        "<uuid:assignment_id>/my-submission",
        StudentMySubmissionView.as_view(),
        name="assignments-my-submission",
    ),
    path(
        "<uuid:assignment_id>/submit",
        StudentSubmitAssignmentView.as_view(),
        name="assignments-submit",
    ),
    path(
        "submissions/<uuid:submission_id>/grade",
        TeacherGradeSubmissionView.as_view(),
        name="assignments-submission-grade",
    ),
    path(
        "submissions/<uuid:submission_id>/return",
        TeacherReturnSubmissionView.as_view(),
        name="assignments-submission-return",
    ),
    path(
        "submissions/<uuid:submission_id>/publish-feedback",
        TeacherPublishFeedbackView.as_view(),
        name="assignments-submission-publish-feedback",
    ),
    path(
        "wards/<uuid:student_membership_id>",
        GuardianWardHomeworkView.as_view(),
        name="assignments-guardian-ward",
    ),
]
