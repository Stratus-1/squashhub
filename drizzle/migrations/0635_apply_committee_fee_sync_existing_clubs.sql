DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT DISTINCT f.club_id FROM public.member_fee_categories f
            WHERE f.active AND lower(f.name) LIKE '%committee%' LOOP
    PERFORM public.sync_committee_fee_category(c.club_id);
  END LOOP;
END $$;