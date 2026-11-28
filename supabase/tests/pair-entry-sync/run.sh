#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HERE/../../.."
SQL_FILES=("$@")
if [ ${#SQL_FILES[@]} -eq 0 ]; then
  SQL_FILES=("$ROOT/drizzle/migrations/0411_pair_syncs_partner_categories.sql")
fi
D="$(mktemp -d)"
chmod 777 "$D"
trap 'setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
setpriv --reuid=1000 --regid=1000 --clear-groups initdb -D "$D/data" -U lovable >/dev/null
setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -o "-p 54433 -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p 54433 -U lovable -d postgres)
"${P[@]}" -f "$HERE/stubs.sql"
for SQL in "${SQL_FILES[@]}"; do "${P[@]}" -f "$SQL"; done
"${P[@]}" -f "$HERE/test.sql"
echo 'PAIR ENTRY SYNC DATABASE TESTS PASSED'
