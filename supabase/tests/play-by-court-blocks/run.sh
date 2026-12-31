#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PGBIN="/nix/store/3480mhyhc4fzfja456k38yj2z9hg42ix-postgresql-18.7/bin"
export PATH="$PGBIN:$PATH"
D="$(mktemp -d)"
chmod 777 "$D"
trap 'setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
setpriv --reuid=1000 --regid=1000 --clear-groups initdb -D "$D/data" -U lovable >/dev/null
setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -o "-p 54454 -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p 54454 -U lovable -d postgres)
"${P[@]}" -f "$HERE/setup.sql"
"${P[@]}" -f "$HERE/server-function.sql"
"${P[@]}" -f "$HERE/test.sql"
"${P[@]}" -c "TRUNCATE bookings; UPDATE club_champs_matches SET booking_id=null;"
"${P[@]}" -f "$HERE/setup-fee-holds.sql"
"${P[@]}" -f "$HERE/fee-setup.sql"
"${P[@]}" -f "$HERE/free-block-fees.sql"
"${P[@]}" -f "$HERE/fee-test.sql"
echo "PLAY-BY COURT BLOCK AND FREE-LIGHT TESTS PASSED"
