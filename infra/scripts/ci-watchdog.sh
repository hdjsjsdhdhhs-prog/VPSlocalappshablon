#!/usr/bin/env bash
# Safety watchdog for a CI integration run on the VPS. It only READS (meminfo, loadavg, dmesg, `docker ps/inspect/stats/logs`) and,
# when a stop condition is met, runs `ci-stack.sh stop` (which stops the CI containers only; never down, never reset, never -v).
#
#   ci-watchdog.sh run <logfile>   sample every WD_INTERVAL_SEC until a stop condition, SIGTERM/SIGINT or WD_MAX_SECONDS
#   ci-watchdog.sh sample          print ONE sample to stdout and the verdict; stops nothing, writes no file
#
# Stop conditions (the thresholds are constants of this file on purpose: no environment variable can raise them):
#   IMMEDIATE (no hold time, ever):
#     - MemAvailable below WD_MEM_MIN_MB (1.5 GiB)
#     - an OOM kill: new kernel OOM lines, or a CI container that has OOMKilled=true since the start
#     - an unhealthy production container, or fewer running production containers than at the start
#     - the CI containers (or the test log, if given) mention a production URL or the real Telegram API
#     - a measurement that cannot be read (fail closed)
#   WITH A HOLD TIME (only this one): load5 above WD_LOAD5_MAX for WD_LOAD5_HOLD_SEC seconds without a single sample at or below it.
#
# Production is only observed. Nothing in this file writes to, restarts or stops anything outside the CI project.
set -uo pipefail

WD_ROOT=/opt/vpslocalappshablon
WD_STACK=$WD_ROOT/scripts/ci-stack.sh
WD_LIVE_ENV=$WD_ROOT/supabase/.env
WD_CI_PROJECT=vpslocalappshablon-ci
WD_PROD_PROJECT=vpslocalappshablon
WD_LOAD5_MAX=4.0
WD_LOAD5_HOLD_SEC=30
WD_MEM_MIN_MB=1536
WD_INTERVAL_SEC=10
WD_MAX_SECONDS=5400
# The original project ref is assembled from pieces, like scripts/lib/no-production-refs.test.ts does.
WD_REALURL_RE='api\.telegram\.org|\.supabase\.co|xcbugcjmddt''ubytpvffa'

WD_LOAD_OVER_SINCE=""   # epoch second of the first sample of the current uninterrupted run above WD_LOAD5_MAX
WD_REASON=""

# --- decision (pure: no I/O, so the tests can drive it with made-up numbers) ----------------------------------------------------
# wd_decide NOW MEM_MB LOAD5 OOM_KERNEL_NEW OOM_DOCKER_NEW PROD_LOST PROD_UNHEALTHY REALURL_NEW
# Returns 0 and sets WD_REASON when the CI must be stopped, 1 when it may continue. It keeps WD_LOAD_OVER_SINCE between calls, so it
# must be called in the same shell (not inside $(...)).
wd_decide() {
  local now=$1 mem=$2 load5=$3 oomk=$4 oomd=$5 lost=$6 unh=$7 real=$8 v
  WD_REASON=""
  for v in "$now" "$mem" "$oomk" "$oomd" "$lost" "$unh" "$real"; do
    [[ "$v" =~ ^[0-9]+$ ]] || { WD_REASON="a measurement could not be read (fail closed)"; return 0; }
  done
  [[ "$load5" =~ ^[0-9]+(\.[0-9]+)?$ ]] || { WD_REASON="load5 could not be read (fail closed)"; return 0; }
  # Immediate conditions first: the load hold time below never delays any of them.
  if [ "$mem" -lt "$WD_MEM_MIN_MB" ]; then WD_REASON="MemAvailable ${mem}MB < ${WD_MEM_MIN_MB}MB"; return 0; fi
  if [ "$oomk" -gt 0 ]; then WD_REASON="kernel OOM ($oomk new lines)"; return 0; fi
  if [ "$oomd" -gt 0 ]; then WD_REASON="a CI container was OOM-killed ($oomd)"; return 0; fi
  if [ "$unh" -gt 0 ]; then WD_REASON="unhealthy production container ($unh)"; return 0; fi
  if [ "$lost" -gt 0 ]; then WD_REASON="production containers not running ($lost fewer than at the start)"; return 0; fi
  if [ "$real" -gt 0 ]; then WD_REASON="production URL or real Telegram API mentioned ($real new lines)"; return 0; fi
  # The only condition with a hold time.
  if awk -v a="$load5" -v b="$WD_LOAD5_MAX" 'BEGIN { exit !(a > b) }'; then
    [ -n "$WD_LOAD_OVER_SINCE" ] || WD_LOAD_OVER_SINCE=$now
    if [ $((now - WD_LOAD_OVER_SINCE)) -ge "$WD_LOAD5_HOLD_SEC" ]; then
      WD_REASON="load5 $load5 > $WD_LOAD5_MAX for $((now - WD_LOAD_OVER_SINCE))s (limit ${WD_LOAD5_HOLD_SEC}s)"
      return 0
    fi
  else
    WD_LOAD_OVER_SINCE=""
  fi
  return 1
}

