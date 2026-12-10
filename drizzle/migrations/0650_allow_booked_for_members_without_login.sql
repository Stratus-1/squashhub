ALTER TABLE public.bookings DROP CONSTRAINT bookings_source_user_chk;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_source_user_chk CHECK (
  user_id IS NOT NULL
  OR source <> 'squashhub'
  OR (club_member_id IS NOT NULL AND booked_by_member_id IS NOT NULL)
);
COMMENT ON CONSTRAINT bookings_source_user_chk ON public.bookings IS 'SquashHub bookings require a player login, except authorised on-behalf bookings whose player membership and booker are validated by guard_booked_for_member.';