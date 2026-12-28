begin;

select video_id, count(*)
from public.transcripts
where video_id is not null
group by video_id
having count(*) > 1;

create unique index if not exists transcripts_video_id_uidx
  on public.transcripts (video_id)
  where video_id is not null;

create or replace function public.report_broken_phrase_mix_video(p_video_id text, p_error_code integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  should_count boolean := false;
begin
  if auth.uid() is null
     or p_video_id is null or p_video_id !~ '^[A-Za-z0-9_-]{11}$'
     or p_error_code not in (100, 101, 150) then
    raise exception 'Invalid video error report';
  end if;

  insert into public.youtube_error_reports(video_id, user_id)
  values (p_video_id, auth.uid())
  on conflict (video_id, user_id) do update
    set last_report_at = now()
    where public.youtube_error_reports.last_report_at < now() - interval '24 hours'
  returning true into should_count;

  insert into public.youtube_video_error_stats(video_id, error_count, last_error_code, last_error_at)
  values (p_video_id, case when coalesce(should_count, false) then 1 else 0 end, p_error_code, now())
  on conflict (video_id) do update
    set error_count = public.youtube_video_error_stats.error_count + case when coalesce(should_count, false) then 1 else 0 end,
        last_error_code = excluded.last_error_code,
        last_error_at = excluded.last_error_at;

  return 1;
end;
$$;

drop table if exists public.collection_items;

alter table public.songs
  drop column if exists broken_at,
  drop column if exists has_hardcoded_subs,
  drop column if exists error_count,
  drop column if exists last_error_code,
  drop column if exists last_error_at;

notify pgrst, 'reload schema';

commit;
