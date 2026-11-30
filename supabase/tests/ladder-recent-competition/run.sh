#!/usr/bin/env bash
set -euo pipefail
: "${LADDER_RECENT_TEST_DATABASE_URL:?Use a disposable local PostgreSQL database only}"
psql "$LADDER_RECENT_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/ladder-recent-competition/setup.sql \
  -f drizzle/migrations/0551_ladder_recent_competition_eligibility.sql \
  -f drizzle/migrations/0552_ladder_competition_entry_and_challenge_guard.sql \
  -f drizzle/migrations/0553_ladder_recent_entry_allows_unranked_members.sql \
  -f drizzle/migrations/0554_ladder_recent_member_guard_lookup.sql \
  -f supabase/tests/ladder-recent-competition/test.sql