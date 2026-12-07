-- Owners can see their own archived (trashed) rows; admins still see all.
alter policy tasks_select on public.tasks
  using (public.my_profile_id() is not null and (not archived or public.is_admin() or created_by = public.my_profile_id()));
alter policy projects_select on public.projects
  using (public.my_profile_id() is not null and (not archived or public.is_admin() or owner_id = public.my_profile_id()));
