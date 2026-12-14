ALTER TABLE public.club_members DISABLE TRIGGER trg_sync_member_to_platform_leagues;

DO $$
DECLARE
  v_club uuid := '47f893f5-daa2-4771-a663-fa90a0705289';
  v_n int;
BEGIN
  CREATE TEMP TABLE _dbv_num(id uuid, old_num text, new_num text) ON COMMIT DROP;
  INSERT INTO _dbv_num VALUES
    ('9bf783f5-96e0-4b70-b18e-1302f624b5a8','14629','14626'),
    ('540aede8-35fb-4e5d-988b-ec4ec018e73f','14627','14628'),
    ('4b7fc5a8-47cb-4281-9101-b76b9a3bae86','14636','14627'),
    ('939e88c0-ac1c-49de-b43c-da170ce7db9c','14637','14629'),
    ('59f0620e-a8e7-4df8-ac46-256ac7ca79ab','14638','14630'),
    ('dde0fe82-3ddf-4c69-8f75-d2203748cf5a','14639','14631'),
    ('0e367a93-2816-4f0a-bb96-0c9b7aa4f0dc','14630','13342'),
    ('dc6fbe19-c4e7-44fe-97d8-35aeae05f185','14626','14636'),
    ('e3b65a34-d515-43f0-a59a-b53acc23e429','14628','14637'),
    ('b9e6d132-4ec2-4c20-a304-0733d774d718','13342','14638'),
    ('074ed4f9-f88d-45bc-b39e-8e107f6bb3a6','14631','14639');

  SELECT count(*) INTO v_n FROM public.club_members m JOIN _dbv_num v ON v.id = m.id
   WHERE m.club_id = v_club AND m.club_member_number = v.old_num;
  IF v_n <> 11 THEN
    RAISE EXCEPTION 'Expected 11 members on their current numbers, found %', v_n;
  END IF;

  INSERT INTO public.audit_events (club_id, action, entity_type, before_data, after_data)
  SELECT v_club, 'member_number_set_to_club_list', 'club_members',
         jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'number', v.old_num)),
         jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'number', v.new_num))
    FROM public.club_members m JOIN _dbv_num v ON v.id = m.id;

  UPDATE public.club_members m SET club_member_number = 'TMP-' || m.club_member_number
    FROM _dbv_num v WHERE v.id = m.id AND m.club_id = v_club;

  UPDATE public.club_members m SET club_member_number = v.new_num
    FROM _dbv_num v WHERE v.id = m.id AND m.club_id = v_club;
END $$;

ALTER TABLE public.club_members ENABLE TRIGGER trg_sync_member_to_platform_leagues;