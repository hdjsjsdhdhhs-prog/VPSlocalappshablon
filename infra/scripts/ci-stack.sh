#!/usr/bin/env bash
# Isolated CI stack on the VPS (compose project `vpslocalappshablon-ci`, /opt/vpslocalappshablon/ci-stack): runs the
# integration test suite against the pinned images with a THROWAWAY database. Never touches the live stack.
#
#   ci-stack.sh up       create (or start) the stack, apply the reviewed migrations, deploy the 6 functions
#   ci-stack.sh test     run `pnpm test:integration` against it (mock Telegram Bot API on the host, mail in Mailpit)
#   ci-stack.sh stop     stop the CI containers (data kept)
#   ci-stack.sh reset    delete the CI containers, CI volumes and CI data (explicit names; the live stack is not named here)
#
# Isolation: own compose project, own network, own volumes, own data dir, loopback-only ports 544xx (never the live 3010/8000),
# own random secrets, a NEW placeholder Telegram token that is not valid in Telegram, TELEGRAM_API_BASE = host mock.
set -euo pipefail

ROOT=/opt/vpslocalappshablon
LIVE=$ROOT/supabase
CI=$ROOT/ci-stack
SRC=$ROOT/ci-src
PROJECT=vpslocalappshablon-ci
DB=supabase_db_vpslocalappshablon
NET=vpslocalappshablon-ci-telegram-mock
BRIDGE=br-vpsci
export PATH="$ROOT/tools/node/bin:$PATH"
cd "$CI" 2>/dev/null || true
DC() { docker compose -p "$PROJECT" -f "$CI/docker-compose.yml" -f "$CI/docker-compose.ci.yml" --env-file "$CI/.env" "$@"; }
log() { echo "[ci-stack] $*" >&2; }
guard() { [ "$PROJECT" = vpslocalappshablon-ci ] && [ "$CI" = /opt/vpslocalappshablon/ci-stack ] || { echo "guard failed"; exit 1; }; }

