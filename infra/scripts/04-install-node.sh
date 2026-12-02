#!/usr/bin/env bash
# Installs Node.js (LTS 22) + pnpm into /opt/vpslocalappshablon/tools (NOT system-wide; nothing outside this directory is
# touched). Needed only to run the integration test suite and operator scripts ON the VPS (infra/scripts/ci-stack.sh).
# The tarball is verified against the SHASUMS256.txt published by nodejs.org.
set -euo pipefail
TOOLS=/opt/vpslocalappshablon/tools
mkdir -p "$TOOLS"; cd "$TOOLS"
if [ -x "$TOOLS/node/bin/node" ]; then echo "node already installed: $("$TOOLS/node/bin/node" -v)"; exit 0; fi
apt-get install -y xz-utils >/dev/null 2>&1 || true
VER=$(curl -fsSL https://nodejs.org/dist/index.json | jq -r '[.[] | select(.lts != false and (.version | startswith("v22.")))][0].version')
[ -n "$VER" ] && [ "$VER" != null ] || { echo "cannot determine Node 22 LTS version"; exit 1; }
FILE="node-$VER-linux-x64.tar.xz"
curl -fsSLO "https://nodejs.org/dist/$VER/$FILE"
curl -fsSL "https://nodejs.org/dist/$VER/SHASUMS256.txt" | grep " $FILE\$" | sha256sum -c -
mkdir -p node && tar -xJf "$FILE" -C node --strip-components=1 && rm -f "$FILE"
export PATH="$TOOLS/node/bin:$PATH"
corepack enable --install-directory "$TOOLS/node/bin"
echo "node $(node -v), corepack $(corepack --version)"
