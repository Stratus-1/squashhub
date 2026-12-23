REVOKE ALL ON public.booking_message_charges FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.booking_message_charges TO service_role;