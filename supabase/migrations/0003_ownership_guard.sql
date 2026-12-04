-- Ownership guard. RLS WITH CHECK only sees the NEW row, so a member could
-- archive someone else's row while reassigning owner_id/created_by to themselves.
-- A BEFORE UPDATE trigger sees OLD and NEW and closes that path.
-- assignee_id and project_id stay freely editable by members (intended behavior).

-- Members must be able to see rows they archived themselves (an UPDATE's new row
-- must satisfy the SELECT policy), so owners/creators keep read access to their own archived rows.
drop policy projects_select on projects;
create policy projects_select on projects for select to authenticated
  using (public.my_profile_id() is not null
         and (not archived or public.is_admin() or owner_id = public.my_profile_id()));
drop policy tasks_select on tasks;
create policy tasks_select on tasks for select to authenticated
  using (public.my_profile_id() is not null
         and (not archived or public.is_admin() or created_by = public.my_profile_id()));

create or replace function public.guard_project_ownership()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  -- Only constrain API callers. Service role / migrations run as other roles.
  if current_user <> 'authenticated' or public.is_admin() then
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'only an admin can change project owner' using errcode = '42501';
  end if;
  if new.archived and not old.archived and old.owner_id is distinct from public.my_profile_id() then
    raise exception 'only an admin can archive another member''s project' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.guard_task_ownership()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  if current_user <> 'authenticated' or public.is_admin() then
    return new;
  end if;
  if new.created_by is distinct from old.created_by then
    raise exception 'only an admin can change task creator' using errcode = '42501';
  end if;
  if new.archived and not old.archived and old.created_by is distinct from public.my_profile_id() then
    raise exception 'only an admin can archive another member''s task' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger projects_ownership_guard before update on projects
  for each row execute function public.guard_project_ownership();
create trigger tasks_ownership_guard before update on tasks
  for each row execute function public.guard_task_ownership();
