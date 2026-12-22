-- Keep verified member-number sign-in and every shared booking check.
DO $migration$
DECLARE d text; a text;
BEGIN
  d := pg_get_functiondef('public.court_qr_booking_book(uuid,integer,date,time without time zone,uuid)'::regprocedure);
  a := $anchor$  -- An ordinary booking belongs to the member's own login (bookings_source_user_chk).
  IF NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.id = ctx.o_member AND m.user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Your SquashHub login is not activated yet, so a court cannot be booked in your name here. Please activate it from your invitation email or ask the club for help.';
  END IF;
$anchor$;
  IF strpos(d,a)=0 THEN RAISE EXCEPTION 'Unexpected QR activation guard'; END IF;
  EXECUTE replace(d,a,'');

  d := pg_get_functiondef('public.mobile_booking_create(text,uuid,uuid,integer,date,time without time zone,integer,uuid,boolean,boolean,text,text)'::regprocedure);
  a := 'INSERT INTO public.bookings (club_id,court_id,user_id,club_member_id,date';
  IF strpos(d,a)=0 THEN RAISE EXCEPTION 'Unexpected booking insert columns'; END IF;
  d := replace(d,a,'INSERT INTO public.bookings (club_id,court_id,user_id,club_member_id,booked_by_member_id,date');
  a := $anchor$NULLIF(v_ready->>'memberUserId','')::uuid,p_member_id,p_date$anchor$;
  IF strpos(d,a)=0 THEN RAISE EXCEPTION 'Unexpected booking insert member'; END IF;
  -- The existing constraint accepts a member-owned booking with a member booker.
  -- No invented login, different source, or rule bypass is needed.
  EXECUTE replace(d,a,$replacement$NULLIF(v_ready->>'memberUserId','')::uuid,p_member_id,CASE WHEN NULLIF(v_ready->>'memberUserId','') IS NULL THEN p_member_id END,p_date$replacement$);

  d := pg_get_functiondef('public.court_qr_booking_day(uuid,date)'::regprocedure);
  a := $anchor$), '{}'::jsonb));$anchor$;
  IF strpos(d,a)=0 THEN RAISE EXCEPTION 'Unexpected QR day response'; END IF;
  EXECUTE replace(d,a,$replacement$), '{}'::jsonb))
    || jsonb_build_object('account', (
      SELECT jsonb_build_object('balance', -g.current_owing,
        'availableToSpend', g.allowance - g.current_owing,
        'bookingAllowed', COALESCE((public.mobile_booking_balance_gate(ctx.o_club, ctx.o_member)->>'allowed')::boolean, false),
        'currency', COALESCE(NULLIF(c.currency_code,''),'ZAR'))
      FROM public.member_account_gate(ctx.o_member, 0) g
      JOIN public.clubs c ON c.id = ctx.o_club
    ));$replacement$);
END;
$migration$;
