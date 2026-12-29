begin;

alter table public.transcripts
  drop column if exists has_hardcoded_subs;

notify pgrst, 'reload schema';

commit;
