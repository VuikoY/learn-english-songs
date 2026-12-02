begin;

alter table public.courses
  drop constraint if exists courses_required_review_rounds_check;

update public.courses
set required_review_rounds = least(required_review_rounds, 4)
where required_review_rounds > 4;

alter table public.courses
  drop constraint if exists courses_required_review_rounds_range;
alter table public.courses
  add constraint courses_required_review_rounds_range
  check (required_review_rounds between 1 and 4);

alter table public.user_course_progress
  add column if not exists last_mix_completed_at timestamptz;

update public.user_course_progress
set last_mix_completed_at = updated_at
where completed_review_rounds > 0
  and last_mix_completed_at is null;

notify pgrst, 'reload schema';
commit;
