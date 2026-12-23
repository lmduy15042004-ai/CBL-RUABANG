-- One-time additive migration: compact quiz upload, expanded into the original shared_quizzes row.
-- Existing clients, images, attempts and RLS policies are unchanged.
create or replace function public.quiz_upload_compact_v1(p_row jsonb, p_images jsonb)
returns void
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  item public.shared_quizzes%rowtype;
  expanded jsonb;
  changed_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  -- Cheap capability probe; performs no writes.
  if p_row is null or p_row = 'null'::jsonb then return; end if;
  if jsonb_typeof(p_images) is distinct from 'array'
     or jsonb_typeof(p_row->'payload'->'questions') is distinct from 'array' then
    raise exception 'Invalid compact quiz format' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_images) as pool(value)
             where jsonb_typeof(pool.value) <> 'string') then
    raise exception 'Invalid image pool' using errcode = '22023';
  end if;
  -- Reject invalid indices rather than silently losing an image.
  if exists (
    select 1
    from jsonb_array_elements(p_row->'payload'->'questions') as q(value)
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(q.value->'stemImages') = 'array'
           then q.value->'stemImages' else '[]'::jsonb end
    ) as img(value)
    where case
      when jsonb_typeof(img.value) = 'string' then false
      when jsonb_typeof(img.value) = 'number' and (img.value #>> '{}') ~ '^[0-9]+$'
        then (img.value #>> '{}')::numeric >= jsonb_array_length(p_images)
      else true end
  ) then
    raise exception 'Invalid compact quiz image reference' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(
    case when jsonb_typeof(q.value->'stemImages') = 'array' then
      jsonb_set(q.value, '{stemImages}', (
        select coalesce(jsonb_agg(
          case when jsonb_typeof(img.value) = 'number'
            then p_images->((img.value #>> '{}')::integer) else img.value end
          order by img.pos), '[]'::jsonb)
        from jsonb_array_elements(q.value->'stemImages') with ordinality as img(value,pos)
      ))
    else q.value end order by q.pos
  ), '[]'::jsonb)
  into expanded
  from jsonb_array_elements(p_row->'payload'->'questions') with ordinality as q(value,pos);

  item := jsonb_populate_record(null::public.shared_quizzes,
    jsonb_set(p_row, '{payload,questions}', expanded));
  -- SECURITY INVOKER: the same table permissions and RLS as a direct REST upsert.
  insert into public.shared_quizzes
    (id,user_id,title,review_date,sid,tid,nid,source_file_name,created_by,payload,updated_at)
  values
    (item.id,item.user_id,item.title,item.review_date,item.sid,item.tid,item.nid,
     item.source_file_name,item.created_by,item.payload,item.updated_at)
  on conflict (id) do update set
    user_id=excluded.user_id,title=excluded.title,review_date=excluded.review_date,
    sid=excluded.sid,tid=excluded.tid,nid=excluded.nid,source_file_name=excluded.source_file_name,
    created_by=excluded.created_by,payload=excluded.payload,updated_at=excluded.updated_at
  where shared_quizzes.updated_at <= excluded.updated_at;
  get diagnostics changed_count = row_count;
  if changed_count = 0 then
    raise exception 'Newer quiz exists' using errcode = '40001';
  end if;
end;
$$;
revoke all on function public.quiz_upload_compact_v1(jsonb,jsonb) from public, anon;
grant execute on function public.quiz_upload_compact_v1(jsonb,jsonb) to authenticated;
notify pgrst, 'reload schema';
