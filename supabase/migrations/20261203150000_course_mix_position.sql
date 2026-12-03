begin;

alter table public.user_course_progress
  add column if not exists mix_position integer not null default 0 check (mix_position >= 0),
  add column if not exists mix_phrase_ids jsonb not null default '[]'::jsonb,
  add column if not exists mix_phrase_memory jsonb not null default '{}'::jsonb,
  add column if not exists mix_results jsonb not null default '[]'::jsonb,
  add column if not exists mix_started_at timestamptz;

notify pgrst, 'reload schema';
commit;
