#!/usr/bin/env bash
set -euo pipefail
D=$(mktemp -d /tmp/booking-message-test.XXXXXX)
chmod 777 "$D"
run_pg() { setpriv --reuid=1000 --regid=1000 --clear-groups "$@"; }
trap 'run_pg pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
run_pg initdb -D "$D/data" -U lovable >/dev/null
run_pg pg_ctl -D "$D/data" -o "-p 54475 -k $D -c listen_addresses='127.0.0.1'" -l "$D/log" -w start >/dev/null
BOOKING_MESSAGE_TEST_PORT=54475 bun run test src/test/booking-message-billing-db.test.ts --maxWorkers=2
