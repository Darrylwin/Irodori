#!/bin/sh
# Daily PostgreSQL dump, kept 14 days. Example cron entry (as the deploy user):
#   17 3 * * * /opt/irodori/deploy/backup.sh >> /opt/irodori/deploy/backups/backup.log 2>&1
# Copy the dumps off the machine: a backup that lives only on the server is not enough.
set -eu
cd "$(dirname "$0")"
mkdir -p backups
docker compose --env-file production.env -f compose.prod.yml exec -T postgres \
  pg_dump -U irodori -Fc irodori > "backups/irodori-$(date +%Y%m%d-%H%M%S).dump"
find backups -name '*.dump' -mtime +14 -delete
