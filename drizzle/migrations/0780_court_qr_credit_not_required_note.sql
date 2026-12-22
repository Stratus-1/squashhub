-- External court booking page: tell the signed-in member when he may book without credit.
-- Mirrors the existing exemption in mobile_booking_balance_gate (no minimum for his membership type,
-- or free court lights); it reports that decision and never changes who may book.
DO $migration$
DECLARE d text; a text;
BEGIN
  d := pg_get_functiondef('public.court_qr_booking_day(uuid,date)'::regprocedure);
  IF strpos(d, 'creditRequired') > 0 THEN RAISE EXCEPTION 'QR day response already reports creditRequired'; END IF;
  a := $anchor$'currency', COALESCE(NULLIF(c.currency_code,''),'ZAR'))$anchor$;
  IF strpos(d, a) = 0 OR strpos(d, a) <> length(d) - strpos(reverse(d), reverse(a)) - length(a) + 2 THEN
    RAISE EXCEPTION 'Unexpected QR day account response';
  END IF;
  EXECUTE replace(d, a, $replacement$'currency', COALESCE(NULLIF(c.currency_code,''),'ZAR'),
        'freeLights', COALESCE(public.member_free_lights(ctx.o_member), false),
        'creditRequired', NOT ((public._club_booking_rules(c, ctx.o_member)).min_booking_balance IS NULL
          OR COALESCE(public.member_free_lights(ctx.o_member), false)))$replacement$);
END;
$migration$;
