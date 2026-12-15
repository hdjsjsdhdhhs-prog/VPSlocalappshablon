#!/usr/bin/env bash
# Encrypted, deduplicated backups of the VPS platform (restic). Run on the VPS as root.
#
#   backup.sh init        create the local restic repository + password file (once; never overwrites)
#   backup.sh incr        every 30 min (cron): WAL archive + media (Storage) + configuration
#   backup.sh full        daily (cron): physical base backup (pg_basebackup) + Vault root key + incr + retention + integrity check
#   backup.sh offsite-init   create the OFF-SITE repository defined in backup/offsite.env (once)
#
# What is covered:
#   pgbase   physical PostgreSQL base backup (tar, includes all databases) -> restore + WAL = point-in-time recovery
#   wal      continuous WAL archive (archive_command in docker-compose.yml, archive_timeout=300s)
#   vaultkey docker volume `db-config` = Vault/pgsodium ROOT KEY (pgsodium_root.key) + custom PG config
#   files    Storage objects (volumes/storage), .env, functions.env, compose, Caddyfile, pg_hba, Edge Functions, Envoy
#            config, firewall + docker + backup cron configuration
#
# Everything is encrypted by restic (AES-256) with $BK/.restic-password. That password and the Vault key are ALSO kept
# OFF the server (owner's PC / password manager) - see BACKUP_AND_RESTORE.md. A repository on the same VPS protects against
# mistakes, NOT against loss of the server: configure backup/offsite.env for a real off-site copy.
#
# NEVER add `docker compose down -v`, volume deletion or any DROP here. Retention only removes OLD BACKUP data.
set -euo pipefail

ROOT=/opt/vpslocalappshablon
SB=$ROOT/supabase
BK=$ROOT/backup
LOG=$ROOT/logs/backup.log
export RESTIC_REPOSITORY="${RESTIC_REPOSITORY:-$BK/restic-repo}"
export RESTIC_PASSWORD_FILE="$BK/.restic-password"
PGIMAGE=supabase/postgres:17.6.1.136
MODE="${1:-}"

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$LOG" >&2; }
fail() { log "FAILED: $*"; printf '{"ok":false,"mode":"%s","at":"%s","error":"%s"}\n' "$MODE" "$(date -u +%FT%TZ)" "$*" > "$BK/status.json"; exit 1; }
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
mkdir -p "$ROOT/logs" "$BK"; chmod 700 "$BK"

case "$MODE" in
  init)
    if [ ! -f "$RESTIC_PASSWORD_FILE" ]; then
      umask 077; openssl rand -base64 36 > "$RESTIC_PASSWORD_FILE"; log "restic password created (600)"
    fi
    if [ ! -d "$RESTIC_REPOSITORY" ] || [ -z "$(ls -A "$RESTIC_REPOSITORY" 2>/dev/null)" ]; then
      restic init >/dev/null && log "restic repository initialised at $RESTIC_REPOSITORY"
    else log "repository already exists: untouched"; fi
    exit 0;;
  offsite-init)
    [ -f "$BK/offsite.env" ] || fail "backup/offsite.env missing (see BACKUP_AND_RESTORE.md)"
    set -a; . "$BK/offsite.env"; set +a
    RESTIC_REPOSITORY="$OFFSITE_REPOSITORY" restic init --from-repo "$RESTIC_REPOSITORY" --from-password-file "$RESTIC_PASSWORD_FILE" --copy-chunker-params
    exit 0;;
  incr|full) ;;
  *) echo "usage: $0 init|incr|full|offsite-init"; exit 2;;
esac

[ -f "$RESTIC_PASSWORD_FILE" ] && restic cat config >/dev/null 2>&1 || fail "repository not initialised (run: backup.sh init)"
docker inspect -f '{{.State.Health.Status}}' vpslocalappshablon-db 2>/dev/null | grep -q healthy || fail "db container not healthy"

start=$(date +%s)

# --- files: media + configuration -------------------------------------------------------------------------------
log "files: media + configuration"
restic backup --tag files --host vpslocalappshablon --quiet \
  --exclude "$SB/volumes/db/data" --exclude "$SB/volumes/db/wal-archive" \
  "$SB/volumes/storage" \
  "$SB/.env" "$SB/functions.env" "$SB/docker-compose.yml" "$SB/Caddyfile" "$SB/pg_hba.conf" \
  "$SB/volumes/api" "$SB/volumes/functions" "$SB/volumes/db/jwt.sql" "$SB/volumes/db/roles.sql" "$SB/volumes/db/webhooks.sql" \
  /etc/ufw /etc/docker/daemon.json /etc/cron.d "$BK"/firewall-* \
  || fail "restic files backup"

# --- WAL archive -------------------------------------------------------------------------------------------------
log "wal: archive"
restic backup --tag wal --host vpslocalappshablon --quiet "$SB/volumes/db/wal-archive" || fail "restic wal backup"

if [ "$MODE" = full ]; then
  log "pgbase: physical base backup"
  # Streams a consistent tar of the whole cluster out of the container; nothing is written next to live data.
  docker exec vpslocalappshablon-db pg_basebackup -U supabase_admin -D - -Ft -X fetch -c fast --no-sync \
    | restic backup --stdin --stdin-filename pgbase.tar --tag pgbase --host vpslocalappshablon --quiet \
    || fail "pg_basebackup | restic"

  log "vaultkey: db-config volume (Vault root key)"
  docker run --rm --entrypoint tar -v vpslocalappshablon_db-config:/src:ro "$PGIMAGE" -C /src -cf - . \
    | restic backup --stdin --stdin-filename db-config.tar --tag vaultkey --host vpslocalappshablon --quiet \
    || fail "vault key volume backup"

  # Retention (removes only old BACKUP snapshots, never live data).
  log "retention"
  restic forget --host vpslocalappshablon --tag pgbase --keep-daily 7 --keep-weekly 4 --quiet >/dev/null
  restic forget --host vpslocalappshablon --tag vaultkey --keep-daily 7 --keep-weekly 8 --keep-monthly 12 --quiet >/dev/null
  restic forget --host vpslocalappshablon --tag files --keep-hourly 48 --keep-daily 14 --keep-weekly 8 --quiet >/dev/null
  restic forget --host vpslocalappshablon --tag wal --keep-hourly 48 --keep-daily 9 --quiet >/dev/null
  restic prune --quiet >/dev/null
  # Local plain WAL older than 9 days is already inside restic snapshots and is no longer needed on disk.
  find "$SB/volumes/db/wal-archive" -type f -name '*.gz' -mtime +9 -delete
  restic check --read-data-subset=5% --quiet || fail "restic integrity check"
fi

# --- off-site copy (only when configured) -------------------------------------------------------------------------
OFFSITE=not-configured
if [ -f "$BK/offsite.env" ]; then
  set -a; . "$BK/offsite.env"; set +a
  if RESTIC_REPOSITORY="$OFFSITE_REPOSITORY" restic copy --from-repo "$BK/restic-repo" --from-password-file "$RESTIC_PASSWORD_FILE" --quiet; then OFFSITE=ok; else OFFSITE=FAILED; log "WARNING: off-site copy failed"; fi
fi

dur=$(( $(date +%s) - start ))
printf '{"ok":true,"mode":"%s","at":"%s","seconds":%s,"offsite":"%s","repo_size":"%s"}\n' \
  "$MODE" "$(date -u +%FT%TZ)" "$dur" "$OFFSITE" "$(du -sh "$BK/restic-repo" | cut -f1)" > "$BK/status.json"
log "done ($MODE) in ${dur}s, offsite=$OFFSITE"
