alter table public.user_settings
  add column learning_plan jsonb not null default '{"config":{"daily_words_goal":300,"mistakes_enabled":true,"media_enabled":true,"collection_enabled":true,"sprint_enabled":true},"today":{"date":"1970-01-01","media_done":false,"collection_done":false,"sprint_done":false}}'::jsonb;

notify pgrst, 'reload schema';