# --- sensors (read-only) --------------------------------------------------------------------------------------------------------
wd_mem_mb() { awk '/^MemAvailable:/ { printf "%d", $2 / 1024 }' /proc/meminfo; }
wd_oom_kernel() { dmesg 2>/dev/null | grep -ciE 'out of memory|oom-kill|oom_reaper'; }
wd_ci_ids() { docker ps -aq --filter "label=com.docker.compose.project=$WD_CI_PROJECT"; }
wd_ci_running_ids() { docker ps -q --filter "label=com.docker.compose.project=$WD_CI_PROJECT"; }
wd_oom_docker() {
  local ids id n=0
  ids=$(wd_ci_ids) || return 1
  for id in $ids; do [ "$(docker inspect -f '{{.State.OOMKilled}}' "$id" 2>/dev/null)" = true ] && n=$((n + 1)); done
  echo "$n"
}
# prints "<running> <unhealthy>" of the production project (label match is exact: the CI project has a different label value)
wd_prod() {
  local out
  out=$(docker ps --filter "label=com.docker.compose.project=$WD_PROD_PROJECT" --format '{{.Status}}') || return 1
  printf '%s\n' "$out" | awk 'NF { r++ } /\(unhealthy\)/ { u++ } END { print r + 0, u + 0 }'
}
# Lines of the CI containers' logs from the last $1 seconds that mention a production URL / the real Telegram API.
wd_realurl() {
  local since=$1 ids id c n=0
  ids=$(wd_ci_running_ids) || return 1
  for id in $ids; do
    c=$(docker logs --since "${since}s" "$id" 2>&1 | grep -ciE "$WD_REALURL_RE")
    n=$((n + ${c:-0}))
  done
  echo "$n"
}
# New bytes of the test log since offset $1 that match the same expression (0 when there is no test log).
wd_realurl_testlog() {
  local off=$1 c
  [ -n "${WD_TESTLOG:-}" ] && [ -f "$WD_TESTLOG" ] || { echo 0; return; }
  c=$(tail -c "+$((off + 1))" "$WD_TESTLOG" | grep -ciE "$WD_REALURL_RE")
  echo "${c:-0}"
}
# "<name> <cpu%> <MiB>" per RUNNING CI container. Never `docker stats` without ids: that would list every container on the host.
wd_stats() {
  local ids
  ids=$(wd_ci_running_ids) || return 1
  [ -n "$ids" ] || return 0
  # shellcheck disable=SC2086
  docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}' $ids | awk -F'|' '
    { c = $2; sub(/%/, "", c); split($3, m, " / "); v = m[1]; u = v; gsub(/[0-9.]/, "", u); gsub(/[^0-9.]/, "", v); f = 1
      if (u == "GiB") f = 1024; else if (u == "KiB") f = 1 / 1024; else if (u == "B") f = 1 / 1048576; else if (u == "kB") f = 1000 / 1048576
      else if (u == "MB") f = 1000000 / 1048576; else if (u == "GB") f = 1000000000 / 1048576
      printf "%s %s %.0f\n", $1, c, v * f }'
}
wd_host_cpu() {
  local u n s i w q sq st busy total
  read -r _ u n s i w q sq st _ < /proc/stat
  busy=$((u + n + s + q + sq + st)); total=$((busy + i + w))
  if [ -n "${WD_PREV_TOTAL:-}" ] && [ "$total" -gt "$WD_PREV_TOTAL" ]; then
    S_HOSTCPU=$((100 * (busy - WD_PREV_BUSY) / (total - WD_PREV_TOTAL)))
  else
    S_HOSTCPU=0
  fi
  WD_PREV_BUSY=$busy; WD_PREV_TOTAL=$total
}

