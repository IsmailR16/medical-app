-- Isolated database with migrations 012 and 013. No provider calls.
begin;
do $$
declare
  first_user text := 'test_' || gen_random_uuid()::text;
  other_user text := 'test_' || gen_random_uuid()::text;
  c uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  x uuid;
  y uuid;
  r jsonb;
begin
  assert not has_table_privilege('authenticated', 'public.voice_calls', 'SELECT');
  assert not has_function_privilege('anon','public.bind_voice_call(uuid,text,text,text)','EXECUTE');
  assert not has_function_privilege('authenticated','public.update_voice_call(uuid,text,integer,integer,timestamptz,text)','EXECUTE');
  assert has_function_privilege('service_role','public.reserve_voice_call(text,uuid,integer,numeric,numeric,numeric,numeric,text)','EXECUTE');
  insert into public.users(user_id,email) values
    (first_user, first_user || '@example.test'), (other_user, other_user || '@example.test');
  insert into public.cases (id,title,description,specialty) values (c,'Test','Test','kardiologi');
  insert into public.sessions(id,case_id,user_id) values (a,c,first_user),(b,c,other_user);
  r := public.reserve_voice_call(first_user,b,1800,5,0.05,0.02,10,'test');
  assert r->>'error' = 'session';
  r := public.reserve_voice_call(first_user,a,1800,5,0.05,0.02,10,'test');
  x := (r->>'id')::uuid;
  assert (r->>'maxSeconds')::int = 600 and (r->>'remainingSeconds')::int = 1800;
  assert public.reserve_voice_call(first_user,a,1800,5,0.05,0.02,10,'test')->>'error' = 'busy';
  assert public.reserve_voice_call(other_user,b,1800,5,0.05,0.02,10,'test')->>'error' = 'budget';
  assert public.bind_voice_call(x,'live-x','req-x','gpt-live-1.1') = now() + interval '10 min';
  assert public.bind_voice_call(x,'live-x-dup',null,'gpt-live-1.1') is null;
  assert public.update_voice_call(x,'progress',50,0,now(),null);
  assert public.update_voice_call(x,'progress',25,0,now(),null);
  assert (select active_seconds from public.ai_usage_logs where voice_call_id=x) = 50;
  assert not public.update_voice_call(x,'final',60,30,null,'remote');
  assert not public.update_voice_call(x,'final',200,0,null,'fallback');
  assert not public.update_voice_call(x,'progress',120,0,now(),null);
  assert (select charged_seconds = 90 and charged_sek = 0.6 from public.voice_calls where id=x);
  assert (select cost_usd = 0.06 and status='measured' from public.ai_usage_logs where voice_call_id=x);
  -- The remaining budget of 0.25 kr buys 30 seconds. A rejected request refunds it.
  r := public.reserve_voice_call(other_user,b,1800,0.85,0.05,0.02,10,'test');
  y := (r->>'id')::uuid;
  assert (r->>'maxSeconds')::int = 30;
  perform public.update_voice_call(y,'failed',0,0,null,'rejected');
  r := public.reserve_voice_call(first_user,a,110,5,0.05,0.02,10,'test');
  x := (r->>'id')::uuid;
  assert (r->>'maxSeconds')::int = 20;
  perform public.bind_voice_call(x,'live-short',null,'gpt-live-1.1');
  perform public.update_voice_call(x,'final',4,0,null,'remote');
  assert (select charged_seconds = 15 from public.voice_calls where id=x);
  assert public.reserve_voice_call(first_user,a,110,5,0.05,0.02,10,'test')->>'error' = 'monthly';
  -- Abandoned setup never leaves the student locked out.
  r := public.reserve_voice_call(other_user,b,1800,5,0.05,0.02,10,'test');
  update public.voice_calls set created_at = now() - interval '61 seconds' where id = (r->>'id')::uuid;
  r := public.reserve_voice_call(other_user,b,1800,5,0.05,0.02,10,'test');
  y := (r->>'id')::uuid;
  assert y is not null;
  perform public.bind_voice_call(y,'live-deleted',null,'gpt-live-1.1');
  delete from public.sessions where id=b;
  assert not public.update_voice_call(y,'progress',20,0,now(),null);
  perform public.update_voice_call(y,'gone',0,0,null,'unknown');
  assert (select state='unconfirmed' and charged_seconds=max_seconds from public.voice_calls where id=y);
  perform public.update_voice_call(y,'final',26,0,null,'remote');
  assert (select charged_seconds=26 from public.voice_calls where id=y);
  delete from public.users where user_id=other_user;
  assert (select user_id is null and session_id is null and live_session_id is null from public.voice_calls where id=y);
end;
$$;
rollback;
