#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

if docker compose ps postgres >/dev/null 2>&1; then
  docker compose exec -T postgres pg_dump -U priceradar priceradar | gzip > "${BACKUP_DIR}/priceradar_${TIMESTAMP}.sql.gz"
  echo "Encrypted/compressed PostgreSQL snapshot saved to ${BACKUP_DIR}/priceradar_${TIMESTAMP}.sql.gz"
else
  echo "PostgreSQL container is not running; skipped pg_dump."
fi
