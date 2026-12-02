#!/usr/bin/env bash
# Isolated CI stack on the VPS (compose project `vpslocalappshablon-ci`, /opt/vpslocalappshablon/ci-stack): runs the
# integration test suite against the pinned images with a THROWAWAY database. Never touches the live stack.
#
#   ci-stack.sh up       create (or start) the stack, apply the reviewed migrations, deploy the 6 functions.
#                        NEVER resets: an existing CI database (data dir + migration ledger) is kept as it is.
#   ci-stack.sh test     run `pnpm test:integration` against it (mock Telegram Bot API on the host, mail in Mailpit);
#                        the runner is always capped at CPUQuota=40% (re-executed under `systemd-run --scope`)
#   ci-stack.sh stop     stop the CI containers (data kept)
#   ci-stack.sh reset    DESTRUCTIVE, never part of the normal flow: delete the CI containers, CI volumes and CI data.
#                        Refuses to run without CI_RESET_CONFIRM=<token> and CI_RESET_BACKUP=<verified cold copy> (see reset below).
#
# Isolation: own compose project, own network, own volumes, own data dir, loopback-only ports 544xx (never the live 3010/8000),
# own secrets, a NEW placeholder Telegram token that is not valid in Telegram, TELEGRAM_API_BASE = host mock.
#
# Compose: EVERY docker compose call goes through DC() = `-p vpslocalappshablon-ci -f ci-stack/docker-compose.yml -f
# ci-stack/docker-compose.ci.yml --env-file ci-stack/.env`. Both files are installed by `prepare` (atomically, SHA-256 checked) from
# ci-src/infra/supabase/docker-compose.yml and incoming/docker-compose.ci.yml (pinned by incoming/docker-compose.ci.yml.sha256, written by
# ci-sync-src.sh); DC() re-verifies them on every call, so an outdated file is never used silently. The live compose is never read.
#
# The CI .env (/opt/vpslocalappshablon/ci-stack/.env) is provisioned ONCE by the operator. This script never creates it,
# never generates secrets and never copies the live supabase/.env: `up` and `test` stop unless check_ci_env accepts the file.
# CPU/RAM caps of the CI containers live in infra/ci/docker-compose.ci.yml (sum of CPU ceilings: 1.6 vCPU, DB 1 GiB RAM).
set -euo pipefail

ROOT=/opt/vpslocalappshablon
LIVE=$ROOT/supabase
CI=$ROOT/ci-stack
SRC=$ROOT/ci-src
INCOMING=$ROOT/incoming
PROJECT=vpslocalappshablon-ci
DB=supabase_db_vpslocalappshablon
NET=vpslocalappshablon-ci-telegram-mock
BRIDGE=br-vpsci
# The only compose files a CI command may use (see the header). OVERRIDE_PIN holds the SHA-256 of the reviewed override.
CI_BASE=$CI/docker-compose.yml
CI_OVERRIDE=$CI/docker-compose.ci.yml
REPO_BASE=$SRC/infra/supabase/docker-compose.yml
OVERRIDE_SRC=$INCOMING/docker-compose.ci.yml
OVERRIDE_PIN=$INCOMING/docker-compose.ci.yml.sha256
# Budget: containers 1.60 vCPU (override file) + test runner 0.40 vCPU = 2.0 vCPU of the 4; the live stack keeps >= 2 vCPU.
RUNNER_CPU_QUOTA=40%
DB_MEM_BYTES=1073741824
DB_NANO_CPUS=600000000
RESET_TOKEN=destroy-ci-database-vpslocalappshablon-ci
SCRIPT=$(readlink -f "$0")
export PATH="$ROOT/tools/node/bin:$PATH"
# Nothing from the operator's shell may redirect compose to another project, file set or profile.
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES COMPOSE_PATH_SEPARATOR COMPOSE_ENV_FILES
cd "$CI" 2>/dev/null || true
log() { echo "[ci-stack] $*" >&2; }
guard() { [ "$PROJECT" = vpslocalappshablon-ci ] && [ "$CI" = /opt/vpslocalappshablon/ci-stack ] || { echo "guard failed"; exit 1; }; }

