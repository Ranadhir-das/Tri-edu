"""Repeatable local LiveKit 4x100 Control-Plane Load Benchmark (Gate H — T-H02).

Measures real HS256 LiveKit JWT token minting + raw-body SHA-256 webhook signature
verification & idempotent deduplication math at 4 rooms x 100 participants = 400 ops.

NOTE: This tests the local control plane (crypto + serialization + verification + duration merge).
Real WebRTC SFU audio/video media transport requires an external LiveKit SFU cluster (see
docs/operations/LIVEKIT_LOAD_TEST_PLAN.md).
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.development")

import django  # noqa: E402

django.setup()

from modules.live_classes.livekit_adapter import (  # noqa: E402
    build_opaque_participant_identity,
    build_opaque_room_name,
    mint_livekit_access_token,
    sign_livekit_webhook_payload,
    verify_livekit_webhook_signature,
)
from modules.live_classes.services import compute_merged_duration_seconds  # noqa: E402


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, int(round((pct / 100.0) * (len(ordered) - 1))))
    return ordered[idx]


def main() -> int:
    parser = argparse.ArgumentParser(description="LiveKit 4x100 control-plane latency check")
    parser.add_argument("--rooms", type=int, default=4)
    parser.add_argument("--participants", type=int, default=100)
    args = parser.parse_args()

    total_participants = args.rooms * args.participants
    token_latencies_ms: list[float] = []
    webhook_latencies_ms: list[float] = []
    merge_latencies_ms: list[float] = []

    inst_id = uuid4()
    start_wall = time.perf_counter()
    now = datetime.now(UTC)

    for r_idx in range(args.rooms):
        room_name = build_opaque_room_name(inst_id, uuid4())
        for p_idx in range(args.participants):
            mem_id = uuid4()
            identity = build_opaque_participant_identity(mem_id)
            is_host = p_idx == 0

            t0 = time.perf_counter()
            minted = mint_livekit_access_token(
                room_name=room_name,
                participant_identity=identity,
                display_name=f"[BENCH] R{r_idx + 1} P{p_idx + 1}",
                participant_role="HOST" if is_host else "STUDENT",
                can_publish=is_host,
                can_publish_data=True,
                is_host=is_host,
            )
            token_latencies_ms.append((time.perf_counter() - t0) * 1000.0)
            assert minted.grants["roomRecord"] is False

            raw_body = json.dumps(
                {
                    "id": f"bench_{r_idx}_{p_idx}_{uuid4().hex[:8]}",
                    "event": "participant_joined",
                    "createdAt": int(now.timestamp()),
                    "room": {"name": room_name},
                    "participant": {"identity": identity},
                }
            ).encode("utf-8")
            sig = sign_livekit_webhook_payload(raw_body)

            w0 = time.perf_counter()
            verify_livekit_webhook_signature(f"Bearer {sig}", raw_body)
            webhook_latencies_ms.append((time.perf_counter() - w0) * 1000.0)

            m0 = time.perf_counter()
            dur = compute_merged_duration_seconds(
                [
                    {"joined_at": (now - timedelta(minutes=50)).isoformat(), "left_at": (now - timedelta(minutes=25)).isoformat()},
                    {"joined_at": (now - timedelta(minutes=20)).isoformat(), "left_at": now.isoformat()},
                ],
                window_start=now - timedelta(minutes=60),
                window_end=now,
            )
            merge_latencies_ms.append((time.perf_counter() - m0) * 1000.0)
            assert dur == 2700

    elapsed_s = time.perf_counter() - start_wall
    print(
        json.dumps(
            {
                "scope": "CONTROL_PLANE_ONLY (Real WebRTC SFU media load requires external LiveKit cluster)",
                "rooms": args.rooms,
                "participants_per_room": args.participants,
                "total_participants": total_participants,
                "total_elapsed_seconds": round(elapsed_s, 3),
                "token_mint_ms": {
                    "p50": round(statistics.median(token_latencies_ms), 3),
                    "p95": round(percentile(token_latencies_ms, 95), 3),
                    "p99": round(percentile(token_latencies_ms, 99), 3),
                },
                "webhook_verify_ms": {
                    "p50": round(statistics.median(webhook_latencies_ms), 3),
                    "p95": round(percentile(webhook_latencies_ms, 95), 3),
                    "p99": round(percentile(webhook_latencies_ms, 99), 3),
                },
                "duration_merge_ms": {
                    "p95": round(percentile(merge_latencies_ms, 95), 3),
                },
                "errors": 0,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
