#!/usr/bin/env bash
# Creates TEST canaries on the live platform so a restore rehearsal can PROVE that data, Auth, Storage and Vault came back:
#   * an Auth user with a known test password          (restore must let it sign in)
#   * a Vault secret `restore_canary` (test value)      (restore must decrypt it with the restored root key)
#   * a Storage object in bucket shop-media             (restore must serve identical bytes)
# Values are random test data, not real secrets; they are stored in backup/restore-canary.env (600) for restore-test.sh.
# Run on the VPS as root:  restore-canary.sh create
set -euo pipefail
ROOT=/opt/vpslocalappshablon
SB=$ROOT/supabase
OUT=$ROOT/backup/restore-canary.env
[ "${1:-}" = create ] || { echo "usage: $0 create"; exit 2; }
[ ! -f "$OUT" ] || { echo "canaries already exist ($OUT)"; exit 0; }

SERVICE=$(grep '^SERVICE_ROLE_KEY=' "$SB/.env" | cut -d= -f2-)
BASE=http://127.0.0.1:8000
EMAIL="restore-canary-$(openssl rand -hex 3)@canary.test"
PASS="Cn-$(openssl rand -hex 10)"
VAULT_VALUE="canary-$(openssl rand -hex 16)"
OBJ="restore-canary/pixel-$(openssl rand -hex 3).png"
# The bucket accepts images only, so the canary object is a valid 1x1 PNG.
PNG_B64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

# Idempotent: remove canaries of an earlier (failed) attempt - only objects this script creates.
docker exec vpslocalappshablon-db psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 \
  -c "delete from vault.secrets where name = 'restore_canary'" \
  -c "delete from auth.users where email like 'restore-canary-%@canary.test'" >/dev/null 2>&1 || true

code=$(curl -s -o /tmp/canary-user.json -w '%{http_code}' -X POST "$BASE/auth/v1/admin/users" \
  -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"email_confirm\":true}")
[ "$code" = 200 ] || { echo "canary user failed ($code)"; cat /tmp/canary-user.json; exit 1; }
rm -f /tmp/canary-user.json

docker exec vpslocalappshablon-db psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 \
  -c "select vault.create_secret('$VAULT_VALUE', 'restore_canary', 'restore rehearsal canary (test value)')" >/dev/null

printf '%s' "$PNG_B64" | base64 -d > /tmp/canary-obj.png
code=$(curl -s -o /tmp/canary-up.json -w '%{http_code}' -X POST "$BASE/storage/v1/object/shop-media/$OBJ" \
  -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" -H 'Content-Type: image/png' --data-binary @/tmp/canary-obj.png)
[ "$code" = 200 ] || { echo "canary object upload failed ($code): $(cat /tmp/canary-up.json)"; exit 1; }
SHA=$(sha256sum /tmp/canary-obj.png | cut -d' ' -f1); rm -f /tmp/canary-obj.png /tmp/canary-up.json

umask 077
cat > "$OUT" <<EOF
CANARY_EMAIL=$EMAIL
CANARY_PASSWORD=$PASS
CANARY_VAULT_VALUE=$VAULT_VALUE
CANARY_OBJECT=$OBJ
CANARY_OBJECT_SHA256=$SHA
CANARY_CREATED_UTC=$(date -u +%FT%TZ)
EOF
echo "canaries created (user, vault secret, storage object): $OUT"
