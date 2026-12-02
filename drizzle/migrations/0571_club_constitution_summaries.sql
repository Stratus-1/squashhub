CREATE TABLE public.club_constitution_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  document_id uuid NOT NULL UNIQUE REFERENCES public.club_documents(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','failed')),
  clauses jsonb NOT NULL DEFAULT '[]'::jsonb,
  financial_year_end_month smallint CHECK (financial_year_end_month BETWEEN 1 AND 12),
  financial_year_end_text text,
  error text,
  extracted_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_constitution_summaries_club_idx ON public.club_constitution_summaries (club_id);

GRANT SELECT ON public.club_constitution_summaries TO authenticated;
GRANT UPDATE (clauses, financial_year_end_month, financial_year_end_text, confirmed_at, confirmed_by, updated_at)
  ON public.club_constitution_summaries TO authenticated;
GRANT ALL ON public.club_constitution_summaries TO service_role;

ALTER TABLE public.club_constitution_summaries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Committee reads constitution summary"
  ON public.club_constitution_summaries FOR SELECT TO authenticated
  USING (public.can_read_all_club_documents(auth.uid(), club_id));

CREATE POLICY "Document managers correct constitution summary"
  ON public.club_constitution_summaries FOR UPDATE TO authenticated
  USING (public.can_manage_club_documents(auth.uid(), club_id))
  WITH CHECK (public.can_manage_club_documents(auth.uid(), club_id));