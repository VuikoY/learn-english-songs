do $$ begin
  create type public.user_role as enum ('user', 'admin');
exception when duplicate_object then null;
end $$;

-- app_metadata is managed by the server and is included in Supabase JWTs.
update auth.users
set raw_app_meta_data = jsonb_set(
  coalesce(raw_app_meta_data, '{}'::jsonb),
  '{role}',
  to_jsonb(case when raw_app_meta_data ->> 'role' = 'admin' then 'admin' else 'user' end),
  true
);

create or replace function public.set_default_user_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.raw_app_meta_data := jsonb_set(
    coalesce(new.raw_app_meta_data, '{}'::jsonb),
    '{role}',
    to_jsonb(case when new.raw_app_meta_data ->> 'role' = 'admin' then 'admin' else 'user' end),
    true
  );
  return new;
end;
$$;

drop trigger if exists set_default_user_role on auth.users;
create trigger set_default_user_role
before insert or update of raw_app_meta_data on auth.users
for each row execute function public.set_default_user_role();

create or replace function public.force_non_admin_content_private()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), 'user') <> 'admin' then
    new.is_public := false;
  end if;
  return new;
end;
$$;

drop trigger if exists songs_force_non_admin_private on public.songs;
create trigger songs_force_non_admin_private
before insert or update of is_public on public.songs
for each row execute function public.force_non_admin_content_private();

drop trigger if exists word_collections_force_non_admin_private on public.word_collections;
create trigger word_collections_force_non_admin_private
before insert or update of is_public on public.word_collections
for each row execute function public.force_non_admin_content_private();

-- Course authoring and publication are administrator capabilities.
drop policy if exists "Authors insert own courses" on public.courses;
create policy "Admins insert courses" on public.courses
  for insert to authenticated
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Authors update own courses" on public.courses;
create policy "Admins update courses" on public.courses
  for update to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Authors delete own courses" on public.courses;
create policy "Admins delete courses" on public.courses
  for delete to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Authors manage own course units" on public.course_units;
create policy "Admins manage course units" on public.course_units
  for all to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Authors manage own course lessons" on public.course_lessons;
create policy "Admins manage course lessons" on public.course_lessons
  for all to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');
