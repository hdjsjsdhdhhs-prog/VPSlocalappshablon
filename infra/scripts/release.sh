#!/usr/bin/env bash
# VPS release: checks -> frontend build for THIS VPS -> upload -> migrations -> Edge Functions -> atomic static switch.
# Run from Git Bash on the developer machine, from the VPSlocalappshablon repository ONLY (guarded below).
#
#   VPS_HOST=<ip-or-host> VPS_KEY=<path to the private key> bash infra/scripts/release.sh [--skip-tests]
#
# It replaces the former hosted release pipeline (GitHub Actions + Supabase Cloud + Cloudflare Pages), which no longer
# exists in this repository. It cannot reach any hosted service: the target is read from the VPS's own .env and validated
# (scripts/lib/vps-release.ts) before anything is built or uploaded. The private key is only passed to ssh/scp (-i), never read.
set -euo pipefail

die() { echo "RELEASE STOPPED: $*" >&2; exit 1; }

# --- 1. this must be the VPS repository, nothing else --------------------------------------------------------------
top=$(git rev-parse --show-toplevel 2>/dev/null) || die "not inside a git repository"
cd "$top"
remote=$(git remote get-url origin 2>/dev/null || true)
case "$remote" in
  https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon|https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon.git) ;;
  *) die "origin is '$remote', expected the VPSlocalappshablon repository (never the original project)";;
esac
[ "$(git remote | wc -l)" = 1 ] || die "the repository must have exactly one remote (origin)"
grep -q '^project_id = "vpslocalappshablon"$' supabase/config.toml || die "supabase/config.toml project_id is not vpslocalappshablon"
: "${VPS_HOST:?set VPS_HOST}" "${VPS_KEY:?set VPS_KEY (path to the private key file; its content is never read)}"
[ -f "$VPS_KEY" ] || die "key file not found: $VPS_KEY"

SSH_OPTS=(-o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o PasswordAuthentication=no -o BatchMode=yes -o ConnectTimeout=20 -i "$VPS_KEY")
rssh() { ssh "${SSH_OPTS[@]}" "root@$VPS_HOST" "$@"; }
rscp() { scp "${SSH_OPTS[@]}" "$@"; }

SKIP_TESTS=0; [ "${1:-}" = "--skip-tests" ] && SKIP_TESTS=1

# --- 2. target comes from the VPS .env and is validated ------------------------------------------------------------
envval() { rssh "grep '^$1=' /opt/vpslocalappshablon/supabase/.env | cut -d= -f2-" | tr -d '\r'; }
APP_DOMAIN=$(envval APP_DOMAIN); API_DOMAIN=$(envval API_DOMAIN); ANON_KEY=$(envval ANON_KEY)
[ -n "$APP_DOMAIN" ] && [ -n "$API_DOMAIN" ] && [ -n "$ANON_KEY" ] || die "could not read APP_DOMAIN / API_DOMAIN / ANON_KEY from the VPS"
APP_URL="https://$APP_DOMAIN"; API_URL="https://$API_DOMAIN"
pnpm -s vps:release-guard target "$APP_URL" "$API_URL"

# --- 3. code checks ------------------------------------------------------------------------------------------------
pnpm -s check:migration-integrity >/dev/null && echo "OK  migration integrity"
pnpm -s vps:migration-manifest --check
if [ "$SKIP_TESTS" = 0 ]; then pnpm -s lint && pnpm -s typecheck && pnpm -s test; else echo "WARNING: tests skipped (--skip-tests)"; fi

# --- 4. frontend built for THIS VPS ----------------------------------------------------------------------------------
rm -rf dist
VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_ANON_KEY="$ANON_KEY" pnpm -s build
pnpm -s check:bundle-secrets
pnpm -s vps:release-guard bundle dist "$API_URL"

# --- 5. package + upload ---------------------------------------------------------------------------------------------
ID="$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD)"
STAGE=$(mktemp -d)
mkdir -p "$STAGE/$ID"
cp -r dist "$STAGE/$ID/dist"
mkdir -p "$STAGE/$ID/functions" "$STAGE/$ID/migrations"
for d in _shared checkout my-orders notification-settings platform-admin bot-connection telegram-webhook; do
  cp -r "supabase/functions/$d" "$STAGE/$ID/functions/$d"
done
find "$STAGE/$ID/functions" -name '*.test.ts' -delete
cp supabase/migrations/*.sql "$STAGE/$ID/migrations/"
cp infra/migrations.sha256 "$STAGE/$ID/migrations.sha256"
git rev-parse HEAD > "$STAGE/$ID/GIT_COMMIT"; git status --porcelain > "$STAGE/$ID/GIT_STATUS"
tar -C "$STAGE" -czf "$STAGE/release.tgz" "$ID"
rssh "mkdir -p /opt/vpslocalappshablon/releases /opt/vpslocalappshablon/scripts"
rscp "$STAGE/release.tgz" "root@$VPS_HOST:/opt/vpslocalappshablon/releases/$ID.tgz"
rscp infra/scripts/*.sh "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/"
rssh "cd /opt/vpslocalappshablon && tar -xzf releases/$ID.tgz -C releases && rm releases/$ID.tgz \
  && sed -i 's/\r\$//' incoming/*.sh && install -m 700 incoming/apply-migrations.sh incoming/deploy-functions.sh incoming/deploy-frontend.sh incoming/backup.sh incoming/vault-key-backup.sh incoming/status.sh incoming/smoke.sh scripts/"
echo "uploaded release $ID"

# --- 6. apply on the VPS (each script re-validates its own target) ---------------------------------------------------
rssh "/opt/vpslocalappshablon/scripts/apply-migrations.sh /opt/vpslocalappshablon/releases/$ID"
rssh "/opt/vpslocalappshablon/scripts/deploy-functions.sh /opt/vpslocalappshablon/releases/$ID"
rssh "/opt/vpslocalappshablon/scripts/deploy-frontend.sh /opt/vpslocalappshablon/releases/$ID"
rssh "/opt/vpslocalappshablon/scripts/smoke.sh"
rm -rf "$STAGE"
echo "RELEASE $ID DONE: $APP_URL"
