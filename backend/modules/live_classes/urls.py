from __future__ import annotations

from django.urls import path

from modules.live_classes.views import (
    LiveAttendanceReconcileView,
    LiveChatDeleteView,
    LiveChatListCreateView,
    LiveHandRaiseView,
    LiveHandResolveView,
    LiveJoinTokenView,
    LiveParticipantModerateView,
    LivePresenceView,
    LiveRecordingGateView,
    LiveRoomCancelView,
    LiveRoomControlsView,
    LiveRoomDetailView,
    LiveRoomEndView,
    LiveRoomListCreateView,
    LiveRoomStartView,
)

urlpatterns = [
    path("rooms", LiveRoomListCreateView.as_view(), name="live-rooms"),
    path("rooms/<uuid:room_id>", LiveRoomDetailView.as_view(), name="live-room-detail"),
    path("rooms/<uuid:room_id>/start", LiveRoomStartView.as_view(), name="live-room-start"),
    path("rooms/<uuid:room_id>/end", LiveRoomEndView.as_view(), name="live-room-end"),
    path("rooms/<uuid:room_id>/cancel", LiveRoomCancelView.as_view(), name="live-room-cancel"),
    path("rooms/<uuid:room_id>/controls", LiveRoomControlsView.as_view(), name="live-room-controls"),
    path("rooms/<uuid:room_id>/join-token", LiveJoinTokenView.as_view(), name="live-room-join-token"),
    path("rooms/<uuid:room_id>/presence", LivePresenceView.as_view(), name="live-room-presence"),
    path(
        "rooms/<uuid:room_id>/participants/<uuid:membership_id>/moderate",
        LiveParticipantModerateView.as_view(),
        name="live-participant-moderate",
    ),
    path("rooms/<uuid:room_id>/chat", LiveChatListCreateView.as_view(), name="live-room-chat"),
    path(
        "rooms/<uuid:room_id>/chat/<uuid:message_id>/delete",
        LiveChatDeleteView.as_view(),
        name="live-room-chat-delete",
    ),
    path("rooms/<uuid:room_id>/hands", LiveHandRaiseView.as_view(), name="live-room-hands"),
    path(
        "rooms/<uuid:room_id>/hands/<uuid:hand_id>/resolve",
        LiveHandResolveView.as_view(),
        name="live-room-hand-resolve",
    ),
    path("rooms/<uuid:room_id>/recording", LiveRecordingGateView.as_view(), name="live-room-recording"),
    path(
        "rooms/<uuid:room_id>/attendance-reconcile",
        LiveAttendanceReconcileView.as_view(),
        name="live-room-attendance-reconcile",
    ),
]
