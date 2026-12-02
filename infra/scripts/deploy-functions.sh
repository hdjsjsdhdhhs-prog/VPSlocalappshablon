#!/usr/bin/env bash
# Deploys the six Edge Functions of this app from a release directory to the VPS Edge Runtime. Run on the VPS as root:
#   deploy-functions.sh <release-dir>      # <release-dir>/functions/{_shared,checkout,my-orders,...}
#
# Touches only the six function directories and `_shared` inside supabase/volumes/functions. The upstream router
# (`main/`) and `deno.jsonc` are never overwritten and no other directory is deleted. The previous version of the
# functions is kept in releases/functions-previous for a quick rollback.
set -euo pipefail

ROOT=/opt/vpslocalappshablon
SB=$ROOT/supabase
FN=$SB/volumes/functions
REL="${1:?usage: $0 <release-dir>}"
SRC="$REL/functions"
FUNCTIONS=(checkout my-orders notification-settings platform-admin bot-connection telegram-webhook)
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$ROOT/logs/deploy.log" >&2; }
die() { log "STOP: $*"; exit 1; }

case "$FN" in /opt/vpslocalappshablon/supabase/volumes/functions) ;; *) die "unexpected target $FN";; esac
[ -d "$SRC/_shared" ] || die "$SRC/_shared missing"
for f in "${FUNCTIONS[@]}"; do [ -f "$SRC/$f/index.ts" ] || die "function $f missing in release"; done
# The release must not contain anything else that would become callable.
extra=$(cd "$SRC" && ls -1 | grep -v -x -e _shared "${FUNCTIONS[@]/#/-e}" || true)
[ -z "$extra" ] || die "unexpected entries in release functions/: $extra"

PREV="$ROOT/releases/functions-previous"
rm -rf "$PREV"; mkdir -p "$PREV"
for d in _shared "${FUNCTIONS[@]}"; do [ -d "$FN/$d" ] && cp -a "$FN/$d" "$PREV/$d"; done

for d in _shared "${FUNCTIONS[@]}"; do
  rm -rf "$FN/$d.new"; cp -a "$SRC/$d" "$FN/$d.new"
  # CRLF checkouts (Windows) -> LF
  find "$FN/$d.new" -type f -name '*.ts' -exec sed -i 's/\r$//' {} +
  rm -rf "$FN/$d.old"; [ -d "$FN/$d" ] && mv "$FN/$d" "$FN/$d.old"
  mv "$FN/$d.new" "$FN/$d"; rm -rf "$FN/$d.old"
done
# The sample function must never exist here.
rm -rf "$FN/hello"
log "functions copied: _shared ${FUNCTIONS[*]}"

docker compose -p vpslocalappshablon --env-file "$SB/.env" -f "$SB/docker-compose.yml" restart functions >/dev/null
for _ in $(seq 1 30); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' vpslocalappshablon-functions)" = healthy ] && break; sleep 2
done
[ "$(docker inspect -f '{{.State.Health.Status}}' vpslocalappshablon-functions)" = healthy ] || die "functions container not healthy after restart"

# Each function answers a GET with its own 405 (from the function, not 404 from the router). API key = anon key.
ANON=$(grep '^ANON_KEY=' "$SB/.env" | cut -d= -f2-)
fail=0
for f in "${FUNCTIONS[@]}"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "apikey: $ANON" -H "Authorization: Bearer $ANON" "http://127.0.0.1:8000/functions/v1/$f" || echo 000)
  log "function $f: GET -> $code"
  [ "$code" = 405 ] || fail=1
done
[ "$fail" = 0 ] || die "a function did not answer 405 to GET (see deploy.log); previous version kept in $PREV"
log "functions deployed and answering"
