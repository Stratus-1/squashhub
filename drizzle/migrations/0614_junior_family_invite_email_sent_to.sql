ALTER TABLE public.junior_family_invites ADD COLUMN IF NOT EXISTS email_sent_to text;
COMMENT ON COLUMN public.junior_family_invites.email_sent_to IS 'Address the private family link was emailed to (set by the sender only). Proof of email ownership for the family login; parent_email is editable by the link holder and must never be used for that.';

UPDATE public.junior_family_invites i
   SET email_sent_to = lower(i.parent_email)
 WHERE i.email_sent_at IS NOT NULL AND i.email_sent_to IS NULL AND i.parent_email IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.email_send_log l
                WHERE lower(l.recipient_email) = lower(i.parent_email)
                  AND l.created_at BETWEEN i.email_sent_at - interval '5 minutes' AND i.email_sent_at + interval '5 minutes');