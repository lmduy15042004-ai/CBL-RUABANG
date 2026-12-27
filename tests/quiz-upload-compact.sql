\set ON_ERROR_STOP on
-- Isolated disposable database, never run on production.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.shared_quizzes (
  id text primary key, user_id uuid default auth.uid(), title text not null, review_date text not null,
  sid text default '', tid text default '', nid text default '', source_file_name text default '',
  created_by text default 'Thành viên', payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.shared_quizzes enable row level security;
grant select,insert,update,delete on public.shared_quizzes to authenticated;
create policy cobala_read_quizzes on public.shared_quizzes for select to authenticated using(true);
create policy cobala_insert_quizzes on public.shared_quizzes for insert to authenticated with check(auth.uid()=user_id);
create policy cobala_update_quizzes on public.shared_quizzes for update to authenticated using(true) with check(true);
\ir ../quiz-upload-compact.sql

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select public.quiz_upload_compact_v1(null,'[]');
do $$
declare
  packed jsonb := '{"id":"fixture","user_id":"00000000-0000-0000-0000-000000000001","title":"Fixture","review_date":"2026-12-23","updated_at":"2026-12-23T12:00:00Z","payload":{"questions":[{"id":"q1","stemImages":[0,1,"https://example.invalid/image",0],"refAnswer":"B"},{"id":"q2","stemImages":[1]},{"id":"q3","stemImages":[]},{"id":"q4","explanation":"unchanged"}],"personalFirst":true}}';
  pool jsonb := '["data:image/png;base64,AAAA","data:image/png;base64,BBBB"]';
  expected jsonb := '{"questions":[{"id":"q1","stemImages":["data:image/png;base64,AAAA","data:image/png;base64,BBBB","https://example.invalid/image","data:image/png;base64,AAAA"],"refAnswer":"B"},{"id":"q2","stemImages":["data:image/png;base64,BBBB"]},{"id":"q3","stemImages":[]},{"id":"q4","explanation":"unchanged"}],"personalFirst":true}';
begin
  perform public.quiz_upload_compact_v1(packed,pool);
  if (select payload from public.shared_quizzes where id='fixture') is distinct from expected then
    raise exception 'Lossless expansion failed';
  end if;
  perform public.quiz_upload_compact_v1(packed,pool);
  if (select count(*) from public.shared_quizzes) <> 1 then raise exception 'Retry created duplicate'; end if;
  begin
    perform public.quiz_upload_compact_v1(jsonb_set(packed,'{payload,questions,0,stemImages}','[99]'),pool);
    raise exception 'Invalid image reference accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.quiz_upload_compact_v1(jsonb_set(packed,'{updated_at}','"2026-12-22T12:00:00Z"'),pool);
    raise exception 'Stale write accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.quiz_upload_compact_v1(jsonb_set(jsonb_set(packed,'{id}','"other"'),'{user_id}','"00000000-0000-0000-0000-000000000002"'),pool);
    raise exception 'RLS bypassed';
  exception when insufficient_privilege then null; end;
  if exists(select 1 from public.shared_quizzes where id='other') then raise exception 'Unauthorized row created'; end if;
  raise notice 'PASS lossless canonical expansion, idempotency, stale write, invalid index and RLS';
end;
$$;
reset role;
do $$ begin
  if has_function_privilege('anon','public.quiz_upload_compact_v1(jsonb,jsonb)','EXECUTE') then
    raise exception 'Anonymous RPC access';
  end if;
end $$;
\ir personal-sync.sql
