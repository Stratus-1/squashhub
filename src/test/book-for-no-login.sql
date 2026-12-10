-- Run against Lovable Cloud; bookings and all queued notices roll back.
BEGIN;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
DO $$
DECLARE
  booker public.club_members;
  target public.club_members;
  saved public.bookings;
  slot record;
  refused boolean := false;
BEGIN
  SELECT m.* INTO STRICT booker FROM public.club_members m
  JOIN public.clubs c ON c.id=m.club_id
  WHERE c.subdomain='csi' AND m.user_id='b7847c0e-d897-4e25-823a-e00d19f8e42a' AND m.status='active'
  ORDER BY m.id LIMIT 1;
  PERFORM set_config('request.jwt.claim.sub',booker.user_id::text,true);
  SELECT * INTO STRICT target FROM public.club_members
  WHERE club_id=booker.club_id AND status='active' AND user_id IS NULL
  ORDER BY id LIMIT 1;
  SELECT c.id AS court_id, d::date AS day, t::time AS starts,
    (t+interval '45 minutes')::time AS ends INTO STRICT slot
  FROM public.courts c
  CROSS JOIN generate_series(current_date+1,current_date+3,interval '1 day') d
  CROSS JOIN generate_series(timestamp '2000-01-01 08:00',timestamp '2000-01-01 15:00',interval '45 minutes') t
  WHERE c.club_id=booker.club_id AND c.active
    AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.court_id=c.id
      AND b.date=d::date AND b.status='active'
      AND b.start_time<(t+interval '45 minutes')::time AND b.end_time>t::time)
  ORDER BY d,t,c.id LIMIT 1;
  INSERT INTO public.bookings(court_id,club_id,user_id,club_member_id,booked_by_member_id,date,start_time,end_time,source,is_friendly)
  VALUES(slot.court_id,booker.club_id,auth.uid(),target.id,booker.id,slot.day,slot.starts,slot.ends,'squashhub',true)
  RETURNING * INTO saved;
  IF saved.user_id IS NOT NULL OR saved.club_member_id<>target.id OR saved.booked_by_member_id<>booker.id THEN
    RAISE EXCEPTION 'Booking incorrectly attributed to the person booking';
  END IF;
  -- A forged booker must still be rejected by the existing insert guard.
  BEGIN
    INSERT INTO public.bookings(court_id,club_id,user_id,club_member_id,booked_by_member_id,date,start_time,end_time,source,is_friendly)
    VALUES(slot.court_id,booker.club_id,auth.uid(),target.id,target.id,slot.day,slot.starts,slot.ends,'squashhub',true);
  EXCEPTION WHEN insufficient_privilege THEN refused:=true;
  END;
  IF NOT refused THEN RAISE EXCEPTION 'Forged booker accepted'; END IF;
  RAISE NOTICE 'PASS: member without login saved with correct attribution; forged booker rejected';
END $$;
ROLLBACK;