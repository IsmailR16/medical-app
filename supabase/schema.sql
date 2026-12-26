-- =============================================================================
-- Diagnostika — Full Database Schema
-- =============================================================================

-- 1. USERS
-- -----------------------------------------------------------------------------

create table public.users (
  id uuid not null default gen_random_uuid(),
  user_id text not null,
  email text not null,
  full_name text null,
  avatar_url text null,
  stripe_customer_id text null,
  stripe_subscription_id text null,
  plan text not null default 'free',
  subscription_status text not null default 'active',
  current_period_start timestamptz null,
  current_period_end timestamptz null,
  cancel_at_period_end boolean null default false,

  -- GDPR-compliant consent tracking (set when user accepts Terms+Privacy
  -- in the post-signup acceptance flow at /accept-terms).
  terms_accepted_at timestamptz null,
  terms_version text null,
  privacy_policy_accepted_at timestamptz null,
  privacy_policy_version text null,
  no_real_patient_data_acknowledged_at timestamptz null,
  marketing_consent boolean not null default false,

  -- Updated on every login. Used for the 24-month-inactivity auto-deletion
  -- job (see docs/legal/retention-policy.md).
  last_login_at timestamptz null,
  -- Set when the 30-day / 7-day warning mails are dispatched.
  warning_30d_sent_at timestamptz null,
  warning_7d_sent_at timestamptz null,

  created_at timestamptz null default now(),
  updated_at timestamptz null default now(),

  constraint users_pkey primary key (id),
  constraint users_user_id_key unique (user_id),
  constraint users_email_key unique (email),
  constraint users_stripe_customer_id_key unique (stripe_customer_id),
  constraint users_stripe_subscription_id_key unique (stripe_subscription_id),
  constraint users_plan_check check (plan in ('free', 'pro', 'institution')),
  constraint users_subscription_status_check check (
    subscription_status in ('active', 'inactive', 'canceled', 'past_due', 'trialing', 'incomplete')
  )
);

create index if not exists idx_users_last_login_at on public.users (last_login_at);

-- 2. INSTITUTIONS
-- For the Institution plan — teams / universities / teaching hospitals.
-- -----------------------------------------------------------------------------
create table public.institutions (
  id uuid not null default gen_random_uuid(),
  name text not null,
  slug text not null,                                 -- URL-friendly identifier
  owner_user_id text not null,                        -- Clerk user_id of the admin

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint institutions_pkey primary key (id),
  constraint institutions_slug_key unique (slug),
  constraint institutions_owner_fkey foreign key (owner_user_id)
    references public.users (user_id) on delete restrict
);

-- 3. INSTITUTION MEMBERS
-- Many-to-many: which users belong to which institution.
-- -----------------------------------------------------------------------------
create table public.institution_members (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  user_id text not null,                              -- Clerk user_id
  role text not null default 'student',               -- student | teacher | admin

  joined_at timestamptz not null default now(),

  constraint institution_members_pkey primary key (id),
  constraint institution_members_inst_fkey foreign key (institution_id)
    references public.institutions (id) on delete cascade,
  constraint institution_members_user_fkey foreign key (user_id)
    references public.users (user_id) on delete cascade,
  constraint institution_members_unique unique (institution_id, user_id),
  constraint institution_members_role_check check (role in ('student', 'teacher', 'admin'))
);

create index idx_inst_members_user on public.institution_members (user_id);
create index idx_inst_members_inst on public.institution_members (institution_id);

