create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  language_pair text not null check (char_length(btrim(language_pair)) between 1 and 40),
  author_id uuid not null references auth.users(id) on delete cascade,
  is_published boolean not null default false,
  required_review_rounds integer not null default 3 check (required_review_rounds between 1 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists courses_slug_unique_idx on public.courses(slug);
create index if not exists courses_author_created_idx on public.courses(author_id, created_at desc);
create index if not exists courses_public_created_idx on public.courses(is_published, created_at desc);

create table if not exists public.course_units (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 80),
  "order" integer not null check ("order" >= 0),
  created_at timestamptz not null default now(),
  unique (course_id, "order")
);

create table if not exists public.course_lessons (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.course_units(id) on delete cascade,
  collection_id uuid not null references public.word_collections(id) on delete cascade,
  "order" integer not null check ("order" >= 0),
  custom_title text check (custom_title is null or char_length(custom_title) <= 80),
  created_at timestamptz not null default now(),
  unique (unit_id, "order")
);

create table if not exists public.user_course_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  completed_review_rounds integer not null default 0 check (completed_review_rounds >= 0),
  is_completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

alter table public.courses enable row level security;
alter table public.course_units enable row level security;
alter table public.course_lessons enable row level security;
alter table public.user_course_progress enable row level security;

drop policy if exists "Anyone read published courses" on public.courses;
create policy "Anyone read published courses" on public.courses
  for select to anon, authenticated using (is_published = true);

drop policy if exists "Authors read own courses" on public.courses;
create policy "Authors read own courses" on public.courses
  for select to authenticated using (
    (select auth.uid()) = author_id
    and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false
  );

drop policy if exists "Authors insert own courses" on public.courses;
create policy "Authors insert own courses" on public.courses
  for insert to authenticated with check (
    (select auth.uid()) = author_id
    and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false
  );

drop policy if exists "Authors update own courses" on public.courses;
create policy "Authors update own courses" on public.courses
  for update to authenticated
  using ((select auth.uid()) = author_id and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false)
  with check ((select auth.uid()) = author_id and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false);

drop policy if exists "Authors delete own courses" on public.courses;
create policy "Authors delete own courses" on public.courses
  for delete to authenticated using (
    (select auth.uid()) = author_id
    and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false
  );

drop policy if exists "Anyone read published course units" on public.course_units;
create policy "Anyone read published course units" on public.course_units
  for select to anon, authenticated using (
    exists (select 1 from public.courses course where course.id = course_id and course.is_published = true)
  );

drop policy if exists "Authors manage own course units" on public.course_units;
create policy "Authors manage own course units" on public.course_units
  for all to authenticated using (
    exists (select 1 from public.courses course where course.id = course_id and course.author_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.courses course where course.id = course_id and course.author_id = (select auth.uid()))
  );

drop policy if exists "Anyone read published course lessons" on public.course_lessons;
create policy "Anyone read published course lessons" on public.course_lessons
  for select to anon, authenticated using (
    exists (
      select 1
      from public.course_units unit
      join public.courses course on course.id = unit.course_id
      where unit.id = unit_id and course.is_published = true
    )
  );

drop policy if exists "Authors manage own course lessons" on public.course_lessons;
create policy "Authors manage own course lessons" on public.course_lessons
  for all to authenticated using (
    exists (
      select 1
      from public.course_units unit
      join public.courses course on course.id = unit.course_id
      where unit.id = unit_id and course.author_id = (select auth.uid())
    )
  ) with check (
    exists (
      select 1
      from public.course_units unit
      join public.courses course on course.id = unit.course_id
      where unit.id = unit_id and course.author_id = (select auth.uid())
    )
  );

drop policy if exists "Users manage own course progress" on public.user_course_progress;
create policy "Users manage own course progress" on public.user_course_progress
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.courses, public.course_units, public.course_lessons, public.user_course_progress from public, anon, authenticated;
grant select on public.courses, public.course_units, public.course_lessons to anon;
grant select, insert, update, delete on public.courses, public.course_units, public.course_lessons, public.user_course_progress to authenticated;
