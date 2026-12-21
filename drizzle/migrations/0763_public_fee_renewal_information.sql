CREATE OR REPLACE FUNCTION public.get_club_public_fee_terms(_club_id uuid)
RETURNS TABLE(id uuid, renewal_month integer, renewal_day integer, pro_rate boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO public
AS $function$
 SELECT f.id, COALESCE(f.due_month,1), COALESCE(f.due_day,1), COALESCE(f.pro_rate,true)
 FROM public.member_fee_categories f
 JOIN public.get_club_public_fees(_club_id) published ON published.id=f.id
 WHERE f.club_id=_club_id AND f.active=true AND f.show_on_landing=true
 AND COALESCE(f.billing_period,'annual') IN ('annual','yearly');
$function$;
REVOKE ALL ON FUNCTION public.get_club_public_fee_terms(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_club_public_fee_terms(uuid) TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.get_club_public_fee_terms(uuid) IS 'Read-only renewal and joining proration terms for already published annual club membership fees; no member or hidden fee data.';