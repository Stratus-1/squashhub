REVOKE ALL ON public.member_signup_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.member_signup_codes TO service_role;