b64url() { openssl enc -base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { local h p s; h=$(printf '%s' '{"alg":"HS256","typ":"JWT"}' | b64url)
  p=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$(date +%s)" "$(( $(date +%s) + 5*365*24*3600 ))" | b64url)
  s=$(printf '%s' "$h.$p" | openssl dgst -binary -sha256 -hmac "$2" | b64url); printf '%s' "$h.$p.$s"; }
setkv() { if grep -q "^$2=" "$1"; then sed -i "s|^$2=.*|$2=$3|" "$1"; else echo "$2=$3" >> "$1"; fi; }

prepare() {
  guard
  mkdir -p "$CI"
  # compose + static config from the live directory (code, not data); app function dirs are deployed separately
  install -m 644 "$LIVE/docker-compose.yml" "$CI/docker-compose.yml"
  install -m 644 "$ROOT/incoming/docker-compose.ci.yml" "$CI/docker-compose.ci.yml"
  install -m 644 "$LIVE/Caddyfile" "$CI/Caddyfile"
  install -m 644 "$LIVE/pg_hba.conf" "$CI/pg_hba.conf"
  mkdir -p "$CI/www"
  for d in api db snippets; do
    mkdir -p "$CI/volumes/$d"
    # config only: never the live data directory, WAL archive or storage
    (cd "$LIVE/volumes/$d" && tar -c --exclude=./data --exclude=./wal-archive .) | tar -x -C "$CI/volumes/$d"
  done
  # Edge Runtime router: from the verified copy of infra/supabase/edge-runtime (uploaded by ci-sync-src.sh), NOT from the
  # live volumes/functions. The six app functions are deployed separately (deploy_functions).
  local edge="$ROOT/incoming/edge-runtime"
  [ -f "$edge/SHA256SUMS" ] || { echo "missing $edge: run ci-sync-src.sh first"; exit 1; }
  (cd "$edge" && sha256sum -c --quiet SHA256SUMS) || { echo "edge-runtime files do not match SHA256SUMS"; exit 1; }
  mkdir -p "$CI/volumes/functions/main"
  install -m 644 "$edge/deno.jsonc" "$CI/volumes/functions/deno.jsonc"
  install -m 644 "$edge/main/index.ts" "$edge/main/memory-pressure.ts" "$CI/volumes/functions/main/"
  mkdir -p "$CI/volumes/storage" "$CI/volumes/db/data" "$CI/volumes/db/wal-archive"
  chown "$(docker run --rm --entrypoint id supabase/postgres:17.6.1.136 -u postgres):$(docker run --rm --entrypoint id supabase/postgres:17.6.1.136 -g postgres)" "$CI/volumes/db/wal-archive"
  if [ ! -f "$CI/.env" ]; then
    umask 077
    cp "$LIVE/.env" "$CI/.env"
    S=$(openssl rand -hex 32)
    setkv "$CI/.env" JWT_SECRET "$S"
    setkv "$CI/.env" ANON_KEY "$(jwt anon "$S")"
    setkv "$CI/.env" SERVICE_ROLE_KEY "$(jwt service_role "$S")"
    for k in POSTGRES_PASSWORD PG_META_CRYPTO_KEY DASHBOARD_PASSWORD S3_PROTOCOL_ACCESS_KEY_SECRET SECRET_KEY_BASE; do setkv "$CI/.env" "$k" "$(openssl rand -hex 24)"; done
    setkv "$CI/.env" S3_PROTOCOL_ACCESS_KEY_ID "$(openssl rand -hex 16)"
    setkv "$CI/.env" STORAGE_TENANT_ID vpslocalappshablon-ci
    setkv "$CI/.env" COMPOSE_PROJECT_NAME vpslocalappshablon-ci
    # Local-test addresses: nothing here is public.
    setkv "$CI/.env" APP_DOMAIN ci.invalid; setkv "$CI/.env" API_DOMAIN ci.invalid
    setkv "$CI/.env" SUPABASE_PUBLIC_URL http://127.0.0.1:54421
    setkv "$CI/.env" API_EXTERNAL_URL http://127.0.0.1:54421/auth/v1
    setkv "$CI/.env" SITE_URL http://127.0.0.1:5173
    setkv "$CI/.env" ADDITIONAL_REDIRECT_URLS "http://127.0.0.1:5173/admin,http://localhost:5173/admin,http://127.0.0.1:5173/admin/set-password,http://localhost:5173/admin/set-password,http://127.0.0.1:5183/admin/set-password"
    setkv "$CI/.env" API_GW_HTTP_PORT 54421; setkv "$CI/.env" STUDIO_HOST_PORT 54423; setkv "$CI/.env" MAILPIT_UI_PORT 54424
    # Empty SMTP credentials: GoTrue refuses to send SMTP AUTH over an unencrypted connection, and the test sink has no TLS.
    setkv "$CI/.env" SMTP_HOST mailpit; setkv "$CI/.env" SMTP_PORT 1025
    setkv "$CI/.env" SMTP_USER ""; setkv "$CI/.env" SMTP_PASS ""
    setkv "$CI/.env" RATE_LIMIT_EMAIL_SENT 1000
    setkv "$CI/.env" DB_MEMORY_LIMIT 1536m; setkv "$CI/.env" FUNCTIONS_MEMORY_LIMIT 768m
    chmod 600 "$CI/.env"
  fi
  cat > "$CI/functions.env" <<EOF
# CI stack: a placeholder token that is NOT valid in Telegram (same value as scripts/supabase-start.ts), never a real bot.
TELEGRAM_BOT_TOKEN=123456789:LOCAL_TEST_TOKEN_NOT_A_SECRET
TELEGRAM_INITDATA_MAX_AGE_SEC=86400
ALLOWED_ORIGINS=*
TELEGRAM_API_BASE=http://172.30.0.1:54390
PUBLIC_APP_URL=https://miniapp.local.test
EOF
  chmod 600 "$CI/functions.env"
  # network of the host mock Bot API (fixed subnet like scripts/supabase-start.ts), with a stable bridge name for the firewall rule
  if ! docker network inspect "$NET" >/dev/null 2>&1; then
    docker network create --driver bridge --subnet 172.30.0.0/24 --gateway 172.30.0.1 -o "com.docker.network.bridge.name=$BRIDGE" "$NET" >/dev/null
  fi
  # containers on that bridge may reach ONLY the mock port on the host
  ufw status | grep -q "$BRIDGE" || ufw allow in on "$BRIDGE" to 172.30.0.1 port 54390 proto tcp comment 'ci-stack: mock telegram' >/dev/null
}

deploy_functions() {
  guard
  local src="$SRC/supabase/functions" dst="$CI/volumes/functions"
  for d in _shared checkout my-orders notification-settings platform-admin bot-connection telegram-webhook; do
    rm -rf "$dst/$d"; cp -a "$src/$d" "$dst/$d"
  done
  find "$dst" -name '*.test.ts' -delete
  find "$dst" -type f -name '*.ts' -exec sed -i 's/\r$//' {} +
  rm -rf "$dst/hello"
  DC restart functions >/dev/null
}

migrate() {
  guard
  local ledger
  docker exec -i "$DB" psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 \
    -c 'create schema if not exists supabase_migrations' \
    -c 'create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)' >/dev/null
  ledger=$(docker exec -i "$DB" psql -U postgres -d postgres -X -At -c 'select count(*) from supabase_migrations.schema_migrations')
  [ "$ledger" = 0 ] || { log "CI database already has $ledger migrations: leaving as is"; return; }
  while read -r want file; do
    got=$(sed 's/\r$//' "$SRC/supabase/migrations/$file" | sha256sum | cut -d' ' -f1)
    [ "$want" = "$got" ] || { echo "SHA mismatch $file"; exit 1; }
    sed 's/\r$//' "$SRC/supabase/migrations/$file" | docker exec -i "$DB" psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 --single-transaction \
      -f - -c "insert into supabase_migrations.schema_migrations(version, statements, name) values ('${file:0:14}', '{}', '$(echo "${file:15}" | sed 's/\.sql$//')')" >/dev/null
  done < "$SRC/infra/migrations.sha256"
  log "migrations applied to the CI database"
}

case "${1:-}" in
  up)
    prepare
    DC --profile mailtest up -d db auth rest storage meta functions api-gw mailpit
    for _ in $(seq 1 60); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$DB" 2>/dev/null)" = healthy ] && break; sleep 2; done
    for c in vpslocalappshablon-ci-auth vpslocalappshablon-ci-storage vpslocalappshablon-ci-rest; do
      for _ in $(seq 1 60); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null)" = healthy ] && break; sleep 2; done
    done
    # The CLI test helper (`supabase db query --local`) logs in as postgres with the CLI default password: CI database only.
    docker exec -i "$DB" psql -U supabase_admin -d postgres -X -q -c "alter role postgres with password 'postgres'" >/dev/null
    migrate
    DC restart rest storage >/dev/null   # PostgREST schema cache + Storage after the schema exists
    deploy_functions
    log "CI stack is up: API http://127.0.0.1:54421, mail UI http://127.0.0.1:54424"
    ;;
  test)
    cd "$SRC"
    export SUPABASE_URL=http://127.0.0.1:54421
    export SUPABASE_ANON_KEY=$(grep '^ANON_KEY=' "$CI/.env" | cut -d= -f2-)
    export SUPABASE_SERVICE_ROLE_KEY=$(grep '^SERVICE_ROLE_KEY=' "$CI/.env" | cut -d= -f2-)
    # `supabase db query --local` (test helper) connects to the CI database port with this password (CI stack only).
    export SUPABASE_DB_PASSWORD=$(grep '^POSTGRES_PASSWORD=' "$CI/.env" | cut -d= -f2-)
    export TELEGRAM_MOCK_DOCKER_NETWORK=$NET
    export TELEGRAM_BOT_TOKEN=123456789:LOCAL_TEST_TOKEN_NOT_A_SECRET
    shift
    pnpm test:integration "$@"
    ;;
  stop) guard; DC --profile mailtest stop ;;
  reset)
    guard
    log "deleting CI containers, CI volumes and CI data (project $PROJECT only)"
    DC --profile mailtest stop 2>/dev/null || true
    for c in supabase_db_vpslocalappshablon vpslocalappshablon-ci-auth vpslocalappshablon-ci-rest vpslocalappshablon-ci-storage vpslocalappshablon-ci-meta \
             vpslocalappshablon-ci-studio vpslocalappshablon-ci-envoy vpslocalappshablon-ci-caddy vpslocalappshablon-ci-mailpit supabase_edge_runtime_vpslocalappshablon; do
      docker rm -f "$c" >/dev/null 2>&1 || true
    done
    for v in ${PROJECT}_db-config ${PROJECT}_deno-cache ${PROJECT}_caddy_data ${PROJECT}_caddy_config; do docker volume rm "$v" >/dev/null 2>&1 || true; done
    docker network rm "${PROJECT}_default" >/dev/null 2>&1 || true
    rm -rf "$CI/volumes/db/data" "$CI/volumes/storage" "$CI/volumes/db/wal-archive"
    ;;
  *) echo "usage: $0 up|test|stop|reset"; exit 2;;
esac