-- 4. CASES
-- The patient case library — the core content of the platform.
--
-- Structure: split into two JSONB blocks.
--   simulation  → everything the AI-patient needs to roleplay the chat
--                 (patient, opening_message, persona, clinical_data)
--   evaluation  → OSCE-style rubric used AFTER submission
--                 (hidden_diagnosis, rubric with 5 areas, pass_threshold, max_points)
-- -----------------------------------------------------------------------------
create table public.cases (
  id uuid not null default gen_random_uuid(),
  -- Clerk user_id of creator. NULL for AI-generated cases (use source_type
  -- to distinguish). No FK so admin-deleted users don't cascade-restrict cases.
  created_by text null,

  -- Public-facing metadata (shown in case library)
  title text not null,                                -- e.g. "45-årig man med bröstsmärta"
  description text not null,                          -- Short intro shown in case card
  specialty text not null,                            -- See cases_specialty_check (24 enum)
  clinical_setting text not null default 'akutmottagning',

  -- Core content — see structure note above
  simulation jsonb not null default '{}'::jsonb,
  evaluation jsonb not null default '{}'::jsonb,

  -- Provenance
  source_type text not null default 'ai_generated',   -- ai_generated | human_created | human_edited
  generated_by text null,                             -- Model name (e.g. gpt-5.4) when ai_generated

  -- Visibility / access control
  is_published boolean not null default false,        -- Only published cases show in library
  is_community boolean not null default false,        -- Visible to all vs. institution-only
  institution_id uuid null,                           -- If institution-only, which institution

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint cases_pkey primary key (id),
  constraint cases_institution_fkey foreign key (institution_id)
    references public.institutions (id) on delete set null,
  constraint cases_specialty_check check (specialty in (
    'internmedicin', 'infektion', 'allmänmedicin', 'akutmedicin',
    'geriatrik', 'psykiatri', 'kirurgi', 'pediatrik',
    'neurologi', 'obstetrik', 'gynekologi', 'ortopedi',
    'gastroenterologi', 'lungmedicin', 'kardiologi', 'endokrinologi',
    'urologi', 'ögonsjukdomar', 'öron-näsa-hals', 'dermatologi',
    'reumatologi', 'nefrologi', 'hematologi', 'onkologi'
  )),
  constraint cases_clinical_setting_check check (clinical_setting in (
    'akutmottagning', 'vårdcentral', 'vårdavdelning', 'mottagning',
    'förlossning', 'barnakut', 'psykakut'
  )),
  constraint cases_source_type_check check (source_type in (
    'ai_generated', 'human_created', 'human_edited'
  ))
);

create index idx_cases_specialty on public.cases (specialty);
create index idx_cases_clinical_setting on public.cases (clinical_setting);
create index idx_cases_source_type on public.cases (source_type);
create index idx_cases_published on public.cases (is_published) where is_published = true;
create index idx_cases_created_by on public.cases (created_by);
create index idx_cases_institution on public.cases (institution_id) where institution_id is not null;

-- 5. SESSIONS
-- A student's attempt at a case (one session = one interview + submission).
-- -----------------------------------------------------------------------------
create table public.sessions (
  id uuid not null default gen_random_uuid(),
  user_id text not null,                              -- Clerk user_id
  case_id uuid not null,

  status text not null default 'active',              -- active | submitted | evaluated

  -- Timestamps for tracking progression
  started_at timestamptz not null default now(),
  submitted_at timestamptz null,                      -- When student submitted diagnosis
  evaluated_at timestamptz null,                      -- When AI evaluation completed

  -- Which clinical data items the student has ordered during this session.
  -- Item key scheme:
  --   "vitals"                     — whole vitals block (ordered as one)
  --   "lab:<test>"                 — single lab test (e.g. "lab:CRP")
  --   "imaging:<test>"             — single imaging test (e.g. "imaging:EKG")
  --   "physical_exam:<subsystem>"  — single subsystem (e.g. "physical_exam:cor")
  revealed_items text[] not null default '{}',
  -- Legacy per-category booleans (no longer used — see revealed_items).
  revealed_vitals boolean not null default false,
  revealed_labs boolean not null default false,
  revealed_imaging boolean not null default false,
  revealed_physical_exam boolean not null default false,

  -- Student's diagnosis submission
  primary_diagnosis text null,
  differential_diagnoses text[] null,
  treatment_plan text null,
  reasoning text null,                                -- Student's clinical reasoning explanation

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint sessions_pkey primary key (id),
  constraint sessions_user_fkey foreign key (user_id)
    references public.users (user_id) on delete cascade,
  constraint sessions_case_fkey foreign key (case_id)
    references public.cases (id) on delete cascade,
  constraint sessions_status_check check (status in ('active', 'submitted', 'evaluated'))
);

