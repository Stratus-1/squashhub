ALTER TABLE public.club_bar_settings
  ADD COLUMN IF NOT EXISTS open_tab_reminder_hour smallint NOT NULL DEFAULT 9 CHECK (open_tab_reminder_hour BETWEEN 0 AND 23),
  ADD COLUMN IF NOT EXISTS open_tab_reminder_every_days smallint NOT NULL DEFAULT 3 CHECK (open_tab_reminder_every_days BETWEEN 1 AND 30),
  ADD COLUMN IF NOT EXISTS open_tab_reminder_max smallint NOT NULL DEFAULT 3 CHECK (open_tab_reminder_max BETWEEN 1 AND 10);
COMMENT ON COLUMN public.club_bar_settings.open_tab_reminder_hour IS 'Johannesburg hour (0-23) at which open-tab reminders are sent';