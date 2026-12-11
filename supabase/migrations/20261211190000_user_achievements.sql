begin;

create table public.user_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id),
  constraint user_achievements_id_check
    check (achievement_id in (
      'first-chord','on-your-mark','steady-step','music-lover','polyglot',
      'marathoner','iron-habit','cinema-fan','grammar-expert','producer',
      'word-architect','sniper','sapper','night-owl','early-bird','weekend-english'
    ))
);

alter table public.user_achievements enable row level security;
create policy "Users read own achievements"
  on public.user_achievements for select to authenticated
  using ((select auth.uid()) = user_id and ((select auth.jwt()) ->> 'is_anonymous')::boolean is false);

revoke all privileges on public.user_achievements from public, anon, authenticated;
grant select on public.user_achievements to authenticated;

create or replace function public.sync_user_achievements(p_event jsonb default '{}'::jsonb)
returns table (achievement_id text, newly_unlocked boolean, unlocked_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_words bigint := 0;
  v_completed_media bigint := 0;
  v_movie_clips bigint := 0;
  v_word_lists bigint := 0;
  v_owned_videos bigint := 0;
  v_completed_courses bigint := 0;
  v_longest_streak bigint := 0;
  v_saturday boolean := false;
  v_sunday boolean := false;
  v_id text;
  v_unlocked boolean;
  v_ids text[] := array[
    'first-chord','on-your-mark','steady-step','music-lover','polyglot',
    'marathoner','iron-habit','cinema-fan','grammar-expert','producer',
    'word-architect','sniper','sapper','night-owl','early-bird','weekend-english'
  ];
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  then
    raise exception 'A signed-in user is required';
  end if;

  select coalesce(sum(activity.words_covered), 0)
  into v_words
  from public.user_learning_activity as activity
  where activity.user_id = v_user_id;

  select count(*)
  into v_completed_media
  from public.user_media_progress as progress
  where progress.user_id = v_user_id and progress.is_completed;

  select count(*)
  into v_movie_clips
  from public.user_media_progress as progress
  join public.songs as song on song.id = progress.media_id
  where progress.user_id = v_user_id
    and progress.is_completed
    and song.content_type in ('movie_clip','interview','podcast','shorts');

  select count(*)
  into v_word_lists
  from public.word_collections as collection
  where collection.user_id = v_user_id;

  select count(*)
  into v_owned_videos
  from public.songs as song
  where song.created_by = v_user_id;

  select count(*)
  into v_completed_courses
  from public.user_course_progress as course
  where course.user_id = v_user_id and course.is_completed;

  with dated as (
    select distinct date as activity_date
    from public.user_daily_stats
    where user_id = v_user_id
  ),
  grouped as (
    select activity_date,
      activity_date - (row_number() over (order by activity_date))::integer as streak_group
    from dated
  )
  select coalesce(max(group_size), 0)
  into v_longest_streak
  from (select streak_group, count(*) as group_size from grouped group by streak_group) as streaks;

  select exists(select 1 from public.user_daily_stats where user_id = v_user_id and extract(dow from date) = 6),
         exists(select 1 from public.user_daily_stats where user_id = v_user_id and extract(dow from date) = 0)
  into v_saturday, v_sunday;

  foreach v_id in array v_ids
  loop
    v_unlocked :=
      (v_id = 'first-chord' and v_completed_media >= 1)
      or (v_id = 'on-your-mark' and v_words >= 100)
      or (v_id = 'steady-step' and v_words >= 1000)
      or (v_id = 'music-lover' and v_words >= 5000)
      or (v_id = 'polyglot' and v_words >= 25000)
      or (v_id = 'marathoner' and v_longest_streak >= 7)
      or (v_id = 'iron-habit' and v_longest_streak >= 30)
      or (v_id = 'cinema-fan' and v_movie_clips >= 10)
      or (v_id = 'grammar-expert' and v_completed_courses >= 1)
      or (v_id = 'producer' and v_owned_videos >= 1)
      or (v_id = 'word-architect' and v_word_lists >= 1)
      or (v_id = 'sniper' and coalesce((p_event->>'sniper')::boolean, false))
      or (v_id = 'sapper' and coalesce((p_event->>'sapper')::boolean, false))
      or (v_id = 'night-owl' and coalesce((p_event->>'nightOwl')::boolean, false))
      or (v_id = 'early-bird' and coalesce((p_event->>'earlyBird')::boolean, false))
      or (v_id = 'weekend-english' and ((v_saturday and v_sunday) or coalesce((p_event->>'weekendEnglish')::boolean, false)));

    if v_unlocked then
      insert into public.user_achievements (user_id, achievement_id)
      values (v_user_id, v_id)
      on conflict do nothing;
    end if;
  end loop;

  return query
  select achievement.achievement_id,
         achievement.unlocked_at >= (now() - interval '2 seconds'),
         achievement.unlocked_at
  from public.user_achievements as achievement
  where achievement.user_id = v_user_id
  order by achievement.unlocked_at;
end;
$$;

revoke all on function public.sync_user_achievements(jsonb) from public, anon, authenticated;
grant execute on function public.sync_user_achievements(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
