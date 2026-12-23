-- Chạy toàn bộ đoạn SQL này trong Supabase Dashboard -> SQL Editor -> New query

-- 1. Tạo bảng lưu danh sách tài liệu chia sẻ của nhóm (có gắn user_id người đăng)
create table if not exists public.shared_files (
  id text primary key,
  user_id uuid default auth.uid(),
  name text not null,
  storage_path text not null,
  public_url text not null,
  size bigint default 0,
  sid text default '',
  tid text default '',
  nid text default '',
  kind text default 'Tài liệu tham khảo',
  ext text not null,
  tags text default '',
  uploaded_by text default 'Thành viên',
  updated text not null,
  uploaded_at timestamptz not null default now()
);

alter table public.shared_files
  add column if not exists user_id uuid default auth.uid();

-- 2. Bật RLS: thành viên đã đăng nhập mới xem và tải tài liệu lên được; chỉ người đăng mới được xóa
alter table public.shared_files enable row level security;

drop policy if exists "cobala_read_files" on public.shared_files;
create policy "cobala_read_files"
  on public.shared_files for select
  to authenticated
  using (true);

drop policy if exists "cobala_insert_files" on public.shared_files;
create policy "cobala_insert_files"
  on public.shared_files for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "cobala_delete_files" on public.shared_files;
create policy "cobala_delete_files"
  on public.shared_files for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. Bật đồng bộ thời gian thực (Realtime) cho bảng shared_files
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'shared_files'
  ) then
    alter publication supabase_realtime add table public.shared_files;
  end if;
end $$;

-- 4. Tạo Storage bucket công khai tên "cobala-files" (tối đa 50MB/tệp)
insert into storage.buckets (id, name, public, file_size_limit)
values ('cobala-files', 'cobala-files', true, 52428800)
on conflict (id) do update set public = true;

-- 5. Quyền Storage: ai cũng đọc được qua link, thành viên đăng nhập mới tải lên và xóa tệp của mình
drop policy if exists "cobala_storage_select" on storage.objects;
create policy "cobala_storage_select"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'cobala-files');

drop policy if exists "cobala_storage_insert" on storage.objects;
create policy "cobala_storage_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'cobala-files');

drop policy if exists "cobala_storage_delete" on storage.objects;
create policy "cobala_storage_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'cobala-files' and owner = auth.uid());

-- 6. Bổ sung cột mã tài liệu (doc_code) và ảnh bìa (cover_url) + cấp quyền bảng
alter table public.shared_files
  add column if not exists doc_code text default '',
  add column if not exists cover_url text default '';

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.shared_files to anon, authenticated;

drop policy if exists "cobala_update_files" on public.shared_files;
create policy "cobala_update_files"
  on public.shared_files for update
  to authenticated
  using (true)
  with check (true);