# Takes one sample into the S_* variables. Returns 1 if a sensor failed (the decision then fails closed).
wd_collect() {
  local since=$1 off=$2 p a b
  S_MEM=$(wd_mem_mb); read -r S_LOAD1 S_LOAD5 _ < /proc/loadavg
  a=$(wd_oom_kernel); [[ "$a" =~ ^[0-9]+$ ]] || return 1
  S_OOMK_NEW=$((a - WD_OOMK0)); [ "$S_OOMK_NEW" -ge 0 ] || S_OOMK_NEW=0   # a wrapped kernel ring buffer is not an OOM
  a=$(wd_oom_docker) || return 1; [[ "$a" =~ ^[0-9]+$ ]] || return 1
  S_OOMD_NEW=$((a - WD_OOMD0)); [ "$S_OOMD_NEW" -ge 0 ] || S_OOMD_NEW=0
  p=$(wd_prod) || return 1
  S_PRUN=${p% *}; S_PUNH=${p#* }
  [[ "$S_PRUN" =~ ^[0-9]+$ && "$S_PUNH" =~ ^[0-9]+$ ]] || return 1
  S_PLOST=$((WD_PROD0 - S_PRUN)); [ "$S_PLOST" -ge 0 ] || S_PLOST=0
  a=$(wd_realurl "$since") || return 1; b=$(wd_realurl_testlog "$off")
  [[ "$a" =~ ^[0-9]+$ && "$b" =~ ^[0-9]+$ ]] || return 1
  S_REAL=$((a + b))
  S_STATS=$(wd_stats) || return 1
  S_CICPU=$(printf '%s\n' "$S_STATS" | awk 'NF { s += $2 } END { printf "%.1f", s + 0 }')
  S_CIMEM=$(printf '%s\n' "$S_STATS" | awk 'NF { s += $3 } END { printf "%d", s + 0 }')
  wd_host_cpu
  [ -n "$S_MEM" ] && [ -n "$S_LOAD5" ] && [ -n "$S_PRUN" ] || return 1
}

# Baselines and the production-URL expression (the live domains are read from the live .env and never printed).
wd_init() {
  local k d
  WD_OOMK0=$(wd_oom_kernel) || WD_OOMK0=0
  WD_OOMD0=$(wd_oom_docker) || WD_OOMD0=0
  WD_PROD0=$(wd_prod | cut -d' ' -f1)
  [[ "$WD_PROD0" =~ ^[0-9]+$ ]] && [ "$WD_PROD0" -ge 1 ] || { echo "watchdog: cannot read the production containers" >&2; return 1; }
  for k in API_DOMAIN APP_DOMAIN MAIL_DOMAIN; do
    d=$(grep -m1 "^$k=" "$WD_LIVE_ENV" 2>/dev/null | cut -d= -f2- | tr -d '\r')
    if [[ "$d" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]+$ ]] && [ "$d" != ci.invalid ]; then WD_REALURL_RE="$WD_REALURL_RE|${d//./\\.}"; fi
  done
  wd_host_cpu
}

wd_line() {
  printf '%s mem_avail=%sMB load1=%s load5=%s host_cpu=%s%% ci_cpu=%s%% ci_mem=%sMB prod_running=%s prod_unhealthy=%s oom_kernel=%s oom_docker=%s realurl=%s over_since=%s\n' \
    "$(date -u +%T)" "$S_MEM" "$S_LOAD1" "$S_LOAD5" "$S_HOSTCPU" "$S_CICPU" "$S_CIMEM" "$S_PRUN" "$S_PUNH" "$S_OOMK_NEW" "$S_OOMD_NEW" "$S_REAL" "${WD_LOAD_OVER_SINCE:-none}"
}

