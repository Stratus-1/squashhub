CREATE OR REPLACE FUNCTION public._champ_draw_notice_mode(p_champ_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN t.beta_lifecycle->'draw_notify' = '"auto"'::jsonb
         AND COALESCE(t.beta_lifecycle->'daily_schedule'->'enabled', 'false'::jsonb) <> 'true'::jsonb THEN 'auto'
    WHEN t.beta_lifecycle->'draw_notify' = 'true'::jsonb
         OR t.beta_lifecycle->'draw_notify' = '"prompt"'::jsonb
         OR t.beta_lifecycle->'draw_notify' = '"auto"'::jsonb THEN 'prompt'
    ELSE 'off' END
  FROM public.tournaments t WHERE t.id = p_champ_id
$function$;

ALTER TABLE public.tournaments ALTER COLUMN result_notify_scope SET DEFAULT 'never';