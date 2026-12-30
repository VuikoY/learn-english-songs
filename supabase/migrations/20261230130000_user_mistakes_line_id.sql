begin;

alter table public.user_mistakes
  add column if not exists line_id text;

update public.user_mistakes as mistake
set line_id = subtitle.value ->> 'id'
from public.transcripts as transcript
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(transcript.lines_json) = 'array' then transcript.lines_json
    else '[]'::jsonb
  end
) with ordinality as subtitle(value, position)
where transcript.video_id = mistake.video_id
  and mistake.line_index >= 0
  and subtitle.position - 1 = mistake.line_index
  and nullif(subtitle.value ->> 'id', '') is not null;

delete from public.user_mistakes
where line_id is null;

with ranked_mistakes as (
  select
    id,
    row_number() over (
      partition by user_id, video_id, line_id
      order by updated_at desc, correct_streak desc, created_at desc, id desc
    ) as duplicate_rank
  from public.user_mistakes
)
delete from public.user_mistakes as mistake
using ranked_mistakes as ranked
where mistake.id = ranked.id
  and ranked.duplicate_rank > 1;

alter table public.user_mistakes
  alter column line_id set not null;

drop index if exists public.user_mistakes_user_phrase_uidx;
alter table public.user_mistakes
  drop column line_index;

create unique index user_mistakes_user_phrase_uidx
  on public.user_mistakes (user_id, video_id, line_id);

create or replace function public.record_mistake_attempt(
  p_video_id text,
  p_line_id text,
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
    or nullif(btrim(p_line_id), '') is null
    or p_is_correct is null
    or p_from_mistakes_page is null
  then
    raise exception 'A signed-in user and valid phrase attempt are required';
  end if;

  if not p_is_correct then
    insert into public.user_mistakes as mistake (
      user_id,
      video_id,
      line_id,
      correct_streak,
      next_review_at,
      updated_at
    )
    values (v_user_id, p_video_id, p_line_id, 0, now() + interval '1 day', now())
    on conflict (user_id, video_id, line_id) do update
      set correct_streak = 0,
          next_review_at = now() + interval '1 day',
          updated_at = now()
    returning mistake.correct_streak into v_correct_streak;
  elsif p_from_mistakes_page then
    update public.user_mistakes as mistake
    set correct_streak = mistake.correct_streak + 1,
        next_review_at = case
          when mistake.correct_streak + 1 = 1 then now() + interval '3 days'
          when mistake.correct_streak + 1 = 2 then now() + interval '7 days'
          else mistake.next_review_at
        end,
        updated_at = now()
    where mistake.user_id = v_user_id
      and mistake.video_id = p_video_id
      and mistake.line_id = p_line_id
    returning mistake.correct_streak into v_correct_streak;

    if found and v_correct_streak >= 3 then
      delete from public.user_mistakes as mistake
      where mistake.user_id = v_user_id
        and mistake.video_id = p_video_id
        and mistake.line_id = p_line_id;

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
      and mistake.line_id = p_line_id;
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

revoke all on function public.record_mistake_attempt(text, text, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.record_mistake_attempt(text, text, boolean, boolean)
  to authenticated;

commit;
