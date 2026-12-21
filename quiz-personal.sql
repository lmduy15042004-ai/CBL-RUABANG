-- Individual preparation mode. Run once in Supabase SQL Editor.
create table if not exists public.quiz_personal_attempts (
  quiz_id text not null references public.shared_quizzes(id) on delete cascade,
  icon_id text not null check (icon_id in ('doraemon','seiryu','koi')),
  user_id uuid not null default auth.uid(),
  payload jsonb not null default '{"drafts":{},"histories":{},"submittedIds":[],"cursor":0}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (quiz_id, icon_id),
  unique (quiz_id, user_id)
);
alter table public.quiz_personal_attempts enable row level security;
revoke all on public.quiz_personal_attempts from anon;
grant select, insert, update on public.quiz_personal_attempts to authenticated;

-- Own answers are readable at all times; peers' answers only after the
-- logged-in member has submitted every CURRENT question.
-- Definer function avoids recursive RLS; no private payload is returned.
create or replace function public.quiz_personal_can_read(p_quiz_id text)
returns boolean language sql stable security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.shared_quizzes q
    join public.quiz_personal_attempts a on a.quiz_id=q.id and a.user_id=auth.uid()
    where q.id=p_quiz_id
      and jsonb_array_length(coalesce(q.payload->'questions','[]'::jsonb))>0
      and not exists (
        select 1 from jsonb_array_elements(coalesce(q.payload->'questions','[]'::jsonb)) as question(value)
        where not (coalesce(a.payload->'submittedIds','[]'::jsonb) ? (question.value->>'id'))
      )
  )
$$;
revoke all on function public.quiz_personal_can_read(text) from public, anon;
grant execute on function public.quiz_personal_can_read(text) to authenticated;

-- Only progress counts are visible to signed-in members still preparing.
create or replace function public.quiz_personal_progress(p_quiz_id text)
returns table(icon_id text, completed_count integer, total_count integer)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select a.icon_id,
    (select count(*)::integer
     from jsonb_array_elements(coalesce(q.payload->'questions','[]'::jsonb)) as question(value)
     where coalesce(a.payload->'submittedIds','[]'::jsonb) ? (question.value->>'id')),
    jsonb_array_length(coalesce(q.payload->'questions','[]'::jsonb))
  from public.quiz_personal_attempts a
  join public.shared_quizzes q on q.id=a.quiz_id
  where a.quiz_id=p_quiz_id and auth.uid() is not null
$$;
revoke all on function public.quiz_personal_progress(text) from public, anon;
grant execute on function public.quiz_personal_progress(text) to authenticated;

drop policy if exists "quiz_personal_read_group" on public.quiz_personal_attempts;
create policy "quiz_personal_read_group" on public.quiz_personal_attempts for select to authenticated
  using (auth.uid() = user_id or public.quiz_personal_can_read(quiz_id));
drop policy if exists "quiz_personal_insert_own" on public.quiz_personal_attempts;
create policy "quiz_personal_insert_own" on public.quiz_personal_attempts for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "quiz_personal_update_own" on public.quiz_personal_attempts;
create policy "quiz_personal_update_own" on public.quiz_personal_attempts for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
