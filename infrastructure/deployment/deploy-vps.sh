#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Tri - Edu Production Deployment Script for Hostinger VPS
# Target Subdomain: https://tri-edu.teachermitra.com
# Isolated Directory: /opt/tri-edu  |  Ports: 127.0.0.1:3120 (Web), 127.0.0.1:8120 (API)
# NEVER modifies teachermitra.com, campusguard, quizeee, or host Postgres 5432.
# =============================================================================

APP_DIR="${APP_DIR:-/opt/tri-edu}"
REPO_URL="${REPO_URL:-https://github.com/Ranadhir-das/Tri-edu.git}"
DOMAIN="tri-edu.teachermitra.com"
DEPLOY_DIR="$APP_DIR/infrastructure/deployment"
ENV_FILE="$DEPLOY_DIR/.env.production"
COMPOSE_FILE="$DEPLOY_DIR/docker-compose.prod.yml"
NGINX_SITE="/etc/nginx/sites-available/$DOMAIN"
NGINX_LINK="/etc/nginx/sites-enabled/$DOMAIN"

echo "[1/7] Cloning or updating Tri - Edu repository at $APP_DIR..."
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch origin main
  git -C "$APP_DIR" checkout main
  git -C "$APP_DIR" pull --ff-only origin main
else
  mkdir -p "$APP_DIR"
  git clone --branch main "$REPO_URL" "$APP_DIR"
fi

echo "[2/7] Checking production environment secrets ($ENV_FILE)..."
if [ ! -f "$ENV_FILE" ]; then
  SECRET_KEY="$(openssl rand -hex 40)"
  PG_SUPER_PW="$(openssl rand -hex 24)"
  PG_MIG_PW="$(openssl rand -hex 24)"
  PG_APP_PW="$(openssl rand -hex 24)"
  VALKEY_PW="$(openssl rand -hex 24)"
  MINIO_PW="$(openssl rand -hex 24)"
  LK_API_KEY="lk_triedu_$(openssl rand -hex 8)"
  LK_API_SECRET="$(openssl rand -hex 24)"
  cat > "$ENV_FILE" <<EOF
DJANGO_ENV=production
DJANGO_SETTINGS_MODULE=config.settings.production
DJANGO_SECRET_KEY=${SECRET_KEY}
DJANGO_ALLOWED_HOSTS=${DOMAIN},backend,localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=https://${DOMAIN}
CSRF_TRUSTED_ORIGINS=https://${DOMAIN}
AUTH_COOKIE_SECURE=true
AUTH_COOKIE_SAMESITE=Lax
DJANGO_LOG_LEVEL=INFO

DATABASE_NAME=tri_edu_prod
DATABASE_HOST=postgres
DATABASE_PORT=5432
DATABASE_CONN_MAX_AGE=0
POSTGRES_SUPERUSER_PASSWORD=${PG_SUPER_PW}
DATABASE_MIGRATOR_USER=edtech_migrator
DATABASE_MIGRATOR_PASSWORD=${PG_MIG_PW}
DATABASE_APP_USER=edtech_app
DATABASE_APP_PASSWORD=${PG_APP_PW}

VALKEY_PASSWORD=${VALKEY_PW}
VALKEY_URL=redis://:${VALKEY_PW}@valkey:6379/1

PRIVATE_STORAGE_BACKEND=s3
PRIVATE_S3_BUCKET=tri-edu-private
PRIVATE_S3_ENDPOINT_URL=http://s3:8333
PRIVATE_S3_REGION=ap-south-1
PRIVATE_S3_SSE_MODE=none
PRIVATE_S3_ACCESS_KEY_ID=triedus3root
PRIVATE_S3_SECRET_ACCESS_KEY=${MINIO_PW}

FILE_SCANNER_BACKEND=clamav
CLAMAV_HOST=clamav
CLAMAV_PORT=3310
FILE_UPLOAD_MAX_BYTES=26214400

LIVEKIT_ENABLED=true
LIVEKIT_MODE=livekit_server
LIVEKIT_URL=http://livekit:7880
LIVEKIT_PUBLIC_WS_URL=wss://${DOMAIN}/livekit
LIVEKIT_API_KEY=${LK_API_KEY}
LIVEKIT_API_SECRET=${LK_API_SECRET}
VPS_PUBLIC_IP=31.97.235.2
EOF
  chmod 600 "$ENV_FILE"
  echo "  -> Generated fresh 600-permission .env.production with cryptographic secrets."
else
  echo "  -> Preserving existing $ENV_FILE."
fi

echo "[3/7] Checking optional 2G swapfile headroom for ClamAV reloads..."
if [ "$(swapon --show | wc -l)" -eq 0 ]; then
  echo "  NOTE: Host currently has 0 swap. Consider adding a 2G swapfile before heavy loads:"
  echo "        fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile"
fi

echo "[4/7] Building Tri - Edu Docker images (backend + web)..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" build

echo "[5/7] Generating LiveKit SFU config & starting data/media services..."
mkdir -p "$DEPLOY_DIR/livekit" "$APP_DIR/downloads"
set -a; source "$ENV_FILE"; set +a
cat > "$DEPLOY_DIR/livekit/livekit.yaml" <<LKEOF
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 50100
  use_external_ip: false
  node_ip: ${VPS_PUBLIC_IP:-31.97.235.2}
turn:
  enabled: true
  domain: ${DOMAIN}
  udp_port: 3478
  external_tls: false
keys:
  ${LIVEKIT_API_KEY}: ${LIVEKIT_API_SECRET}
webhook:
  api_key: ${LIVEKIT_API_KEY}
  urls:
    - https://${DOMAIN}/api/v1/webhooks/livekit
logging:
  level: info
LKEOF
chmod 600 "$DEPLOY_DIR/livekit/livekit.yaml"
if command -v ufw >/dev/null 2>&1; then
  ufw allow 7881/tcp >/dev/null 2>&1 || true
  ufw allow 3478/udp >/dev/null 2>&1 || true
  ufw allow 50000:50100/udp >/dev/null 2>&1 || true
fi
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgres valkey s3 clamav livekit
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" --profile ops run --rm s3-init

echo "[6/7] Running Django migrations under edtech_migrator role..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" --profile ops run --rm migrate

echo "[7/7] Starting Tri - Edu runtime services (backend as edtech_app NOBYPASSRLS, celery-worker, web)..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d backend celery-worker web

echo "Waiting for /health/ready verification..."
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8120/health/ready >/tmp/tri_edu_ready.json 2>/dev/null; then
    cat /tmp/tri_edu_ready.json
    echo ""
    rm -f /tmp/tri_edu_ready.json
    break
  fi
  sleep 2
done

echo "Installing Nginx vhost for $DOMAIN..."
if [ ! -f "$NGINX_SITE" ]; then
  cp "$DEPLOY_DIR/nginx/$DOMAIN.conf" "$NGINX_SITE"
  ln -sf "$NGINX_SITE" "$NGINX_LINK"
  nginx -t
  systemctl reload nginx
  echo "  -> Nginx site enabled. Next: ensure DNS A record $DOMAIN -> 31.97.235.2, then run:"
  echo "     certbot --nginx -d $DOMAIN"
else
  echo "  -> Existing $NGINX_SITE preserved (run nginx -t && systemctl reload nginx if updated)."
fi

echo "Done! Tri - Edu containers:"
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps
