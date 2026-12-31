ALTER TABLE public.ledger_audit_log
  DROP CONSTRAINT ledger_audit_log_action_check;

ALTER TABLE public.ledger_audit_log
  ADD CONSTRAINT ledger_audit_log_action_check
  CHECK (action = ANY (ARRAY['edit'::text, 'reverse'::text, 'delete'::text, 'create'::text, 'reclassify'::text]));