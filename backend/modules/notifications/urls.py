from django.urls import path

from modules.notifications.views import (
    NoticeArchiveView,
    NoticePublishView,
    NotificationPreferenceView,
    OutboxStatusAndProcessView,
    UserInboxListView,
    UserInboxMarkReadView,
)

urlpatterns = [
    path("<uuid:notice_id>/publish", NoticePublishView.as_view(), name="notifications-publish"),
    path("<uuid:notice_id>/archive", NoticeArchiveView.as_view(), name="notifications-archive"),
    path("inbox", UserInboxListView.as_view(), name="notifications-inbox"),
    path("inbox/<uuid:notification_id>/read", UserInboxMarkReadView.as_view(), name="notifications-read"),
    path("preferences", NotificationPreferenceView.as_view(), name="notifications-preferences"),
    path("outbox", OutboxStatusAndProcessView.as_view(), name="notifications-outbox"),
]