# --- compose files: one verified version ----------------------------------------------------------------------------
# Hashes are over the content with CR removed (the VPS copies are LF, the repository may be checked out with CRLF).
# Note: `x=$(f) || exit 1` everywhere, because `exit` inside $(...) only leaves the subshell.
cfail() { echo "[ci-stack] CI compose rejected: $*" >&2; exit 1; }
hash_lf() { sed 's/\r$//' "$1" | sha256sum | cut -d' ' -f1; }
regular() { [ -f "$1" ] && [ ! -L "$1" ]; }
pinned_hash() {
  local h
  regular "$OVERRIDE_PIN" || cfail "$OVERRIDE_PIN is missing: run ci-sync-src.sh first"
  h=$(awk 'NR==1 {print $1}' "$OVERRIDE_PIN")
  [[ "$h" =~ ^[0-9a-f]{64}$ ]] || cfail "$OVERRIDE_PIN does not contain a SHA-256"
  echo "$h"
}
# Called by every compose invocation (DC): the files in ci-stack/ must be exactly the reviewed ones.
require_current_compose() {
  local want got
  want=$(pinned_hash) || exit 1
  regular "$CI_OVERRIDE" || cfail "$CI_OVERRIDE is missing: run ci-stack.sh up"
  got=$(hash_lf "$CI_OVERRIDE") || exit 1
  [ "$got" = "$want" ] || cfail "$CI_OVERRIDE is outdated (differs from the pinned incoming/docker-compose.ci.yml): run ci-stack.sh up"
  regular "$REPO_BASE" || cfail "$REPO_BASE is missing: run ci-sync-src.sh first"
  regular "$CI_BASE" || cfail "$CI_BASE is missing: run ci-stack.sh up"
  [ "$(hash_lf "$CI_BASE")" = "$(hash_lf "$REPO_BASE")" ] || cfail "$CI_BASE differs from the reviewed infra/supabase/docker-compose.yml in ci-src: run ci-stack.sh up"
}
# Installs <src> as <dst> (same directory => atomic rename) and proves the result has the expected hash.
install_verified() {
  local src=$1 dst=$2 want=$3 tmp
  tmp=$(mktemp "$(dirname "$dst")/.$(basename "$dst").XXXXXX") || exit 1
  sed 's/\r$//' "$src" > "$tmp" || { rm -f "$tmp"; cfail "cannot copy $src"; }
  chmod 644 "$tmp"
  [ "$(hash_lf "$tmp")" = "$want" ] || { rm -f "$tmp"; cfail "$dst would not match the expected SHA-256; nothing was installed"; }
  mv -f "$tmp" "$dst"
  [ "$(hash_lf "$dst")" = "$want" ] || cfail "$dst does not match the expected SHA-256 after the installation"
}
install_ci_compose() {
  local want
  want=$(pinned_hash) || exit 1
  regular "$OVERRIDE_SRC" || cfail "$OVERRIDE_SRC is missing: run ci-sync-src.sh first"
  [ "$(hash_lf "$OVERRIDE_SRC")" = "$want" ] || cfail "$OVERRIDE_SRC does not match its pinned SHA-256 ($OVERRIDE_PIN): run ci-sync-src.sh again"
  regular "$REPO_BASE" || cfail "$REPO_BASE is missing: run ci-sync-src.sh first"
  mkdir -p "$CI"
  install_verified "$OVERRIDE_SRC" "$CI_OVERRIDE" "$want"
  install_verified "$REPO_BASE" "$CI_BASE" "$(hash_lf "$REPO_BASE")"
  require_current_compose
}
DC() { guard; require_current_compose; docker compose -p "$PROJECT" -f "$CI_BASE" -f "$CI_OVERRIDE" --env-file "$CI/.env" "$@"; }
# The database container, if it exists, must have been created from the current override (1 GiB RAM, 0.60 vCPU, no swap, CI project).
check_db_limits() {
  local got want="$DB_MEM_BYTES $DB_MEM_BYTES $DB_NANO_CPUS $PROJECT"
  got=$(docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}} {{.HostConfig.NanoCpus}} {{index .Config.Labels "com.docker.compose.project"}}' "$DB" 2>/dev/null) \
    || cfail "container $DB does not exist: run ci-stack.sh up"
  [ "$got" = "$want" ] || cfail "container $DB was created from an older configuration (memory/swap/cpu/project = '$got', expected '$want'): run ci-stack.sh up"
}
# The test runner is capped at 40% of one CPU. `nice` does not limit CPU, so a missing systemd-run is an error, not a fallback.
ensure_runner_limit() {
  local cg quota
  if [ -z "${CI_RUNNER_LIMITED:-}" ]; then
    command -v systemd-run >/dev/null 2>&1 || { echo "[ci-stack] systemd-run is required to cap the test runner at CPUQuota=$RUNNER_CPU_QUOTA (nice does not limit CPU)" >&2; exit 1; }
    log "re-running under systemd-run --scope -p CPUQuota=$RUNNER_CPU_QUOTA"
    exec env CI_RUNNER_LIMITED=1 systemd-run --scope --quiet -p "CPUQuota=$RUNNER_CPU_QUOTA" -- "$SCRIPT" "$@"
  fi
  cg=$(sed -n 's/^0:://p' /proc/self/cgroup)
  quota=$(cat "/sys/fs/cgroup$cg/cpu.max" 2>/dev/null || true)
  [ "$quota" = "40000 100000" ] || { echo "[ci-stack] the test runner is not inside a CPUQuota=$RUNNER_CPU_QUOTA scope (cpu.max='$quota')" >&2; exit 1; }
}
# Stops the containers of the CI project only (exact label match), independent of any compose file.
stop_ci_containers() {
  local ids
  ids=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT") || exit 1
  [ -z "$ids" ] || docker stop $ids >/dev/null
}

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
            SMTP_HOST=mailpit SMTP_PORT=1025 SMTP_USER= SMTP_PASS= PG_SHARED_BUFFERS=256MB; do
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
  # The compose files next: both are verified and installed atomically (SHA-256) before any directory, network or container is
  # touched. The live docker-compose.yml is NOT used: the base file is the reviewed copy shipped in ci-src.
  install_ci_compose
  # static config from the live directory (code, not data); app function dirs are deployed separately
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

