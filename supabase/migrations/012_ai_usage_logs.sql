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
