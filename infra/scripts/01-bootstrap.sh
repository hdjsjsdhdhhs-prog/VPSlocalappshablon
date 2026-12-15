#!/usr/bin/env bash
# Prepares /opt/vpslocalappshablon on the VPS: directories, the pinned official Supabase volume files, a NEW .env with
# freshly generated secrets, and the compose files. Does not start anything and never prints a secret.
# Idempotent: an existing .env / functions.env is NEVER overwritten (it holds the live keys incl. the DB password).
#
# Usage (on the VPS, as root; files from infra/supabase/ must already be in /opt/vpslocalappshablon/incoming/):
#   APP_DOMAIN=app.1-2-3-4.sslip.io API_DOMAIN=api.1-2-3-4.sslip.io bash 01-bootstrap.sh
set -euo pipefail

ROOT=/opt/vpslocalappshablon
SB="$ROOT/supabase"
UPSTREAM_TAG="self-hosted/v0.8.5"
UPSTREAM_COMMIT="0ee83da5e5c5c406747ffc35d293c81c144ba61f"
SRC="$ROOT/upstream/supabase-src"
INCOMING="$ROOT/incoming"

[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
: "${APP_DOMAIN:?APP_DOMAIN required}"
: "${API_DOMAIN:?API_DOMAIN required}"
MAIL_DOMAIN="${MAIL_DOMAIN:-example.com}"

# --- safety: this script only ever touches $ROOT -------------------------------------------------------------
case "$SB" in /opt/vpslocalappshablon/*) ;; *) echo "refusing: unexpected target $SB"; exit 1;; esac

# The Edge Runtime router (main/) and the shared import map are versioned in this repository (infra/supabase/edge-runtime,
# byte-identical to the pinned upstream release). They must be uploaded to $INCOMING/edge-runtime/ with the other files.
EDGE_SRC="$INCOMING/edge-runtime"
[ -f "$EDGE_SRC/SHA256SUMS" ] || { echo "missing $EDGE_SRC (copy infra/supabase/edge-runtime/ from the repository to $INCOMING/edge-runtime/)"; exit 1; }
(cd "$EDGE_SRC" && sha256sum -c --quiet SHA256SUMS) || { echo "edge-runtime files do not match SHA256SUMS (CRLF checkout or modified files)"; exit 1; }

mkdir -p "$ROOT"/{supabase,www,backup,releases,logs} "$SB"/volumes
chmod 700 "$ROOT/backup"

# Edge Runtime files from this repository are installed BEFORE (and independently of) the upstream clone below: the
# upstream copy uses --no-clobber, so these versions win. A file that already exists is never overwritten (live system);
# drift is reported after the upstream copy.
mkdir -p "$SB/volumes/functions/main"
while read -r _ rel; do
  [ -e "$SB/volumes/functions/$rel" ] || install -m 0644 "$EDGE_SRC/$rel" "$SB/volumes/functions/$rel"
done < "$EDGE_SRC/SHA256SUMS"

# --- pinned official upstream files ------------------------------------------------------------------------------
if [ ! -d "$SRC/.git" ]; then
  mkdir -p "$ROOT/upstream"
  git clone --quiet https://github.com/supabase/supabase.git "$SRC"
fi
git -C "$SRC" fetch --quiet --depth 1 origin "refs/tags/$UPSTREAM_TAG:refs/tags/$UPSTREAM_TAG" 2>/dev/null || true
git -C "$SRC" checkout --quiet "$UPSTREAM_TAG"
actual=$(git -C "$SRC" rev-parse HEAD)
[ "$actual" = "$UPSTREAM_COMMIT" ] || { echo "upstream commit mismatch: $actual"; exit 1; }
echo "upstream pinned: $UPSTREAM_TAG @ $actual"

# Copy the upstream volume files (init SQL, Envoy config, functions main router). Never overwrite live data dirs.
for d in api db functions logs realtime snippets; do
  mkdir -p "$SB/volumes/$d"
  # --ignore-existing keeps live data (db/data) and edited files untouched.
  cp -a --no-clobber "$SRC/docker/volumes/$d/." "$SB/volumes/$d/" 2>/dev/null || true
done
mkdir -p "$SB/volumes/storage" "$SB/volumes/db/data" "$SB/volumes/db/wal-archive"
# The sample function is not part of this app (and must not be callable).
rm -rf "$SB/volumes/functions/hello"
if (cd "$SB/volumes/functions" && sha256sum -c --quiet "$EDGE_SRC/SHA256SUMS" >/dev/null 2>&1); then
  echo "edge-runtime files match infra/supabase/edge-runtime/SHA256SUMS"
else
  echo "WARNING: volumes/functions/{main,deno.jsonc} differ from infra/supabase/edge-runtime (left untouched): compare and decide"
fi

# --- compose + caddy from this repository ------------------------------------------------------------------------
for f in docker-compose.yml Caddyfile; do
  [ -f "$INCOMING/$f" ] && install -m 0644 "$INCOMING/$f" "$SB/$f"
done

# --- secrets ----------------------------------------------------------------------------------------------------
b64url() { openssl enc -base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { # $1 role, $2 secret
  local h p s
  h=$(printf '%s' '{"alg":"HS256","typ":"JWT"}' | b64url)
  p=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$(date +%s)" "$(( $(date +%s) + 5*365*24*3600 ))" | b64url)
  s=$(printf '%s' "$h.$p" | openssl dgst -binary -sha256 -hmac "$2" | b64url)
  printf '%s' "$h.$p.$s"
}
setkv() { # file key value  (values never contain '|')
  local v="$3"
  if grep -q "^$2=" "$1"; then sed -i "s|^$2=.*|$2=$v|" "$1"; else echo "$2=$v" >> "$1"; fi
}

if [ -f "$SB/.env" ]; then
  echo ".env exists: left untouched (live secrets)"
else
  umask 077
  cp "$INCOMING/.env.example" "$SB/.env"
  JWT_SECRET=$(openssl rand -hex 32)
  setkv "$SB/.env" JWT_SECRET "$JWT_SECRET"
  setkv "$SB/.env" ANON_KEY "$(jwt anon "$JWT_SECRET")"
  setkv "$SB/.env" SERVICE_ROLE_KEY "$(jwt service_role "$JWT_SECRET")"
  setkv "$SB/.env" POSTGRES_PASSWORD "$(openssl rand -hex 24)"
  setkv "$SB/.env" SECRET_KEY_BASE "$(openssl rand -hex 48)"
  setkv "$SB/.env" PG_META_CRYPTO_KEY "$(openssl rand -hex 24)"
  setkv "$SB/.env" S3_PROTOCOL_ACCESS_KEY_ID "$(openssl rand -hex 16)"
  setkv "$SB/.env" S3_PROTOCOL_ACCESS_KEY_SECRET "$(openssl rand -hex 32)"
  setkv "$SB/.env" DASHBOARD_PASSWORD "$(openssl rand -hex 16)"
  setkv "$SB/.env" APP_DOMAIN "$APP_DOMAIN"
  setkv "$SB/.env" API_DOMAIN "$API_DOMAIN"
  setkv "$SB/.env" MAIL_DOMAIN "$MAIL_DOMAIN"
  setkv "$SB/.env" SUPABASE_PUBLIC_URL "https://$API_DOMAIN"
  setkv "$SB/.env" API_EXTERNAL_URL "https://$API_DOMAIN/auth/v1"
  setkv "$SB/.env" SITE_URL "https://$APP_DOMAIN"
  setkv "$SB/.env" ADDITIONAL_REDIRECT_URLS "https://$APP_DOMAIN/admin,https://$APP_DOMAIN/admin/set-password"
  setkv "$SB/.env" SMTP_ADMIN_EMAIL "no-reply@auth.$MAIL_DOMAIN"
  chmod 600 "$SB/.env"
  echo ".env generated (600)"
fi

if [ -f "$SB/functions.env" ]; then
  echo "functions.env exists: left untouched"
else
  umask 077
  cp "$INCOMING/functions.env.example" "$SB/functions.env"
  setkv "$SB/functions.env" ALLOWED_ORIGINS "https://$APP_DOMAIN"
  setkv "$SB/functions.env" PUBLIC_APP_URL "https://$APP_DOMAIN"
  chmod 600 "$SB/functions.env"
  echo "functions.env generated (600, placeholder bot token)"
fi

# --- WAL archive dir must be writable by the postgres user of the pinned image ----------------------------
PGUID=$(docker run --rm --entrypoint id supabase/postgres:17.6.1.136 -u postgres)
PGGID=$(docker run --rm --entrypoint id supabase/postgres:17.6.1.136 -g postgres)
chown "$PGUID:$PGGID" "$SB/volumes/db/wal-archive"
chmod 700 "$SB/volumes/db/wal-archive"
echo "postgres uid:gid in image = $PGUID:$PGGID"

echo "bootstrap done. Next: docker compose -p vpslocalappshablon --env-file .env config -q && ... up -d"
