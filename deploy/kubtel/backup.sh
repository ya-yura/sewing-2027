#!/bin/bash
set -euo pipefail
umask 077
cd /opt/shveypotok
exec 9>.backup.lock
flock -n 9
mkdir -p backups
work=$(mktemp -d ./backups/tmp.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
target="backups/$(date -u +%Y%m%dT%H%M%SZ).cms"
docker compose exec -T postgres pg_dump -U shveypotok -d shveypotok -Fc > "$work/db.dump"
docker compose exec -T postgres pg_restore --list < "$work/db.dump" >/dev/null
photos=$(docker volume inspect shveypotok_photos -f '{{.Mountpoint}}')
test -d "$photos"
tar -cf - .env compose.yaml -C "$work" db.dump -C "$photos" . |
  openssl cms -encrypt -binary -stream -aes-256-cbc -outform DER -out "$work/archive" backup.crt
mv "$work/archive" "$target"
sha256sum "$target" > "$target.sha256"
find backups -maxdepth 1 -type f \( -name '*.cms' -o -name '*.cms.sha256' \) -mtime +6 -delete
echo "Копия создана $target"
