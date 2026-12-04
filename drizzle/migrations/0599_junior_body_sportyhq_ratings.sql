CREATE OR REPLACE FUNCTION public.junior_ratings_for(_org_id uuid)
RETURNS TABLE(member_id uuid, rating numeric, rating_confidence numeric, matches_all_time integer, fetched_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  IF _org_id IS NULL THEN RAISE EXCEPTION 'Junior body required' USING ERRCODE = '22023'; END IF;
  IF NOT (public.is_platform_admin(uid) OR public.is_national_admin(uid) OR public.federation_can_manage_org(uid, _org_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT cm.id, sp.rating::numeric, sp.rating_confidence::numeric, sp.matches_all_time::int, sp.fetched_at
  FROM public.club_members cm
  CROSS JOIN LATERAL (
    SELECT p.rating, p.rating_confidence, p.matches_all_time, p.fetched_at
    FROM public.sportyhq_profiles p
    WHERE p.rating IS NOT NULL
      AND (p.club_member_id = cm.id OR (cm.person_id IS NOT NULL AND p.person_id = cm.person_id))
    ORDER BY p.fetched_at DESC NULLS LAST
    LIMIT 1
  ) sp
  WHERE cm.status = 'active' AND cm.role <> 'visitor'
    AND cm.club_id IN (SELECT g.club_id FROM public.org_grouping_club_ids(_org_id) g);
END $$;

REVOKE EXECUTE ON FUNCTION public.junior_ratings_for(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.junior_ratings_for(uuid) TO authenticated, service_role;