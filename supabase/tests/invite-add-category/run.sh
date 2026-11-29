#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HERE/../../.."
D="$(mktemp -d)"
chmod 777 "$D"
trap 'setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
setpriv --reuid=1000 --regid=1000 --clear-groups initdb -D "$D/data" -U lovable >/dev/null
setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -o "-p 54434 -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p 54434 -U lovable -d postgres)
"${P[@]}" -f "$HERE/stubs.sql"
"${P[@]}" -f "$ROOT/drizzle/migrations/0431_hold_unentered_tournament_payments_apply.sql"
"${P[@]}" -f "$ROOT/drizzle/migrations/0465_invite_reply_uses_package_fee.sql"
if [ "$#" -gt 0 ]; then
  for SQL in "$@"; do "${P[@]}" -f "$SQL"; done
fi
"${P[@]}" -f "$HERE/test.sql"
echo 'INVITE ADD CATEGORY DATABASE TESTS PASSED'
