ALTER TABLE public.club_secrets
  ADD COLUMN IF NOT EXISTS smtp_hourly_limit integer
  CONSTRAINT club_secrets_smtp_hourly_limit_nonneg CHECK (smtp_hourly_limit IS NULL OR smtp_hourly_limit >= 0);
COMMENT ON COLUMN public.club_secrets.smtp_hourly_limit IS 'Club mailbox emails per hour: NULL = automatic by mail provider, 0 = no limit, N = at most N per hour (overflow goes via the platform sender).';