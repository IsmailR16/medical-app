-- 010_feedback_table.sql
-- Persist user feedback in the DB (previously only emailed via Resend).
-- Powers the admin feedback triage view + the feedback→fix loop (jump from a
-- complaint straight to the case/evaluation it references).
--
-- session_id / case_id are optional: set when feedback is submitted from a
-- session or evaluation page (derived server-side from the session). ON DELETE
-- SET NULL so deleting a session/case doesn't erase the feedback itself.

begin;

create table if not exists public.feedback (
  id uuid not null default gen_random_uuid(),
  user_id text not null,
  category text not null default 'other',
  message text not null,
  url text null,
  session_id uuid null,
  case_id uuid null,
  status text not null default 'new',
  admin_notes text null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint feedback_pkey primary key (id),
  constraint feedback_user_fkey foreign key (user_id)
    references public.users (user_id) on delete cascade,
  constraint feedback_session_fkey foreign key (session_id)
    references public.sessions (id) on delete set null,
  constraint feedback_case_fkey foreign key (case_id)
    references public.cases (id) on delete set null,
  constraint feedback_category_check check (category in ('bug', 'suggestion', 'question', 'other')),
  constraint feedback_status_check check (status in ('new', 'in_progress', 'resolved'))
);

create index if not exists idx_feedback_status on public.feedback (status);
create index if not exists idx_feedback_created on public.feedback (created_at desc);
create index if not exists idx_feedback_user on public.feedback (user_id);
create index if not exists idx_feedback_case on public.feedback (case_id) where case_id is not null;

-- RLS on, no policies: only the service-role client (admin dashboard + feedback
-- route) touches this table. Users never read their feedback back.
alter table public.feedback enable row level security;

commit;
