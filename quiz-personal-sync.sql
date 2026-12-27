-- Optional after quiz-personal.sql. Canonical rows remain readable by old clients.
create or replace function public.quiz_personal_patch(
  p_quiz_id text, p_icon_id text, p_user_id uuid, p_base timestamptz, p_patch jsonb
) returns timestamptz language plpgsql security invoker
set search_path=pg_catalog,public as $$
declare
  current_payload jsonb;
  stamp timestamptz;
  entry record;
  revision jsonb;
  field text;
  batch jsonb;
  token text := p_patch #>> '{meta,_syncId}';
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then
    raise insufficient_privilege;
  end if;
  if nullif(token,'') is null then raise invalid_parameter_value; end if;
  select payload,updated_at into current_payload,stamp
    from public.quiz_personal_attempts
    where quiz_id=p_quiz_id and icon_id=p_icon_id and user_id=p_user_id for update;
  if not found then
    if p_base is not null then raise serialization_failure; end if;
    insert into public.quiz_personal_attempts(quiz_id,icon_id,user_id)
      values(p_quiz_id,p_icon_id,p_user_id) returning payload,updated_at into current_payload,stamp;
  elsif current_payload->>'_syncId'=token then
    return stamp;
  elsif stamp is distinct from p_base then
    raise serialization_failure;
  end if;
  current_payload:=current_payload || ((p_patch->'meta') - array['drafts','histories','importImages','importRevisions']);
  foreach field in array array['drafts','histories','importImages','importRevisions'] loop
    if not (current_payload ? field) then
      current_payload:=jsonb_set(current_payload,array[field],'{}');
    end if;
  end loop;
  current_payload:=jsonb_set(current_payload,'{importImages}',(current_payload->'importImages') || coalesce(p_patch->'importImages','{}'));
  for entry in select * from jsonb_each(p_patch->'drafts') loop
    current_payload:=jsonb_set(current_payload,array['drafts',entry.key],
      coalesce(current_payload #> array['drafts',entry.key],'{}') || entry.value);
  end loop;
  foreach field in array array['histories','importRevisions'] loop
    for entry in select * from jsonb_each(p_patch->field) loop
      batch:=coalesce(current_payload #> array[field,entry.key],'[]');
      for revision in select value from jsonb_array_elements(entry.value) loop
        if field='histories' and revision->>'_useDraft'='true' then
          revision:=(revision-'_useDraft') || jsonb_build_object('question',current_payload #> array['drafts',entry.key,'question']);
        end if;
        batch:=batch || jsonb_build_array(revision);
      end loop;
      current_payload:=jsonb_set(current_payload,array[field,entry.key],batch);
    end loop;
  end loop;
  update public.quiz_personal_attempts
    set payload=current_payload, updated_at=greatest(clock_timestamp(),stamp+interval '1 microsecond')
    where quiz_id=p_quiz_id and icon_id=p_icon_id and user_id=p_user_id
    returning updated_at into strict stamp;
  return stamp;
end;
$$;
revoke all on function public.quiz_personal_patch(text,text,uuid,timestamptz,jsonb) from public,anon;
grant execute on function public.quiz_personal_patch(text,text,uuid,timestamptz,jsonb) to authenticated;
