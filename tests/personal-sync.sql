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
  committed_a jsonb;
  final_stamp timestamptz;
  next_patch jsonb := '{"meta":{"_syncId":"third"},"drafts":{"q1":{"reason":"third"}},"histories":{"q1":[{"reason":"third","_useDraft":true}]},"importRevisions":{"q1":[{"reason":"third"}]}}';
  patch jsonb := '{"meta":{"_syncId":"second"},"drafts":{"q1":{"reason":"second"}},"histories":{"q1":[{"reason":"second","_useDraft":true}]}}';
begin
  base:=public.quiz_personal_patch('fixture','koi',auth.uid(),null,
    '{"meta":{"_syncId":"first"},"drafts":{"q1":{"question":{"stemImages":["image"]},"reason":"first"},"q2":{"reason":"keep"}},"histories":{"q1":[{"reason":"first"}]},"importImages":{"img":"data:fixture"},"importRevisions":{"q1":[{"reason":"first"}]}}');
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
  -- A committed, but its response was lost. Confirm only its operation and revision.
  select payload,updated_at into strict committed_a,base from public.quiz_personal_attempts
    where quiz_id='fixture' and icon_id='koi' and user_id=auth.uid();
  if committed_a->>'_syncId' is distinct from 'second' or base is distinct from saved then
    raise exception 'ACK projection cannot confirm operation A';
  end if;
  final_stamp:=public.quiz_personal_patch('fixture','koi',auth.uid(),saved,next_patch);
  if final_stamp <= saved then raise exception 'Revision did not advance'; end if;
  if public.quiz_personal_patch('fixture','koi',auth.uid(),saved,next_patch) is distinct from final_stamp then
    raise exception 'Operation B was not idempotent';
  end if;
  select payload into strict actual from public.quiz_personal_attempts where quiz_id='fixture' and icon_id='koi' and user_id=auth.uid();
  if actual is distinct from (committed_a || jsonb_build_object(
    '_syncId','third',
    'drafts',jsonb_set(committed_a->'drafts','{q1,reason}','"third"'),
    'histories',jsonb_set(committed_a->'histories','{q1}',(committed_a #> '{histories,q1}') || '[{"reason":"third","question":{"stemImages":["image"]}}]'::jsonb),
    'importRevisions',jsonb_set(committed_a->'importRevisions','{q1}',(committed_a #> '{importRevisions,q1}') || '[{"reason":"third"}]'::jsonb))) then
    raise exception 'Operation B changed unrelated JSONB fields or duplicated revisions';
  end if;
  begin
    perform public.quiz_personal_patch('fixture','koi',auth.uid(),saved,'{"meta":{"_syncId":"other-device"}}');
    raise exception 'Overwrote operation B with a stale write';
  exception when serialization_failure then null; end;
  if not exists(select 1 from public.quiz_personal_attempts where quiz_id='fixture' and icon_id='koi' and payload=actual and updated_at=final_stamp) then
    raise exception 'Stale write changed canonical payload';
  end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  if exists(select 1 from public.quiz_personal_attempts where icon_id='koi') then raise exception 'Private data leaked'; end if;
  begin
    perform public.quiz_personal_patch('fixture','koi','00000000-0000-0000-0000-000000000001',saved,patch);
    raise exception 'Wrong owner';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
