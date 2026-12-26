alter table public.songs
  add column if not exists has_hardcoded_subs boolean not null default false;

notify pgrst, 'reload schema';
