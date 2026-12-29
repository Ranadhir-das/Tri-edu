# LiveKit 4 × 100 Pilot Load-Test & Capacity Plan (Gate H — T-H02)

**Document Status:** Engineering Plan & Local Control-Plane Verification Harness  
**Target Pilot Envelope:** **4 concurrent interactive classrooms × 100 participants = 400 concurrent WebRTC participants**  
**Honesty Boundary:** Real WebRTC media SFU load testing (`lk load-test` against a dedicated LiveKit SFU cluster) is **NOT RUN** on this local Windows workstation because neither `livekit-server` nor Docker is installed here. Local execution verifies the **Django + PostgreSQL 18 control plane** (short-lived HS256 JWT issuance, signed raw-body SHA-256 webhook verification, deduplication, and RLS write concurrency) via [`scripts/livekit_pilot_load_check.py`](../../scripts/livekit_pilot_load_check.py).

---

## 1. Pilot Classroom Workload Profile

| Dimension | Per Classroom | 4 Concurrent Classrooms (Pilot Target) |
| :--- | :--- | :--- |
| **Host Publisher** | 1 Teacher (720p30 camera ~1.2 Mbps + 1080p5 slides screen share ~0.6 Mbps + Opus audio ~48 kbps) | 4 active video + screen-share publishers |
| **Student Subscribers** | Up to 99 students (receive-only by default; 1–2 raised-hand audio speakers on call-on) | 396 subscribers (~400 total WebRTC peers) |
| **Peak Join-Storm Burst** | 100 students joining within 15 seconds of class start | 400 `/join-token` requests + 400 `participant_joined` webhooks in 15s (~27–54 req/s) |
| **Estimated SFU Egress** | ~1.5–1.8 Mbps × 99 ≈ 150–180 Mbps (simulcast dynacast enabled) | **~600–720 Mbps** sustained peak egress |
| **Mobile Reconnect Churn** | ~5% cellular/Wi-Fi handoffs per 60-min lecture | ~20 reconnect token refreshes + webhook pairs/hr |

---

## 2. Recommended Pilot Infrastructure Sizing (Staging / Production)

1. **LiveKit SFU Cluster:**
   - **Minimum Pilot (4×100):** 2 × LiveKit SFU nodes (`8 vCPU`, `16 GB RAM`, `2.5+ Gbps` NIC each) behind regional L4/TLS routing + shared **Valkey/Redis 8** for LiveKit multi-node room state.
   - Enable **Simulcast** and **Dynacast** on teacher video + screen share so mid-range Android devices subscribe to lower bitrate layers (`360p`/`540p`) under constrained 4G bandwidth.
   - Keep `recording_opt_in` disabled until **Gate H2 (`T-H03`)** provisions dedicated LiveKit Egress workers (`>= 4 vCPU` per concurrent composite recording).
2. **Django + PostgreSQL 18 Control Plane:**
   - Run Gunicorn/Uvicorn behind TLS reverse proxy with **PgBouncer (transaction pooling)** enforcing `SET LOCAL` RLS cleanup on every transaction.
   - Under bursts > 100 webhooks/s, enqueue verified raw webhook payloads onto **Celery + Valkey** (retaining synchronous raw-body SHA-256 verification and `LiveWebhookEvent.event_id` uniqueness checks).

---

## 3. Staging Load-Test Execution Procedure (Required Before Real 4×100 Launch)

Once a staging LiveKit SFU cluster is provisioned, execute the official LiveKit CLI load tester (`lk load-test`) against 4 isolated synthetic rooms belonging to 2 separate staging institutes:

```bash
# Terminal 1–4 (one per concurrent classroom, using backend-issued synthetic room tokens):
lk load-test \
  --url wss://livekit-staging.example.edu \
  --api-key "$STAGING_LIVEKIT_API_KEY" \
  --api-secret "$STAGING_LIVEKIT_API_SECRET" \
  --room lk_pilot_room_01 \
  --video-publishers 1 \
  --audio-publishers 2 \
  --subscribers 99 \
  --duration 15m \
  --simulcast
```

Simultaneously run a **join-storm + webhook-storm + reconnect test**:
1. Issue 400 backend `/api/v1/institutes/current/live-classes/rooms/{id}/join-token` calls across 4 rooms within 15 seconds.
2. Verify 400 `participant_joined` signed webhooks land cleanly with `0` HTTP `5xx` errors and `0` duplicate interval corruption.
3. Force-disconnect 10% (40 participants) mid-session, issue fresh tokens, reconnect, and verify `reconnect_count` and merged non-overlapping duration math.
4. Deactivate 2 test student memberships mid-class and assert `RemoveParticipant` disconnects them within **< 2 seconds** and blocks re-entry (`403 participant_kicked`).

---

## 4. Mandatory Pass / Abort Thresholds

| Metric | Pass Threshold | Immediate Abort Threshold |
| :--- | :--- | :--- |
| **Backend `/join-token` p95 latency** | `< 350 ms` | `> 1,500 ms` or `> 1%` 5xx |
| **Webhook verify + persist p95 latency** | `< 250 ms` | `> 1,000 ms` or signature bypass |
| **SFU Node CPU / Memory** | `< 70%` CPU, `< 75%` RAM | `> 85%` CPU sustained > 60s |
| **WebRTC Audio/Video Packet Loss** | `< 2.0%` | `> 5.0%` across > 10% subscribers |
| **Cross-Tenant / Guardian Leak Count** | **`0` (strict)** | **Any `> 0` = immediate halt** |
| **Revoked Member Disconnect Time** | `< 2 seconds` | `> 5 seconds` or rejoin allowed |

---

## 5. Local Repeatable Control-Plane Harness

Run the repository's local control-plane load benchmark (verifies pure Django + PG18 HS256 JWT minting, raw-body SHA-256 webhook verification, and deduplication at 4×100 scale without requiring a live SFU):

```powershell
Set-Location E:\edtech-platform
.\backend\.venv\Scripts\python.exe scripts\livekit_pilot_load_check.py --rooms 4 --participants 100
```
