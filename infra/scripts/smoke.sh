#!/usr/bin/env bash
# Post-deploy smoke checks against the PUBLIC HTTPS endpoints of this platform (read-only, no data written).
# Run on the VPS (or anywhere that can reach the domains): smoke.sh
set -uo pipefail
SB=/opt/vpslocalappshablon/supabase
APP=$(grep '^APP_DOMAIN=' "$SB/.env" | cut -d= -f2-)
API=$(grep '^API_DOMAIN=' "$SB/.env" | cut -d= -f2-)
ANON=$(grep '^ANON_KEY=' "$SB/.env" | cut -d= -f2-)
fail=0
check() { # name expected-code url [extra curl args...]
  local name=$1 want=$2 url=$3; shift 3
  local got; got=$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$@" "$url" || true)
  if [ "$got" = "$want" ]; then echo "OK    $name ($got)"; else echo "FAIL  $name: got $got, want $want"; fail=1; fi
}
H=(-H "apikey: $ANON")
check "app shell /"                      200 "https://$APP/"
check "app SPA fallback /s/any-shop/"    200 "https://$APP/s/any-shop/"
check "auth health"                      200 "https://$API/auth/v1/health" "${H[@]}"
check "storefront query as anon"         200 "https://$API/rest/v1/products?select=id&limit=1" "${H[@]}"
check "OpenAPI schema root not exposed"  403 "https://$API/rest/v1/" "${H[@]}"
check "rest without api key refused"     401 "https://$API/rest/v1/"
check "storage status"                   200 "https://$API/storage/v1/status" "${H[@]}"
for f in checkout my-orders notification-settings platform-admin bot-connection telegram-webhook; do
  check "function $f answers GET with 405" 405 "https://$API/functions/v1/$f" "${H[@]}"
done
check "checkout refuses POST without Telegram initData" 401 "https://$API/functions/v1/checkout" "${H[@]}" -X POST -H 'Content-Type: application/json' -d '{}'
# Must NOT be public:
check "Studio / is not served on the API host"    404 "https://$API/"
check "auth admin API blocked"                    404 "https://$API/auth/v1/admin/users" "${H[@]}"
check "storage S3 endpoint blocked"               404 "https://$API/storage/v1/s3" "${H[@]}"
check "postgres-meta (/pg/) not reachable"        404 "https://$API/pg/tables" "${H[@]}"
check "realtime not reachable"                    404 "https://$API/realtime/v1/api/tenants" "${H[@]}"
check "non-allow-listed function not reachable"   404 "https://$API/functions/v1/main" "${H[@]}"
check "function _shared not reachable"            404 "https://$API/functions/v1/_shared" "${H[@]}"
[ "$fail" = 0 ] && echo "SMOKE PASSED" || { echo "SMOKE FAILED"; exit 1; }
