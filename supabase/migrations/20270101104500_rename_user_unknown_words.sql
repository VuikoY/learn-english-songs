begin;

do $migration$
begin
  if to_regclass('public.unknown_words') is not null
     and to_regclass('public.user_unknown_words') is null then
    alter table public.unknown_words rename to user_unknown_words;
  elsif to_regclass('public.unknown_words') is not null
        and to_regclass('public.user_unknown_words') is not null then
    insert into public.user_unknown_words (
      id,
      user_id,
      video_id,
      line_id,
      words,
      correct_streak,
      next_review_at,
      created_at,
      updated_at
    )
    select
      id,
      user_id,
      video_id,
      line_id,
      words,
      correct_streak,
      next_review_at,
      created_at,
      updated_at
    from public.unknown_words
    on conflict (user_id, video_id, line_id) do update
    set
      words = excluded.words,
      correct_streak = greatest(public.user_unknown_words.correct_streak, excluded.correct_streak),
      next_review_at = least(public.user_unknown_words.next_review_at, excluded.next_review_at),
      updated_at = greatest(public.user_unknown_words.updated_at, excluded.updated_at);

    drop table public.unknown_words;
  end if;
end
$migration$;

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

notify pgrst, 'reload schema';
commit;
