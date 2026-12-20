ALTER TABLE public.club_iot_alert_settings
  ADD COLUMN IF NOT EXISTS shelly_key_rejected_since timestamptz,
  ADD COLUMN IF NOT EXISTS shelly_key_alert_sent_at timestamptz;

COMMENT ON COLUMN public.club_iot_alert_settings.shelly_key_rejected_since IS 'Set by iot-connectivity-monitor when Shelly Cloud answers 401 for the club key; cleared when a status read succeeds.';
COMMENT ON COLUMN public.club_iot_alert_settings.shelly_key_alert_sent_at IS 'When the one "Shelly key needs updating" alert went out for the current rejection.';