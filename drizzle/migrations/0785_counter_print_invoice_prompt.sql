ALTER TABLE public.club_bar_settings ADD COLUMN IF NOT EXISTS counter_receipt_prompt boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.club_bar_settings.counter_receipt_prompt IS 'Counter mode asks "Do you want to print an invoice?" after a tab is paid. Off by default.';

INSERT INTO public.club_bar_settings (club_id, counter_receipt_prompt)
VALUES ('ec323faa-9b1f-4603-9b30-a0db787ada99', true)
ON CONFLICT (club_id) DO UPDATE SET counter_receipt_prompt = true;

CREATE OR REPLACE FUNCTION public.bar_counter_receipt_prompt(_token uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE((
    SELECT bs.counter_receipt_prompt
      FROM public.bar_counter_sessions s
      JOIN public.bar_counter_devices d ON d.id = s.device_id AND d.club_id = s.club_id
      JOIN public.club_bar_settings bs ON bs.club_id = s.club_id
     WHERE s.token = _token AND s.revoked_at IS NULL AND s.expires_at > now() AND d.active
     LIMIT 1), false);
$$;
REVOKE ALL ON FUNCTION public.bar_counter_receipt_prompt(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bar_counter_receipt_prompt(uuid) TO anon, authenticated;