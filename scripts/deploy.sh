#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(pwd)}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/health}"

echo "[PriceRadar] Building updated containers in ${APP_DIR}..."
cd "${APP_DIR}"

docker compose build --pull
docker compose up -d --remove-orphans

echo "[PriceRadar] Waiting for ${HEALTH_URL}..."
for i in {1..24}; do
  if curl -fsS "${HEALTH_URL}" >/dev/null; then
    echo "[PriceRadar] Health check passed on attempt ${i}."
    docker compose ps
    exit 0
  fi
  sleep 2
done

echo "[PriceRadar] Health check failed after 48s. Showing recent logs:" >&2
docker compose logs --tail=60 app >&2
exit 1
