-- Transaction-only regression: all fixture/member/rating changes roll back.
BEGIN;
DO $$
DECLARE c uuid; w uuid; l uuid; wr integer; lr integer; oldw numeric; oldl numeric; test_source_id uuid := gen_random_uuid(); moved boolean;
BEGIN
  SELECT id INTO c FROM public.clubs WHERE subdomain = 'riverside';
  SELECT cm.id, cm.ladder_position INTO l, lr FROM public.club_members cm
    JOIN public.club_member_ratings r ON r.club_member_id=cm.id
    WHERE cm.club_id=c AND cm.ladder_position>0 AND lower(cm.gender) IN ('male','men','m') AND public.is_rankable_member(cm.id)
    ORDER BY cm.ladder_position LIMIT 1;
  SELECT cm.id, cm.ladder_position INTO w, wr FROM public.club_members cm
    JOIN public.club_member_ratings r ON r.club_member_id=cm.id
    WHERE cm.club_id=c AND cm.ladder_position>lr AND lower(cm.gender) IN ('male','men','m') AND public.is_rankable_member(cm.id)
    ORDER BY cm.ladder_position LIMIT 1;
  IF w IS NULL OR l IS NULL THEN RAISE EXCEPTION 'Missing ranked regression participants'; END IF;
  UPDATE public.ladder_configs SET active_only=false, rating_enabled=true, challenge_approval='auto', game_effects=jsonb_build_object('challenge','position','tournament_singles','none','tournament_doubles','none','club_league_singles','none','club_league_doubles','none','system_league_singles','none','system_league_doubles','none') WHERE club_id=c;
  oldw := public._ladder_rating_of(c,w); oldl := public._ladder_rating_of(c,l);
  moved := public.apply_ladder_result(c,l,w,'insert','challenge',gen_random_uuid());
  IF moved OR public._ladder_rating_of(c,w)<>oldw OR public._ladder_rating_of(c,l)<>oldl
    OR (SELECT ladder_position FROM public.club_members WHERE id=w) IS DISTINCT FROM wr THEN
    RAISE EXCEPTION 'Losing challenger must stay in place with no rating adjustment';
  END IF;
  moved := public.apply_ladder_result(c,w,l,'insert','challenge',test_source_id);
  IF NOT moved OR public._ladder_rating_of(c,w)<>round(oldl+0.1,2)
    OR public._ladder_rating_of(c,l)<>oldl
    OR (SELECT ladder_position FROM public.club_members WHERE id=w) IS DISTINCT FROM lr THEN
    RAISE EXCEPTION 'Upset winner must take position and rating exactly defeated rating + 0.1';
  END IF;
  PERFORM public._ladder_position_rating_adjust(c,w,'challenge',test_source_id);
  IF (SELECT count(*) FROM public.club_member_rating_history WHERE club_member_id=w AND source_id=test_source_id AND source='position_adjustment')<>1 THEN
    RAISE EXCEPTION 'Duplicate position adjustment';
  END IF;
  RAISE NOTICE 'PASS: upset +0.1, loser unchanged, losing challenger unchanged, one audited adjustment';
END $$;
ROLLBACK;
