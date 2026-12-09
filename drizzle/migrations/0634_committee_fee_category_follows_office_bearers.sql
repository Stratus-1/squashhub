ALTER TABLE public.club_members
  ADD COLUMN IF NOT EXISTS committee_fee_auto_at timestamptz,
  ADD COLUMN IF NOT EXISTS committee_prev_fee_category_id uuid REFERENCES public.member_fee_categories(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.club_members.committee_fee_auto_at IS 'Set when sync_committee_fee_category moved this office bearer to the Club Committee fee category; cleared when moved back.';
COMMENT ON COLUMN public.club_members.committee_prev_fee_category_id IS 'Fee category held before the automatic move to Club Committee; restored when the member leaves office or the category is switched off.';

CREATE OR REPLACE FUNCTION public._committee_fee_set(_club uuid, _member uuid, _to uuid, _reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_ctx text := coalesce(current_setting('app.fee_age_move_member', true), '');
  v_from uuid; v_now uuid; v_from_name text; v_to_name text; v_label text;
BEGIN
  SELECT fee_category_id INTO v_from FROM public.club_members WHERE id = _member AND club_id = _club FOR UPDATE;
  IF NOT FOUND OR v_from IS NOT DISTINCT FROM _to THEN RETURN false; END IF;
  BEGIN
    PERFORM set_config('app.fee_age_move_member', _member::text, true);
    UPDATE public.club_members SET fee_category_id = _to WHERE id = _member AND club_id = _club;
    PERFORM set_config('app.fee_age_move_member', v_ctx, true);
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM set_config('app.fee_age_move_member', v_ctx, true);
    RETURN false;
  END;
  SELECT fee_category_id INTO v_now FROM public.club_members WHERE id = _member;
  IF v_now IS DISTINCT FROM _to THEN RETURN false; END IF;
  SELECT name INTO v_from_name FROM public.member_fee_categories WHERE id = v_from;
  SELECT name INTO v_to_name FROM public.member_fee_categories WHERE id = _to;
  IF auth.uid() IS NOT NULL THEN
    SELECT cm.name INTO v_label FROM public.club_members cm WHERE cm.club_id = _club AND cm.user_id = auth.uid() LIMIT 1;
  END IF;
  INSERT INTO public.audit_events (club_id, actor_user_id, actor_label, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (_club, auth.uid(), COALESCE(v_label, 'Automatic'), 'club_member', _member, 'fee_category_set', _reason,
          jsonb_build_object('fee_category_id', v_from, 'fee_category', v_from_name),
          jsonb_build_object('fee_category_id', _to, 'fee_category', v_to_name));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.sync_committee_fee_category(_club uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_cat uuid; v_active boolean; v_ids uuid[]; m record; v_done int := 0;
BEGIN
  SELECT f.id, COALESCE(f.active, false) INTO v_cat, v_active
    FROM public.member_fee_categories f
   WHERE f.club_id = _club AND lower(f.name) LIKE '%committee%'
   ORDER BY COALESCE(f.active, false) DESC, f.created_at, f.id LIMIT 1;
  IF v_cat IS NULL THEN RETURN 0; END IF;

  SELECT array_remove(ARRAY[c.chairman_member_id, c.vice_chairman_member_id, c.secretary_member_id,
                            c.treasurer_member_id, c.club_captain_member_id, c.club_manager_member_id], NULL)
    INTO v_ids FROM public.clubs c WHERE c.id = _club;
  v_ids := COALESCE(v_ids, '{}'::uuid[]);

  -- Back to their own category: no longer in office, or the club switched Club Committee off.
  FOR m IN SELECT cm.id, cm.fee_category_id, cm.committee_prev_fee_category_id
             FROM public.club_members cm
            WHERE cm.club_id = _club AND cm.committee_fee_auto_at IS NOT NULL
              AND (NOT v_active OR NOT (cm.id = ANY(v_ids))) LOOP
    IF m.fee_category_id IS NOT DISTINCT FROM v_cat THEN
      IF NOT public._committee_fee_set(_club, m.id, m.committee_prev_fee_category_id,
           CASE WHEN v_active THEN 'No longer an office bearer' ELSE 'Club Committee membership type switched off' END) THEN
        CONTINUE;
      END IF;
      v_done := v_done + 1;
    END IF;
    UPDATE public.club_members SET committee_fee_auto_at = NULL, committee_prev_fee_category_id = NULL WHERE id = m.id;
  END LOOP;

  IF v_active THEN
    FOR m IN SELECT cm.id, cm.fee_category_id FROM public.club_members cm
              WHERE cm.club_id = _club AND cm.id = ANY(v_ids)
                AND cm.fee_category_id IS DISTINCT FROM v_cat
                AND cm.status::text <> 'resigned' LOOP
      IF public._committee_fee_set(_club, m.id, v_cat, 'Office bearer: Club Committee membership type') THEN
        UPDATE public.club_members
           SET committee_fee_auto_at = now(), committee_prev_fee_category_id = m.fee_category_id
         WHERE id = m.id;
        v_done := v_done + 1;
      END IF;
    END LOOP;
  END IF;
  RETURN v_done;
END $$;

CREATE OR REPLACE FUNCTION public.trg_committee_fee_from_club()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.sync_committee_fee_category(NEW.id); RETURN NULL; END $$;

CREATE OR REPLACE FUNCTION public.trg_committee_fee_from_category()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.sync_committee_fee_category(NEW.club_id); RETURN NULL; END $$;

REVOKE ALL ON FUNCTION public._committee_fee_set(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_committee_fee_category(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_committee_fee_from_club() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_committee_fee_from_category() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_committee_fee_category(uuid) TO service_role;

DROP TRIGGER IF EXISTS zz_committee_fee_from_club ON public.clubs;
CREATE TRIGGER zz_committee_fee_from_club
AFTER UPDATE OF chairman_member_id, vice_chairman_member_id, secretary_member_id,
                treasurer_member_id, club_captain_member_id, club_manager_member_id ON public.clubs
FOR EACH ROW WHEN (
  (OLD.chairman_member_id, OLD.vice_chairman_member_id, OLD.secretary_member_id,
   OLD.treasurer_member_id, OLD.club_captain_member_id, OLD.club_manager_member_id)
  IS DISTINCT FROM
  (NEW.chairman_member_id, NEW.vice_chairman_member_id, NEW.secretary_member_id,
   NEW.treasurer_member_id, NEW.club_captain_member_id, NEW.club_manager_member_id))
EXECUTE FUNCTION public.trg_committee_fee_from_club();

DROP TRIGGER IF EXISTS zz_committee_fee_from_category ON public.member_fee_categories;
CREATE TRIGGER zz_committee_fee_from_category
AFTER UPDATE OF active ON public.member_fee_categories
FOR EACH ROW WHEN (OLD.active IS DISTINCT FROM NEW.active AND lower(NEW.name) LIKE '%committee%')
EXECUTE FUNCTION public.trg_committee_fee_from_category();