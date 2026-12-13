-- Uitsig (owner request, 13 Dec 2026): existing member numbers lose their prefix.
-- The league sync trigger is paused inside this transaction only, so renumbering
-- does not rewrite names, clubs or states of league players on the shared league list.
ALTER TABLE public.club_members DISABLE TRIGGER trg_sync_member_to_platform_leagues;

INSERT INTO public.audit_events (club_id, actor_label, entity_type, action, reason, before_data, after_data)
SELECT 'd8397b8a-60d3-4c4b-afee-25dab218bf19', 'Lovable agent for Willem Pretorius', 'club', 'member_number_prefix_removed',
  'Owner requested (13 Dec 2026): Uitsig uses plain member numbers; UITS/UIT/NSF prefix removed from existing numbers, digits unchanged. Clashes resolved by owner choice: UIT3894 -> 7504, UIT3895 -> 7505, UIT3897 -> 7506 (imported UITS members keep their number). League list entries UITS2673 and UITS2434 follow to 2673 and 2434.',
  jsonb_object_agg(id::text, club_member_number),
  jsonb_build_object('rule', 'strip leading UITS/UIT/NSF', 'renumbered', jsonb_build_object('UIT3894', '7504', 'UIT3895', '7505', 'UIT3897', '7506'), 'count', count(*))
FROM public.club_members
WHERE club_id = 'd8397b8a-60d3-4c4b-afee-25dab218bf19'
  AND club_member_number ~ '^(UITS|UIT|NSF)[0-9]+$'
HAVING count(*) > 0;

UPDATE public.club_members
SET club_member_number = CASE club_member_number
    WHEN 'UIT3894' THEN '7504'
    WHEN 'UIT3895' THEN '7505'
    WHEN 'UIT3897' THEN '7506'
    ELSE regexp_replace(club_member_number, '^(UITS|UIT|NSF)', '')
  END
WHERE club_id = 'd8397b8a-60d3-4c4b-afee-25dab218bf19'
  AND club_member_number ~ '^(UITS|UIT|NSF)[0-9]+$';

UPDATE public.platform_league_members p
SET user_code = substring(p.user_code from 5), updated_at = now()
WHERE p.association_id = 'b1cb8b56-bc97-4f31-a8ea-69fab4fc6259'
  AND p.user_code IN ('UITS2673', 'UITS2434')
  AND p.club_name ILIKE 'Uitsig%'
  AND NOT EXISTS (
    SELECT 1 FROM public.platform_league_members q
    WHERE q.association_id = p.association_id
      AND q.user_code = substring(p.user_code from 5)
  );

ALTER TABLE public.club_members ENABLE TRIGGER trg_sync_member_to_platform_leagues;