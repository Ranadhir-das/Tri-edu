from __future__ import annotations

import base64
import hashlib
import hmac
import http.client
import json
import threading
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol
from urllib.parse import urlparse
from uuid import uuid4

import jwt
from django.conf import settings
from django.utils import timezone
from rest_framework import status

from modules.common.exceptions import DomainError


def get_livekit_runtime_mode() -> str:
    """Return honest LiveKit operating mode surfaced to API clients and dashboards."""
    raw_mode = str(getattr(settings, "LIVEKIT_MODE", "local_simulation")).strip().lower()
    if raw_mode == "livekit_server":
        return "LIVEKIT_SERVER"
    if getattr(settings, "DJANGO_ENV", "production") not in {"development", "test"}:
        raise DomainError(
            "Local LiveKit simulation is forbidden outside development/test environments.",
            code="livekit_misconfigured",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return "LOCAL_CONTRACT_SIMULATION"


def build_opaque_participant_identity(membership_id: Any) -> str:
    """Generate a PII-free opaque LiveKit participant identity (`m_<uuid_hex>`)."""
    clean_hex = str(membership_id).replace("-", "")
    return f"m_{clean_hex}"


def build_opaque_room_name(institute_id: Any, room_id: Any) -> str:
    """Generate a globally unique, tenant-prefixed, PII-free LiveKit room name."""
    inst_hex = str(institute_id).replace("-", "")[:12]
    room_hex = str(room_id).replace("-", "")[:16]
    return f"lk_{inst_hex}_{room_hex}"


@dataclass(frozen=True)
class MintedLiveKitToken:
    token: str
    token_jti: str
    participant_identity: str
    issued_at: datetime
    expires_at: datetime
    grants: dict[str, Any]
    ws_url: str
    livekit_mode: str


def mint_livekit_access_token(
    *,
    room_name: str,
    participant_identity: str,
    display_name: str,
    participant_role: str,
    can_publish: bool,
    can_publish_data: bool,
    is_host: bool,
    ttl_seconds: int | None = None,
) -> MintedLiveKitToken:
    """Mint a LiveKit-spec HS256 JWT access token with strictly bounded TTL & zero PII in `sub`.

    `roomRecord` is ALWAYS False while T-H03 recording egress remains deferred.
    """
    if not getattr(settings, "LIVEKIT_ENABLED", True):
        raise DomainError(
            "Live classrooms are currently disabled in server configuration.",
            code="livekit_disabled",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    api_key = str(getattr(settings, "LIVEKIT_API_KEY", "")).strip()
    api_secret = str(getattr(settings, "LIVEKIT_API_SECRET", "")).strip()
    if not api_key or len(api_secret) < 16:
        raise DomainError(
            "LiveKit signing credentials are not configured.",
            code="livekit_misconfigured",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    max_ttl = min(int(getattr(settings, "LIVEKIT_TOKEN_TTL_SECONDS", 300)), 300)
    effective_ttl = max(30, min(ttl_seconds or max_ttl, max_ttl))
    now = timezone.now().astimezone(UTC)
    exp = now + timedelta(seconds=effective_ttl)
    jti = f"lkj_{uuid4().hex}"

    video_grants: dict[str, Any] = {
        "roomJoin": True,
        "room": room_name,
        "canSubscribe": True,
        "canPublish": bool(can_publish),
        "canPublishData": bool(can_publish_data),
        "roomAdmin": bool(is_host),
        "roomRecord": False,  # Recording egress strictly deferred to Gate H2 (T-H03)
    }
    if is_host:
        video_grants["canPublishSources"] = [
            "camera",
            "microphone",
            "screen_share",
            "screen_share_audio",
        ]
    elif can_publish:
        video_grants["canPublishSources"] = ["camera", "microphone"]

    payload: dict[str, Any] = {
        "iss": api_key,
        "sub": participant_identity,
        "jti": jti,
        "nbf": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "name": display_name,
        "metadata": json.dumps({"role": participant_role}, separators=(",", ":")),
        "video": video_grants,
    }
    token = jwt.encode(payload, api_secret, algorithm="HS256")
    return MintedLiveKitToken(
        token=token,
        token_jti=jti,
        participant_identity=participant_identity,
        issued_at=now,
        expires_at=exp,
        grants=video_grants,
        ws_url=str(getattr(settings, "LIVEKIT_PUBLIC_WS_URL", "ws://127.0.0.1:7880")),
        livekit_mode=get_livekit_runtime_mode(),
    )


def sign_livekit_webhook_payload(
    raw_body: bytes,
    *,
    api_key: str | None = None,
    api_secret: str | None = None,
    ttl_seconds: int = 120,
) -> str:
    """Generate a LiveKit-spec webhook Authorization JWT over exact raw request bytes."""
    key = api_key or str(getattr(settings, "LIVEKIT_API_KEY", ""))
    secret = api_secret or str(getattr(settings, "LIVEKIT_API_SECRET", ""))
    now = datetime.now(UTC)
    digest_b64 = base64.b64encode(hashlib.sha256(raw_body).digest()).decode("ascii")
    claims = {
        "iss": key,
        "nbf": int((now - timedelta(seconds=5)).timestamp()),
        "exp": int((now + timedelta(seconds=ttl_seconds)).timestamp()),
        "sha256": digest_b64,
    }
    return jwt.encode(claims, secret, algorithm="HS256")


def verify_livekit_webhook_signature(auth_header: str, raw_body: bytes) -> dict[str, Any]:
    """Verify LiveKit webhook Authorization JWT + constant-time SHA-256 over exact raw body bytes."""
    header_val = (auth_header or "").strip()
    if not header_val:
        raise DomainError(
            "Missing LiveKit webhook Authorization signature.",
            code="invalid_webhook_signature",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    token = header_val[7:].strip() if header_val.lower().startswith("bearer ") else header_val
    api_key = str(getattr(settings, "LIVEKIT_API_KEY", "")).strip()
    api_secret = str(getattr(settings, "LIVEKIT_API_SECRET", "")).strip()
    leeway = int(getattr(settings, "LIVEKIT_WEBHOOK_CLOCK_SKEW_SECONDS", 120))

    try:
        claims = jwt.decode(
            token,
            api_secret,
            algorithms=["HS256"],
            issuer=api_key,
            leeway=leeway,
            options={"require": ["iss", "exp", "sha256"]},
        )
    except jwt.InvalidTokenError as exc:
        raise DomainError(
            "Invalid or expired LiveKit webhook signature.",
            code="invalid_webhook_signature",
            status_code=status.HTTP_401_UNAUTHORIZED,
        ) from exc

    claimed_sha = str(claims.get("sha256") or "")
    expected_sha = base64.b64encode(hashlib.sha256(raw_body).digest()).decode("ascii")
    if not claimed_sha or not hmac.compare_digest(expected_sha, claimed_sha):
        raise DomainError(
            "Webhook payload SHA-256 digest mismatch.",
            code="invalid_webhook_signature",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    return dict(claims)


class LiveKitControlAdapter(Protocol):
    mode: str

    def create_room(self, *, room_name: str, max_participants: int, empty_timeout: int = 86400) -> None: ...

    def delete_room(self, *, room_name: str) -> None: ...

    def remove_participant(self, *, room_name: str, participant_identity: str) -> None: ...

    def mute_published_track(
        self, *, room_name: str, participant_identity: str, muted: bool, track_type: str = "AUDIO"
    ) -> None: ...


class HttpLiveKitControlAdapter:
    """Production LiveKit RoomService Twirp REST adapter."""

    mode = "LIVEKIT_SERVER"

    def __init__(self, base_url: str, api_key: str, api_secret: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.api_secret = api_secret

    def _service_jwt(self, *, room_name: str = "") -> str:
        now = datetime.now(UTC)
        video: dict[str, Any] = {"roomCreate": True, "roomList": True, "roomAdmin": True}
        if room_name:
            video["room"] = room_name
        return jwt.encode(
            {
                "iss": self.api_key,
                "nbf": int(now.timestamp()),
                "exp": int((now + timedelta(seconds=60)).timestamp()),
                "video": video,
            },
            self.api_secret,
            algorithm="HS256",
        )

    def _twirp_call(self, method: str, payload: dict[str, Any], *, room_name: str = "") -> None:
        parsed = urlparse(self.base_url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            raise DomainError(
                "Invalid LIVEKIT_URL configuration.",
                code="livekit_misconfigured",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        conn_cls = http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        path = f"{parsed.path.rstrip('/')}/twirp/livekit.RoomService/{method}"
        body = json.dumps(payload).encode("utf-8")
        headers = {
            "Authorization": f"Bearer {self._service_jwt(room_name=room_name)}",
            "Content-Type": "application/json",
        }
        conn = conn_cls(parsed.hostname, port, timeout=5)
        try:
            conn.request("POST", path, body=body, headers=headers)
            resp = conn.getresponse()
            resp_body = resp.read().decode("utf-8", errors="replace")
            if resp.status >= 400 and resp.status != 404:
                raise DomainError(
                    f"LiveKit server control call {method} failed (HTTP {resp.status}): {resp_body[:200]}",
                    code="livekit_upstream_error",
                    status_code=status.HTTP_502_BAD_GATEWAY,
                )
        finally:
            conn.close()

    def create_room(self, *, room_name: str, max_participants: int, empty_timeout: int = 86400) -> None:
        self._twirp_call(
            "CreateRoom",
            {"name": room_name, "max_participants": max_participants, "empty_timeout": empty_timeout},
            room_name=room_name,
        )

    def delete_room(self, *, room_name: str) -> None:
        self._twirp_call("DeleteRoom", {"room": room_name}, room_name=room_name)

    def remove_participant(self, *, room_name: str, participant_identity: str) -> None:
        self._twirp_call(
            "RemoveParticipant",
            {"room": room_name, "identity": participant_identity},
            room_name=room_name,
        )

    def mute_published_track(
        self, *, room_name: str, participant_identity: str, muted: bool, track_type: str = "AUDIO"
    ) -> None:
        self._twirp_call(
            "MutePublishedTrack",
            {"room": room_name, "identity": participant_identity, "muted": muted, "track_type": track_type},
            room_name=room_name,
        )


class LocalSimulatedControlAdapter:
    """Explicit dev/test contract-simulation adapter when no local livekit-server binary is installed."""

    mode = "LOCAL_CONTRACT_SIMULATION"
    _lock = threading.Lock()
    _events: list[dict[str, Any]] = []

    @classmethod
    def get_recorded_calls(cls) -> list[dict[str, Any]]:
        with cls._lock:
            return list(cls._events)

    @classmethod
    def clear_recorded_calls(cls) -> None:
        with cls._lock:
            cls._events.clear()

    def _record(self, action: str, **kwargs: Any) -> None:
        with self._lock:
            self._events.append({"action": action, "at": timezone.now().isoformat(), **kwargs})
            if len(self._events) > 500:
                del self._events[:-500]

    def create_room(self, *, room_name: str, max_participants: int, empty_timeout: int = 300) -> None:
        self._record(
            "create_room",
            room_name=room_name,
            max_participants=max_participants,
            empty_timeout=empty_timeout,
        )

    def delete_room(self, *, room_name: str) -> None:
        self._record("delete_room", room_name=room_name)

    def remove_participant(self, *, room_name: str, participant_identity: str) -> None:
        self._record(
            "remove_participant",
            room_name=room_name,
            participant_identity=participant_identity,
        )

    def mute_published_track(
        self, *, room_name: str, participant_identity: str, muted: bool, track_type: str = "AUDIO"
    ) -> None:
        self._record(
            "mute_published_track",
            room_name=room_name,
            participant_identity=participant_identity,
            muted=muted,
            track_type=track_type,
        )


def get_livekit_control_adapter() -> LiveKitControlAdapter:
    mode = get_livekit_runtime_mode()
    if mode == "LIVEKIT_SERVER":
        return HttpLiveKitControlAdapter(
            base_url=str(getattr(settings, "LIVEKIT_URL", "")),
            api_key=str(getattr(settings, "LIVEKIT_API_KEY", "")),
            api_secret=str(getattr(settings, "LIVEKIT_API_SECRET", "")),
        )
    return LocalSimulatedControlAdapter()
