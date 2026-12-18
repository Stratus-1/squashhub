DROP TRIGGER IF EXISTS trg_enforce_peak_young_pair_rule ON public.bookings;
DROP FUNCTION IF EXISTS public.enforce_peak_young_pair_rule();
COMMENT ON COLUMN public.clubs.peak_blocked_pair_under_age IS 'DEPRECATED 18 Dec 2026: unused. Peak eligibility is set per membership type with peak_allowed; do not use this field.';