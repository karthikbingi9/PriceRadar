#!/usr/bin/env bash
set -euo pipefail

BACKUP_FILE="${1:?Usage: restore.sh <path-to-sql.gz>}"
gunzip -c "$BACKUP_FILE" | docker compose exec -T postgres psql -U priceradar -d priceradar
echo "Database restored cleanly from ${BACKUP_FILE}."
