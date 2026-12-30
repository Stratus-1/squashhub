#!/usr/bin/env bash
# Disposable local PostgreSQL only; never a hosted connection or a real secret.
# Run as: bash supabase/tests/mobile-home-preferences/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
D="$(mktemp -d /tmp/mobile-home-prefs.XXXXXX)"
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
# The existing scope check, taken unchanged from the migration that created it.
awk '/^CREATE (OR REPLACE )?FUNCTION public\.mobile_player_question_scope/{on=1} on{print} on&&/^\$function\$;/{exit}' \
  "$ROOT/drizzle/migrations/0818_mobile_player_questions_profile_bridge.sql" > "$D/scope.sql"
test -s "$D/scope.sql"
psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p 54471 -U "$PG_USER" -d postgres \
  -c "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;" \
  -v scope="$D/scope.sql" \
  -v migration="${MIGRATION_SQL:-$ROOT/drizzle/migrations/0825_mobile_player_home_preferences.sql}" \
  -f "$HERE/test.sql"
echo 'PLAYER HOME PREFERENCES TESTS PASSED'
