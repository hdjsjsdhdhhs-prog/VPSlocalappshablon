#!/usr/bin/env bash
# Copies the working tree of THIS repository (tracked + untracked, minus ignored files and the owner's prompts) to
# /opt/vpslocalappshablon/ci-src on the VPS and installs dependencies there. Run from Git Bash, VPSlocalappshablon only:
#   VPS_HOST=<ip> VPS_KEY=<key path> bash infra/scripts/ci-sync-src.sh
set -euo pipefail
die() { echo "STOPPED: $*" >&2; exit 1; }
top=$(git rev-parse --show-toplevel) && cd "$top"
case "$(git remote get-url origin)" in https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon*) ;; *) die "origin is not the VPSlocalappshablon repository";; esac
grep -q '^project_id = "vpslocalappshablon"$' supabase/config.toml || die "project_id is not vpslocalappshablon"
: "${VPS_HOST:?}" "${VPS_KEY:?}"
O=(-o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o PasswordAuthentication=no -o BatchMode=yes -i "$VPS_KEY")
T=$(mktemp -d)
git ls-files -co --exclude-standard -z | grep -zv -e '^prompt' -e '^ssh-key' -e '^\.claude/rules/.*\.local\.md$' | tar --null -T - -czf "$T/src.tgz"
scp "${O[@]}" "$T/src.tgz" "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/src.tgz"
scp "${O[@]}" infra/ci/docker-compose.ci.yml "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/docker-compose.ci.yml"
scp "${O[@]}" infra/scripts/*.sh "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/"
scp -r "${O[@]}" infra/supabase/edge-runtime "root@$VPS_HOST:/opt/vpslocalappshablon/incoming/"
ssh "${O[@]}" "root@$VPS_HOST" 'set -e; cd /opt/vpslocalappshablon; sed -i "s/\r\$//" incoming/*.sh incoming/docker-compose.ci.yml;
  install -m 700 incoming/ci-stack.sh scripts/ci-stack.sh; mkdir -p ci-src; tar -xzf incoming/src.tgz -C ci-src; rm incoming/src.tgz;
  export PATH=/opt/vpslocalappshablon/tools/node/bin:$PATH; cd ci-src; pnpm install --frozen-lockfile 2>&1 | tail -3'
rm -rf "$T"
echo "source synced to /opt/vpslocalappshablon/ci-src"
