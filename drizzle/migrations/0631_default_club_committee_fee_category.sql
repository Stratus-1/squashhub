INSERT INTO public.member_fee_categories (club_id, name, annual_fee, active, description, pro_rate, billing_period, sort_order)
SELECT c.id, 'Club Committee', 0, false, 'Committee members pay no membership fee', false, 'annual', 800
  FROM public.clubs c
 WHERE COALESCE(c.tenant_type, 'club') <> 'association'
   AND NOT EXISTS (SELECT 1 FROM public.member_fee_categories f
                    WHERE f.club_id = c.id AND lower(f.name) LIKE '%committee%');

CREATE OR REPLACE FUNCTION public.seed_club_committee_fee_category()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(NEW.tenant_type, 'club') <> 'association'
     AND NOT EXISTS (SELECT 1 FROM public.member_fee_categories f
                      WHERE f.club_id = NEW.id AND lower(f.name) LIKE '%committee%') THEN
    INSERT INTO public.member_fee_categories (club_id, name, annual_fee, active, description, pro_rate, billing_period, sort_order)
    VALUES (NEW.id, 'Club Committee', 0, false, 'Committee members pay no membership fee', false, 'annual', 800);
  END IF;
  RETURN NEW;
END; $$;

REVOKE EXECUTE ON FUNCTION public.seed_club_committee_fee_category() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_seed_club_committee_fee ON public.clubs;
CREATE TRIGGER trg_seed_club_committee_fee AFTER INSERT ON public.clubs
FOR EACH ROW EXECUTE FUNCTION public.seed_club_committee_fee_category();