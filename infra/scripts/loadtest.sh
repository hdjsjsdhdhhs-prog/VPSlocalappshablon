#!/usr/bin/env bash
# Stepwise load test of the live platform + CPU / memory recording. Run on the VPS as root (needs `ci-sync-src.sh` first):
#   /opt/vpslocalappshablon/scripts/loadtest.sh [step-seconds]
# Installs autocannon into /opt/vpslocalappshablon/tools/loadtest (outside the repository). Writes TEMPORARY data (removed at the end).
set -euo pipefail
ROOT=/opt/vpslocalappshablon
SB=$ROOT/supabase
export PATH="$ROOT/tools/node/bin:$PATH"
STEP="${1:-15}"
LT=$ROOT/tools/loadtest
mkdir -p "$LT"; cd "$LT"
[ -d node_modules/autocannon ] || { npm init -y >/dev/null; npm i autocannon --silent >/dev/null 2>&1; }

getenv() { grep "^$2=" "$1" | cut -d= -f2-; }
OUT=$ROOT/logs/loadtest-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$OUT"
# resource recorder: 2 s samples of host memory/CPU and per-container memory/CPU
( while true; do
    echo "$(date +%T) $(awk '{print $1}' /proc/loadavg) $(free -m | awk '/Mem:/{print $3, $7}')" >> "$OUT/host.log"
    docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' | sed "s/^/$(date +%T) /" >> "$OUT/containers.log"
    sleep 2
  done ) &
REC=$!
trap 'kill $REC 2>/dev/null || true' EXIT

cd "$ROOT/ci-src"
APP_DOMAIN=$(getenv "$SB/.env" APP_DOMAIN); API_DOMAIN=$(getenv "$SB/.env" API_DOMAIN)
VPS_APP_URL="https://$APP_DOMAIN" VPS_API_URL="https://$API_DOMAIN" \
SUPABASE_ANON_KEY=$(getenv "$SB/.env" ANON_KEY) SUPABASE_SERVICE_ROLE_KEY=$(getenv "$SB/.env" SERVICE_ROLE_KEY) \
TELEGRAM_BOT_TOKEN=$(getenv "$SB/functions.env" TELEGRAM_BOT_TOKEN) STEP_SECONDS="$STEP" \
  pnpm exec tsx scripts/vps-loadtest.ts | tee "$OUT/results.md"

kill $REC 2>/dev/null || true
echo; echo "== peak host load average (1 min): $(sort -k2 -n -r "$OUT/host.log" | head -1 | awk '{print $2}')"
echo "== lowest available memory MB: $(sort -k4 -n "$OUT/host.log" | head -1 | awk '{print $4}')  | peak used MB: $(sort -k3 -n -r "$OUT/host.log" | head -1 | awk '{print $3}')"
echo "== peak memory / CPU per container"
awk '{n=$2; split($3,m,"MiB"); mem=m[1]; if ($3 ~ /GiB/) {split($3,g,"GiB"); mem=g[1]*1024} cpu=$NF; sub("%","",cpu); if (mem>pm[n]) pm[n]=mem; if (cpu+0>pc[n]) pc[n]=cpu+0}
     END {for (k in pm) printf "%-34s mem %7.0f MiB   cpu %6.1f %%\n", k, pm[k], pc[k]}' "$OUT/containers.log" | sort
echo "results: $OUT"
