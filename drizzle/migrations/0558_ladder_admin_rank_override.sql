ALTER TABLE public.club_members ADD COLUMN IF NOT EXISTS ladder_admin_status text
  CONSTRAINT club_members_ladder_admin_status_chk CHECK (ladder_admin_status IN ('ranked','unranked'));
COMMENT ON COLUMN public.club_members.ladder_admin_status IS 'Admin ladder override: ranked = keep on ladder without recent competition, unranked = stay off until an admin ranks again; NULL = automatic rule.';
DO $$ BEGIN
  IF NOT has_table_privilege('authenticated','public.club_members','SELECT') THEN
    GRANT SELECT (ladder_admin_status) ON public.club_members TO authenticated;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_active_competition_ladder()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.role='visitor' THEN RETURN NEW; END IF;
 IF NEW.ladder_admin_status='unranked' THEN NEW.ladder_position:=NULL; NEW.ranking_points:=0; RETURN NEW; END IF;
 IF NEW.ladder_admin_status='ranked' THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=NEW.club_id AND active_only) THEN RETURN NEW; END IF;
 IF public._member_recent_competition_count(NEW.id)=0 THEN NEW.ladder_position:=NULL; NEW.ranking_points:=0; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.guard_recent_competition_challenge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mid uuid; st text;
BEGIN
 FOREACH mid IN ARRAY ARRAY[NEW.challenger_member_id,NEW.opponent_member_id] LOOP
  IF mid IS NULL THEN CONTINUE; END IF;
  SELECT ladder_admin_status INTO st FROM public.club_members WHERE id=mid;
  IF st='unranked' THEN RAISE EXCEPTION 'This player has been taken off the ladder by a club admin'; END IF;
  IF st='ranked' THEN CONTINUE; END IF;
  IF EXISTS(SELECT 1 FROM public.ladder_configs WHERE club_id=NEW.club_id AND active_only)
     AND NOT EXISTS(SELECT 1 FROM public._club_recent_competition_activity(NEW.club_id) a WHERE a.club_member_id=mid AND a.results>0) THEN
   RAISE EXCEPTION 'Ranked ladder play requires a completed league or tournament game in the past 12 months';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;

DO $$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef(oid) INTO v_def FROM pg_proc WHERE proname='refresh_recent_competition_ladder' AND pronamespace='public'::regnamespace;
  IF position('ladder_admin_status' in v_def) = 0 THEN
    v_new := replace(v_def, 'OR member_row.ladder_position IS NOT NULL THEN CONTINUE', 'OR member_row.ladder_position IS NOT NULL OR member_row.ladder_admin_status=''unranked'' THEN CONTINUE');
    IF v_new = v_def THEN RAISE EXCEPTION 'Could not patch refresh_recent_competition_ladder'; END IF;
    EXECUTE v_new;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.ladder_admin_set_ranked(_club_id uuid, _member_id uuid, _ranked boolean, _position integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.club_members%ROWTYPE; mixed boolean; fem boolean; v_max int; v_pos int;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_club_admin(auth.uid(), _club_id) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only club admins can change who is ranked on the ladder';
  END IF;
  SELECT COALESCE(mixed_ladder_enabled,false) INTO mixed FROM public.clubs WHERE id=_club_id FOR UPDATE;
  SELECT * INTO m FROM public.club_members WHERE id=_member_id AND club_id=_club_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Player is not in this club'; END IF;
  IF m.role='visitor' OR m.status='resigned' THEN RAISE EXCEPTION 'Visitors and resigned members cannot be on the ladder'; END IF;
  fem := lower(coalesce(m.gender,'')) IN ('female','ladies','f');
  PERFORM set_config('app.ladder_change_source','admin_reorder',true);

  IF _ranked THEN
    IF m.ladder_position IS NOT NULL THEN
      UPDATE public.club_members SET ladder_admin_status='ranked' WHERE id=_member_id;
      v_pos := m.ladder_position;
    ELSE
      SELECT COALESCE(max(cm.ladder_position),0) INTO v_max FROM public.club_members cm
       WHERE cm.club_id=_club_id AND cm.status<>'resigned' AND cm.role<>'visitor'
         AND (mixed OR (lower(coalesce(cm.gender,'')) IN ('female','ladies','f'))=fem);
      v_pos := CASE WHEN _position IS NULL OR _position < 1 OR _position > v_max THEN v_max + 1 ELSE _position END;
      IF v_pos <= v_max THEN
        UPDATE public.club_members cm SET ladder_position = cm.ladder_position + 1
         WHERE cm.club_id=_club_id AND cm.ladder_position >= v_pos AND cm.id<>_member_id
           AND (mixed OR (lower(coalesce(cm.gender,'')) IN ('female','ladies','f'))=fem);
      END IF;
      UPDATE public.club_members SET ladder_admin_status='ranked', ladder_position=v_pos WHERE id=_member_id;
    END IF;
  ELSE
    UPDATE public.club_members SET ladder_admin_status='unranked', ladder_position=NULL, ranking_points=0 WHERE id=_member_id;
    IF m.ladder_position IS NOT NULL THEN
      UPDATE public.club_members cm SET ladder_position = cm.ladder_position - 1
       WHERE cm.club_id=_club_id AND cm.ladder_position > m.ladder_position
         AND (mixed OR (lower(coalesce(cm.gender,'')) IN ('female','ladies','f'))=fem);
    END IF;
    v_pos := NULL;
  END IF;

  INSERT INTO public.audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason, before_data, after_data)
  VALUES (_club_id, auth.uid(), 'club_member', _member_id, CASE WHEN _ranked THEN 'ladder_admin_ranked' ELSE 'ladder_admin_unranked' END,
          'Admin ladder override',
          jsonb_build_object('ladder_position', m.ladder_position, 'ranking_points', m.ranking_points, 'ladder_admin_status', m.ladder_admin_status),
          jsonb_build_object('ladder_position', v_pos, 'ladder_admin_status', CASE WHEN _ranked THEN 'ranked' ELSE 'unranked' END));
  RETURN v_pos;
END $$;
REVOKE ALL ON FUNCTION public.ladder_admin_set_ranked(uuid, uuid, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ladder_admin_set_ranked(uuid, uuid, boolean, integer) TO authenticated, service_role;