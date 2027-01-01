begin;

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
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
  v_next_streak integer;
  v_resolved boolean := false;
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true)
    or p_video_id is null
    or p_video_id !~ '^[A-Za-z0-9_-]{11}$'
    or nullif(btrim(p_line_id), '') is null
  then
    raise exception 'A signed-in user and valid unknown-word phrase are required';
  end if;

  select unknown_word.correct_streak + 1
  into v_next_streak
  from public.user_unknown_words as unknown_word
  where unknown_word.user_id = v_user_id
    and unknown_word.video_id = p_video_id
    and unknown_word.line_id = p_line_id
    and unknown_word.next_review_at <= v_now
  for update;

  if not found then
    raise exception 'The unknown-word phrase is not due for review';
  end if;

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
          when v_next_streak = 1 then v_now + interval '3 days'
          else v_now + interval '7 days'
        end,
        updated_at = v_now
    where unknown_word.user_id = v_user_id
      and unknown_word.video_id = p_video_id
      and unknown_word.line_id = p_line_id;
  end if;

  return query
  select
    v_next_streak,
    v_resolved,
    (select count(*)
     from public.user_unknown_words as unknown_word
     where unknown_word.user_id = v_user_id),
    (select count(*)
     from public.user_unknown_words as unknown_word
     where unknown_word.user_id = v_user_id
       and unknown_word.next_review_at <= v_now),
    coalesce((select settings.resolved_unknown_words_count
              from public.user_settings as settings
              where settings.user_id = v_user_id), 0);
end;
$$;

revoke all on function public.record_unknown_word_review(text, text)
  from public, anon, authenticated;
grant execute on function public.record_unknown_word_review(text, text)
  to authenticated;

notify pgrst, 'reload schema';

commit;
