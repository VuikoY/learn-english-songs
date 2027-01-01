begin;

alter table public.user_unknown_words
  alter column correct_streak set default 0,
  alter column next_review_at set default (now() + interval '24 hours');

create or replace function public.add_unknown_word(
  p_video_id text,
  p_line_id text,
  p_word text
)
returns table (
  words text[],
  added boolean,
  total_count bigint,
  due_count bigint,
  resolved_unknown_words_count integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
  v_word text := nullif(btrim(p_word), '');
  v_words text[];
  v_rows integer;
  v_added boolean;
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true)
    or p_video_id is null
    or p_video_id !~ '^[A-Za-z0-9_-]{11}$'
    or nullif(btrim(p_line_id), '') is null
    or v_word is null
  then
    raise exception 'A signed-in user and valid unknown word are required';
  end if;

  insert into public.user_unknown_words as unknown_word (
    user_id,
    video_id,
    line_id,
    words,
    correct_streak,
    next_review_at,
    updated_at
  )
  values (
    v_user_id,
    p_video_id,
    btrim(p_line_id),
    array[v_word],
    0,
    v_now + interval '24 hours',
    v_now
  )
  on conflict (user_id, video_id, line_id) do update
  set words = array_append(unknown_word.words, v_word),
      correct_streak = 0,
      next_review_at = v_now + interval '24 hours',
      updated_at = v_now
  where not exists (
    select 1
    from unnest(unknown_word.words) as saved_word(value)
    where lower(btrim(saved_word.value)) = lower(v_word)
  )
  returning unknown_word.words into v_words;

  get diagnostics v_rows = row_count;
  v_added := v_rows > 0;
  if not v_added then
    select unknown_word.words
    into v_words
    from public.user_unknown_words as unknown_word
    where unknown_word.user_id = v_user_id
      and unknown_word.video_id = p_video_id
      and unknown_word.line_id = btrim(p_line_id);
  end if;

  return query
  select
    v_words,
    v_added,
    (select coalesce(sum(word_counts.word_count), 0)::bigint
     from (
       select unknown_word.id, count(distinct lower(btrim(saved_word.value))) as word_count
       from public.user_unknown_words as unknown_word
       cross join lateral unnest(unknown_word.words) as saved_word(value)
       where unknown_word.user_id = v_user_id
         and nullif(btrim(saved_word.value), '') is not null
       group by unknown_word.id
     ) as word_counts),
    (select coalesce(sum(word_counts.word_count), 0)::bigint
     from (
       select unknown_word.id, count(distinct lower(btrim(saved_word.value))) as word_count
       from public.user_unknown_words as unknown_word
       cross join lateral unnest(unknown_word.words) as saved_word(value)
       where unknown_word.user_id = v_user_id
         and unknown_word.next_review_at <= v_now
         and nullif(btrim(saved_word.value), '') is not null
       group by unknown_word.id
     ) as word_counts),
    coalesce((select settings.resolved_unknown_words_count
              from public.user_settings as settings
              where settings.user_id = v_user_id), 0);
end;
$$;

create or replace function public.record_unknown_word_review(
  p_video_id text,
  p_line_id text,
  p_is_correct boolean
)
returns table (
  correct_streak integer,
  resolved boolean,
  total_count bigint,
  due_count bigint,
  resolved_unknown_words_count integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
  v_current_streak integer;
  v_next_streak integer;
  v_next_review_at timestamptz;
  v_resolved boolean := false;
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true)
    or p_video_id is null
    or p_video_id !~ '^[A-Za-z0-9_-]{11}$'
    or nullif(btrim(p_line_id), '') is null
    or p_is_correct is null
  then
    raise exception 'A signed-in user and valid unknown-word phrase are required';
  end if;

  select unknown_word.correct_streak, unknown_word.next_review_at
  into v_current_streak, v_next_review_at
  from public.user_unknown_words as unknown_word
  where unknown_word.user_id = v_user_id
    and unknown_word.video_id = p_video_id
    and unknown_word.line_id = p_line_id
  for update;

  if not found then
    raise exception 'The unknown-word phrase is not saved';
  end if;

  if p_is_correct then
    if v_next_review_at > v_now then
      raise exception 'The unknown-word phrase is not due for review';
    end if;

    v_next_streak := v_current_streak + 1;
    if v_next_streak >= 3 then
      delete from public.user_unknown_words as unknown_word
      where unknown_word.user_id = v_user_id
        and unknown_word.video_id = p_video_id
        and unknown_word.line_id = p_line_id;

      insert into public.user_settings as settings (
        user_id,
        resolved_unknown_words_count,
        updated_at
      )
      values (v_user_id, 1, v_now)
      on conflict (user_id) do update
        set resolved_unknown_words_count = settings.resolved_unknown_words_count + 1,
            updated_at = excluded.updated_at;

      v_resolved := true;
    else
      update public.user_unknown_words as unknown_word
      set correct_streak = v_next_streak,
          next_review_at = case
            when v_next_streak = 1 then v_now + interval '72 hours'
            else v_now + interval '168 hours'
          end,
          updated_at = v_now
      where unknown_word.user_id = v_user_id
        and unknown_word.video_id = p_video_id
        and unknown_word.line_id = p_line_id;
    end if;
  else
    v_next_streak := 0;
    update public.user_unknown_words as unknown_word
    set correct_streak = 0,
        next_review_at = v_now + interval '24 hours',
        updated_at = v_now
    where unknown_word.user_id = v_user_id
      and unknown_word.video_id = p_video_id
      and unknown_word.line_id = p_line_id;
  end if;

  return query
  select
    v_next_streak,
    v_resolved,
    (select coalesce(sum(word_counts.word_count), 0)::bigint
     from (
       select unknown_word.id, count(distinct lower(btrim(saved_word.value))) as word_count
       from public.user_unknown_words as unknown_word
       cross join lateral unnest(unknown_word.words) as saved_word(value)
       where unknown_word.user_id = v_user_id
         and nullif(btrim(saved_word.value), '') is not null
       group by unknown_word.id
     ) as word_counts),
    (select coalesce(sum(word_counts.word_count), 0)::bigint
     from (
       select unknown_word.id, count(distinct lower(btrim(saved_word.value))) as word_count
       from public.user_unknown_words as unknown_word
       cross join lateral unnest(unknown_word.words) as saved_word(value)
       where unknown_word.user_id = v_user_id
         and unknown_word.next_review_at <= v_now
         and nullif(btrim(saved_word.value), '') is not null
       group by unknown_word.id
     ) as word_counts),
    coalesce((select settings.resolved_unknown_words_count
              from public.user_settings as settings
              where settings.user_id = v_user_id), 0);
end;
$$;

create or replace function public.record_unknown_word_review(
  p_video_id text,
  p_line_id text
)
returns table (
  correct_streak integer,
  resolved boolean,
  total_count bigint,
  due_count bigint,
  resolved_unknown_words_count integer
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select *
  from public.record_unknown_word_review(p_video_id, p_line_id, true);
$$;

revoke all on function public.add_unknown_word(text, text, text)
  from public, anon, authenticated;
grant execute on function public.add_unknown_word(text, text, text)
  to authenticated;

revoke all on function public.record_unknown_word_review(text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.record_unknown_word_review(text, text, boolean)
  to authenticated;

revoke all on function public.record_unknown_word_review(text, text)
  from public, anon, authenticated;
grant execute on function public.record_unknown_word_review(text, text)
  to authenticated;

notify pgrst, 'reload schema';

commit;
