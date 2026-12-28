begin;

alter table public.user_settings
  add column if not exists resolved_mistakes_count integer not null default 0;

revoke insert, update on public.user_settings from authenticated;
grant insert (user_id, ui_language, source_language, target_language, settings_json, learning_plan, updated_at)
  on public.user_settings to authenticated;
grant update (user_id, ui_language, source_language, target_language, settings_json, learning_plan, updated_at)
  on public.user_settings to authenticated;

create table public.user_mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null,
  line_index integer not null check (line_index >= 0),
  correct_streak integer not null default 0,
  next_review_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index user_mistakes_user_phrase_uidx
  on public.user_mistakes (user_id, video_id, line_index);
create index user_mistakes_user_next_review_idx
  on public.user_mistakes (user_id, next_review_at);

alter table public.user_mistakes enable row level security;
revoke all privileges on public.user_mistakes from public, anon, authenticated;
grant select, insert, update, delete on public.user_mistakes to authenticated;

create policy "Users manage their own mistakes" on public.user_mistakes
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false
  )
  with check (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false
  );

create or replace function public.record_mistake_attempt(
  p_video_id text,
  p_line_index integer,
  p_is_correct boolean,
  p_from_mistakes_page boolean default false
)
returns table (
  correct_streak integer,
  resolved boolean,
  total_count bigint,
  due_count bigint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_correct_streak integer;
  v_resolved boolean := false;
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true)
    or p_video_id is null
    or p_video_id !~ '^[A-Za-z0-9_-]{11}$'
    or p_line_index is null
    or p_line_index < 0
    or p_is_correct is null
    or p_from_mistakes_page is null
  then
    raise exception 'A signed-in user and valid phrase attempt are required';
  end if;

  if not p_is_correct then
    insert into public.user_mistakes as mistake (
      user_id,
      video_id,
      line_index,
      correct_streak,
      next_review_at,
      updated_at
    )
    values (v_user_id, p_video_id, p_line_index, 0, now(), now())
    on conflict (user_id, video_id, line_index) do update
      set correct_streak = 0,
          next_review_at = now(),
          updated_at = now()
    returning mistake.correct_streak into v_correct_streak;
  elsif p_from_mistakes_page then
    update public.user_mistakes as mistake
    set correct_streak = mistake.correct_streak + 1,
        updated_at = now()
    where mistake.user_id = v_user_id
      and mistake.video_id = p_video_id
      and mistake.line_index = p_line_index
    returning mistake.correct_streak into v_correct_streak;

    if found and v_correct_streak >= 3 then
      delete from public.user_mistakes as mistake
      where mistake.user_id = v_user_id
        and mistake.video_id = p_video_id
        and mistake.line_index = p_line_index;

      insert into public.user_settings as settings (
        user_id,
        resolved_mistakes_count,
        updated_at
      )
      values (v_user_id, 1, now())
      on conflict (user_id) do update
        set resolved_mistakes_count = settings.resolved_mistakes_count + 1,
            updated_at = excluded.updated_at;

      v_resolved := true;
    end if;
  else
    select mistake.correct_streak
    into v_correct_streak
    from public.user_mistakes as mistake
    where mistake.user_id = v_user_id
      and mistake.video_id = p_video_id
      and mistake.line_index = p_line_index;
  end if;

  return query
  select
    v_correct_streak,
    v_resolved,
    (select count(*) from public.user_mistakes as mistake where mistake.user_id = v_user_id),
    (select count(*) from public.user_mistakes as mistake
      where mistake.user_id = v_user_id and mistake.next_review_at <= now());
end;
$$;

revoke all on function public.record_mistake_attempt(text, integer, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.record_mistake_attempt(text, integer, boolean, boolean)
  to authenticated;

create or replace function public.get_mistake_counts()
returns table (
  total_count bigint,
  due_count bigint,
  resolved_mistakes_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true)
  then
    raise exception 'A signed-in user is required';
  end if;

  return query
  select
    (select count(*) from public.user_mistakes as mistake where mistake.user_id = v_user_id),
    (select count(*) from public.user_mistakes as mistake
      where mistake.user_id = v_user_id and mistake.next_review_at <= now()),
    coalesce((
      select settings.resolved_mistakes_count
      from public.user_settings as settings
      where settings.user_id = v_user_id
    ), 0);
end;
$$;

revoke all on function public.get_mistake_counts() from public, anon, authenticated;
grant execute on function public.get_mistake_counts() to authenticated;

notify pgrst, 'reload schema';
commit;
