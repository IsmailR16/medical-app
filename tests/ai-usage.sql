-- Run only against an isolated test database with migration 012 applied.
-- All examples are synthetic. Roll back so this can be run repeatedly.
begin;
do $$
declare
  student text := 'test_' || gen_random_uuid()::text;
  case_id_ uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  report jsonb;
  details jsonb;
begin
  assert not has_table_privilege('authenticated', 'public.ai_usage_logs', 'SELECT');
  assert not has_table_privilege('anon', 'public.ai_usage_logs', 'INSERT');
  assert not has_function_privilege('authenticated', 'public.admin_ai_session_costs(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.admin_ai_costs(timestamptz,text,text,integer,integer)', 'EXECUTE');
  assert has_function_privilege('service_role', 'public.admin_ai_session_costs(uuid)', 'EXECUTE');
  insert into public.users (user_id, email) values (student, student || '@example.test');
  insert into public.cases (id, title, description, specialty)
    values (case_id_, 'Testfall', 'Test', 'kardiologi');
  insert into public.sessions (id, case_id, user_id)
    values (first_id, case_id_, student), (second_id, case_id_, student);

  insert into public.ai_usage_logs (session_id, event_key, operation, status, model,
    pricing_version, sek_per_usd, input_tokens, cached_tokens, output_tokens,
    input_per_million, cached_per_million, output_per_million)
  values
    (first_id, 'chat:1', 'interview', 'measured', 'gpt-4.1-mini', 'test', 10,
     1000, 400, 100, 0.4, 0.1, 1.6),
    (first_id, 'chat:2', 'grading_area', 'measured', 'gpt-5.4-mini', 'test', 9,
     1000, 200, 200, 0.75, 0.075, 4.5),
    (first_id, 'chat:3', 'grading_meta', 'missing', 'gpt-5.4-mini', 'test', 9,
     0, 0, 0, 0.75, 0.075, 4.5);
  assert (select cost_usd = 0.00044 from public.ai_usage_logs where event_key = 'chat:1');
  assert (select cost_usd = 0.001515 from public.ai_usage_logs where event_key = 'chat:2');
  assert (select cost_usd is null from public.ai_usage_logs where event_key = 'chat:3');
  insert into public.ai_usage_logs (session_id, event_key, operation, status, model,
    pricing_version, sek_per_usd, active_per_minute, standby_per_minute, minimum_seconds)
  values (first_id,'live:1','voice','provisional','gpt-live-1.1','test',10,0.05,0.02,15);
  assert (select cost_usd = 0.0125 from public.ai_usage_logs where event_key = 'live:1');
  update public.ai_usage_logs set active_seconds = 22 where event_key = 'live:1';
  update public.ai_usage_logs set active_seconds = 60, standby_seconds = 30, status = 'measured'
    where event_key = 'live:1';
  assert (select cost_usd = 0.06 from public.ai_usage_logs where event_key = 'live:1');
  details := public.admin_ai_session_costs(first_id);
  assert jsonb_array_length(details) = 4;
  assert (select sum((row->>'cost_sek')::numeric) = 0.618035 from jsonb_array_elements(details) row);

  -- Exceed Supabase's usual 1,000-row API response limit.
  insert into public.ai_usage_logs (session_id, event_key, operation, status, model,
    pricing_version, sek_per_usd, input_tokens, input_per_million, cached_per_million, output_per_million)
  select second_id, 'chat:test-' || i, 'interview', 'measured', 'gpt-4.1-mini',
    'test', 10, 1000, 0.4, 0.1, 1.6 from generate_series(1,1001) i;
  report := public.admin_ai_costs(null, 'session', upper(student), 0, 1);
  assert (report->>'count')::int = 2 and jsonb_array_length(report->'rows') = 1;
  assert report#>>'{rows,0,id}' = second_id::text;
  assert (report#>>'{totals,cost_sek}')::numeric = 4.622035;
  assert (report#>>'{totals,missing}')::int = 1;
  assert (report#>>'{totals,voice_seconds}')::int = 90;
  report := public.admin_ai_costs(null, 'case', student, 0, 25);
  assert (report->>'count')::int = 1 and report#>>'{rows,0,id}' = case_id_::text;
  report := public.admin_ai_costs(null, 'user', student, 0, 25);
  assert (report#>>'{rows,0,sessions}')::int = 2 and report#>>'{rows,0,id}' = student;
  report := public.admin_ai_costs(now() + interval '1 day', 'session', student, 0, 25);
  assert (report#>>'{totals,requests}')::int = 0 and jsonb_array_length(report->'rows') = 0;
  delete from public.users where user_id = student;
  assert not exists(select from public.ai_usage_logs where session_id in (first_id, second_id)
                    or event_key in ('live:1','chat:1'));
  assert (select count(*) >= 1005 from public.ai_usage_logs where session_id is null
          and provider_request_id is null and event_key like 'deleted:%');
end;
$$;
rollback;
