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
# own secrets, a NEW placeholder Telegram token that is not valid in Telegram, TELEGRAM_API_BASE = host mock.
#
# The CI .env (/opt/vpslocalappshablon/ci-stack/.env) is provisioned ONCE by the operator. This script never creates it,
# never generates secrets and never copies the live supabase/.env: `up` and `test` stop unless check_ci_env accepts the file.
# CPU/RAM caps of the CI containers live in infra/ci/docker-compose.ci.yml (sum of CPU ceilings: 1.6 vCPU).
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

# --- CI .env protection -------------------------------------------------------------------------------------------
# Values are only compared inside the shell; they are never printed, logged or written anywhere. Messages name files and keys.
envval() { { grep -m1 "^$2=" "$1" || true; } | cut -d= -f2- | tr -d '\r'; }
env_fail() { echo "[ci-stack] CI .env rejected: $*" >&2; exit 1; }

check_ci_env() {
  local f="$CI/.env" live="$LIVE/.env" k v a bad
  [ ! -L "$f" ] || env_fail "$f is a symbolic link"
  [ -f "$f" ] || env_fail "$f does not exist (it is provisioned separately; it is never created here or copied from the live stack)"
  [ -s "$f" ] || env_fail "$f is empty"
  [ -f "$live" ] && [ -r "$live" ] || env_fail "the live .env cannot be read, so it cannot be proven that the CI secrets differ from it"
  [ ! "$f" -ef "$live" ] || env_fail "$f is the same file as the live .env"
  [ "$(stat -c '%a' "$f")" = 600 ] && [ "$(stat -c '%u' "$f")" = "$(id -u)" ] || env_fail "$f must have mode 600 and belong to the user running this script"
  # 1. the credentials the stack cannot start without are present and not trivially short
  bad=""
  for k in JWT_SECRET ANON_KEY SERVICE_ROLE_KEY POSTGRES_PASSWORD PG_META_CRYPTO_KEY DASHBOARD_PASSWORD \
           S3_PROTOCOL_ACCESS_KEY_ID S3_PROTOCOL_ACCESS_KEY_SECRET SECRET_KEY_BASE; do
    v=$(envval "$f" "$k")
    if [ "${#v}" -lt 16 ]; then bad="$bad $k"; fi
  done
  [ -z "$bad" ] || env_fail "missing or too short:$bad"
  # 2. no credential-like key (not only the list above) may carry the value it has in the live .env
  bad=""
  for k in $(grep -oE '^[A-Za-z_0-9]+' "$f" | grep -E 'KEY|SECRET|PASSWORD|PASS|TOKEN|SALT' | grep -vx 'PASSWORD_MIN_LENGTH' | sort -u || true); do
    v=$(envval "$f" "$k"); a=$(envval "$live" "$k")
    if [ -n "$v" ] && [ "$v" = "$a" ]; then bad="$bad $k"; fi
  done
  [ -z "$bad" ] || env_fail "same value as in the live stack for:$bad"
  # 3. everything points at the isolated CI stack: own project, ports, loopback URLs, mail sink, no real SMTP credentials
  bad=""
  for kv in COMPOSE_PROJECT_NAME=vpslocalappshablon-ci STORAGE_TENANT_ID=vpslocalappshablon-ci API_GW_HTTP_PORT=54421 \
            STUDIO_HOST_PORT=54423 MAILPIT_UI_PORT=54424 APP_DOMAIN=ci.invalid API_DOMAIN=ci.invalid \
            SMTP_HOST=mailpit SMTP_PORT=1025 SMTP_USER= SMTP_PASS=; do
    if [ "$(envval "$f" "${kv%%=*}")" != "${kv#*=}" ]; then bad="$bad ${kv%%=*}"; fi
  done
  for k in SUPABASE_PUBLIC_URL API_EXTERNAL_URL SITE_URL; do
    case "$(envval "$f" "$k")" in http://127.0.0.1:*|http://localhost:*) ;; *) bad="$bad $k";; esac
  done
  [ -z "$bad" ] || env_fail "not set for the isolated CI stack:$bad"
  # identifiers of the original/hosted project are assembled from pieces, like scripts/lib/no-production-refs.test.ts
  if grep -qiE 'supabase\.co|xcbugcjmddt''ubytpvffa|tma-shop-''showcase|miniappshablon' "$f"; then
    env_fail "$f refers to the original or hosted project"
  fi
}

prepare() {
  guard
  check_ci_env   # first, before anything is created or changed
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
  # No .env handling here on purpose: the CI .env is provisioned by the operator and only verified (check_ci_env).
  # SMTP_USER/SMTP_PASS must stay empty there: GoTrue refuses SMTP AUTH over an unencrypted connection and the sink has no TLS.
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
    guard; check_ci_env   # the keys exported below must be the CI ones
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
