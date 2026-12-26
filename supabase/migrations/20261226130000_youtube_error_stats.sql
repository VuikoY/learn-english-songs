alter table public.songs
  add column if not exists error_count integer not null default 0,
  add column if not exists last_error_code integer,
  add column if not exists last_error_at timestamptz;

-- Convert legacy automatic flags into admin-visible reports, then clear the
-- flags so existing catalog and Phrase Mix queries no longer hide content.
update public.songs
set error_count = greatest(error_count, 1),
    last_error_at = coalesce(last_error_at, broken_at),
    broken_at = null
where broken_at is not null;

update public.collection_items set broken_at = null where broken_at is not null;

create table if not exists public.youtube_error_reports (
  video_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_report_at timestamptz not null default now(),
  primary key (video_id, user_id)
);

create table if not exists public.youtube_video_error_stats (
  video_id text primary key,
  error_count integer not null default 0,
  last_error_code integer,
  last_error_at timestamptz not null default now()
);

alter table public.youtube_error_reports enable row level security;
revoke all on public.youtube_error_reports from anon;
grant select, delete on public.youtube_error_reports to authenticated;
create policy "Admins manage YouTube error reports" on public.youtube_error_reports
  for all to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

create or replace function public.report_broken_phrase_mix_video(p_video_id text, p_error_code integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  should_count boolean := false;
  updated_songs integer;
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

  update public.songs
  set error_count = coalesce((select stats.error_count from public.youtube_video_error_stats stats where stats.video_id = p_video_id), error_count),
      last_error_code = p_error_code,
      last_error_at = now()
  where youtube_id = p_video_id;
  get diagnostics updated_songs = row_count;

  return 1;
end;
$$;

revoke all on function public.report_broken_phrase_mix_video(text, integer) from public;
grant execute on function public.report_broken_phrase_mix_video(text, integer) to authenticated;

alter table public.youtube_video_error_stats enable row level security;
revoke all on public.youtube_video_error_stats from anon;
grant select, update, delete on public.youtube_video_error_stats to authenticated;
create policy "Admins manage YouTube error stats" on public.youtube_video_error_stats
  for all to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop function if exists public.report_broken_phrase_mix_video(text);
