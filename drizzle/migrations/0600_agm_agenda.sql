ALTER TABLE public.agm_ballots ADD COLUMN IF NOT EXISTS agenda jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.agm_update_agenda(p_ballot_id uuid, p_agenda jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b agm_ballots; a jsonb := coalesce(p_agenda, '[]'::jsonb); it jsonb; clean jsonb := '[]'::jsonb; seen text[] := '{}';
BEGIN
  SELECT * INTO b FROM agm_ballots WHERE id = p_ballot_id;
  IF b.id IS NULL OR NOT public.can_manage_agm(auth.uid(), b.club_id) THEN RAISE EXCEPTION 'Not authorised'; END IF;
  IF b.status NOT IN ('draft','open') THEN RAISE EXCEPTION 'This AGM is closed; its agenda can no longer be changed'; END IF;
  IF jsonb_typeof(a) <> 'array' THEN RAISE EXCEPTION 'Invalid agenda'; END IF;
  IF jsonb_array_length(a) > 40 THEN RAISE EXCEPTION 'An agenda can have at most 40 points'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(a) LOOP
    IF jsonb_typeof(it) <> 'object' OR coalesce(trim(it->>'id'),'') = '' OR length(it->>'id') > 64 THEN RAISE EXCEPTION 'Invalid agenda point'; END IF;
    IF (it->>'id') = ANY(seen) THEN RAISE EXCEPTION 'Invalid agenda point'; END IF;
    seen := seen || (it->>'id');
    IF coalesce(trim(it->>'title'),'') = '' THEN RAISE EXCEPTION 'Every agenda point needs a description'; END IF;
    IF length(it->>'title') > 200 OR length(coalesce(it->>'note','')) > 500 THEN RAISE EXCEPTION 'An agenda point is too long'; END IF;
    clean := clean || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id', it->>'id', 'title', trim(it->>'title'), 'note', nullif(trim(coalesce(it->>'note','')), ''))));
  END LOOP;
  UPDATE agm_ballots SET agenda = clean WHERE id = b.id;
END $function$;

REVOKE EXECUTE ON FUNCTION public.agm_update_agenda(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.agm_update_agenda(uuid, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.agm_invite_for_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE i agm_invitees; b agm_ballots; cm club_members; c clubs; pv agm_preview_tokens; mid uuid; bid uuid;
  mine jsonb; recv jsonb; allp jsonb;
BEGIN
  SELECT * INTO i FROM agm_invitees WHERE token_hash = digest(coalesce(p_token,''),'sha256');
  IF i.id IS NULL THEN
    SELECT * INTO pv FROM agm_preview_tokens WHERE token_hash = digest(coalesce(p_token,''), 'sha256') AND expires_at > now();
    IF pv.ballot_id IS NULL THEN RETURN jsonb_build_object('state','invalid'); END IF;
    bid := pv.ballot_id; mid := pv.club_member_id;
  ELSE bid := i.ballot_id; mid := i.club_member_id; END IF;
  SELECT * INTO b FROM agm_ballots WHERE id = bid;
  SELECT * INTO cm FROM club_members WHERE id = mid;
  SELECT * INTO c FROM clubs WHERE id = b.club_id;
  IF i.id IS NOT NULL THEN
    SELECT jsonb_build_object('id',p.id,'name',h.name,'status',p.status) INTO mine
      FROM agm_proxies p JOIN club_members h ON h.id = p.proxy_member_id
      WHERE p.ballot_id = bid AND p.grantor_member_id = mid;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',g.name,'status',p.status) ORDER BY g.name),'[]'::jsonb) INTO recv
      FROM agm_proxies p JOIN club_members g ON g.id = p.grantor_member_id
      WHERE p.ballot_id = bid AND p.proxy_member_id = mid AND p.status <> 'declined';
  END IF;
  SELECT coalesce(jsonb_agg(x) FILTER (WHERE x->>'status' = 'accepted'), '[]'::jsonb) INTO allp
    FROM jsonb_array_elements(public._agm_proxy_list(bid)) x;
  RETURN jsonb_build_object('state','ok','preview', i.id IS NULL,'title',b.title,'club_name',c.name,'name',cm.name,
    'meeting_at',b.meeting_at,'venue',b.meeting_venue,'details',b.meeting_details,'documents',b.documents,
    'agenda',b.agenda,
    'vote_deadline',b.deadline,'rsvp',i.rsvp,
    'my_proxy', mine, 'proxies_received', coalesce(recv,'[]'::jsonb), 'accepted_proxies', allp,
    'locked', i.id IS NULL OR (b.meeting_at IS NOT NULL AND b.meeting_at <= now()));
END $function$;