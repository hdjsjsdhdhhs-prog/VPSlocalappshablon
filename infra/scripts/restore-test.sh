#!/usr/bin/env bash
# Restore REHEARSAL: rebuilds the platform from the encrypted backup into a completely separate, isolated stack and
# verifies it. NEVER restores over the live database. Run on the VPS as root:
#
#   [RPO_MARKER=<vault secret name>] restore-test.sh run [--keep]
#   restore-test.sh cleanup
#
# Isolation: compose project `vpslocalappshablon-restoretest`, directory /opt/vpslocalappshablon/restore-test, containers
# vpslocalappshablon-rt-*, own network and volumes, only a loopback port (55421), no Caddy, no public port, Telegram and SMTP
# neutralised (TELEGRAM_API_BASE points to a closed port, SMTP_HOST invalid) so the copy cannot message anybody.
#
# What is rebuilt: the physical base backup (pg_basebackup) + the archived WAL (point-in-time recovery to the end of the
# archive), the Vault root key volume, .env/functions.env/compose/Storage objects/Edge Functions.
# What is checked (test canaries from restore-canary.sh): PostgreSQL opens after recovery, the migration ledger holds as many rows
# as the newest release manifest on this VPS (releases/*/migrations.sha256, the file apply-migrations.sh applies), RLS on
# every public table, Vault decrypts the canary secret, Auth signs the canary user in, Storage serves identical bytes,
# PostgREST does not leak orders to anon, the Edge Functions answer, and (optionally) a marker written AFTER the base backup
# is present, i.e. WAL replay works (this measures the data loss window).
set -euo pipefail

ROOT=/opt/vpslocalappshablon
BK=$ROOT/backup
RT=$ROOT/restore-test
ST=$RT/stack
P=vpslocalappshablon-restoretest
PGIMAGE=supabase/postgres:17.6.1.136
export RESTIC_REPOSITORY="$BK/restic-repo" RESTIC_PASSWORD_FILE="$BK/.restic-password"
HOSTTAG=vpslocalappshablon
log() { printf '%s [restore-test] %s\n' "$(date -u +%T)" "$*" >&2; }
die() { log "STOP: $*"; exit 1; }
guard() { [ "$RT" = /opt/vpslocalappshablon/restore-test ] && [ "$P" = vpslocalappshablon-restoretest ] || die "guard failed"; }
DC() { docker compose -p "$P" -f "$ST/docker-compose.yml" -f "$ST/docker-compose.restore.yml" --env-file "$ST/.env" "$@"; }
setkv() { if grep -q "^$2=" "$1"; then sed -i "s|^$2=.*|$2=$3|" "$1"; else echo "$2=$3" >> "$1"; fi; }

cleanup() {
  guard
  log "cleanup: removing the restore-test containers, volumes and directory (project $P only)"
  [ -f "$ST/docker-compose.yml" ] && DC --profile mailtest stop >/dev/null 2>&1 || true
  for c in db auth rest storage functions envoy meta studio caddy mailpit; do docker rm -f "vpslocalappshablon-rt-$c" >/dev/null 2>&1 || true; done
  for v in "${P}_db-config" "${P}_deno-cache" "${P}_caddy_data" "${P}_caddy_config"; do docker volume rm "$v" >/dev/null 2>&1 || true; done
  docker network rm "${P}_default" >/dev/null 2>&1 || true
  rm -rf "$RT"
}

[ "$(id -u)" = 0 ] || die "run as root"
case "${1:-}" in
  cleanup) cleanup; exit 0;;
  run) ;;
  *) echo "usage: $0 run [--keep] | cleanup"; exit 2;;
esac
KEEP=0; [ "${2:-}" = "--keep" ] && KEEP=1
guard
[ -f "$BK/restore-canary.env" ] || die "no canaries: run restore-canary.sh create first"
set -a; . "$BK/restore-canary.env"; set +a
T0=$(date +%s)
[ -d "$RT" ] && cleanup
mkdir -p "$RT"

# --- 1. read the encrypted backup ---------------------------------------------------------------------------------
log "restoring from restic: files, wal, pgbase, vaultkey"
restic restore latest --host "$HOSTTAG" --tag files --target "$RT/files" >/dev/null
restic restore latest --host "$HOSTTAG" --tag wal --target "$RT/wal" >/dev/null
restic dump latest /pgbase.tar --host "$HOSTTAG" --tag pgbase > "$RT/pgbase.tar"
restic dump latest /db-config.tar --host "$HOSTTAG" --tag vaultkey > "$RT/db-config.tar"
log "pgbase.tar $(du -h "$RT/pgbase.tar" | cut -f1), wal segments $(ls "$RT/wal$ROOT/supabase/volumes/db/wal-archive" | wc -l)"

