ALTER TABLE public.junior_family_invites
  ADD COLUMN IF NOT EXISTS email_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS whatsapp_sent_at timestamptz;
COMMENT ON COLUMN public.junior_family_invites.email_sent_at IS 'When the family link email was sent to the parent (guards against a second send).';
COMMENT ON COLUMN public.junior_family_invites.whatsapp_sent_at IS 'When the family link WhatsApp was sent to the parent (guards against a second send).';