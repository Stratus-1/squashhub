-- 1. A confirmed pair saved BEFORE either entry must appear on both later entries.
INSERT INTO public.champ_doubles_pairs(id, champ_id, group_number, member_a, member_b, status)
VALUES ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000010', 1,
        '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'confirmed');
INSERT INTO public.club_champs_registrations(champ_id, club_member_id, division_choices, status, registration_status)
VALUES
  ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000001', '{}', 'waived', 'registered'),
  ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000002', '{}', 'waived', 'registered');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.club_champs_registrations r
    WHERE r.champ_id = '00000000-0000-0000-0000-000000000010'
      AND r.club_member_id = '00000000-0000-0000-0000-000000000001'
      AND r.division_choices = ARRAY[1]
      AND r.division_partners->>'1' = '00000000-0000-0000-0000-000000000002'
  ) THEN RAISE EXCEPTION 'Pair-before-entry did not complete the first entry'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.club_champs_registrations r
    WHERE r.champ_id = '00000000-0000-0000-0000-000000000010'
      AND r.club_member_id = '00000000-0000-0000-0000-000000000002'
      AND r.division_choices = ARRAY[1]
      AND r.division_partners->>'1' = '00000000-0000-0000-0000-000000000001'
  ) THEN RAISE EXCEPTION 'Pair-before-entry did not complete the reciprocal entry'; END IF;
END $$;

-- 2. A later registration overwrite cannot silently drop the confirmed pair/category.
UPDATE public.club_champs_registrations
SET division_choices = '{}', division_partners = NULL
WHERE champ_id = '00000000-0000-0000-0000-000000000010'
  AND club_member_id = '00000000-0000-0000-0000-000000000001';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.club_champs_registrations r
    WHERE r.champ_id = '00000000-0000-0000-0000-000000000010'
      AND r.club_member_id = '00000000-0000-0000-0000-000000000001'
      AND r.division_choices = ARRAY[1]
      AND r.division_partners->>'1' = '00000000-0000-0000-0000-000000000002'
  ) THEN RAISE EXCEPTION 'Registration overwrite dropped a confirmed pair'; END IF;
END $$;

-- 3. Adding a per-category partner must retain an existing legacy partner in another category.
INSERT INTO public.champ_doubles_pairs(id, champ_id, group_number, member_a, member_b, status)
VALUES ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000010', 3,
        '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004', 'confirmed');
INSERT INTO public.club_champs_registrations(champ_id, club_member_id, division_choices, partner_member_id, status, registration_status)
VALUES ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000003', ARRAY[2],
        '00000000-0000-0000-0000-000000000009', 'waived', 'registered');
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.club_champs_registrations r
    WHERE r.champ_id = '00000000-0000-0000-0000-000000000010'
      AND r.club_member_id = '00000000-0000-0000-0000-000000000003'
      AND r.division_choices = ARRAY[2,3]
      AND r.division_partners->>'2' = '00000000-0000-0000-0000-000000000009'
      AND r.division_partners->>'3' = '00000000-0000-0000-0000-000000000004'
  ) THEN RAISE EXCEPTION 'Legacy partner was lost when category partner was added'; END IF;
END $$;

-- 4. Tournaments without typed categories retain their legacy registration behaviour.
INSERT INTO public.champ_doubles_pairs(id, champ_id, group_number, member_a, member_b, status)
VALUES ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000011', 1,
        '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000006', 'confirmed');
INSERT INTO public.club_champs_registrations(champ_id, club_member_id, division_choices, status, registration_status)
VALUES ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000005', '{}', 'invited', 'invited');
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.club_champs_registrations r
    WHERE r.champ_id = '00000000-0000-0000-0000-000000000011'
      AND r.club_member_id = '00000000-0000-0000-0000-000000000005'
      AND r.division_choices = '{}'
      AND r.division_partners IS NULL
  ) THEN RAISE EXCEPTION 'Legacy tournament registration was changed'; END IF;
END $$;
