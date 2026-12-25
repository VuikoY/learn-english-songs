-- Admins need full visibility into broken content across all owners.
drop policy if exists "Admins read all songs" on public.songs;
create policy "Admins read all songs" on public.songs
  for select to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Admins update all songs" on public.songs;
create policy "Admins update all songs" on public.songs
  for update to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Admins delete all songs" on public.songs;
create policy "Admins delete all songs" on public.songs
  for delete to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Admins read all collection items" on public.collection_items;
create policy "Admins read all collection items" on public.collection_items
  for select to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Admins update all collection items" on public.collection_items;
create policy "Admins update all collection items" on public.collection_items
  for update to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Admins delete all collection items" on public.collection_items;
create policy "Admins delete all collection items" on public.collection_items
  for delete to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists "Admins read all word collections" on public.word_collections;
create policy "Admins read all word collections" on public.word_collections
  for select to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

-- Deleting broken items is an explicit admin repair action and may reduce a public list below its normal minimum.
create or replace function public.enforce_public_collection_item_minimum()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin' then
    return old;
  end if;

  perform 1
  from public.word_collections collection
  where collection.id = old.collection_id and collection.is_public = true
  for update;

  if found and (
    select count(*) from public.collection_items item where item.collection_id = old.collection_id
  ) <= 5 then
    raise exception 'PUBLIC_COLLECTION_REQUIRES_FIVE_ITEMS' using errcode = '23514';
  end if;
  return old;
end;
$$;
