ALTER TABLE public.light_sessions
  ADD COLUMN opponent_fee_per_hour numeric CHECK (opponent_fee_per_hour IS NULL OR opponent_fee_per_hour >= 0);

COMMENT ON COLUMN public.light_sessions.opponent_fee_per_hour IS 'Opponent hourly light rate captured when the session starts; shared games charge each player half at his own rate.';
COMMENT ON FUNCTION public.booking_light_fee_per_hour(uuid, uuid) IS 'Hourly light rate for the supplied payer membership type and booking period; NULL payer uses the booker. Service-role only.';