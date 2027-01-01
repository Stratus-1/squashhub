CREATE OR REPLACE FUNCTION public.club_member_league_interest(_club_id uuid)
RETURNS TABLE(club_member_id uuid, season integer, answer text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE target integer := public.league_interest_target_season();
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_platform_admin(auth.uid()) OR public.is_club_admin_or_permitted(auth.uid(), _club_id, 'members.view') OR public.has_club_permission(auth.uid(), _club_id, 'leagues')) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT cm.id, target,
    CASE WHEN cm.league_interest_response_season IS DISTINCT FROM target THEN 'unanswered'
         WHEN coalesce(cm.league_interest_season, 0) >= target THEN 'yes' ELSE 'no' END
  FROM public.club_members cm WHERE cm.club_id = _club_id ORDER BY cm.id;
END $$;
REVOKE ALL ON FUNCTION public.club_member_league_interest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_member_league_interest(uuid) TO authenticated;