-- 7. Bảng bộ đề ôn tập trắc nghiệm dùng chung cho cả nhóm (đồng bộ thời gian thực)
create table if not exists public.shared_quizzes (
  id text primary key,
  user_id uuid default auth.uid(),
  title text not null,
  review_date text not null,
  sid text default '',
  tid text default '',
  nid text default '',
  source_file_name text default '',
  created_by text default 'Thành viên',
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.shared_quizzes enable row level security;

grant select, insert, update, delete on table public.shared_quizzes to anon, authenticated;

drop policy if exists "cobala_read_quizzes" on public.shared_quizzes;
create policy "cobala_read_quizzes"
  on public.shared_quizzes for select
  to authenticated
  using (true);

drop policy if exists "cobala_insert_quizzes" on public.shared_quizzes;
create policy "cobala_insert_quizzes"
  on public.shared_quizzes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "cobala_update_quizzes" on public.shared_quizzes;
create policy "cobala_update_quizzes"
  on public.shared_quizzes for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "cobala_delete_quizzes" on public.shared_quizzes;
create policy "cobala_delete_quizzes"
  on public.shared_quizzes for delete
  to authenticated
  using (auth.uid() = user_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'shared_quizzes'
  ) then
    alter publication supabase_realtime add table public.shared_quizzes;
  end if;
end $$;

-- 8. Bảng bài soạn nhóm kiểu Notion/AppFlowy (đồng bộ tự động đa tài khoản & PC/iPhone)
create table if not exists public.shared_notes (
  id text primary key,
  user_id uuid default auth.uid(),
  sid text default '',
  tid text default '',
  name text not null,
  tags text default '',
  body text default '',
  blocks jsonb not null default '[]'::jsonb,
  updated_by text default 'Thành viên',
  updated text not null,
  updated_at timestamptz not null default now()
);

alter table public.shared_notes enable row level security;

grant select, insert, update, delete on table public.shared_notes to anon, authenticated;

drop policy if exists "cobala_read_notes" on public.shared_notes;
create policy "cobala_read_notes"
  on public.shared_notes for select
  to authenticated
  using (true);

drop policy if exists "cobala_insert_notes" on public.shared_notes;
create policy "cobala_insert_notes"
  on public.shared_notes for insert
  to authenticated
  with check (true);

drop policy if exists "cobala_update_notes" on public.shared_notes;
create policy "cobala_update_notes"
  on public.shared_notes for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "cobala_delete_notes" on public.shared_notes;
create policy "cobala_delete_notes"
  on public.shared_notes for delete
  to authenticated
  using (auth.uid() = user_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'shared_notes'
  ) then
    alter publication supabase_realtime add table public.shared_notes;
  end if;
end $$;

-- 9. Bảng Thắc mắc theo bài học (Realtime Q&A) & Mốc đã đọc của từng thành viên (v2.1.0)
create table if not exists public.lesson_questions (
  id text primary key,
  lesson_id text not null,
  author_id uuid default auth.uid(),
  author_name text default 'Thành viên',
  content text not null,
  is_resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_lesson_questions_lesson_created
  on public.lesson_questions (lesson_id, created_at desc);

alter table public.lesson_questions enable row level security;
grant select, insert, update, delete on table public.lesson_questions to anon, authenticated;

drop policy if exists "cobala_read_questions" on public.lesson_questions;
create policy "cobala_read_questions"
  on public.lesson_questions for select
  to authenticated
  using (true);

drop policy if exists "cobala_insert_questions" on public.lesson_questions;
create policy "cobala_insert_questions"
  on public.lesson_questions for insert
  to authenticated
  with check (auth.uid() = author_id);

drop policy if exists "cobala_update_questions" on public.lesson_questions;
create policy "cobala_update_questions"
  on public.lesson_questions for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "cobala_delete_questions" on public.lesson_questions;
create policy "cobala_delete_questions"
  on public.lesson_questions for delete
  to authenticated
  using (auth.uid() = author_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'lesson_questions'
  ) then
    alter publication supabase_realtime add table public.lesson_questions;
  end if;
end $$;

create table if not exists public.user_lesson_reads (
  user_id uuid not null default auth.uid(),
  lesson_id text not null,
  last_seen_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table public.user_lesson_reads enable row level security;
grant select, insert, update, delete on table public.user_lesson_reads to anon, authenticated;

drop policy if exists "cobala_read_lesson_reads" on public.user_lesson_reads;
create policy "cobala_read_lesson_reads"
  on public.user_lesson_reads for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "cobala_insert_lesson_reads" on public.user_lesson_reads;
create policy "cobala_insert_lesson_reads"
  on public.user_lesson_reads for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "cobala_update_lesson_reads" on public.user_lesson_reads;
create policy "cobala_update_lesson_reads"
  on public.user_lesson_reads for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 10. Migration: Chuyển toàn bộ bài soạn nhóm/thắc mắc cũ trong shared_notes sang "Bài soạn tại buổi học" (snote::)
insert into public.shared_notes (id, user_id, sid, tid, name, tags, body, blocks, updated_by, updated, updated_at)
select
  'snote::' || id,
  user_id,
  sid,
  tid,
  name,
  tags,
  body,
  blocks,
  updated_by,
  updated,
  updated_at
from public.shared_notes
where id not like 'pnote::%'
  and id not like 'snote::%'
on conflict (id) do nothing;

-- 11. Server-clock updated_at triggers & lesson_questions delta sync index (v2.2.38)
alter table public.lesson_questions
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_lesson_questions_updated_at
  on public.lesson_questions (updated_at desc);

create or replace function public.cobala_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_shared_notes_updated_at on public.shared_notes;
create trigger trg_shared_notes_updated_at
  before update on public.shared_notes
  for each row execute function public.cobala_set_updated_at();

drop trigger if exists trg_lesson_questions_updated_at on public.lesson_questions;
create trigger trg_lesson_questions_updated_at
  before update on public.lesson_questions
  for each row execute function public.cobala_set_updated_at();

-- 12. Đồng bộ lịch học (user_events) & tiến độ cá nhân (user_study_state) PC <-> iPhone (v2.2.39)
create table if not exists public.user_events (
  id text primary key,
  user_id uuid not null default auth.uid(),
  payload jsonb not null default '{}'::jsonb,
  is_deleted boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_events_user_updated
  on public.user_events (user_id, updated_at desc);

alter table public.user_events enable row level security;
grant select, insert, update, delete on table public.user_events to anon, authenticated;

drop policy if exists "cobala_read_user_events" on public.user_events;
create policy "cobala_read_user_events"
  on public.user_events for select
  to authenticated
  using (true);

drop policy if exists "cobala_insert_user_events" on public.user_events;
create policy "cobala_insert_user_events"
  on public.user_events for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "cobala_update_user_events" on public.user_events;
create policy "cobala_update_user_events"
  on public.user_events for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "cobala_delete_user_events" on public.user_events;
create policy "cobala_delete_user_events"
  on public.user_events for delete
  to authenticated
  using (auth.uid() = user_id);

drop trigger if exists trg_user_events_updated_at on public.user_events;
create trigger trg_user_events_updated_at
  before update on public.user_events
  for each row execute function public.cobala_set_updated_at();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'user_events'
  ) then
    alter publication supabase_realtime add table public.user_events;
  end if;
end $$;

create table if not exists public.user_study_state (
  user_id uuid primary key default auth.uid(),
  sessions jsonb not null default '[]'::jsonb,
  reviews jsonb not null default '[]'::jsonb,
  lesson_progress jsonb not null default '{}'::jsonb,
  intervals jsonb not null default '[1,3,7,14,30]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_study_state enable row level security;
grant select, insert, update, delete on table public.user_study_state to anon, authenticated;

drop policy if exists "cobala_read_user_study_state" on public.user_study_state;
create policy "cobala_read_user_study_state"
  on public.user_study_state for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "cobala_insert_user_study_state" on public.user_study_state;
create policy "cobala_insert_user_study_state"
  on public.user_study_state for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "cobala_update_user_study_state" on public.user_study_state;
create policy "cobala_update_user_study_state"
  on public.user_study_state for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists trg_user_study_state_updated_at on public.user_study_state;
create trigger trg_user_study_state_updated_at
  before update on public.user_study_state
  for each row execute function public.cobala_set_updated_at();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'user_study_state'
  ) then
    alter publication supabase_realtime add table public.user_study_state;
  end if;
end $$;

-- =====================================================================
-- 13) TỰ ĐỘNG ĐỒNG BỘ TÊN HIỆN DIỆN (uploaded_by) TRÊN shared_files
--     Chạy 1 lần trong Supabase SQL Editor để cập nhật các bài cũ
--     (vd: 2251010421) và tự động đổi tên về sau mỗi khi thành viên sửa hồ sơ.
-- =====================================================================
update public.shared_files sf
set uploaded_by = coalesce(
  nullif(trim(u.raw_user_meta_data->>'display_name'), ''),
  nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
  sf.uploaded_by
)
from auth.users u
where sf.user_id = u.id;

create or replace function public.sync_shared_files_uploader_name()
returns trigger
language plpgsql
security definer
as $$
declare
  new_name text;
begin
  new_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'full_name'), '')
  );
  if new_name is not null then
    update public.shared_files
    set uploaded_by = new_name
    where user_id = new.id
      and uploaded_by is distinct from new_name;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_shared_files_uploader_name on auth.users;
create trigger trg_sync_shared_files_uploader_name
  after update of raw_user_meta_data on auth.users
  for each row execute function public.sync_shared_files_uploader_name();



-- Individual quiz preparation workflow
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
