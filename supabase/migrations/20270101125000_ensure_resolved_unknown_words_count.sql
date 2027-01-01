begin;

alter table public.user_settings
  add column if not exists resolved_unknown_words_count integer not null default 0;

notify pgrst, 'reload schema';

commit;
