begin;

create policy "Users delete their own collection progress"
  on public.user_collection_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

grant delete on public.user_collection_progress to authenticated;

notify pgrst, 'reload schema';
commit;