# --- 2. assemble the isolated stack directory ---------------------------------------------------------------------
mkdir -p "$ST"
cp -a "$RT/files$ROOT/supabase/." "$ST/"
install -m 644 "$ROOT/incoming/docker-compose.restore.yml" "$ST/docker-compose.restore.yml"
mkdir -p "$ST/volumes/db/data" "$ST/volumes/db/wal-archive"
cp -a "$RT/wal$ROOT/supabase/volumes/db/wal-archive/." "$ST/volumes/db/wal-archive/"
PGUID=$(docker run --rm --entrypoint id "$PGIMAGE" -u postgres); PGGID=$(docker run --rm --entrypoint id "$PGIMAGE" -g postgres)
docker run --rm -v "$ST/volumes/db/data:/data" -i --entrypoint tar "$PGIMAGE" -xf - -C /data < "$RT/pgbase.tar"
# recovery: replay every archived WAL segment after the base backup
touch "$ST/volumes/db/data/recovery.signal"
printf "\nrestore_command = 'gunzip < /wal-archive/%%f.gz > %%p'\nrecovery_target_timeline = 'latest'\n" >> "$ST/volumes/db/data/postgresql.auto.conf"
chown -R "$PGUID:$PGGID" "$ST/volumes/db/data" "$ST/volumes/db/wal-archive"; chmod 700 "$ST/volumes/db/data"
# the Vault ROOT KEY volume
docker volume create "${P}_db-config" >/dev/null
docker run --rm -v "${P}_db-config:/dst" -i --entrypoint tar "$PGIMAGE" -xf - -C /dst < "$RT/db-config.tar"
# isolation of the copy: own port, no outbound Telegram, no outbound mail
setkv "$ST/.env" COMPOSE_PROJECT_NAME "$P"
setkv "$ST/.env" API_GW_HTTP_PORT 55421; setkv "$ST/.env" STUDIO_HOST_PORT 55423; setkv "$ST/.env" MAILPIT_UI_PORT 55424
setkv "$ST/.env" SMTP_HOST smtp.invalid; setkv "$ST/.env" SMTP_PORT 25; setkv "$ST/.env" SMTP_USER ""; setkv "$ST/.env" SMTP_PASS ""
setkv "$ST/functions.env" TELEGRAM_API_BASE http://127.0.0.1:9
log "stack assembled in $ST ($(( $(date +%s) - T0 ))s)"

# --- 3. start: database first (recovery), then the rest -----------------------------------------------------------
DC up -d db >/dev/null
for _ in $(seq 1 120); do [ "$(docker inspect -f '{{.State.Health.Status}}' vpslocalappshablon-rt-db 2>/dev/null)" = healthy ] && break; sleep 2; done
[ "$(docker inspect -f '{{.State.Health.Status}}' vpslocalappshablon-rt-db)" = healthy ] || { docker logs --tail 30 vpslocalappshablon-rt-db 2>&1 | tail -30; die "restored database did not become healthy"; }
T_DB=$(date +%s); log "database is up after recovery ($(( T_DB - T0 ))s since start)"
DC up -d auth rest storage api-gw functions >/dev/null
for c in auth rest storage functions api-gw; do
  for _ in $(seq 1 90); do [ "$(docker inspect -f '{{.State.Health.Status}}' "vpslocalappshablon-rt-$c" 2>/dev/null)" = healthy ] && break; sleep 2; done
done
T_UP=$(date +%s)

# --- 4. verification ------------------------------------------------------------------------------------------------
fail=0
ok() { echo "OK    $*"; }
bad() { echo "FAIL  $*"; fail=1; }
sql() { docker exec vpslocalappshablon-rt-db psql -U postgres -d postgres -X -At -v ON_ERROR_STOP=1 -c "$1"; }
ANON=$(grep '^ANON_KEY=' "$ST/.env" | cut -d= -f2-); SERVICE=$(grep '^SERVICE_ROLE_KEY=' "$ST/.env" | cut -d= -f2-)
API=http://127.0.0.1:55421

