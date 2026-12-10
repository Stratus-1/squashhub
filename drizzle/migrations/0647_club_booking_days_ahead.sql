ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS booking_days_ahead integer NOT NULL DEFAULT 7;
ALTER TABLE public.clubs ADD CONSTRAINT clubs_booking_days_ahead_range CHECK (booking_days_ahead BETWEEN 1 AND 60);
COMMENT ON COLUMN public.clubs.booking_days_ahead IS 'How many days (today included) members can see and book on the court booking screen. Default 7.';