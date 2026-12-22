-- Club-named short link (/courts on the club address) resolves to the club's current
-- active court display token. Owner decision 22 Dec 2026: the short link is public by club name.
CREATE OR REPLACE FUNCTION public.court_display_link(_subdomain text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.token
  FROM court_display_tokens t
  JOIN clubs c ON c.id = t.club_id
  WHERE c.subdomain = lower(trim(_subdomain)) AND t.revoked_at IS NULL
  ORDER BY t.created_at DESC
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.court_display_link(text) FROM public;
GRANT EXECUTE ON FUNCTION public.court_display_link(text) TO anon, authenticated, service_role;