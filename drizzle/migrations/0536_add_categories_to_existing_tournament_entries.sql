CREATE FUNCTION pg_temp.fx_swap(d text, a text, b text) RETURNS text LANGUAGE plpgsql AS $f$
BEGIN
  IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN
    RAISE EXCEPTION 'expected fragment not found exactly once: %', left(a, 80);
  END IF;
  RETURN replace(d, a, b);
END $f$;

DO $mig$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.respond_tournament_invite_public'::regproc);

  d := pg_temp.fx_swap(d,
    $x$  IF COALESCE(v_reg.fee_paid_cents, 0) > 0 AND v_reg.fee_payment_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.club_member_fee_payments f WHERE f.id = v_reg.fee_payment_id AND f.paid) THEN$x$,
    $x$  IF v_reg.confirmed_at IS NULL
     AND COALESCE(v_reg.fee_paid_cents, 0) > 0 AND v_reg.fee_payment_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.club_member_fee_payments f WHERE f.id = v_reg.fee_payment_id AND f.paid) THEN$x$);

  d := pg_temp.fx_swap(d,
    $x$    IF COALESCE(array_length(v_choices, 1), 0) = 0 THEN
      RAISE EXCEPTION 'Please choose at least one division you are eligible for';
    END IF;
    UPDATE public.club_champs_registrations SET division_choices = v_choices WHERE id = v_reg.id;$x$,
    $x$    IF COALESCE(array_length(v_choices, 1), 0) = 0 THEN
      RAISE EXCEPTION 'Please choose at least one division you are eligible for';
    END IF;
    -- An existing self-service entry may add categories through its link, never remove them.
    IF v_reg.confirmed_at IS NOT NULL THEN
      SELECT array_agg(DISTINCT x ORDER BY x)
        INTO v_choices
        FROM unnest(COALESCE(v_reg.division_choices, '{}'::int[]) || COALESCE(v_choices, '{}'::int[])) AS x;
    END IF;
    UPDATE public.club_champs_registrations SET division_choices = v_choices WHERE id = v_reg.id;$x$);

  EXECUTE d;
END $mig$;
DROP FUNCTION pg_temp.fx_swap(text, text, text);