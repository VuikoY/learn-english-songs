begin;

drop function if exists public.get_mistake_counts();

create or replace function public.get_mistake_counts(
  p_source_language text default null
)
returns table (
  total_count bigint,
  due_count bigint,
  resolved_mistakes_count integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true)
  then
    raise exception 'A signed-in user is required';
  end if;

  if nullif(btrim(p_source_language), '') is null then
    return query
    select
      (select count(*)
       from public.user_mistakes as mistake
       where mistake.user_id = v_user_id),
      (select count(*)
       from public.user_mistakes as mistake
       where mistake.user_id = v_user_id
         and mistake.next_review_at <= v_now),
      coalesce((
        select settings.resolved_mistakes_count
        from public.user_settings as settings
        where settings.user_id = v_user_id
      ), 0);
    return;
  end if;

  return query
  select
    (select count(distinct mistake.id)
     from public.user_mistakes as mistake
     join public.transcripts as transcript
       on transcript.video_id = mistake.video_id
      and transcript.language = p_source_language
     cross join lateral jsonb_array_elements(
       case
         when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json
         else '[]'::jsonb
       end
     ) as line(value)
     where mistake.user_id = v_user_id
       and line.value ->> 'id' = mistake.line_id),
    (select count(distinct mistake.id)
     from public.user_mistakes as mistake
     join public.transcripts as transcript
       on transcript.video_id = mistake.video_id
      and transcript.language = p_source_language
     cross join lateral jsonb_array_elements(
       case
         when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json
         else '[]'::jsonb
       end
     ) as line(value)
     where mistake.user_id = v_user_id
       and line.value ->> 'id' = mistake.line_id
       and mistake.next_review_at <= v_now),
    coalesce((
      select settings.resolved_mistakes_count
      from public.user_settings as settings
      where settings.user_id = v_user_id
    ), 0);
end;
$$;

revoke all on function public.get_mistake_counts(text) from public, anon, authenticated;
grant execute on function public.get_mistake_counts(text) to authenticated;

notify pgrst, 'reload schema';

commit;
