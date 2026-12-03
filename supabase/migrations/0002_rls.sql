-- Row-level security and role rules. Enforcement lives in the DB.
-- Caller identity: JWT sub (auth.uid()) matched to profiles.auth_user_id.

-- Helpers are SECURITY DEFINER so they can read profiles without recursing into its RLS.
create or replace function public.my_profile_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from profiles where auth_user_id = auth.uid() and active limit 1
$$;

create or replace function public.my_role()
returns text
language sql stable security definer set search_path = public
as $$
  select role from profiles where auth_user_id = auth.uid() and active limit 1
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select role = 'admin' from profiles where auth_user_id = auth.uid() and active limit 1), false)
$$;

revoke all on function public.my_profile_id(), public.my_role(), public.is_admin() from public;
grant execute on function public.my_profile_id(), public.my_role(), public.is_admin() to authenticated, anon;

alter table profiles enable row level security;
alter table invites enable row level security;
alter table projects enable row level security;
alter table tasks enable row level security;
alter table task_comments enable row level security;
alter table task_recurrence enable row level security;

-- profiles: workspace members read active profiles; admin reads all.
-- Insert/delete have no policy (service role only; signup is handled server-side).
create policy profiles_select on profiles for select to authenticated
  using (public.my_profile_id() is not null and (active or public.is_admin()));
create policy profiles_update on profiles for update to authenticated
  using (public.is_admin() or auth_user_id = auth.uid())
  with check (
    public.is_admin()
    or (auth_user_id = auth.uid() and role = public.my_role())
  );

-- invites: admin only.
create policy invites_admin_all on invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- projects
create policy projects_select on projects for select to authenticated
  using (public.my_profile_id() is not null and (not archived or public.is_admin()));
create policy projects_insert on projects for insert to authenticated
  with check (public.my_profile_id() is not null and (not archived or public.is_admin()));
create policy projects_update on projects for update to authenticated
  using (public.is_admin() or (public.my_profile_id() is not null and not archived))
  with check (public.is_admin() or (not archived) or owner_id = public.my_profile_id());

-- tasks
create policy tasks_select on tasks for select to authenticated
  using (public.my_profile_id() is not null and (not archived or public.is_admin()));
create policy tasks_insert on tasks for insert to authenticated
  with check (public.my_profile_id() is not null and (not archived or public.is_admin()));
create policy tasks_update on tasks for update to authenticated
  using (public.is_admin() or (public.my_profile_id() is not null and not archived))
  with check (public.is_admin() or (not archived) or created_by = public.my_profile_id());

-- comments: read all on visible tasks; write only as yourself.
create policy comments_select on task_comments for select to authenticated
  using (public.my_profile_id() is not null);
create policy comments_insert on task_comments for insert to authenticated
  with check (author_id = public.my_profile_id());
create policy comments_update on task_comments for update to authenticated
  using (author_id = public.my_profile_id() or public.is_admin())
  with check (author_id = public.my_profile_id() or public.is_admin());

-- recurrence: any workspace member.
create policy recurrence_select on task_recurrence for select to authenticated
  using (public.my_profile_id() is not null);
create policy recurrence_insert on task_recurrence for insert to authenticated
  with check (public.my_profile_id() is not null);
create policy recurrence_update on task_recurrence for update to authenticated
  using (public.my_profile_id() is not null) with check (public.my_profile_id() is not null);
