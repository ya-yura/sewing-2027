#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export LC_ALL=C AWS_PAGER="" AWS_EC2_METADATA_DISABLED=true
: "${PGDATABASE:?}" "${PGUSER:?}" "${AGE_RECIPIENT:?}" "${BACKUP_BUCKET:?}" "${BACKUP_ENDPOINT:?}"
[[ $AGE_RECIPIENT == age1* ]] || exit 2
case "$BACKUP_ENDPOINT" in
  https://*|http://minio:9000|http://127.0.0.1:9000) ;;
  *) echo "Для S3 требуется HTTPS" >&2; exit 2 ;;
esac
prefix=shveypotok/postgres
key="$prefix/$(date -u +%Y%m%dT%H%M%SZ)-$(cat /proc/sys/kernel/random/uuid).dump.age"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cloud() { aws --endpoint-url "$BACKUP_ENDPOINT" "$@"; }
pg_dump --no-owner --no-acl --format=custom | age -r "$AGE_RECIPIENT" -o "$tmp/db.age"
uri="s3://$BACKUP_BUCKET/$key"
cloud s3 cp "$tmp/db.age" "$uri" --only-show-errors
# До ротации проверяем хеш всего объекта, включая составные загрузки.
remote=$(cloud s3 cp "$uri" - --only-show-errors | sha256sum)
[[ ${remote%% *} == "$(sha256sum "$tmp/db.age" | cut -d' ' -f1)" ]] || {
  echo "Ошибка проверки копии в S3" >&2; exit 1;
}
cloud s3api list-objects-v2 --bucket "$BACKUP_BUCKET" --prefix "$prefix/" \
  --query 'Contents[].[Key,LastModified]' --output text > "$tmp/list"
cutoff=$(date -u -d '30 days ago' +%s)
while IFS=$'\t' read -r name modified; do
  [[ $name =~ ^shveypotok/postgres/[0-9]{8}T[0-9]{6}Z-[0-9a-f-]{36}\.dump\.age$ ]] || continue
  stamp=$(date -u -d "$modified" +%s)
  if (( stamp < cutoff )) && [[ $name != "$key" ]]; then
    cloud s3api delete-object --bucket "$BACKUP_BUCKET" --key "$name" >/dev/null
  fi
done < "$tmp/list"
echo "Копия проверена $uri"
