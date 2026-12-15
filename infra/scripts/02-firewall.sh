#!/usr/bin/env bash
# Minimal host firewall for the VPS: allow 22/tcp (SSH), 80/tcp (ACME + redirect), 443/tcp (HTTPS); deny the rest inbound.
# Safe by construction:
#   * saves the current rules first (iptables-save, ufw status) to /opt/vpslocalappshablon/backup/firewall-<ts>/
#   * allows SSH BEFORE enabling, never resets, never touches routing/NAT/VPN
#   * existing rules/services are not removed
# NOTE: Docker publishes ports through its own iptables chains, bypassing UFW. Therefore every compose `ports:` entry is
# bound to 127.0.0.1 except Caddy 80/443 (see infra/supabase/docker-compose.yml). Verify with `ss -tlnp` and an external scan.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }

TS=$(date +%Y%m%d-%H%M%S)
DIR=/opt/vpslocalappshablon/backup/firewall-$TS
mkdir -p "$DIR"; chmod 700 "$DIR"
iptables-save  > "$DIR/iptables-save.v4.txt" 2>&1 || true
ip6tables-save > "$DIR/iptables-save.v6.txt" 2>&1 || true
ufw status verbose > "$DIR/ufw-status.txt" 2>&1 || true
ss -tulpn > "$DIR/listening.txt" 2>&1 || true
echo "firewall state saved to $DIR"

SSH_PORT=$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}')
SSH_PORT=${SSH_PORT:-22}

ufw allow "${SSH_PORT}/tcp" comment 'ssh'
ufw allow 80/tcp  comment 'http-acme'
ufw allow 443/tcp comment 'https'
ufw default deny incoming
ufw default allow outgoing
ufw --force enable
ufw status verbose
