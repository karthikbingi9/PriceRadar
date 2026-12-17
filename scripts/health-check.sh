#!/usr/bin/env bash
set -euo pipefail

APP_URL="${1:-http://127.0.0.1:3000}"
curl -fsS "${APP_URL}/health" >/dev/null
curl -fsS "${APP_URL}/ready" >/dev/null
echo "Health and readiness probes succeeded for ${APP_URL}."
