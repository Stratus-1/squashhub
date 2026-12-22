#!/usr/bin/env bash
# Disposable local PostgreSQL only; run as: nix shell nixpkgs#postgresql -c bash supabase/tests/mobile-light-stop/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
D="$(mktemp -d /tmp/mobile-light-stop.XXXXXX)"
chmod 777 "$D"
if command -v setpriv >/dev/null 2>&1; then
  run_pg() { setpriv --reuid=1000 --regid=1000 --clear-groups "$@"; }
  PG_USER=lovable
else
  run_pg() { "$@"; }
  PG_USER="$(id -un)"
fi
trap 'run_pg pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
run_pg initdb -D "$D/data" -U "$PG_USER" >/dev/null
run_pg pg_ctl -D "$D/data" -o "-p 54469 -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p 54469 -U "$PG_USER" -d postgres \
  -c "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;" \
  -v migration="${MIGRATION_SQL:-$ROOT/supabase/migrations/20261222010000_mobile_booking_light_stop_context.sql}" \
  -f "$HERE/test.sql"
echo 'PLAYER LIGHT STOP TESTS PASSED'
