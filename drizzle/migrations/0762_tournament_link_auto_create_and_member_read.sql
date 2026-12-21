-- Tournament link (Match Day Access) is created with the tournament (Willem, 21 Dec 2026).
CREATE OR REPLACE FUNCTION public.tournament_auto_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE _tok text;
BEGIN
  IF NEW.club_id IS NULL THEN RETURN NEW; END IF;
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM match_day_access WHERE competition_kind = 'tournament' AND competition_id = NEW.id) THEN
      _tok := translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_');
      INSERT INTO match_day_access (club_id, competition_kind, competition_id, token, token_hash, created_by)
      VALUES (NEW.club_id, 'tournament', NEW.id, _tok, encode(digest(_tok, 'sha256'), 'hex'), auth.uid());
      INSERT INTO audit_events (club_id, actor_user_id, entity_type, entity_id, action, reason)
      VALUES (NEW.club_id, auth.uid(), 'match_day_access', NEW.id, 'enabled', 'Created automatically with the tournament');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- A link problem must never stop a tournament from being saved.
    RAISE WARNING 'tournament_auto_link failed for %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.tournament_auto_link() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tournament_auto_link ON public.tournaments;
CREATE TRIGGER trg_tournament_auto_link
AFTER INSERT ON public.tournaments
FOR EACH ROW EXECUTE FUNCTION public.tournament_auto_link();

-- Read-only: the tournament link for each tournament of a club, for that club's signed-in active members
-- (Player app tournament list). Same destination as the QR; falls back to the signed-in tournament page.
CREATE OR REPLACE FUNCTION public.tournament_member_links(_club_id uuid)
RETURNS TABLE (champ_id uuid, url text, no_login boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _sub text; _base text;
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  IF NOT (public.has_role(_uid, 'admin'::app_role)
          OR EXISTS (SELECT 1 FROM club_members cm WHERE cm.club_id = _club_id AND cm.user_id = _uid AND cm.status = 'active')) THEN
    RETURN;
  END IF;
  SELECT lower(trim(c.subdomain)) INTO _sub FROM clubs c WHERE c.id = _club_id;
  _base := CASE WHEN _sub ~ '^[a-z0-9-]+$' THEN 'https://' || _sub || '.squashhub.co.za' ELSE 'https://squashhub.co.za' END;
  RETURN QUERY
    SELECT t.id,
           CASE WHEN a.token IS NOT NULL THEN _base || '/md/' || a.token ELSE _base || '/club-champs/' || t.id::text END,
           a.token IS NOT NULL
    FROM tournaments t
    LEFT JOIN match_day_access a ON a.competition_kind = 'tournament' AND a.competition_id = t.id AND a.status = 'active'
    WHERE t.club_id = _club_id;
END $$;

REVOKE ALL ON FUNCTION public.tournament_member_links(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tournament_member_links(uuid) TO authenticated, service_role;