declare -A WD_PEAK_CPU=() WD_PEAK_MEM=()
WD_SAMPLES=0; WD_MIN_MEM=999999; WD_MAX_L1=0; WD_MAX_L5=0; WD_PEAK_HOST=0; WD_PEAK_CI_CPU=0; WD_PEAK_CI_MEM=0
wd_track() {
  local name cpu mem
  WD_SAMPLES=$((WD_SAMPLES + 1))
  [ "$S_MEM" -ge "$WD_MIN_MEM" ] || WD_MIN_MEM=$S_MEM
  awk -v a="$S_LOAD1" -v b="$WD_MAX_L1" 'BEGIN { exit !(a > b) }' && WD_MAX_L1=$S_LOAD1
  awk -v a="$S_LOAD5" -v b="$WD_MAX_L5" 'BEGIN { exit !(a > b) }' && WD_MAX_L5=$S_LOAD5
  [ "$S_HOSTCPU" -le "$WD_PEAK_HOST" ] || WD_PEAK_HOST=$S_HOSTCPU
  awk -v a="$S_CICPU" -v b="$WD_PEAK_CI_CPU" 'BEGIN { exit !(a > b) }' && WD_PEAK_CI_CPU=$S_CICPU
  [ "$S_CIMEM" -le "$WD_PEAK_CI_MEM" ] || WD_PEAK_CI_MEM=$S_CIMEM
  while read -r name cpu mem; do
    [ -n "$name" ] || continue
    awk -v a="$cpu" -v b="${WD_PEAK_CPU[$name]:-0}" 'BEGIN { exit !(a > b) }' && WD_PEAK_CPU[$name]=$cpu
    [ "$mem" -le "${WD_PEAK_MEM[$name]:-0}" ] || WD_PEAK_MEM[$name]=$mem
  done <<< "$S_STATS"
}
wd_summary() {
  local name
  echo "$(date -u +%FT%TZ) watchdog end: samples=$WD_SAMPLES min_mem_avail=${WD_MIN_MEM}MB max_load1=$WD_MAX_L1 max_load5=$WD_MAX_L5 peak_host_cpu=${WD_PEAK_HOST}% peak_ci_cpu_sum=${WD_PEAK_CI_CPU}% peak_ci_mem_sum=${WD_PEAK_CI_MEM}MB"
  for name in "${!WD_PEAK_CPU[@]}"; do echo "  peak $name: cpu=${WD_PEAK_CPU[$name]}% mem=${WD_PEAK_MEM[$name]:-0}MB"; done | sort
}

wd_run() {
  local log=${1:?usage: ci-watchdog.sh run <logfile>} start now last off=0 rc stop
  exec >>"$log" 2>&1
  wd_init || exit 2
  WD_TESTLOG=${WD_TESTLOG:-}
  [ -z "$WD_TESTLOG" ] || off=$(stat -c %s "$WD_TESTLOG" 2>/dev/null || echo 0)
  start=$(date +%s); last=$start
  trap 'wd_summary; exit 0' TERM INT
  echo "$(date -u +%FT%TZ) watchdog start: load5>${WD_LOAD5_MAX} for ${WD_LOAD5_HOLD_SEC}s, MemAvailable<${WD_MEM_MIN_MB}MB, OOM, production, real URL; interval ${WD_INTERVAL_SEC}s; prod_baseline=$WD_PROD0 oom_kernel_baseline=$WD_OOMK0 oom_docker_baseline=$WD_OOMD0"
  while :; do
    now=$(date +%s)
    if [ $((now - start)) -ge "$WD_MAX_SECONDS" ]; then echo "$(date -u +%FT%TZ) watchdog: WD_MAX_SECONDS reached, leaving (CI is NOT stopped)"; wd_summary; exit 0; fi
    if wd_collect "$((now - last + 3))" "$off"; then rc=0; else rc=1; fi
    if [ -n "${WD_TESTLOG:-}" ] && [ -f "$WD_TESTLOG" ]; then off=$(stat -c %s "$WD_TESTLOG" 2>/dev/null || echo "$off"); fi
    last=$now
    if [ "$rc" -ne 0 ]; then
      stop=1; WD_REASON="a sensor failed (fail closed)"
    else
      wd_line; wd_track
      if wd_decide "$now" "$S_MEM" "$S_LOAD5" "$S_OOMK_NEW" "$S_OOMD_NEW" "$S_PLOST" "$S_PUNH" "$S_REAL"; then stop=1; else stop=0; fi
    fi
    if [ "$stop" -eq 1 ]; then
      echo "$(date -u +%FT%TZ) ABORT: $WD_REASON -> running ci-stack.sh stop"
      "$WD_STACK" stop; echo "$(date -u +%FT%TZ) stop finished rc=$?"
      wd_summary; exit 3
    fi
    sleep "$WD_INTERVAL_SEC"
  done
}

wd_sample() {
  wd_init || exit 2
  sleep 2
  wd_collect 12 0 || { echo "sensor failure"; exit 1; }
  wd_line
  if wd_decide "$(date +%s)" "$S_MEM" "$S_LOAD5" "$S_OOMK_NEW" "$S_OOMD_NEW" "$S_PLOST" "$S_PUNH" "$S_REAL"; then echo "verdict: STOP ($WD_REASON)"; else echo "verdict: ok"; fi
}

# Run only when executed, not when sourced by the tests.
if [ "${BASH_SOURCE[0]:-}" = "$0" ]; then
  case "${1:-}" in
    run) shift; wd_run "$@" ;;
    sample) wd_sample ;;
    *) echo "usage: $0 run <logfile> | sample" >&2; exit 2 ;;
  esac
fi
