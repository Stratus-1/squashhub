#!/usr/bin/env bash
set -euo pipefail
: "${STANDARD_RATING_TEST_DATABASE_URL:?Use a disposable local PostgreSQL database only}"
psql "$STANDARD_RATING_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/standard-score-rating/setup.sql \
  -f drizzle/migrations/0562_rating_skip_forfeits.sql \
  -f "${STANDARD_RATING_MIGRATION:-drizzle/migrations/0575_standard_score_based_ratings.sql}" \
  -f supabase/tests/standard-score-rating/test.sql