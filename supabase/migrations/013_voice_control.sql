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