create index idx_sessions_user_id on public.sessions (user_id);
create index idx_sessions_case_id on public.sessions (case_id);
create index idx_sessions_user_status on public.sessions (user_id, status);
create index idx_sessions_started_at on public.sessions (started_at desc);

-- 6. MESSAGES
-- Chat messages within a session (student ↔ AI patient conversation).
-- -----------------------------------------------------------------------------
create table public.messages (
  id uuid not null default gen_random_uuid(),
  session_id uuid not null,

  role text not null,                                 -- user | assistant | system
  content text not null,

  -- Optional: tracks when the student requests clinical data
  clinical_data_type text null,                       -- vitals | labs | imaging | physical_exam

  created_at timestamptz not null default now(),

  constraint messages_pkey primary key (id),
  constraint messages_session_fkey foreign key (session_id)
    references public.sessions (id) on delete cascade,
  constraint messages_role_check check (role in ('user', 'assistant', 'system')),
  constraint messages_clinical_data_check check (
    clinical_data_type is null
    or clinical_data_type in ('vitals', 'labs', 'imaging', 'physical_exam')
  )
);

-- Load all messages for a session in chronological order
create index idx_messages_session on public.messages (session_id, created_at asc);

-- 7. EVALUATIONS
-- AI-generated rubric scoring + 5-band OSCE grade for a completed session.
--
-- total_score          numeric(0-1)    — weighted sum of rubric areas
-- grade                text            — one of 5 OSCE bands (global mapping from total_score,
--                                        forced to "Clear Fail" if any auto_fail_triggered)
-- rubric_scores        jsonb           — per-area + per-item scoring (anamnes, undersokningar,
--                                        kommunikation, klinisk_resonemang, bedomning_och_atgard)
-- auto_fail_triggered  jsonb (array)   — { category, description }[] if patient-safety brister
-- -----------------------------------------------------------------------------
create table public.evaluations (
  id uuid not null default gen_random_uuid(),
  session_id uuid not null,
  user_id text not null,                              -- Denormalized for quick lookups
  case_id uuid not null,                              -- Denormalized for analytics

  -- Scoring
  total_score numeric(4,3) not null default 0,       -- 0.000 – 1.000
  grade text not null default 'Clear Fail',
  rubric_scores jsonb not null default '{}'::jsonb,
  auto_fail_triggered jsonb not null default '[]'::jsonb,

  -- Qualitative feedback
  summary text not null,
  strengths text[] not null default '{}',
  improvements text[] not null default '{}',

  -- Was the primary diagnosis correct?
  diagnosis_correct boolean not null,

  -- Admin override audit trail (migration 011). All null on an untouched,
  -- AI-only evaluation. original_snapshot holds the pre-edit AI assessment so
  -- it's never lost when an admin corrects a grade based on user feedback.
  original_snapshot jsonb null,
  edited_by text null,                                 -- Clerk user_id of the admin
  edited_at timestamptz null,
  admin_note text null,

  created_at timestamptz not null default now(),

  constraint evaluations_pkey primary key (id),
  constraint evaluations_user_fkey foreign key (user_id)
    references public.users (user_id) on delete cascade,
  constraint evaluations_case_fkey foreign key (case_id)
    references public.cases (id) on delete cascade,
  constraint evaluations_session_fkey foreign key (session_id)
    references public.sessions (id) on delete cascade,
  constraint evaluations_session_key unique (session_id),         -- One evaluation per session
  constraint evaluations_total_score_check check (total_score between 0 and 1),
  constraint evaluations_grade_check check (grade in (
    'Excellent', 'Good Pass', 'Clear Pass', 'Borderline', 'Clear Fail'
  ))
);

