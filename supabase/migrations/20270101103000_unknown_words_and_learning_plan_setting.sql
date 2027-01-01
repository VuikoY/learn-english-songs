begin;

do $migration$
begin
  if to_regclass('public.unknown_words') is not null
     and to_regclass('public.user_unknown_words') is null then
    alter table public.unknown_words rename to user_unknown_words;
  elsif to_regclass('public.user_unknown_words') is null then
    create table public.user_unknown_words (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      video_id text not null,
      line_id text not null,
      words text[] not null,
      correct_streak integer not null default 0,
      next_review_at timestamptz not null default now(),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      constraint user_unknown_words_user_phrase_key unique (user_id, video_id, line_id)
    );
  end if;
end
$migration$;

create index if not exists user_unknown_words_user_next_review_idx
  on public.user_unknown_words (user_id, next_review_at);

alter table public.user_unknown_words enable row level security;
revoke all privileges on public.user_unknown_words from public, anon, authenticated;
grant select, insert, update, delete on public.user_unknown_words to authenticated;

drop policy if exists "Users manage their own unknown words" on public.user_unknown_words;
create policy "Users manage their own unknown words" on public.user_unknown_words
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false
  )
  with check (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false
  );

alter table public.user_settings
  alter column learning_plan set default
  '{"config":{"daily_words_goal":300,"mistakes_enabled":true,"media_enabled":true,"collection_enabled":true,"sprint_enabled":true,"include_unknown_words":false},"today":{"date":"1970-01-01","media_done":false,"collection_done":false,"sprint_done":false}}'::jsonb;

alter table public.user_settings
  add column if not exists resolved_unknown_words_count integer not null default 0;

update public.user_settings
set learning_plan = jsonb_set(
  learning_plan,
  '{config,include_unknown_words}',
  'false'::jsonb,
  true
)
where jsonb_typeof(learning_plan) = 'object'
  and jsonb_typeof(learning_plan -> 'config') = 'object'
  and not ((learning_plan -> 'config') ? 'include_unknown_words');

notify pgrst, 'reload schema';
commit;
