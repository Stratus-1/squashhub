-- Emails must carry the tournament's outside link (Willem, 28 Dec 2026): create it when missing.
CREATE OR REPLACE FUNCTION public.ensure_tournament_link(_champ_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE _tok text; _club uuid; _status text;
BEGIN
  SELECT token INTO _tok FROM match_day_access
   WHERE competition_kind = 'tournament' AND competition_id = _champ_id AND status = 'active';
  IF _tok IS NOT NULL THEN RETURN _tok; END IF;
  -- A link the organiser switched off stays off.
  IF EXISTS (SELECT 1 FROM match_day_access WHERE competition_kind = 'tournament' AND competition_id = _champ_id) THEN
    RETURN NULL;
  END IF;
  SELECT club_id, status INTO _club, _status FROM tournaments WHERE id = _champ_id;
  IF _club IS NULL OR _status = 'completed' THEN RETURN NULL; END IF;
  _tok := translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_');
  BEGIN
    INSERT INTO match_day_access (club_id, competition_kind, competition_id, token, token_hash)
    VALUES (_club, 'tournament', _champ_id, _tok, encode(digest(_tok, 'sha256'), 'hex'));
  EXCEPTION WHEN unique_violation THEN
    SELECT token INTO _tok FROM match_day_access
     WHERE competition_kind = 'tournament' AND competition_id = _champ_id AND status = 'active';
    RETURN _tok;
  END;
  INSERT INTO audit_events (club_id, entity_type, entity_id, action, reason)
  VALUES (_club, 'match_day_access', _champ_id, 'enabled', 'Created automatically for a tournament message');
  RETURN _tok;
END $$;

REVOKE ALL ON FUNCTION public.ensure_tournament_link(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_tournament_link(uuid) TO service_role;