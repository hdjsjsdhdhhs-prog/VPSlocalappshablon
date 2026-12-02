#!/usr/bin/env bash
# Installs the backup schedule and log rotation (only files prefixed vpslocalappshablon-). Run on the VPS as root.
set -euo pipefail
install -m 644 /opt/vpslocalappshablon/incoming/vpslocalappshablon-backup /etc/cron.d/vpslocalappshablon-backup
cat > /etc/logrotate.d/vpslocalappshablon <<'EOF'
/opt/vpslocalappshablon/logs/*.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
}
EOF
echo "cron + logrotate installed"
