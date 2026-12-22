#!/usr/bin/env bash
# Disposable local PostgreSQL only; run as: nix shell nixpkgs#postgresql -c bash supabase/tests/mobile-booking-tournament-titles/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
D="$(mktemp -d /tmp/mobile-booking-tournament-titles.XXXXXX)"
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
run_pg pg_ctl -D "$D/data" -o "-p 54471 -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p 54471 -U "$PG_USER" -d postgres \
  -c "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;" \
  -v migration="${MIGRATION_SQL:-$HERE/migration.sql}" \
  -f "$HERE/test.sql"
echo 'PLAYER BOOKING TOURNAMENT TITLE TESTS PASSED'
