ALTER TABLE public.club_iot_alert_settings
  ADD COLUMN notify_email boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_sms boolean NOT NULL DEFAULT false,
  ADD COLUMN notify_whatsapp boolean NOT NULL DEFAULT false;