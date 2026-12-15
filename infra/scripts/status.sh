#!/usr/bin/env bash
# Read-only health report of the VPS platform (safe to run any time). Never prints secrets.
set -uo pipefail
SB=/opt/vpslocalappshablon/supabase
cd "$SB"
DC="docker compose -p vpslocalappshablon --env-file .env"
psqlc() { docker exec vpslocalappshablon-db psql -U postgres -At "$@"; }

echo "== containers"
$DC ps --format 'table {{.Name}}\t{{.Status}}\t{{.Ports}}'
echo; echo "== postgres"
psqlc -c 'select version()' -c "select current_database()" -c 'show archive_mode' -c 'show shared_buffers'
psqlc -c "select 'extensions: '||string_agg(extname||' '||extversion, ', ' order by extname) from pg_extension"
psqlc -c "select 'schemas: '||string_agg(nspname, ',' order by nspname) from pg_namespace where nspname !~ '^pg_|information_schema'"
psqlc -c "select 'public tables: '||count(*) from pg_tables where schemaname='public'"
psqlc -c "select 'applied migrations: '||count(*) from supabase_migrations.schema_migrations" 2>/dev/null || echo "applied migrations: (no ledger yet)"
echo; echo "== listening sockets (public must be only 22/80/443)"
ss -tlnp | awk 'NR>1{print $4}' | sort -u
echo; echo "== firewall"; ufw status | head -12
echo; echo "== memory / disk / load"
free -m | head -2; df -h / | tail -1; uptime
docker stats --no-stream --format '{{.Name}}  {{.MemUsage}}  cpu {{.CPUPerc}}'
echo; echo "== WAL archive"
ls /opt/vpslocalappshablon/supabase/volumes/db/wal-archive | wc -l | xargs echo "archived segments:"
