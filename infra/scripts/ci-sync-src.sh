#!/usr/bin/env bash
# Copies the working tree of THIS repository (tracked + untracked, minus ignored files and the owner's prompts) to
# /opt/vpslocalappshablon/ci-src on the VPS and installs dependencies there. Run from Git Bash, VPSlocalappshablon only:
#   VPS_HOST=<ip> VPS_KEY=<key path> [VPS_KNOWN_HOSTS=<known_hosts path>] bash infra/scripts/ci-sync-src.sh
# Fails (non-zero, no success line) if the archive, the transfer, the unpack or `pnpm install` fails; pnpm must be the
# version pinned by package.json.
set -euo pipefail
die() { echo "STOPPED: $*" >&2; exit 1; }
top=$(git rev-parse --show-toplevel) && cd "$top"
case "$(git remote get-url origin)" in https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon*) ;; *) die "origin is not the VPSlocalappshablon repository";; esac
grep -q '^project_id = "vpslocalappshablon"$' supabase/config.toml || die "project_id is not vpslocalappshablon"
: "${VPS_HOST:?}" "${VPS_KEY:?}"
# Host keys are always checked strictly. VPS_KNOWN_HOSTS (optional) points at the known_hosts file to trust.
O=(-o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o PasswordAuthentication=no -o BatchMode=yes -o StrictHostKeyChecking=yes -i "$VPS_KEY")
[ -z "${VPS_KNOWN_HOSTS:-}" ] || O+=(-o "UserKnownHostsFile=$VPS_KNOWN_HOSTS")
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
# Every stage of every pipeline below must succeed (pipefail): a failed tar/scp/ssh/pnpm stops the script before the success line.
#   `git ls-files -c` also lists a file that was deleted in the working tree but whose deletion is not staged yet; tar would stop on it
#   ("Cannot stat"). Such paths are skipped (and named on stderr). An EMPTY list still fails (checked right after the archive is built).
git ls-files -co --exclude-standard -z | grep -zv -e '^prompt' -e '^agent-bridge/' -e '^ssh-key' -e '^\.claude/rules/.*\.local\.md$' \
  | while IFS= read -r -d '' f; do
      if [ -e "$f" ] || [ -L "$f" ]; then printf '%s\0' "$f"; else echo "skipped (deleted, not staged): $f" >&2; fi
    done \
  | tar --null -T - -czf "$T/src.tgz"
tar -tzf "$T/src.tgz" >/dev/null || die "the local source archive is corrupt"
[ "$(tar -tzf "$T/src.tgz" | wc -l)" -gt 0 ] || die "the list of files to send is empty"
sum=$(sha256sum "$T/src.tgz" | cut -d' ' -f1)
echo "sending $(tar -tzf "$T/src.tgz" | wc -l) files, sha256 $sum"
scp "${O[@]}" "$T/src.tgz" "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/src.tgz"
scp "${O[@]}" infra/ci/docker-compose.ci.yml "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/docker-compose.ci.yml"
# SHA-256 pin of the CI compose override (of the content with CR removed, as it is stored on the VPS). ci-stack.sh installs and runs
# ONLY the override that matches this pin, so a stale or hand-edited file can never be used silently.
printf '%s  docker-compose.ci.yml\n' "$(sed 's/\r$//' infra/ci/docker-compose.ci.yml | sha256sum | cut -d' ' -f1)" > "$T/docker-compose.ci.yml.sha256"
scp "${O[@]}" "$T/docker-compose.ci.yml.sha256" "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/docker-compose.ci.yml.sha256"
scp "${O[@]}" infra/scripts/*.sh "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/"
scp -r "${O[@]}" infra/supabase/edge-runtime "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/"
# The remote part: verify the transfer, unpack, install with the pnpm version pinned by package.json (packageManager).
# `ci-stack.sh` and `ci-watchdog.sh` are installed last, so a failed unpack/install never leaves a half-updated CI toolchain behind.
ssh "${O[@]}" "root@$VPS_HOST" bash -s "$sum" <<'REMOTE'
set -euo pipefail
sum=$1
R=/opt/vpslocalappshablon
cd "$R"
echo "$sum  incoming/src.tgz" | sha256sum -c --status - || { echo "STOPPED: src.tgz checksum differs after the transfer" >&2; exit 1; }
tar -tzf incoming/src.tgz >/dev/null || { echo "STOPPED: src.tgz is not a valid archive" >&2; exit 1; }
sed -i 's/\r$//' incoming/*.sh incoming/docker-compose.ci.yml incoming/docker-compose.ci.yml.sha256
(cd incoming && sha256sum -c --status docker-compose.ci.yml.sha256) || { echo "STOPPED: incoming/docker-compose.ci.yml does not match its SHA-256 pin" >&2; exit 1; }
(cd incoming/edge-runtime && sha256sum -c --quiet SHA256SUMS) || { echo "STOPPED: edge-runtime files do not match SHA256SUMS" >&2; exit 1; }
mkdir -p ci-src
tar -xzf incoming/src.tgz -C ci-src || { echo "STOPPED: unpacking src.tgz failed" >&2; exit 1; }
rm incoming/src.tgz
export PATH=$R/tools/node/bin:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
cd ci-src
want=$(sed -n 's/^ *"packageManager": *"pnpm@\([0-9.]*\).*/\1/p' package.json)
[ -n "$want" ] || { echo "STOPPED: package.json does not pin a pnpm version" >&2; exit 1; }
got=$(pnpm --version </dev/null)
[ "$got" = "$want" ] || { echo "STOPPED: pnpm $got would run on the VPS, the project pins $want" >&2; exit 1; }
echo "pnpm $got (pinned by package.json)"
pnpm install --frozen-lockfile </dev/null 2>&1 | tail -15
cd "$R"
install -m 700 incoming/ci-stack.sh scripts/ci-stack.sh
install -m 700 incoming/ci-watchdog.sh scripts/ci-watchdog.sh
REMOTE
echo "source synced to /opt/vpslocalappshablon/ci-src"
