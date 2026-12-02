#!/usr/bin/env bash
# Publishes a built frontend (dist) behind Caddy with an atomic switch. Run on the VPS as root:
#   deploy-frontend.sh <release-dir>       # <release-dir>/dist/index.html ...
# Each release lives in supabase/www/releases/<id>; `supabase/www/current` is a relative symlink that is swapped atomically.
# The previous 5 releases are kept; rollback = point `current` at an older release (see the operations manual).
set -euo pipefail

ROOT=/opt/vpslocalappshablon
WWW=$ROOT/supabase/www
REL="${1:?usage: $0 <release-dir>}"
ID="$(basename "$REL")"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$ROOT/logs/deploy.log" >&2; }
die() { log "STOP: $*"; exit 1; }

[ -f "$REL/dist/index.html" ] || die "$REL/dist/index.html missing"
mkdir -p "$WWW/releases"
rm -rf "$WWW/releases/$ID"; cp -a "$REL/dist" "$WWW/releases/$ID"
chmod -R a+rX "$WWW/releases/$ID"
ln -sfn "releases/$ID" "$WWW/current.new"
mv -T "$WWW/current.new" "$WWW/current"
log "frontend: current -> releases/$ID"

# keep the newest 5 releases
ls -1dt "$WWW"/releases/*/ 2>/dev/null | tail -n +6 | while read -r old; do rm -rf "$old"; done
