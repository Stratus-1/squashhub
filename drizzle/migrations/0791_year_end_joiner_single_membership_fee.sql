-- A member who joins in the final month before the club's renewal date pays one fee:
-- the full fee covering the NEXT season (raised by the joining-fee writers). The automatic
-- "Club – <category>" placeholder for the current season must not be added beside it,
-- otherwise the member is charged for a full year twice (Uitsig, Louis Kock, 23 Dec 2026).

CREATE OR REPLACE FUNCTION public.seed_member_default_fees(p_club_member_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_member       public.club_members%ROWTYPE;
  v_club_id      uuid;
  v_is_nsa_club  boolean;
  v_cat_name     text;
  v_cat_amount   numeric;
  v_due_month    int;
  v_due_day      int;
  v_today        date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  v_joined       date;
  v_renew        date;
  v_year         int := EXTRACT(year FROM (now() AT TIME ZONE 'Africa/Johannesburg'))::int;
BEGIN
  SELECT * INTO v_member FROM public.club_members WHERE id = p_club_member_id;
  IF NOT FOUND THEN RETURN; END IF; IF public.is_club_chairman(auth.uid(),v_member.club_id) AND NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RETURN; END IF;

  IF COALESCE(v_member.role::text, '') IN ('visitor','temporary') THEN RETURN; END IF;

  v_club_id := v_member.club_id;

  SELECT EXISTS (
    SELECT 1 FROM public.league_associations
    WHERE club_id = v_club_id AND abbreviation = 'NSA' AND COALESCE(active, true)
  ) INTO v_is_nsa_club;
  IF NOT v_is_nsa_club THEN RETURN; END IF;

  -- Club membership category fee only. League (NSA), national body (SSA) and
  -- other per-member pass-through fees are NOT seeded here any more; they are
  -- managed regionally/nationally and filtered down to clubs.
  IF v_member.fee_category_id IS NOT NULL THEN
    SELECT name, annual_fee, COALESCE(NULLIF(due_month,0),1), COALESCE(NULLIF(due_day,0),1)
      INTO v_cat_name, v_cat_amount, v_due_month, v_due_day
    FROM public.member_fee_categories
    WHERE id = v_member.fee_category_id AND COALESCE(active, true);
    IF FOUND AND COALESCE(v_cat_amount, 0) > 0 THEN
      -- Joined in the last month before the next renewal: the only membership fee is the
      -- one covering the next season, so no current-season fee is added.
      v_joined := COALESCE((v_member.joined_at AT TIME ZONE 'Africa/Johannesburg')::date, v_today);
      v_renew := make_date(v_year, v_due_month, 1) + (v_due_day - 1);
      IF v_renew <= v_today THEN v_renew := (v_renew + interval '1 year')::date; END IF;
      IF v_joined <= v_renew
         AND (EXTRACT(year FROM v_renew)*12 + EXTRACT(month FROM v_renew))
           - (EXTRACT(year FROM v_joined)*12 + EXTRACT(month FROM v_joined)) <= 1 THEN
        RETURN;
      END IF;

      IF NOT EXISTS (
         SELECT 1 FROM public.club_member_fee_payments f
         WHERE f.club_member_id = p_club_member_id
           AND f.fee_type = 'club'
           AND f.season_year = v_year
       ) THEN
        INSERT INTO public.club_member_fee_payments
          (club_member_id, fee_type, fee_label, amount, paid, paid_at, season_year, auto_seeded)
        VALUES
          (p_club_member_id, 'club', 'Club – ' || v_cat_name, v_cat_amount, true, now(), v_year, true)
        ON CONFLICT (club_member_id, fee_type, fee_label, season_year) DO NOTHING;
      END IF;
    END IF;
  END IF;
END;
$function$;

-- Safety net: when the full-year joining fee that covers the next season is raised, an
-- automatic placeholder of the season just ending is replaced by it, together with the
-- placeholder's own ledger lines, so nothing stays in income or in what the member owes.
CREATE OR REPLACE FUNCTION public.replace_auto_seeded_membership_fee()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_ids uuid[];
BEGIN
  IF NEW.fee_type = 'club' AND NOT COALESCE(NEW.auto_seeded, false) THEN
    SELECT array_agg(f.id) INTO v_ids
      FROM public.club_member_fee_payments f
     WHERE f.club_member_id = NEW.club_member_id
       AND f.fee_type = 'club'
       AND f.id <> NEW.id
       AND f.auto_seeded = true
       AND (f.season_year = NEW.season_year
            OR (f.season_year = NEW.season_year - 1
                AND NEW.fee_label LIKE '%(covers next season)'));
    IF v_ids IS NOT NULL THEN
      DELETE FROM public.club_journal_entries j
       WHERE j.fee_payment_id = ANY(v_ids) AND j.description LIKE 'Fee raised:%';
      DELETE FROM public.club_member_fee_payments f WHERE f.id = ANY(v_ids);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
