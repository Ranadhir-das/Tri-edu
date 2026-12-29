from __future__ import annotations

from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from modules.common.responses import api_response
from modules.live_classes.livekit_adapter import get_livekit_runtime_mode
from modules.live_classes.serializers import (
    LiveAttendanceReconcileRequestSerializer,
    LiveAttendanceReconcileResponseSerializer,
    LiveChatCreateSerializer,
    LiveChatDeleteSerializer,
    LiveChatMessageSerializer,
    LiveHandRaiseCreateSerializer,
    LiveHandRaiseSerializer,
    LiveHandResolveSerializer,
    LiveJoinTokenRequestSerializer,
    LiveJoinTokenResponseSerializer,
    LiveParticipantModerateSerializer,
    LiveParticipantSessionSerializer,
    LivePresenceEventSerializer,
    LiveRoomCancelSerializer,
    LiveRoomControlsUpdateSerializer,
    LiveRoomCreateSerializer,
    LiveRoomDetailBundleSerializer,
    LiveRoomSerializer,
)
from modules.live_classes.services import (
    cancel_live_room,
    delete_chat_message,
    end_live_room,
    get_room_state_bundle,
    issue_live_join_token,
    list_authorized_live_rooms,
    moderate_participant,
    post_chat_message,
    process_livekit_webhook,
    raise_or_lower_hand,
    reconcile_room_attendance,
    record_participant_presence,
    request_recording_egress,
    resolve_hand_raise,
    schedule_live_room,
    start_live_room,
    update_room_controls,
)
from modules.tenants.policies import resolve_tenant_context


