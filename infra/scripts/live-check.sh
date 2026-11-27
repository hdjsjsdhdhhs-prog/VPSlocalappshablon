#!/usr/bin/env bash
# Seeds two demo shops (idempotent) and runs the end-to-end check of the RUNNING platform through its public HTTPS endpoints
# (scripts/vps-live-check.ts). Run on the VPS as root after `ci-sync-src.sh` (it needs ci-src with node_modules) and with the test
# mail sink running (docker compose --profile mailtest up -d mailpit):
#   /opt/vpslocalappshablon/scripts/live-check.sh
# Writes TEST data (two demo shops, owners @live.test, a few orders) into the live database. Never prints a secret.
set -euo pipefail
ROOT=/opt/vpslocalappshablon
SB=$ROOT/supabase
SRC=$ROOT/ci-src
OWNERS=$ROOT/backup/live-check-owners.env
export PATH="$ROOT/tools/node/bin:$PATH"

getenv() { grep "^$2=" "$1" | cut -d= -f2-; }
APP_DOMAIN=$(getenv "$SB/.env" APP_DOMAIN); API_DOMAIN=$(getenv "$SB/.env" API_DOMAIN)
ANON=$(getenv "$SB/.env" ANON_KEY); SERVICE=$(getenv "$SB/.env" SERVICE_ROLE_KEY)
BOT=$(getenv "$SB/functions.env" TELEGRAM_BOT_TOKEN)
curl -fsS -m 5 http://127.0.0.1:8025/api/v1/messages >/dev/null || { echo "test mail sink is not running (docker compose --profile mailtest up -d mailpit)"; exit 1; }

if [ ! -f "$OWNERS" ]; then
  umask 077
  printf 'OWNER_A_PASSWORD=Ow-%s\nOWNER_B_PASSWORD=Ow-%s\n' "$(openssl rand -hex 10)" "$(openssl rand -hex 10)" > "$OWNERS"
fi
OWNER_A_PASSWORD=$(getenv "$OWNERS" OWNER_A_PASSWORD); OWNER_B_PASSWORD=$(getenv "$OWNERS" OWNER_B_PASSWORD)

cd "$SRC"
export SUPABASE_URL=http://127.0.0.1:8000 SUPABASE_ANON_KEY="$ANON" SUPABASE_SERVICE_ROLE_KEY="$SERVICE"
i=0
for slug in noir-vapor mint-lab; do
  i=$((i + 1)); pw=$([ "$i" = 1 ] && echo "$OWNER_A_PASSWORD" || echo "$OWNER_B_PASSWORD")
  pnpm -s tenant:seed --slug "$slug"
  OWNER_PASSWORD="$pw" pnpm -s owner:add --slug "$slug" --email "live-owner-$slug@live.test"
  pnpm -s tenant:publish --slug "$slug" --yes
  pnpm -s tenant:verify --slug "$slug"
done

# The check itself creates (and removes) two temporary REAL shops; the seeded demo shop is only used for the public catalog.
VPS_APP_URL="https://$APP_DOMAIN" VPS_API_URL="https://$API_DOMAIN" ADMIN_API_URL=http://127.0.0.1:8000 DEMO_SHOP=noir-vapor \
TELEGRAM_BOT_TOKEN="$BOT" MAIL_SINK_URL=http://127.0.0.1:8025 \
  pnpm exec tsx scripts/vps-live-check.ts
