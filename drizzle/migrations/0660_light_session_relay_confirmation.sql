ALTER TABLE public.light_sessions
  ADD COLUMN IF NOT EXISTS relay_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS relay_retry_count integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.light_sessions.relay_confirmed_at IS 'When the relay itself reported its output on; the sweep re-sends switch-on each minute until set.';
COMMENT ON COLUMN public.light_sessions.relay_retry_count IS 'Number of switch-on re-sends by the sweep before the relay confirmed.';

-- Sessions that ended before this check existed are not open questions.
UPDATE public.light_sessions SET relay_confirmed_at = started_at WHERE status <> 'active' AND relay_confirmed_at IS NULL;