[ "$(sql 'select pg_is_in_recovery()')" = f ] && ok "PostgreSQL opened: recovery finished, accepting writes, timeline $(sql 'select timeline_id from pg_control_checkpoint()')" || bad "database still in recovery"
[ "$(sql 'show server_version_num' | cut -c1-2)" = 17 ] && ok "PostgreSQL major 17 ($(sql 'show server_version'))" || bad "unexpected PostgreSQL version"
# Expected ledger size = files in the newest release manifest (release ids start with a UTC timestamp, so name order = time order).
# It is never a literal: every new migration would otherwise turn this rehearsal into a false failure.
MANIFEST=$(ls -1 "$ROOT"/releases/*/migrations.sha256 2>/dev/null | sort | tail -n 1 || true)
want=""; [ -n "$MANIFEST" ] && want=$(wc -l < "$MANIFEST" | tr -d ' ')
n=$(sql 'select count(*) from supabase_migrations.schema_migrations')
if [[ "$want" =~ ^[1-9][0-9]*$ ]]; then
  [ "$n" = "$want" ] && ok "migration ledger: $n/$want (manifest ${MANIFEST#"$ROOT"/})" || bad "migration ledger has $n rows, manifest ${MANIFEST#"$ROOT"/} lists $want"
else bad "no release manifest to compare the migration ledger with (looked for $ROOT/releases/*/migrations.sha256); ledger has $n rows"; fi
t=$(sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'")
r=$(sql "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity")
[ "$t" = "$r" ] && [ "$t" -gt 0 ] && ok "RLS enabled on all $t public tables" || bad "RLS: $r of $t public tables"
got=$(sql "select decrypted_secret from vault.decrypted_secrets where name='restore_canary'")
[ "$got" = "$CANARY_VAULT_VALUE" ] && ok "Vault decrypted the canary secret with the RESTORED root key" || bad "Vault canary mismatch (got '${got:0:12}...')"
if [ -n "${RPO_MARKER:-}" ]; then
  [ "$(sql "select count(*) from vault.secrets where name='$RPO_MARKER'")" = 1 ] && ok "WAL replay: marker '$RPO_MARKER' written after the base backup is present" || bad "WAL replay: marker '$RPO_MARKER' is MISSING"
fi
tok=$(curl -s -m 20 -X POST "$API/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' -d "{\"email\":\"$CANARY_EMAIL\",\"password\":\"$CANARY_PASSWORD\"}" | jq -r '.access_token // empty')
if [ -n "$tok" ]; then
  who=$(curl -s -m 20 "$API/auth/v1/user" -H "apikey: $ANON" -H "Authorization: Bearer $tok" | jq -r '.email // empty')
  [ "$who" = "$CANARY_EMAIL" ] && ok "Auth: canary user signs in (password) and /user returns the same account" || bad "Auth /user mismatch"
else bad "Auth: canary user could not sign in"; fi
curl -s -m 30 -o "$RT/canary.obj" -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" "$API/storage/v1/object/shop-media/$CANARY_OBJECT" || true
[ "$(sha256sum "$RT/canary.obj" 2>/dev/null | cut -d' ' -f1)" = "$CANARY_OBJECT_SHA256" ] && ok "Storage: canary object has identical SHA-256" || bad "Storage canary object differs or is missing"
code=$(curl -s -o "$RT/orders.json" -w '%{http_code}' -m 15 -H "apikey: $ANON" "$API/rest/v1/orders?select=id&limit=1")
if [ "$code" != 200 ] || [ "$(jq 'length' "$RT/orders.json" 2>/dev/null || echo 1)" = 0 ]; then ok "RLS via PostgREST: anon cannot read orders (HTTP $code)"; else bad "anon read orders: HTTP $code"; fi
fc=0; for f in checkout my-orders notification-settings platform-admin bot-connection telegram-webhook; do
  [ "$(curl -s -o /dev/null -w '%{http_code}' -m 20 -H "apikey: $ANON" "$API/functions/v1/$f")" = 405 ] || fc=1; done
[ "$fc" = 0 ] && ok "Edge Functions restored: all 6 answer (405 to GET)" || bad "an Edge Function does not answer"
echo "---- timing: assemble+recover+DB up $(( T_DB - T0 ))s; all services up $(( T_UP - T0 ))s; total with checks $(( $(date +%s) - T0 ))s"
echo "---- Telegram test bot after restore: NOT VERIFIED (no bot token provided; Telegram is blocked in the copy by design)"

if [ "$KEEP" = 0 ]; then cleanup; else log "kept (use: $0 cleanup)"; fi
[ "$fail" = 0 ] && echo "RESTORE REHEARSAL PASSED" || { echo "RESTORE REHEARSAL FAILED"; exit 1; }
