DROP TRIGGER IF EXISTS trg_registration_sync_pair_categories ON public.club_champs_registrations;
CREATE TRIGGER trg_registration_sync_pair_categories
  AFTER INSERT OR UPDATE OF division_choices, division_partners, partner_member_id
  ON public.club_champs_registrations
  FOR EACH ROW EXECUTE FUNCTION public.tg_registration_sync_pair_categories();