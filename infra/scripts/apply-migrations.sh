#!/usr/bin/env bash
# Applies the reviewed migrations to the VPS database ONLY. Run on the VPS as root:
#   apply-migrations.sh <release-dir>      # <release-dir>/migrations/*.sql + <release-dir>/migrations.sha256
#
# Order (nothing is applied before every check passes):
#   1. target proof: compose project = vpslocalappshablon, container = vpslocalappshablon-db (healthy), reached through the
#      container's Unix socket (no network address, no hosted endpoint, no pooler), database = postgres
#   2. PostgreSQL major version = 17 (the version supabase/config.toml and the migrations were written for)
#   3. system schemas exist (auth, storage, vault, extensions) - i.e. GoTrue and Storage have finished their own bootstrap
#   4. SHA-256 of every file (CRLF->LF, same canonical rule as scripts/lib/migration-integrity.ts) == migrations.sha256, and
#      the directory holds exactly the manifest files
#   5. plan (same rules as scripts/lib/migration-plan.ts planVpsMigrations): empty ledger is accepted only on an EMPTY public
#      schema (bootstrap); otherwise the ledger must be an exact prefix of the manifest
#   6. each pending file runs in its OWN transaction together with its ledger row (all-or-nothing per file)
# A backup is taken first whenever existing data would be migrated (not on bootstrap of an empty database).
set -euo pipefail

ROOT=/opt/vpslocalappshablon
CT=vpslocalappshablon-db
REL="${1:?usage: $0 <release-dir>}"
MIG="$REL/migrations"
MAN="$REL/migrations.sha256"
LOG="$ROOT/logs/migrations.log"
mkdir -p "$ROOT/logs"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$LOG" >&2; }
die() { log "STOP: $*"; exit 1; }
psqlq() { docker exec -i "$CT" psql -U postgres -d postgres -X -At -v ON_ERROR_STOP=1 "$@"; }

[ -d "$MIG" ] && [ -f "$MAN" ] || die "release dir lacks migrations/ or migrations.sha256: $REL"

# --- 1. target proof ---------------------------------------------------------------------------------------------
log "== checklist: project=vpslocalappshablon container=$CT release=$REL"
proj=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$CT" 2>/dev/null) || die "container $CT not found"
[ "$proj" = "vpslocalappshablon" ] || die "container belongs to compose project '$proj', expected vpslocalappshablon"
[ "$(docker inspect -f '{{.State.Health.Status}}' "$CT")" = healthy ] || die "$CT is not healthy"
[ "$(psqlq -c 'select current_database()')" = postgres ] || die "unexpected database"
addr=$(psqlq -c 'select coalesce(host(inet_server_addr()), $$unix-socket$$)')
[ "$addr" = unix-socket ] || die "connection is not the local Unix socket ($addr)"
log "target: db=postgres via $addr in container $(docker inspect -f '{{.Id}}' "$CT" | cut -c1-12), project=$proj"

# --- 2. version -------------------------------------------------------------------------------------------------
ver=$(psqlq -c 'show server_version_num')
[ "$((ver / 10000))" = 17 ] || die "PostgreSQL major is $((ver / 10000)), migrations require 17"
log "PostgreSQL server_version_num=$ver (major 17)"

# --- 3. system schemas -------------------------------------------------------------------------------------------
for s in auth storage vault extensions; do
  [ "$(psqlq -c "select count(*) from pg_namespace where nspname='$s'")" = 1 ] || die "system schema '$s' is missing (is Auth/Storage healthy?)"
done
log "system schemas present: auth storage vault extensions"

# --- 4. integrity ------------------------------------------------------------------------------------------------
files_expected=$(awk '{print $2}' "$MAN")
files_present=$(cd "$MIG" && ls -1 *.sql | sort)
[ "$files_expected" = "$files_present" ] || die "migration files differ from the manifest (extra, missing or renamed file)"
while read -r want file; do
  got=$(sed 's/\r$//' "$MIG/$file" | sha256sum | cut -d' ' -f1)
  [ "$want" = "$got" ] || die "SHA-256 mismatch: $file"
done < "$MAN"
n_files=$(wc -l < "$MAN")
log "integrity ok: $n_files files match migrations.sha256 (sha256 of manifest: $(sha256sum "$MAN" | cut -d' ' -f1))"

# --- 5. plan -----------------------------------------------------------------------------------------------------
psqlq -c 'create schema if not exists supabase_migrations' \
      -c 'create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)' >/dev/null
mapfile -t applied < <(psqlq -c 'select version from supabase_migrations.schema_migrations order by version')
public_objects=$(psqlq -c "select
  (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind in ('r','v','m','S','f','p'))
  + (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e'))
  + (select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace
     where n.nspname='public' and t.typtype in ('e','d','c') and t.typrelid=0
       and not exists (select 1 from pg_depend d where d.objid=t.oid and d.deptype='e'))")
mapfile -t manifest_versions < <(awk '{print substr($2,1,14)}' "$MAN")

mode=""
if [ "${#applied[@]}" -eq 0 ]; then
  [ "$public_objects" = 0 ] || die "ledger is empty but public holds $public_objects objects: not a new empty database"
  mode=bootstrap; start=0
else
  for i in "${!applied[@]}"; do
    v="${applied[$i]}"
    [[ "$v" =~ ^[0-9]{14}$ ]] || die "ledger has an invalid version '$v'"
    [ "$i" -lt "${#manifest_versions[@]}" ] || die "ledger version $v is not in the reviewed manifest (unknown migration)"
    [ "$v" = "${manifest_versions[$i]}" ] || die "ledger has $v where the manifest has ${manifest_versions[$i]} (gap, unknown or out of order)"
  done
  start=${#applied[@]}
  [ "$start" -lt "${#manifest_versions[@]}" ] && mode=apply || mode=skip
fi
log "plan: mode=$mode applied=${#applied[@]} pending=$(( ${#manifest_versions[@]} - start )) public_objects=$public_objects"
[ "$mode" = skip ] && { log "nothing to apply"; exit 0; }

# --- backup before touching existing data -------------------------------------------------------------------------
if [ "$mode" = apply ]; then
  log "backup before migrating existing data"
  "$ROOT/scripts/backup.sh" full >/dev/null 2>&1 || die "pre-migration backup failed: not applying"
fi

# --- 6. apply ----------------------------------------------------------------------------------------------------
i=0
while read -r want file; do
  if [ "$i" -ge "$start" ]; then
    version=${file:0:14}; name=${file:15}; name=${name%.sql}
    log "apply $file"
    # LF-normalised stream; one transaction = the file + its ledger row.
    sed 's/\r$//' "$MIG/$file" | docker exec -i "$CT" psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 --single-transaction \
      -f - -c "insert into supabase_migrations.schema_migrations(version, statements, name) values ('$version', '{}', '$name')" \
      >/dev/null 2>>"$LOG" || die "migration $file failed (rolled back; see $LOG)"
  fi
  i=$((i + 1))
done < "$MAN"

total=$(psqlq -c 'select count(*) from supabase_migrations.schema_migrations')
[ "$total" = "$n_files" ] || die "ledger has $total rows, expected $n_files"
log "done: $total/$n_files migrations recorded"
psqlq -c "select 'public tables: '||count(*)||', with RLS: '||count(*) filter (where c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'"
