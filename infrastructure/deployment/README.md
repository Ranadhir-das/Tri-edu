# Tri - Edu Production Deployment Guide (`tri-edu.teachermitra.com`)

This directory contains the complete, isolated production deployment stack for **Tri - Edu** on the Hostinger Ubuntu VPS (`31.97.235.2`), configured so it **never conflicts** with `teachermitra.com`, `campusguard.teachermitra.com`, `quizeee`, or host PostgreSQL (`5432`).

## Port & Isolation Map (Hostinger VPS `31.97.235.2`)

| Component | Binding | Notes |
| :--- | :--- | :--- |
| **Next.js 16 Web App (`web`)** | `127.0.0.1:3120` | Proxied by host Nginx for `https://tri-edu.teachermitra.com/` |
| **Django 5.2 LTS API (`backend`)** | `127.0.0.1:8120` | Proxied by host Nginx for `/api/v1/` and `/health/`, running under non-owner `edtech_app` (`NOBYPASSRLS`) |
| **Celery Worker (`celery-worker`)** | Internal only | Processes transactional notification outbox and async jobs |
| **PostgreSQL 18 (`postgres`)** | Internal only (`tri_edu_net`) | Dedicated DB `tri_edu_prod` with dual-role `edtech_migrator` + `edtech_app` (`FORCE ROW LEVEL SECURITY`) |
| **Valkey 8 (`valkey`)** | Internal only (`tri_edu_net`) | Password-protected distributed cache, DRF rate limiting, and Celery broker |
| **MinIO S3 (`minio`)** | Internal only (`tri_edu_net`) | Private bucket `tri-edu-private` (`anonymous set none`) for study materials & homework attachments |
| **ClamAV (`clamav`)** | Internal only (`tri_edu_net`) | Real `clamd` TCP `:3310` malware scanner (fail-closed quarantine if unreachable) |

---

## Step-by-Step Real-Life Subdomain Deployment

### Step 1 — Add Subdomain DNS Record in Hostinger
In Hostinger DNS Zone Editor for `teachermitra.com`, add:
- **Type:** `A`
- **Name:** `tri-edu`
- **Points to:** `31.97.235.2`
- **TTL:** `300` (5 minutes)

Verify propagation:
```bash
dig +short tri-edu.teachermitra.com
# Expected output: 31.97.235.2
```

### Step 2 — (Recommended) Enable 2 GiB Swap on VPS
The Hostinger VPS (`7.8 GiB` RAM, `~5.5 GiB` available) currently has `0B` swap. Adding a 2 GiB swapfile provides smooth memory headroom during ClamAV virus signature refreshes:
```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Step 3 — Deploy Tri - Edu into `/opt/tri-edu`
```bash
sudo mkdir -p /opt/tri-edu
sudo git clone --branch main https://github.com/Ranadhir-das/Tri-edu.git /opt/tri-edu
sudo bash /opt/tri-edu/infrastructure/deployment/deploy-vps.sh
```
This script:
1. Generates cryptographic secrets into `/opt/tri-edu/infrastructure/deployment/.env.production` (`chmod 600`, never committed to Git).
2. Builds `backend/Dockerfile` and `apps/web/Dockerfile`.
3. Boots PostgreSQL 18 (creating dual roles `edtech_migrator` + `edtech_app`), Valkey 8, MinIO (creating private bucket `tri-edu-private`), and ClamAV.
4. Runs `DJANGO_DB_ROLE=migrator python manage.py migrate --noinput`.
5. Boots `backend` (`edtech_app`), `celery-worker`, and `web`, then checks `http://127.0.0.1:8120/health/ready` (`"rls_role_safe": true`).
6. Installs `/etc/nginx/sites-available/tri-edu.teachermitra.com` and reloads Nginx.

### Step 4 — Issue Free HTTPS TLS Certificate (Certbot)
Once Step 1 DNS resolves to `31.97.235.2`:
```bash
sudo certbot --nginx -d tri-edu.teachermitra.com --redirect
```

### Step 5 — Bootstrap Initial Account(s)
For **real-life pilot testing with synthetic demo data** (institutes, batches, students, fees, homework, exams):
```bash
cd /opt/tri-edu/infrastructure/deployment
sudo docker compose --env-file .env.production -f docker-compose.prod.yml exec backend \
  python manage.py seed_demo_data --password "<StrongDemoPassword12+Chars>"
```
Or for a **clean production superadmin only** (zero demo data):
```bash
sudo docker compose --env-file .env.production -f docker-compose.prod.yml exec backend \
  python manage.py createsuperuser
```

### Step 6 — Verify Live Subdomain
- `https://tri-edu.teachermitra.com/login` — Loads **Tri - Edu** login UI over HTTPS with `HSTS`, `HttpOnly` + `Secure` cookies.
- `https://tri-edu.teachermitra.com/health/ready` — Returns `{"status": "ready", "database": "connected", "rls_role_safe": true}`.

### Step 7 — Enabling LiveKit Real-Time Video/Audio (Optional)
1. Point a dedicated subdomain `live.tri-edu.teachermitra.com` -> `31.97.235.2` (or managed LiveKit Cloud).
2. Update `LIVEKIT_ENABLED=true`, `LIVEKIT_URL`, `LIVEKIT_PUBLIC_WS_URL=wss://...`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in `.env.production`.
3. Restart `backend` and `celery-worker`:
   ```bash
   sudo docker compose --env-file .env.production -f docker-compose.prod.yml up -d backend celery-worker
   ```
