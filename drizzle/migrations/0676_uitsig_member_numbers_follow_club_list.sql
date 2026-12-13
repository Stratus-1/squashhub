ALTER TABLE public.club_members DISABLE TRIGGER trg_sync_member_to_platform_leagues;

INSERT INTO public.audit_events (club_id, action, entity_type, before_data, after_data)
SELECT 'd8397b8a-60d3-4c4b-afee-25dab218bf19', 'member_number_corrected_to_club_list', 'club_members',
       jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'number', m.club_member_number)),
       jsonb_build_object('642b76d3-ba75-4b09-bd55-eeb3fe64e404','3894','f48f3179-c15b-4c82-b5d7-89777e26b29b','3895',
                          '78ebb4f5-58a4-4993-bcae-b7e355ea0ece','3896','933674fb-d7d0-4bb6-9c7b-e6317ecd6aa1','3876',
                          '48753e87-4b1d-4e29-9503-34d00ed12933','7504','b33135d4-12d6-43cd-83ec-8dec3eb75252','7505',
                          'f2f9254c-1fbc-41ab-96a1-282ba13d08d7','7506')
FROM public.club_members m
WHERE m.id IN ('642b76d3-ba75-4b09-bd55-eeb3fe64e404','f48f3179-c15b-4c82-b5d7-89777e26b29b','78ebb4f5-58a4-4993-bcae-b7e355ea0ece',
               '933674fb-d7d0-4bb6-9c7b-e6317ecd6aa1','48753e87-4b1d-4e29-9503-34d00ed12933','b33135d4-12d6-43cd-83ec-8dec3eb75252',
               'f2f9254c-1fbc-41ab-96a1-282ba13d08d7');

UPDATE public.club_members SET club_member_number = 'TMP-' || club_member_number
WHERE club_id = 'd8397b8a-60d3-4c4b-afee-25dab218bf19'
  AND id IN ('642b76d3-ba75-4b09-bd55-eeb3fe64e404','f48f3179-c15b-4c82-b5d7-89777e26b29b','78ebb4f5-58a4-4993-bcae-b7e355ea0ece',
             '933674fb-d7d0-4bb6-9c7b-e6317ecd6aa1','48753e87-4b1d-4e29-9503-34d00ed12933','b33135d4-12d6-43cd-83ec-8dec3eb75252',
             'f2f9254c-1fbc-41ab-96a1-282ba13d08d7');

UPDATE public.club_members m SET club_member_number = v.num
FROM (VALUES
  ('642b76d3-ba75-4b09-bd55-eeb3fe64e404'::uuid,'3894'),
  ('f48f3179-c15b-4c82-b5d7-89777e26b29b'::uuid,'3895'),
  ('78ebb4f5-58a4-4993-bcae-b7e355ea0ece'::uuid,'3896'),
  ('933674fb-d7d0-4bb6-9c7b-e6317ecd6aa1'::uuid,'3876'),
  ('48753e87-4b1d-4e29-9503-34d00ed12933'::uuid,'7504'),
  ('b33135d4-12d6-43cd-83ec-8dec3eb75252'::uuid,'7505'),
  ('f2f9254c-1fbc-41ab-96a1-282ba13d08d7'::uuid,'7506')
) AS v(id, num)
WHERE m.id = v.id AND m.club_id = 'd8397b8a-60d3-4c4b-afee-25dab218bf19';

ALTER TABLE public.club_members ENABLE TRIGGER trg_sync_member_to_platform_leagues;