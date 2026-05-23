-- 008_users_study_fields.sql
-- Studieinformation: vilket läkarprogram och termin studenten läser.
-- Frivilliga profilfält (beta-segmentering av användarbasen). Båda nullable —
-- påverkar ingen befintlig logik, bara analytics/segmentering.

alter table public.users
  add column if not exists university text,
  add column if not exists study_term text;
