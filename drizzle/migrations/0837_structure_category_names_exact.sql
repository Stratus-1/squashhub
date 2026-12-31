CREATE OR REPLACE FUNCTION public.tournament_group_display_label(p_beta jsonb, p_raw text, p_group int)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $function$
DECLARE
  v_key text; v_labels jsonb; v_disp text; v_parent text; v_child text;
BEGIN
  -- Structure's category name is the display authority. The stored group label
  -- and its discipline suffix remain identity/legacy data, not display text.
  IF p_beta IS NULL OR p_group IS NULL THEN RETURN p_raw; END IF;
  v_key := p_beta -> 'answers' -> 'originalStructure' -> '_unit_keys' ->> (p_group - 1);
  IF v_key IS NULL THEN RETURN p_raw; END IF;
  v_labels := p_beta -> 'answers' -> 'categoryLabels';
  IF position('::' IN v_key) > 0 THEN
    v_parent := split_part(v_key, '::', 1); v_child := split_part(v_key, '::', 2);
    v_disp := COALESCE(NULLIF(trim(v_labels ->> v_key), ''), COALESCE(NULLIF(trim(v_labels ->> v_parent), ''), v_parent) || ' › ' || v_child);
  ELSE
    v_disp := COALESCE(NULLIF(trim(v_labels ->> v_key), ''), v_key);
  END IF;
  RETURN v_disp;
END;
$function$;