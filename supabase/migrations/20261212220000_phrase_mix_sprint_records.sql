begin;

alter table public.user_achievements
  drop constraint if exists user_achievements_id_check;

alter table public.user_achievements
  add constraint user_achievements_id_check
    check (achievement_id in (
      'first-chord','on-your-mark','steady-step','music-lover','polyglot',
      'marathoner','iron-habit','cinema-fan','grammar-expert','producer',
      'word-architect','sniper','sapper','night-owl','early-bird','weekend-english',
      'first_sprint','quick_start','turbo_100','lightning_200','supersonic_200','iron_focus','legend_1k'
    ));

delete from public.user_achievements
where achievement_id in ('quick_start','lightning_pace','turbo_mode','supersonic','unstoppable_flow');

create table if not exists public.user_phrase_mix_sprint_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_words smallint not null check (target_words in (100,200,500,1000)),
  best_time_seconds integer not null default 0 check (best_time_seconds >= 0),
  best_accuracy smallint not null default 0 check (best_accuracy between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, target_words)
);

alter table public.user_phrase_mix_sprint_records enable row level security;
drop policy if exists "Users read own sprint records" on public.user_phrase_mix_sprint_records;
create policy "Users read own sprint records"
  on public.user_phrase_mix_sprint_records for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

revoke all privileges on public.user_phrase_mix_sprint_records from public, anon, authenticated;
grant select on public.user_phrase_mix_sprint_records to authenticated;

drop table if exists public.user_phrase_mix_timer_records;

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
  v_target_words integer := 0;
  v_duration_seconds integer := 0;
  v_accuracy integer := 0;
  v_previous_time integer := 0;
  v_id text;
  v_unlocked boolean;
  v_ids text[] := array[
    'first-chord','on-your-mark','steady-step','music-lover','polyglot',
    'marathoner','iron-habit','cinema-fan','grammar-expert','producer',
    'word-architect','sniper','sapper','night-owl','early-bird','weekend-english',
    'first_sprint','quick_start','turbo_100','lightning_200','supersonic_200','iron_focus','legend_1k'
  ];
begin
  if v_user_id is null
    or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  then
    raise exception 'A signed-in user is required';
  end if;

  v_target_words := coalesce((p_event->>'targetWords')::integer, 0);
  v_duration_seconds := greatest(coalesce((p_event->>'durationSeconds')::integer, 0), 0);
  v_accuracy := greatest(least(coalesce((p_event->>'accuracy')::integer, 0), 100), 0);

  if v_target_words in (100,200,500,1000) and v_duration_seconds > 0 then
    select coalesce(best_time_seconds, 0)
    into v_previous_time
    from public.user_phrase_mix_sprint_records
    where user_id = v_user_id and target_words = v_target_words;

    insert into public.user_phrase_mix_sprint_records (
      user_id, target_words, best_time_seconds, best_accuracy, updated_at
    )
    values (v_user_id, v_target_words, v_duration_seconds, v_accuracy, now())
    on conflict (user_id, target_words)
    do update set
      best_time_seconds = least(public.user_phrase_mix_sprint_records.best_time_seconds, excluded.best_time_seconds),
      best_accuracy = greatest(public.user_phrase_mix_sprint_records.best_accuracy, excluded.best_accuracy),
      updated_at = now();
  end if;

  select coalesce(sum(activity.words_covered), 0) into v_words
  from public.user_learning_activity as activity where activity.user_id = v_user_id;

  select count(*) into v_completed_media
  from public.user_media_progress as progress
  where progress.user_id = v_user_id and progress.is_completed;

  select count(*) into v_movie_clips
  from public.user_media_progress as progress
  join public.songs as song on song.id = progress.media_id
  where progress.user_id = v_user_id and progress.is_completed
    and song.content_type in ('movie_clip','interview','podcast','shorts');

  select count(*) into v_word_lists
  from public.word_collections as collection where collection.user_id = v_user_id;

  select count(*) into v_owned_videos
  from public.songs as song where song.created_by = v_user_id;

  select count(*) into v_completed_courses
  from public.user_course_progress as course
  where course.user_id = v_user_id and course.is_completed;

  with dated as (
    select distinct date as activity_date from public.user_daily_stats where user_id = v_user_id
  ),
  grouped as (
    select activity_date,
      activity_date - (row_number() over (order by activity_date))::integer as streak_group
    from dated
  )
  select coalesce(max(group_size), 0) into v_longest_streak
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
      or (v_id = 'weekend-english' and ((v_saturday and v_sunday) or coalesce((p_event->>'weekendEnglish')::boolean, false)))
      or (v_id = 'first_sprint' and coalesce((p_event->>'firstSprint')::boolean, false))
      or (v_id = 'quick_start' and v_target_words = 100 and v_duration_seconds < 360)
      or (v_id = 'turbo_100' and v_target_words = 100 and v_duration_seconds < 240)
      or (v_id = 'lightning_200' and v_target_words = 200 and v_duration_seconds < 720)
      or (v_id = 'supersonic_200' and v_target_words = 200 and v_duration_seconds < 480)
      or (v_id = 'iron_focus' and v_target_words = 500 and v_duration_seconds < 1200)
      or (v_id = 'legend_1k' and v_target_words = 1000 and v_duration_seconds < 1800);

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