class LiveRoomListCreateView(APIView):
    @extend_schema(responses={200: LiveRoomSerializer(many=True)})
    def get(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        status_filter = request.query_params.get("status")
        rooms = list_authorized_live_rooms(ctx=ctx, status_filter=status_filter)
        return api_response(
            {
                "livekit_mode": get_livekit_runtime_mode(),
                "rooms": LiveRoomSerializer(rooms, many=True).data,
            }
        )

    @extend_schema(request=LiveRoomCreateSerializer, responses={201: LiveRoomSerializer})
    def post(self, request: Request) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveRoomCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        room = schedule_live_room(ctx=ctx, **ser.validated_data)
        return api_response(LiveRoomSerializer(room).data, status_code=status.HTTP_201_CREATED)


class LiveRoomDetailView(APIView):
    @extend_schema(responses={200: LiveRoomDetailBundleSerializer})
    def get(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        bundle = get_room_state_bundle(ctx=ctx, room_id=room_id)
        return api_response(LiveRoomDetailBundleSerializer(bundle).data)


class LiveRoomStartView(APIView):
    @extend_schema(request=None, responses={200: LiveRoomSerializer})
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        room = start_live_room(ctx=ctx, room_id=room_id)
        return api_response(LiveRoomSerializer(room).data)


class LiveRoomEndView(APIView):
    @extend_schema(request=None, responses={200: LiveRoomSerializer})
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        room = end_live_room(ctx=ctx, room_id=room_id)
        return api_response(LiveRoomSerializer(room).data)


class LiveRoomCancelView(APIView):
    @extend_schema(request=LiveRoomCancelSerializer, responses={200: LiveRoomSerializer})
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveRoomCancelSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        room = cancel_live_room(ctx=ctx, room_id=room_id, reason=ser.validated_data["reason"])
        return api_response(LiveRoomSerializer(room).data)


class LiveRoomControlsView(APIView):
    @extend_schema(request=LiveRoomControlsUpdateSerializer, responses={200: LiveRoomSerializer})
    def patch(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveRoomControlsUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        room = update_room_controls(ctx=ctx, room_id=room_id, **ser.validated_data)
        return api_response(LiveRoomSerializer(room).data)


class LiveJoinTokenView(APIView):
    @extend_schema(
        request=LiveJoinTokenRequestSerializer,
        responses={200: LiveJoinTokenResponseSerializer},
    )
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveJoinTokenRequestSerializer(data=request.data or {})
        ser.is_valid(raise_exception=True)
        minted, room, psess = issue_live_join_token(
            ctx=ctx,
            room_id=room_id,
            client_platform=ser.validated_data["client_platform"],
        )
        return api_response(
            LiveJoinTokenResponseSerializer(
                {
                    "room_id": room.id,
                    "livekit_room_name": room.livekit_room_name,
                    "ws_url": minted.ws_url,
                    "livekit_mode": minted.livekit_mode,
                    "token": minted.token,
                    "token_jti": minted.token_jti,
                    "participant_identity": minted.participant_identity,
                    "participant_role": psess.participant_role,
                    "issued_at": minted.issued_at,
                    "expires_at": minted.expires_at,
                    "grants": minted.grants,
                }
            ).data
        )


class LivePresenceView(APIView):
    @extend_schema(
        request=LivePresenceEventSerializer,
        responses={200: LiveParticipantSessionSerializer},
    )
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LivePresenceEventSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        psess = record_participant_presence(
            ctx=ctx, room_id=room_id, event_type=ser.validated_data["event_type"]
        )
        return api_response(LiveParticipantSessionSerializer(psess).data)


class LiveParticipantModerateView(APIView):
    @extend_schema(
        request=LiveParticipantModerateSerializer,
        responses={200: LiveParticipantSessionSerializer},
    )
    def post(self, request: Request, room_id: UUID, membership_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveParticipantModerateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        psess = moderate_participant(
            ctx=ctx,
            room_id=room_id,
            target_membership_id=membership_id,
            action=ser.validated_data["action"],
            reason=ser.validated_data["reason"],
        )
        return api_response(LiveParticipantSessionSerializer(psess).data)


class LiveChatListCreateView(APIView):
    @extend_schema(request=LiveChatCreateSerializer, responses={201: LiveChatMessageSerializer})
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveChatCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        msg = post_chat_message(ctx=ctx, room_id=room_id, body=ser.validated_data["body"])
        return api_response(LiveChatMessageSerializer(msg).data, status_code=status.HTTP_201_CREATED)


class LiveChatDeleteView(APIView):
    @extend_schema(request=LiveChatDeleteSerializer, responses={200: LiveChatMessageSerializer})
    def post(self, request: Request, room_id: UUID, message_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveChatDeleteSerializer(data=request.data or {})
        ser.is_valid(raise_exception=True)
        msg = delete_chat_message(
            ctx=ctx,
            room_id=room_id,
            message_id=message_id,
            reason=ser.validated_data["reason"],
        )
        return api_response(LiveChatMessageSerializer(msg).data)


class LiveHandRaiseView(APIView):
    @extend_schema(request=LiveHandRaiseCreateSerializer, responses={200: LiveHandRaiseSerializer})
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveHandRaiseCreateSerializer(data=request.data or {})
        ser.is_valid(raise_exception=True)
        hand = raise_or_lower_hand(
            ctx=ctx,
            room_id=room_id,
            raise_hand=ser.validated_data["raise_hand"],
            note=ser.validated_data["note"],
        )
        return api_response(LiveHandRaiseSerializer(hand).data if hand else None)


class LiveHandResolveView(APIView):
    @extend_schema(request=LiveHandResolveSerializer, responses={200: LiveHandRaiseSerializer})
    def post(self, request: Request, room_id: UUID, hand_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveHandResolveSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        hand = resolve_hand_raise(
            ctx=ctx,
            room_id=room_id,
            hand_id=hand_id,
            action=ser.validated_data["action"],
        )
        return api_response(LiveHandRaiseSerializer(hand).data)


class LiveRecordingGateView(APIView):
    @extend_schema(request=None, responses={501: dict})
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        request_recording_egress(ctx=ctx, room_id=room_id)
        return api_response({})


class LiveAttendanceReconcileView(APIView):
    @extend_schema(responses={200: LiveAttendanceReconcileResponseSerializer})
    def get(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        result = reconcile_room_attendance(ctx=ctx, room_id=room_id, apply_to_draft=False)
        return api_response(LiveAttendanceReconcileResponseSerializer(result).data)

    @extend_schema(
        request=LiveAttendanceReconcileRequestSerializer,
        responses={200: LiveAttendanceReconcileResponseSerializer},
    )
    def post(self, request: Request, room_id: UUID) -> Response:
        ctx = resolve_tenant_context(request)
        ser = LiveAttendanceReconcileRequestSerializer(data=request.data or {})
        ser.is_valid(raise_exception=True)
        result = reconcile_room_attendance(
            ctx=ctx, room_id=room_id, apply_to_draft=ser.validated_data["apply_to_draft"]
        )
        return api_response(LiveAttendanceReconcileResponseSerializer(result).data)


class LiveKitWebhookView(APIView):
    """Unauthenticated endpoint authenticated strictly via LiveKit HS256 JWT + raw-body SHA-256."""

    authentication_classes: list[type] = []
    permission_classes = [AllowAny]

    @extend_schema(request=dict, responses={200: dict})
    def post(self, request: Request) -> Response:
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        raw_body = bytes(request.body)
        result = process_livekit_webhook(auth_header=auth_header, raw_body=raw_body)
        return api_response(result)