# A reset is only allowed after a verified cold copy of THIS database exists (a backup that is not checked is not a backup).
sysid() { od -An -t u8 -N8 "$1/global/pg_control" | tr -d ' '; }
check_reset_backup() {
  local b=${CI_RESET_BACKUP:-} real
  [ -n "$b" ] || { echo "[ci-stack] reset refused: set CI_RESET_BACKUP=<cold copy under $ROOT/ci-backups>" >&2; exit 1; }
  [ -d "$b" ] && [ ! -L "$b" ] || { echo "[ci-stack] reset refused: $b is not a plain directory" >&2; exit 1; }
  real=$(readlink -f "$b") || exit 1
  case "$real" in "$ROOT"/ci-backups/?*) ;; *) echo "[ci-stack] reset refused: the backup must be inside $ROOT/ci-backups" >&2; exit 1;; esac
  regular "$real/SHA256SUMS" || { echo "[ci-stack] reset refused: $real/SHA256SUMS is missing" >&2; exit 1; }
  grep -q ' data/global/pg_control$' "$real/SHA256SUMS" || { echo "[ci-stack] reset refused: the manifest does not cover data/global/pg_control" >&2; exit 1; }
  (cd "$real" && sha256sum -c --quiet SHA256SUMS) || { echo "[ci-stack] reset refused: the backup does not match its SHA256SUMS" >&2; exit 1; }
  if [ -f "$CI/volumes/db/data/global/pg_control" ]; then
    [ "$(sysid "$real/data")" = "$(sysid "$CI/volumes/db/data")" ] || { echo "[ci-stack] reset refused: the backup is a copy of a different database cluster" >&2; exit 1; }
  fi
}

case "${1:-}" in
  up)
    prepare
    # No reset here, ever: an existing CI database and its migration ledger survive `up` (see migrate).
    DC --profile mailtest up -d db auth rest storage meta functions api-gw mailpit
    check_db_limits   # the db container really runs with the current caps (1 GiB, 0.60 vCPU), not with an older configuration
    for _ in $(seq 1 60); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$DB" 2>/dev/null)" = healthy ] && break; sleep 2; done
    for c in vpslocalappshablon-ci-auth vpslocalappshablon-ci-storage vpslocalappshablon-ci-rest; do
      for _ in $(seq 1 60); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null)" = healthy ] && break; sleep 2; done
    done
    # The CLI test helper (`supabase db query --local`) logs in as postgres with the CLI default password: CI database only.
    docker exec -i "$DB" psql -U supabase_admin -d postgres -X -q -c "alter role postgres with password 'postgres'" >/dev/null
    migrate
    DC restart rest storage >/dev/null   # PostgREST schema cache + Storage after the schema exists
    # A restart clears the health state: wait until both answer again, otherwise the first test file meets a cold Storage/PostgREST
    # (seen as a one-off `upload: denied` in platform-admin-mfa right after `up`). Same loop and cap (120 s each) as above.
    for c in vpslocalappshablon-ci-storage vpslocalappshablon-ci-rest; do
      for _ in $(seq 1 60); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null)" = healthy ] && break; sleep 2; done
    done
    deploy_functions
    log "CI stack is up: API http://127.0.0.1:54421, mail UI http://127.0.0.1:54424"
    ;;
  test)
    guard
    ensure_runner_limit "$@"   # re-executes itself under systemd-run --scope -p CPUQuota=40% (once), then verifies the cgroup
    check_ci_env               # the keys exported below must be the CI ones
    require_current_compose    # the stack must come from the current, pinned compose files...
    check_db_limits            # ...and the running db container must have been created from them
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
  stop)
    guard
    if ( require_current_compose ) 2>/dev/null; then
      DC --profile mailtest stop
    else
      # Stopping must always be possible, also with an outdated compose file; it creates nothing.
      log "WARNING: the compose files in ci-stack/ are not the current ones; stopping the containers of project $PROJECT by label"
      stop_ci_containers
    fi
    ;;
  reset)
    # DESTRUCTIVE and never reached from `up`/`test`/`stop`. Not part of the normal CI flow. It may only be considered when the CI
    # database cannot be repaired or the CI stack must be rebuilt from nothing, and only with ALL of:
    #   CI_RESET_CONFIRM=$RESET_TOKEN   (typed by the operator)
    #   CI_RESET_BACKUP=<dir under /opt/vpslocalappshablon/ci-backups>   a cold copy whose SHA256SUMS verify now and whose
    #   data/global/pg_control has the same system_identifier as the CI database that is about to be deleted.
    guard
    [ "${CI_RESET_CONFIRM:-}" = "$RESET_TOKEN" ] || { echo "[ci-stack] reset refused: set CI_RESET_CONFIRM=$RESET_TOKEN (destroys the CI database)" >&2; exit 1; }
    check_reset_backup
    log "backup verified; deleting CI containers, CI volumes and CI data (project $PROJECT only)"
    stop_ci_containers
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
