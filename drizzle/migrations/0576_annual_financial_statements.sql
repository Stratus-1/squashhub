CREATE OR REPLACE FUNCTION public.afs_can_prepare(_user_id uuid, _club_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT _user_id IS NOT NULL AND _club_id IS NOT NULL AND (
    public.is_club_admin(_user_id, _club_id)
    OR public.is_club_finance_writer(_user_id, _club_id)
    OR public.is_club_chairman(_user_id, _club_id)
    OR public.nsc_treasurer_domain_access(_user_id, _club_id, 'finance')
  );
$$;
REVOKE EXECUTE ON FUNCTION public.afs_can_prepare(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.afs_can_prepare(uuid, uuid) TO authenticated, service_role;

CREATE TABLE public.club_afs_templates (
  club_id uuid PRIMARY KEY REFERENCES public.clubs(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  sections jsonb NOT NULL DEFAULT '{}'::jsonb,
  account_mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  prior_figures jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.club_afs_templates TO authenticated;
GRANT ALL ON public.club_afs_templates TO service_role;
ALTER TABLE public.club_afs_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Finance readers view statement template" ON public.club_afs_templates
  FOR SELECT TO authenticated USING (club_id IN (SELECT public.journal_read_club_ids()));
CREATE POLICY "Preparers create statement template" ON public.club_afs_templates
  FOR INSERT TO authenticated WITH CHECK (public.afs_can_prepare(auth.uid(), club_id));
CREATE POLICY "Preparers edit statement template" ON public.club_afs_templates
  FOR UPDATE TO authenticated USING (public.afs_can_prepare(auth.uid(), club_id)) WITH CHECK (public.afs_can_prepare(auth.uid(), club_id));
CREATE TRIGGER club_afs_templates_updated_at BEFORE UPDATE ON public.club_afs_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.club_afs_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  year_end date NOT NULL,
  version integer NOT NULL DEFAULT 1,
  format text NOT NULL CHECK (format IN ('compact', 'detailed')),
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_name text,
  approved_at timestamptz NOT NULL DEFAULT now(),
  document_id uuid REFERENCES public.club_documents(id) ON DELETE SET NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (club_id, year_end, version)
);
CREATE INDEX club_afs_statements_document_id_idx ON public.club_afs_statements (document_id);
-- Published versions are append-only: no update or delete for app users.
GRANT SELECT, INSERT ON public.club_afs_statements TO authenticated;
GRANT ALL ON public.club_afs_statements TO service_role;
ALTER TABLE public.club_afs_statements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Finance readers view published statements" ON public.club_afs_statements
  FOR SELECT TO authenticated USING (club_id IN (SELECT public.journal_read_club_ids()));
CREATE POLICY "Preparers publish statements" ON public.club_afs_statements
  FOR INSERT TO authenticated WITH CHECK (public.afs_can_prepare(auth.uid(), club_id) AND created_by = auth.uid());

-- Nelspruit pilot: details and the 2026 comparative year from its reviewed statements (to be checked by the club).
INSERT INTO public.club_afs_templates (club_id, settings, prior_figures) VALUES (
  '061e6dd9-0ec2-4427-a939-3f18ad0884c8',
  '{"format":"detailed","country":"South Africa","nature":"Squash Club","address":"15 Drysdale Street\nNelspruit\n1200","reviewer_name":"Stabilis Incorporated","reviewer_address":"5 Van Rensburg Str\nNelspruit\nMpumalanga\n1200"}'::jsonb,
  '{"2026-02-28":{
    "closing":{"receivables":29216,"inventory":0,"cash":58934,"payables":47377,"funds":40773,"revenue":382581,"cost_of_sales":55453,"other_income":10114,"finance_income":2484,"operating_costs":269202,"tax":2461},
    "opening":{"receivables":7971,"inventory":0,"cash":19644,"payables":54905,"funds":-27290},
    "detail":{
      "receivables":[{"label":"Trade debtors","amount":27816},{"label":"Staff Loan","amount":1400}],
      "cash":[{"label":"Nedbank bank balance","amount":58934}],
      "payables":[{"label":"Trade creditors","amount":24979},{"label":"Income Received in Advance","amount":22398}],
      "revenue":[{"label":"Tuck Shop Sales","amount":87331},{"label":"Membership Fees","amount":262250},{"label":"Sponsorships received","amount":33000}],
      "cost_of_sales":[{"label":"Tuck Shop Purchases","amount":55453}],
      "other_income":[{"label":"Municipal Refund","amount":10114}],
      "finance_income":[{"label":"Investment income","amount":2484}],
      "operating_costs":[{"label":"Accounting fees","amount":7058},{"label":"Accounting software","amount":5231},{"label":"Affiliation fees","amount":10955},{"label":"Bad debts","amount":5940},{"label":"Bank charges","amount":3623},{"label":"Cleaning","amount":8535},{"label":"Club expenses","amount":2635},{"label":"Entertainment","amount":2113},{"label":"Event expenses","amount":9848},{"label":"Fuel & Oil","amount":1052},{"label":"Malicious spending","amount":3449},{"label":"Printing and stationery","amount":455},{"label":"Prizes and awards","amount":8069},{"label":"Repairs and maintenance","amount":116588},{"label":"Reviewers'' remuneration","amount":10925},{"label":"Salaries","amount":60513},{"label":"Sponsorships","amount":1000},{"label":"Subscriptions","amount":3420},{"label":"Taxation services","amount":3600},{"label":"Telephone and internet","amount":4193}],
      "tax":[{"label":"Underprovision in prior year","amount":2461}]
    }
  }}'::jsonb
);