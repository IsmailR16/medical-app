-- 011_evaluations_audit_fields.sql
-- Audit trail for admin overrides of AI evaluations.
--
-- When an admin edits a grade/score/feedback (based on user feedback), we:
--   - snapshot the ORIGINAL AI assessment once into original_snapshot (so the
--     AI's calibration data is never silently lost — key during beta)
--   - record who edited it (edited_by = admin Clerk user_id) and when
--   - keep an optional admin_note explaining the change
--
-- All nullable — an untouched evaluation has original_snapshot = null.

alter table public.evaluations
  add column if not exists original_snapshot jsonb null,
  add column if not exists edited_by text null,
  add column if not exists edited_at timestamptz null,
  add column if not exists admin_note text null;
