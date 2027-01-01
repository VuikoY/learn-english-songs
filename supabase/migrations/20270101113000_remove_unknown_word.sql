begin;

create or replace function public.remove_unknown_word(
  p_video_id text,
  p_line_id text,
  p_mark_learned boolean default false
)
returns table (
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
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true)
    or p_video_id is null
    or p_video_id !~ '^[A-Za-z0-9_-]{11}$'
    or nullif(btrim(p_line_id), '') is null
  then
    raise exception 'A signed-in user and valid unknown-word phrase are required';
  end if;

  delete from public.user_unknown_words as unknown_word
  where unknown_word.user_id = v_user_id
    and unknown_word.video_id = p_video_id
    and unknown_word.line_id = p_line_id;

  if not found then
    raise exception 'Unknown word is not saved';
  end if;

  if p_mark_learned then
    insert into public.user_settings as settings (
      user_id,
      resolved_unknown_words_count,
      updated_at
    )
    values (v_user_id, 1, v_now)
    on conflict (user_id) do update
      set resolved_unknown_words_count = settings.resolved_unknown_words_count + 1,
          updated_at = excluded.updated_at;
  end if;

  return query
  select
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

revoke all on function public.remove_unknown_word(text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.remove_unknown_word(text, text, boolean)
  to authenticated;

notify pgrst, 'reload schema';

commit;