create index idx_evaluations_user on public.evaluations (user_id);
create index idx_evaluations_case on public.evaluations (case_id);
create index idx_evaluations_grade on public.evaluations (grade);
create index idx_evaluations_user_score on public.evaluations (user_id, total_score desc);

-- 8. USAGE
-- Monthly usage tracking — enforces free-tier limit (3 cases/month).
-- -----------------------------------------------------------------------------
create table public.usage (
  id uuid not null default gen_random_uuid(),
  user_id text not null,
  period text not null,                               -- Format: "2026-02" (year-month)
  sessions_started integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint usage_pkey primary key (id),
  constraint usage_user_fkey foreign key (user_id)
    references public.users (user_id) on delete cascade,
  constraint usage_user_period_key unique (user_id, period)
);

-- idx_usage_user_period not needed — the unique constraint already creates an implicit index.

-- 9. FEEDBACK
-- User-submitted feedback (migration 010). Persisted in addition to the email
-- notification, so the admin dashboard can triage it and jump from a complaint
-- to the case/evaluation it references. session_id/case_id optional (set when
-- submitted from a session/evaluation page; case_id derived from the session).
-- -----------------------------------------------------------------------------
create table public.feedback (
  id uuid not null default gen_random_uuid(),
  user_id text not null,
  category text not null default 'other',
  message text not null,
  url text null,
  session_id uuid null,
  case_id uuid null,
  status text not null default 'new',                  -- new | in_progress | resolved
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

create index idx_feedback_status on public.feedback (status);
create index idx_feedback_created on public.feedback (created_at desc);
create index idx_feedback_user on public.feedback (user_id);
create index idx_feedback_case on public.feedback (case_id) where case_id is not null;

-- =============================================================================
-- Row-Level Security (RLS) policies
-- =============================================================================

alter table public.users enable row level security;
alter table public.institutions enable row level security;
alter table public.institution_members enable row level security;
alter table public.cases enable row level security;
alter table public.sessions enable row level security;
alter table public.messages enable row level security;
alter table public.evaluations enable row level security;
alter table public.usage enable row level security;
-- feedback: RLS on, no policies — only the service-role client (feedback route
-- + admin dashboard) touches it. Users never read their feedback back.
alter table public.feedback enable row level security;

-- Users can read their own row
create policy "Users can read own row"
  on public.users for select
  using (user_id = auth.jwt() ->> 'sub');

-- Users can read published community cases
create policy "Anyone can read published cases"
  on public.cases for select
  using (is_published = true and is_community = true);

-- Users can read their own sessions
create policy "Users can read own sessions"
  on public.sessions for select
  using (user_id = auth.jwt() ->> 'sub');

-- Users can read messages in their own sessions
create policy "Users can read own messages"
  on public.messages for select
  using (
    session_id in (
      select id from public.sessions where user_id = auth.jwt() ->> 'sub'
    )
  );

-- Users can read their own evaluations
create policy "Users can read own evaluations"
  on public.evaluations for select
  using (user_id = auth.jwt() ->> 'sub');

-- Users can read their own usage
create policy "Users can read own usage"
  on public.usage for select
  using (user_id = auth.jwt() ->> 'sub');

-- Institution members can read their institution
create policy "Members can read own institution"
  on public.institutions for select
  using (
    id in (
      select institution_id from public.institution_members
      where user_id = auth.jwt() ->> 'sub'
    )
  );

-- Users can read members of their own institution
create policy "Members can read fellow members"
  on public.institution_members for select
  using (
    institution_id in (
      select institution_id from public.institution_members
      where user_id = auth.jwt() ->> 'sub'
    )
  );

-- =============================================================================
-- FUNCTIONS
-- =============================================================================

-- Atomic usage increment for free-tier limit enforcement.
-- Returns the new count if increment succeeds, or -1 if already at/over the limit.
create or replace function public.increment_usage(
  p_user_id text,
  p_period text,
  p_limit int
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_count int;
begin
  insert into public.usage (user_id, period, sessions_started)
  values (p_user_id, p_period, 1)
  on conflict (user_id, period) do update
    set sessions_started = public.usage.sessions_started + 1,
        updated_at = now()
    where public.usage.sessions_started < p_limit
  returning sessions_started into new_count;

  -- If new_count is null, the WHERE clause prevented the update (limit reached)
  if new_count is null then
    return -1;
  end if;

  return new_count;
end;
$$;

-- 10. AI USAGE LOGS (migration 012)
-- One row per provider attempt or allocated Live session. Derive the student
-- and case from sessions so deletion breaks both links without erasing spend.
create table public.ai_usage_logs (
  event_key text primary key,
  provider_request_id text,
  session_id uuid references public.sessions(id) on delete set null,
  created_at timestamptz not null default now(),
  operation text not null check (operation in ('interview', 'grading_area', 'grading_meta', 'voice')),
  model text not null,
  status text not null check (status in ('measured', 'provisional', 'missing')),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  cached_tokens integer not null default 0 check (cached_tokens between 0 and input_tokens),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  standby_seconds integer not null default 0 check (standby_seconds >= 0),

  -- Save the rates used for this request. A new price list or exchange rate
  -- must not change earlier calls, including a Live call still in progress.
  pricing_version text not null,
  sek_per_usd numeric(12,6) not null check (sek_per_usd > 0),
  input_per_million numeric,
  cached_per_million numeric,
  output_per_million numeric,
  active_per_minute numeric,
  standby_per_minute numeric,
  minimum_seconds integer not null default 0 check (minimum_seconds >= 0),
  cost_usd numeric(20,12) generated always as (
    case
      when status = 'missing' then null
      when operation = 'voice' then
        -- WebRTC startup is credited against usage, not an extra 15s per call.
        greatest(minimum_seconds * active_per_minute,
                 active_seconds * active_per_minute + standby_seconds * standby_per_minute) / 60
      else ((input_tokens - cached_tokens) * input_per_million
            + cached_tokens * cached_per_million + output_tokens * output_per_million) / 1000000
    end
  ) stored,
  check (status = 'missing' or cost_usd is not null),
  check (operation = 'voice' or status <> 'provisional')
);

create index ai_usage_session_idx on public.ai_usage_logs(session_id);
create index ai_usage_created_idx on public.ai_usage_logs(created_at);
alter table public.ai_usage_logs enable row level security;
revoke all on public.ai_usage_logs from public, anon, authenticated;
grant select, insert, update on public.ai_usage_logs to service_role;

-- Remove the provider identifiers as well when the FK is cleared by deletion.
create function public.unlink_ai_usage() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.event_key := 'deleted:' || gen_random_uuid()::text;
  new.provider_request_id := null;
  return new;
end;
$$;
create trigger unlink_ai_usage before update of session_id on public.ai_usage_logs
  for each row when (new.session_id is null) execute function public.unlink_ai_usage();

-- Aggregate before pagination. A Supabase REST limit on returned rows must
-- never silently truncate the total spend or split an interview across pages.
create function public.admin_ai_costs(
  p_from timestamptz, p_group text, p_search text, p_offset integer, p_limit integer
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with events as (
    select case p_group when 'case' then s.case_id::text when 'user' then s.user_id
                        else s.id::text end as id,
           s.id as session_id, u.email, c.title, l.created_at, l.operation, l.status,
           l.active_seconds + l.standby_seconds as seconds,
           l.cost_usd, l.cost_usd * l.sek_per_usd as cost_sek
    from public.ai_usage_logs l
    left join public.sessions s on s.id = l.session_id
    left join public.users u on u.user_id = s.user_id
    left join public.cases c on c.id = s.case_id
    where (p_from is null or l.created_at >= p_from)
      and (p_search = '' or strpos(lower(u.email), lower(p_search)) > 0
           or strpos(lower(c.title), lower(p_search)) > 0 or s.id::text = p_search)
  ), summary as (
    select id, grouping(id) as is_total, max(created_at) as last_at,
           case when p_group <> 'user' and grouping(id) = 0 then max(title) end as case_title,
           case when p_group <> 'case' and grouping(id) = 0 then max(email) end as user_email,
           count(distinct session_id) as sessions, count(*) as requests,
           count(*) filter (where status = 'provisional') as provisional,
           count(*) filter (where status = 'missing') as missing,
           coalesce(sum(seconds), 0) as voice_seconds,
           coalesce(sum(cost_usd), 0) as cost_usd,
           coalesce(sum(cost_sek), 0) as cost_sek,
           coalesce(sum(cost_sek) filter (where operation = 'interview'), 0) as interview_sek,
           coalesce(sum(cost_sek) filter (where operation = 'voice'), 0) as voice_sek,
           coalesce(sum(cost_sek) filter (where operation in ('grading_area','grading_meta')), 0) as grading_sek
    from events group by grouping sets ((id), ())
  ), page as (
    select * from summary where is_total = 0
    order by cost_sek desc, id limit least(p_limit, 100) offset greatest(p_offset, 0)
  )
  select jsonb_build_object(
    'totals', (select to_jsonb(t) from summary t where is_total = 1),
    'count', (select count(*) from summary where is_total = 0),
    'rows', coalesce((select jsonb_agg(p order by cost_sek desc, id) from page p), '[]'::jsonb)
  );
$$;

create function public.admin_ai_session_costs(p_session_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(t order by operation, model, pricing_version), '[]'::jsonb)
  from (
    select operation, model, pricing_version, sek_per_usd, count(*) as requests,
           count(*) filter (where status = 'provisional') as provisional,
           count(*) filter (where status = 'missing') as missing,
           sum(input_tokens) as input_tokens, sum(cached_tokens) as cached_tokens,
           sum(output_tokens) as output_tokens, sum(active_seconds) as active_seconds,
           sum(standby_seconds) as standby_seconds, coalesce(sum(cost_usd), 0) as cost_usd,
           coalesce(sum(cost_usd * sek_per_usd), 0) as cost_sek
    from public.ai_usage_logs where session_id = p_session_id
    group by operation, model, pricing_version, sek_per_usd
  ) t;
$$;

revoke all on function public.admin_ai_costs(timestamptz,text,text,integer,integer),
  public.admin_ai_session_costs(uuid), public.unlink_ai_usage() from public, anon, authenticated;
grant execute on function public.admin_ai_costs(timestamptz,text,text,integer,integer),
  public.admin_ai_session_costs(uuid) to service_role;

-- 11. VOICE CONTROL (migration 013)
-- Service-only call reservations. Keep the monthly allowance even if a student
-- deletes an interview. Drop the student link at account deletion and prune
-- settled calls from past months at the next admission.
create table public.voice_calls (
  id uuid primary key default gen_random_uuid(),
  user_id text references public.users(user_id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  created_at timestamptz not null default now(),
  state text not null default 'reserved'
    check (state in ('reserved', 'open', 'finished', 'unconfirmed', 'failed')),
  live_session_id text unique,
  deadline timestamptz,
  last_activity_at timestamptz,
  max_seconds integer not null check (max_seconds between 15 and 600),
  -- Until settlement the full grant counts against both limits.
  charged_seconds integer not null check (charged_seconds >= 0),
  charged_sek numeric not null check (charged_sek >= 0),
  active_per_minute numeric not null check (active_per_minute > 0),
  standby_per_minute numeric not null check (standby_per_minute between 0 and active_per_minute),
  sek_per_usd numeric not null check (sek_per_usd > 0),
  pricing_version text not null,
  close_reason text
);
create unique index voice_one_call_per_student on public.voice_calls(user_id)
  where state in ('reserved','open');
create index voice_calls_session_idx on public.voice_calls(session_id);
create index voice_calls_created_idx on public.voice_calls(created_at);
alter table public.voice_calls enable row level security;
revoke all on public.voice_calls from public, anon, authenticated;
grant select, insert, update, delete on public.voice_calls to service_role;
alter table public.ai_usage_logs add column voice_call_id uuid unique;

-- Serialize the short admission transaction across students to prevent two
-- concurrent starts spending the last part of the shared budget.
create function public.reserve_voice_call(
  p_user_id text, p_session_id uuid, p_monthly_seconds integer, p_budget_sek numeric,
  p_active_price numeric, p_standby_price numeric, p_fx numeric, p_version text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  month_start timestamptz := date_trunc('month', now(), 'UTC');
  used integer;
  spent numeric;
  grant_seconds integer;
  call_id uuid;
begin
  perform pg_advisory_xact_lock(227510013);
  if not exists (select from public.sessions where id = p_session_id
                 and user_id = p_user_id and status = 'active') then
    return jsonb_build_object('error','session');
  end if;
  -- No SDP is ever returned for a reservation that did not become open.
  -- Budget the startup minimum if the allocating server disappeared.
  update public.voice_calls set state = 'unconfirmed', session_id = null, charged_seconds = 15,
    charged_sek = active_per_minute * sek_per_usd / 4, close_reason = 'allocation_timeout'
    where state = 'reserved' and created_at < now() - interval '60 seconds';
  delete from public.voice_calls where created_at < month_start and state not in ('reserved','open');
  if exists (select from public.voice_calls where user_id = p_user_id and state in ('reserved','open')) then
    return jsonb_build_object('error','busy');
  end if;
  select coalesce(sum(charged_seconds) filter (where user_id = p_user_id),0),
         coalesce(sum(charged_sek),0) into used, spent
    from public.voice_calls where created_at >= month_start;
  -- Include voice spend from before the worker rollout without counting
  -- an open call twice. The budget is scoped to voice, not text or grading.
  select used + coalesce(sum(greatest(15,l.active_seconds + l.standby_seconds))
           filter (where s.user_id = p_user_id),0),
         spent + coalesce(sum(l.cost_usd * l.sek_per_usd),0) into used, spent
    from public.ai_usage_logs l left join public.sessions s on s.id = l.session_id
    where l.created_at >= month_start and l.operation = 'voice'
      and l.voice_call_id is null and l.status <> 'missing';
  if p_monthly_seconds - used < 15 then return jsonb_build_object('error','monthly'); end if;
  grant_seconds := least(600, p_monthly_seconds - used,
                         floor((p_budget_sek - spent) * 60 / (p_active_price * p_fx)));
  if grant_seconds < 15 then return jsonb_build_object('error','budget'); end if;
  if public.increment_usage(p_user_id, 'voice-' || to_char(now() at time zone 'UTC','YYYY-MM-DD'), 10) < 0 then
    return jsonb_build_object('error','daily');
  end if;
  insert into public.voice_calls(user_id, session_id, max_seconds, charged_seconds, charged_sek,
                                 active_per_minute, standby_per_minute, sek_per_usd, pricing_version)
    values (p_user_id, p_session_id, grant_seconds, grant_seconds, grant_seconds * p_active_price * p_fx / 60,
            p_active_price, p_standby_price, p_fx, p_version)
    returning id into call_id;
  return jsonb_build_object('id',call_id,'maxSeconds',grant_seconds,'remainingSeconds',p_monthly_seconds - used);
end;
$$;

-- Bind the provider ID and log the allocation atomically. No client can create
-- a call, move its deadline, or advance its usage counter.
create function public.bind_voice_call(
  p_id uuid, p_live_id text, p_request_id text, p_model text
) returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare
  c public.voice_calls;
begin
  update public.voice_calls set state = 'open', live_session_id = p_live_id,
         deadline = now() + make_interval(secs => max_seconds), last_activity_at = now()
    where id = p_id and state = 'reserved' and session_id is not null
      and created_at >= now() - interval '60 seconds'
    returning * into c;
  if not found then return null; end if;
  insert into public.ai_usage_logs(event_key, provider_request_id, voice_call_id, session_id, created_at,
    operation, model, status, pricing_version, sek_per_usd, active_per_minute, standby_per_minute, minimum_seconds)
  values ('live:' || p_live_id, p_request_id, c.id, c.session_id, c.created_at, 'voice', p_model,
          'provisional', c.pricing_version, c.sek_per_usd, c.active_per_minute, c.standby_per_minute, 15);
  return c.deadline;
end;
$$;

-- Called by the monitor or a trusted fallback sideband. A late authenticated
-- final event may replace an unconfirmed close. Never regress a measured row.
create function public.update_voice_call(
  p_id uuid, p_kind text, p_active integer, p_standby integer, p_activity timestamptz, p_reason text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  c public.voice_calls;
  final boolean := p_kind = 'final';
begin
  select * into c from public.voice_calls where id = p_id for update;
  if not found then return false; end if;
  if c.state = 'reserved' and p_kind in ('failed','uncertain') then
    update public.voice_calls set state = case when p_kind = 'failed' then 'failed' else 'unconfirmed' end,
      session_id = null, close_reason = p_reason,
      charged_seconds = case when p_kind = 'failed' then 0 else 15 end,
      charged_sek = case when p_kind = 'failed' then 0 else active_per_minute * sek_per_usd / 4 end
      where id = c.id;
    return false;
  end if;
  if c.state <> 'open' and not (c.state = 'unconfirmed' and final) then return false; end if;
  if p_kind = 'gone' then
    -- Provider confirms the call is absent but did not report final usage.
    -- Keep the full hold until a measured close or the next UTC month.
    update public.voice_calls set state = 'unconfirmed', session_id = null,
      live_session_id = null, close_reason = p_reason where id = c.id;
    return false;
  end if;
  if p_kind not in ('progress','final') then return false; end if;
  update public.ai_usage_logs set active_seconds = p_active, standby_seconds = p_standby,
    status = case when final then 'measured' else 'provisional' end
    where voice_call_id = c.id and status = 'provisional'
      and (final or active_seconds + standby_seconds <= p_active + p_standby);
  if final then
    update public.voice_calls set state = 'finished', session_id = null,
      live_session_id = null, close_reason = p_reason,
      charged_seconds = greatest(15,p_active + p_standby),
      charged_sek = greatest(15 * active_per_minute, p_active * active_per_minute +
                              p_standby * standby_per_minute) * sek_per_usd / 60
      where id = c.id;
    return false;
  end if;
  update public.voice_calls set last_activity_at = greatest(last_activity_at, least(p_activity,now()))
    where id = c.id and p_activity is not null;
  return c.session_id is not null and c.deadline > now() and exists (
    select from public.sessions where id = c.session_id and status = 'active'
  );
end;
$$;

revoke all on function public.reserve_voice_call(text,uuid,integer,numeric,numeric,numeric,numeric,text),
  public.bind_voice_call(uuid,text,text,text),
  public.update_voice_call(uuid,text,integer,integer,timestamptz,text) from public, anon, authenticated;
grant execute on function public.reserve_voice_call(text,uuid,integer,numeric,numeric,numeric,numeric,text),
  public.bind_voice_call(uuid,text,text,text),
  public.update_voice_call(uuid,text,integer,integer,timestamptz,text) to service_role;
