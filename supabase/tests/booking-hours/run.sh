#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
D="$(mktemp -d /tmp/booking-hours.XXXXXX)"
chmod 777 "$D"
# Explicit disposable Unix-socket cluster. Never inherit the Cloud connection.
PORT=55466
cleanup() {
  setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$D"
}
trap cleanup EXIT
setpriv --reuid=1000 --regid=1000 --clear-groups initdb -D "$D/data" -U lovable >/dev/null
setpriv --reuid=1000 --regid=1000 --clear-groups pg_ctl -D "$D/data" -o "-p $PORT -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
cd "$ROOT"
BOOKING_HOURS_TEST_SOCKET="$D" BOOKING_HOURS_TEST_PORT="$PORT" bun run test -- src/test/booking-hours-db.test.ts --maxWorkers=2
