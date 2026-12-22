-- 0773 revoked this internal helper from PUBLIC only; the project's default grants still
-- left it callable by anon/authenticated without the Player secret. It is called only by the
-- secret-gated mobile_player_challenge_payload / mobile_player_challenge_create (definer).
REVOKE ALL ON FUNCTION public.mobile_ladder_challenge_eligibility(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_ladder_challenge_eligibility(uuid, uuid, uuid) TO service_role;