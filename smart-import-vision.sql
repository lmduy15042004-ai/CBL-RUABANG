-- Additive migration. Apply only after review in the intended Supabase project.
create table if not exists public.smart_import_vision_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  quiz_id text not null,
  region_count integer not null check (region_count between 1 and 4),
  model text not null,
  created_at timestamptz not null default now(),
  input_tokens integer,
  output_tokens integer,
  status text not null default 'reserved' check (status in ('reserved','ok','error'))
);
create table if not exists public.smart_import_vision_cache (
  user_id uuid not null,
  quiz_id text not null,
  content_hash text not null,
  model text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key(user_id,quiz_id,content_hash,model)
);
alter table public.smart_import_vision_usage enable row level security;
alter table public.smart_import_vision_cache enable row level security;
revoke all on public.smart_import_vision_usage, public.smart_import_vision_cache from anon,authenticated;
grant select,insert,update on public.smart_import_vision_usage, public.smart_import_vision_cache to service_role;
grant usage,select on sequence public.smart_import_vision_usage_id_seq to service_role;
create index if not exists smart_import_vision_usage_date on public.smart_import_vision_usage(created_at);
-- Serialize quota reservations (including failed/ongoing requests); no client-provided quota.
create or replace function public.smart_import_reserve_vision(p_user uuid,p_quiz text,p_regions integer,p_model text,p_team_limit integer,p_user_limit integer)
returns bigint language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_id bigint; v_from timestamptz := date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
  if p_regions not between 1 and 4 or p_team_limit<1 or p_user_limit<1 then return null; end if;
  perform pg_advisory_xact_lock(728104221);
  if (select count(*) from public.smart_import_vision_usage where created_at>=v_from)>=p_team_limit
  or (select count(*) from public.smart_import_vision_usage where created_at>=v_from and user_id=p_user)>=p_user_limit then return null; end if;
  insert into public.smart_import_vision_usage(user_id,quiz_id,region_count,model)
    values(p_user,p_quiz,p_regions,p_model) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.smart_import_reserve_vision(uuid,text,integer,text,integer,integer) from public,anon,authenticated;
grant execute on function public.smart_import_reserve_vision(uuid,text,integer,text,integer,integer) to service_role;

-- Private content-addressed attachment bucket. Existing personal-attempt RLS is reused.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('quiz-attempt-images','quiz-attempt-images',false,524288,array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;
drop policy if exists "smart import image insert own" on storage.objects;
create policy "smart import image insert own" on storage.objects for insert to authenticated
with check (
  bucket_id='quiz-attempt-images'
  and (storage.foldername(name))[2]=auth.uid()::text
  and exists(select 1 from public.quiz_personal_attempts a
             where a.quiz_id=(storage.foldername(name))[1] and a.user_id=auth.uid())
);
drop policy if exists "smart import image read permitted" on storage.objects;
create policy "smart import image read permitted" on storage.objects for select to authenticated
using (
  bucket_id='quiz-attempt-images' and
  ((storage.foldername(name))[2]=auth.uid()::text or public.quiz_personal_can_read((storage.foldername(name))[1]))
);
