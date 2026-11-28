#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HERE/../../.."
SQL_FILES=("$@")
if [ ${#SQL_FILES[@]} -eq 0 ]; then
  mapfile -t SQL_FILES < <(rg -l 'CREATE OR REPLACE FUNCTION public\._tournament_entry_pilot|CREATE OR REPLACE FUNCTION public\.guard_tournament_entry_candidate' "$ROOT/drizzle/migrations" -g '*.sql' | sort)
fi
test ${#SQL_FILES[@]} -gt 0
D="$(mktemp -d)"
chmod 777 "$D"
trap 'setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
setpriv --reuid=1000 --regid=1000 --clear-groups initdb -D "$D/data" -U lovable >/dev/null
setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -o "-p 54432 -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p 54432 -U lovable -d postgres)
"${P[@]}" -f "$HERE/stubs.sql"
for SQL in "${SQL_FILES[@]}"; do "${P[@]}" -f "$SQL"; done
"${P[@]}" -f "$HERE/test.sql"
echo 'ENTRY SAFEGUARD DATABASE TESTS PASSED'