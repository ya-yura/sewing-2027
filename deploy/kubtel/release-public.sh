#!/bin/bash
# Запуск от root из проверенного каталога выпуска. Схема и рабочие тома не меняются.
set -Eeuo pipefail
umask 077
export LC_ALL=C
release=$PWD
cd /opt/shveypotok
exec 8>.release.lock
flock -n 8
run=$(openssl rand -hex 16)
safe="/opt/shveypotok/releases/$run"
mkdir -p "$safe"
echo "Проверка $run"
cp -p compose.yaml "$safe/previous.yaml"
docker compose config --quiet
old=$(docker inspect "$(docker compose ps -q web)" --format '{{.Image}}')
test -n "$old"
docker tag "$old" "shveypotok-k:previous-$run"
photos=$(docker volume inspect shveypotok_photos -f '{{.Mountpoint}}')
test -d "$photos"
test -s backup.crt
./backup.sh
latest=$(ls -1t backups/*.cms.sha256 | head -1)
sha256sum -c "$latest"
sha256sum .env > "$safe/config.sha256"

# Учитываем только контрольные суммы. Новые записи не мешают сравнению старых.
manifest() {
  docker compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -At -U shveypotok -d shveypotok <<'SQL' | sort > "$safe/$1.rows"
SELECT format('SELECT %L, md5(to_jsonb(t)::text) FROM public.%I AS t', tablename, tablename)
  FROM pg_tables WHERE schemaname = 'public'
\gexec
SQL
  (cd "$photos"; find . -type f -print0 | sort -z | xargs -0 -r sha256sum) > "$safe/$1.files"
}
manifest before
grep -q '^tenants|' "$safe/before.rows"
echo "Предприятий до обновления $(grep -c '^tenants|' "$safe/before.rows")"
docker load -i "$release/public-web.tar"
docker image inspect shveypotok-k:public-web >/dev/null
updated=0
testing=0
clear_test() {
  docker compose run --rm -T --no-deps -e CHECK_RUN="$run" migrate node --import tsx --input-type=module < "$release/clear-check.mjs"
}
finish() {
  status=$?
  trap - EXIT
  set +e
  if (( testing )); then clear_test; fi
  if (( status && updated )); then
    echo "Ошибка выпуска. Восстанавливаем прежнюю версию веб-приложения."
    cp -p "$safe/previous.yaml" compose.yaml
    docker tag "$old" shveypotok-k:web
    docker compose up -d --no-deps --wait --wait-timeout 180 --pull never web
  fi
  exit "$status"
}
trap finish EXIT
updated=1
install -m 600 "$release/compose.yaml" compose.yaml
docker compose config --format json | python3 -c 'import json,sys; assert json.load(sys.stdin)["services"]["web"]["environment"]["REGISTRATION_CLOSED"] == "0"'
docker tag shveypotok-k:public-web shveypotok-k:web
docker compose up -d --no-deps --wait --wait-timeout 180 --pull never web
ip=$(docker inspect jk-service-caddy-1 --format '{{(index .NetworkSettings.Networks "shveypotok-edge").IPAddress}}')
test -n "$ip"
testing=1
docker compose exec -T -e CADDY_IP="$ip" -e CHECK_RUN="$run" web node --input-type=module < "$release/check-public.mjs"
clear_test
testing=0
manifest after
for kind in rows files; do
  comm -23 "$safe/before.$kind" "$safe/after.$kind" > "$safe/missing.$kind"
  test ! -s "$safe/missing.$kind"
done
sha256sum -c "$safe/config.sha256"
echo "Все прежние строки ($(wc -l < "$safe/before.rows")) и фотографии ($(wc -l < "$safe/before.files")) совпали"
docker compose ps --format '{{.Service}} {{.Status}}'
echo "Публичная регистрация включена"
