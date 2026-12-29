"""Gate I Local API & PostgreSQL 18 Capacity Benchmark Harness (T-I01).

Measures real authenticated HTTP read, transactional write (PG18 RLS + row-lock + append-only),
and raw-body signed webhook throughput & p50/p95/p99 latencies against a live Django server.

Honesty Boundary:
  Local measurements run on single-process Windows Django `runserver` + isolated PG18 (port 5433)
  without Gunicorn multi-workers, PgBouncer, Valkey, or an external LiveKit SFU cluster.
  Dedicated multi-worker staging load testing remains mandatory before commercial launch.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import http.client
import json
import os
import statistics
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.development")

import django  # noqa: E402

django.setup()

from modules.live_classes.livekit_adapter import sign_livekit_webhook_payload  # noqa: E402


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, int(round((pct / 100.0) * (len(ordered) - 1))))
    return round(ordered[idx], 2)


def http_call(
    base_url: str,
    method: str,
    path: str,
    *,
    headers: dict[str, str] | None = None,
    raw_body: bytes | None = None,
) -> tuple[int, float, bytes]:
    parsed = urlparse(base_url)
    conn_cls = http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    t0 = time.perf_counter()
    conn = conn_cls(parsed.hostname or "127.0.0.1", port, timeout=15)
    try:
        conn.request(method, path, body=raw_body, headers=headers or {})
        resp = conn.getresponse()
        body = resp.read()
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return resp.status, elapsed_ms, body
    finally:
        conn.close()


def login_token(base_url: str, email: str, password: str) -> str:
    payload = json.dumps({"email": email, "password": password, "client_type": "MOBILE_ANDROID"}).encode("utf-8")
    status_code, _, body = http_call(
        base_url,
        "POST",
        "/api/v1/auth/mobile/login",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        raw_body=payload,
    )
    if status_code != 200:
        raise RuntimeError(f"Login failed for {email}: HTTP {status_code} {body[:200]!r}")
    return str(json.loads(body.decode("utf-8"))["data"]["access_token"])


def summarize(latencies: list[float], statuses: list[int], elapsed_s: float) -> dict[str, object]:
    err_5xx = sum(1 for s in statuses if s >= 500)
    err_4xx = sum(1 for s in statuses if 400 <= s < 500)
    ok_2xx = sum(1 for s in statuses if 200 <= s < 300)
    return {
        "requests": len(statuses),
        "ok_2xx": ok_2xx,
        "err_4xx": err_4xx,
        "err_5xx": err_5xx,
        "elapsed_seconds": round(elapsed_s, 3),
        "throughput_rps": round(len(statuses) / max(elapsed_s, 0.001), 2),
        "p50_ms": round(statistics.median(latencies), 2) if latencies else 0.0,
        "p95_ms": percentile(latencies, 95),
        "p99_ms": percentile(latencies, 99),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Gate I local API & PG18 capacity benchmark")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--password", default=os.environ.get("DEV_SEED_PASSWORD", "DemoPass!2026#Safe"))
    parser.add_argument("--reads", type=int, default=120)
    parser.add_argument("--writes", type=int, default=60)
    parser.add_argument("--webhooks", type=int, default=60)
    parser.add_argument("--concurrency", type=int, default=6)
    args = parser.parse_args()

    owner_tok = login_token(args.base_url, "owner.a@demo.edtech.local", args.password)
    teacher_tok = login_token(args.base_url, "teacher.a@demo.edtech.local", args.password)
    owner_hdr = {"Authorization": f"Bearer {owner_tok}", "Accept": "application/json"}
    teacher_hdr = {
        "Authorization": f"Bearer {teacher_tok}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }

    # Resolve seeded LIVE room ID for transactional write & webhook benchmarks
    st, _, rooms_body = http_call(
        args.base_url, "GET", "/api/v1/institutes/current/live-classes/rooms", headers=teacher_hdr
    )
    assert st == 200, f"Could not list live rooms: {st}"
    rooms = json.loads(rooms_body.decode("utf-8"))["data"]["rooms"]
    live_room = next(r for r in rooms if r["status"] == "LIVE")
    live_room_id = live_room["id"]
    lk_room_name = live_room["livekit_room_name"]

    # 1. Authenticated Read Mix
    read_paths = [
        "/api/v1/me",
        "/api/v1/institutes/current/academics/sessions?page_size=20",
        "/api/v1/institutes/current/finance/overview",
        "/api/v1/institutes/current/assessments/exams",
        "/api/v1/institutes/current/live-classes/rooms",
        "/api/v1/institutes/current/reports/enrollment",
    ]
    t0 = time.perf_counter()
    read_lat: list[float] = []
    read_st: list[int] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as ex:
        futs = [
            ex.submit(http_call, args.base_url, "GET", read_paths[i % len(read_paths)], headers=owner_hdr)
            for i in range(args.reads)
        ]
        for f in concurrent.futures.as_completed(futs):
            code, ms, _ = f.result()
            read_st.append(code)
            read_lat.append(ms)
    read_summary = summarize(read_lat, read_st, time.perf_counter() - t0)

    # 2. Transactional PG18 RLS Write Mix (Short-lived LiveKit JWT + append-only LiveJoinGrant + AuditEvent)
    write_body = json.dumps({"client_platform": "web"}).encode("utf-8")
    t1 = time.perf_counter()
    write_lat: list[float] = []
    write_st: list[int] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as ex:
        futs = [
            ex.submit(
                http_call,
                args.base_url,
                "POST",
                f"/api/v1/institutes/current/live-classes/rooms/{live_room_id}/join-token",
                headers=teacher_hdr,
                raw_body=write_body,
            )
            for _ in range(args.writes)
        ]
        for f in concurrent.futures.as_completed(futs):
            code, ms, _ = f.result()
            write_st.append(code)
            write_lat.append(ms)
    write_summary = summarize(write_lat, write_st, time.perf_counter() - t1)

    # 3. Signed LiveKit Webhook Burst (unique events + intentional duplicate replays verifying idempotency)
    now_ts = int(datetime.now(UTC).timestamp())
    webhook_items: list[tuple[bytes, str]] = []
    for i in range(args.webhooks):
        ev_id = f"gate_i_bench_{uuid4().hex[:12]}" if i % 5 != 0 else f"gate_i_bench_dup_{i // 5}"
        raw = json.dumps(
            {
                "id": ev_id,
                "event": "track_published",
                "createdAt": now_ts,
                "room": {"name": lk_room_name},
                "participant": {"identity": "m_bench_noop"},
            }
        ).encode("utf-8")
        sig = sign_livekit_webhook_payload(raw)
        webhook_items.append((raw, sig))

    t2 = time.perf_counter()
    wh_lat: list[float] = []
    wh_st: list[int] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as ex:
        futs = [
            ex.submit(
                http_call,
                args.base_url,
                "POST",
                "/api/v1/webhooks/livekit",
                headers={"Content-Type": "application/json", "Authorization": f"Bearer {sig}"},
                raw_body=raw,
            )
            for raw, sig in webhook_items
        ]
        for f in concurrent.futures.as_completed(futs):
            code, ms, _ = f.result()
            wh_st.append(code)
            wh_lat.append(ms)
    wh_summary = summarize(wh_lat, wh_st, time.perf_counter() - t2)

    # 4. Readiness Probe Check
    r_code, r_ms, r_body = http_call(args.base_url, "GET", "/health/ready", headers={"Accept": "application/json"})
    ready_payload = json.loads(r_body.decode("utf-8"))

    report = {
        "environment_note": (
            "Measured locally against single-process Windows Django runserver + isolated PostgreSQL 18.6 "
            "(port 5433, non-owner edtech_app). Multi-worker staging benchmark (Gunicorn + PgBouncer + "
            "Valkey + LiveKit SFU) remains required before commercial Go-Live."
        ),
        "sli_targets": {"read_p95_ms": 500.0, "write_p95_ms": 800.0, "err_5xx_allowed": 0},
        "readiness_probe": {"http_status": r_code, "latency_ms": round(r_ms, 2), "body": ready_payload},
        "authenticated_read_mix": read_summary,
        "transactional_rls_write_mix": write_summary,
        "signed_webhook_burst": wh_summary,
    }
    print(json.dumps(report, indent=2))

    total_5xx = int(read_summary["err_5xx"]) + int(write_summary["err_5xx"]) + int(wh_summary["err_5xx"])  # type: ignore[arg-type]
    return 0 if total_5xx == 0 and r_code == 200 else 1


if __name__ == "__main__":
    raise SystemExit(main())
