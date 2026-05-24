-- 009_evaluations_unnecessary_orders.sql
-- Investigation stewardship: lista över klart onödiga undersökningar studenten
-- beställde (label + reason). Driver feedback-sektionen "Onödiga beställningar"
-- samt det capade avdraget på undersokningar-rubrikområdet i lib/ai/patient.ts.
-- jsonb-array, default tom (samma mönster som rubric_scores/auto_fail_triggered).

alter table public.evaluations
  add column if not exists unnecessary_orders jsonb not null default '[]'::jsonb;
