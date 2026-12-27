-- Append to tests/quiz-upload-compact.sql only in the disposable CI database.
\ir ../quiz-personal.sql
\ir ../quiz-personal-sync.sql
do $$ begin
  if has_function_privilege('anon','public.quiz_personal_patch(text,text,uuid,timestamptz,jsonb)','EXECUTE') then
    raise exception 'Anonymous RPC access';
  end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$
declare
  base timestamptz;
  saved timestamptz;
  actual jsonb;
  patch jsonb := '{"meta":{"_syncId":"second"},"drafts":{"q1":{"reason":"second"}},"histories":{"q1":[{"reason":"second","_useDraft":true}]}}';
begin
  base:=public.quiz_personal_patch('fixture','koi',auth.uid(),null,
    '{"meta":{"_syncId":"first"},"drafts":{"q1":{"question":{"stemImages":["image"]},"reason":"first"},"q2":{"reason":"keep"}},"histories":{"q1":[{"reason":"first"}]}}');
  saved:=public.quiz_personal_patch('fixture','koi',auth.uid(),base,patch);
  if public.quiz_personal_patch('fixture','koi',auth.uid(),base,patch) is distinct from saved then
    raise exception 'Duplicate append';
  end if;
  select payload into strict actual from public.quiz_personal_attempts where quiz_id='fixture' and icon_id='koi';
  if actual #>> '{drafts,q2,reason}' is distinct from 'keep'
    or actual #>> '{histories,q1,1,question,stemImages,0}' is distinct from 'image'
    or jsonb_array_length(actual #> '{histories,q1}') is distinct from 2 then
    raise exception 'Delta corrupted history or images';
  end if;
  begin
    perform public.quiz_personal_patch('fixture','koi',auth.uid(),base,'{"meta":{"_syncId":"stale"}}');
    raise exception 'Stale write';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  if exists(select 1 from public.quiz_personal_attempts where icon_id='koi') then raise exception 'Private data leaked'; end if;
  begin
    perform public.quiz_personal_patch('fixture','koi','00000000-0000-0000-0000-000000000001',saved,patch);
    raise exception 'Wrong owner';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
