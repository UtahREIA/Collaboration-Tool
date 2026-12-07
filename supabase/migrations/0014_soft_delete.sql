-- Trash timestamps
alter table public.tasks    add column if not exists archived_at timestamptz;
alter table public.projects add column if not exists archived    boolean not null default false; -- already exists; safe
alter table public.projects add column if not exists archived_at timestamptz;

-- FK on-delete behavior so a permanent delete / purge succeeds.
-- Children of a task are removed with it; a deleted project just DETACHES its tasks.
alter table public.task_comments   drop constraint if exists task_comments_task_id_fkey;
alter table public.task_comments   add  constraint task_comments_task_id_fkey   foreign key (task_id)       references public.tasks(id)    on delete cascade;
alter table public.task_recurrence drop constraint if exists task_recurrence_task_id_fkey;
alter table public.task_recurrence add  constraint task_recurrence_task_id_fkey foreign key (task_id)       references public.tasks(id)    on delete cascade;
alter table public.tasks           drop constraint if exists tasks_parent_task_id_fkey;
alter table public.tasks           add  constraint tasks_parent_task_id_fkey    foreign key (parent_task_id) references public.tasks(id)    on delete cascade;
alter table public.tasks           drop constraint if exists tasks_project_id_fkey;
alter table public.tasks           add  constraint tasks_project_id_fkey        foreign key (project_id)     references public.projects(id) on delete set null;
-- (task_activity.task_id and notification_log.task_id are already ON DELETE CASCADE.)

create index if not exists tasks_archived_at_idx    on public.tasks    (archived_at) where archived;
create index if not exists projects_archived_at_idx on public.projects (archived_at) where archived;

-- Privileged, permission-checked ops (avoid the archived-row RLS edge cases). All SECURITY DEFINER,
-- pinned search_path, and each checks admin-or-owner before acting.
create or replace function public.trash_task(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if not exists (select 1 from tasks t where t.id = p_id and (public.is_admin() or t.created_by = me))
    then raise exception 'not permitted'; end if;
  update tasks set archived = true, archived_at = now() where id = p_id and not archived;
end $$;

create or replace function public.restore_task(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if not exists (select 1 from tasks t where t.id = p_id and (public.is_admin() or t.created_by = me))
    then raise exception 'not permitted'; end if;
  update tasks set archived = false, archived_at = null where id = p_id and archived;
end $$;

create or replace function public.destroy_task(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if not exists (select 1 from tasks t where t.id = p_id and t.archived and (public.is_admin() or t.created_by = me))
    then raise exception 'not permitted'; end if;
  delete from tasks where id = p_id;
end $$;

create or replace function public.trash_project(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if not exists (select 1 from projects p where p.id = p_id and (public.is_admin() or p.owner_id = me))
    then raise exception 'not permitted'; end if;
  update projects set archived = true, archived_at = now() where id = p_id and not archived;
end $$;

create or replace function public.restore_project(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if not exists (select 1 from projects p where p.id = p_id and (public.is_admin() or p.owner_id = me))
    then raise exception 'not permitted'; end if;
  update projects set archived = false, archived_at = null where id = p_id and archived;
end $$;

create or replace function public.destroy_project(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if not exists (select 1 from projects p where p.id = p_id and p.archived and (public.is_admin() or p.owner_id = me))
    then raise exception 'not permitted'; end if;
  delete from projects where id = p_id;  -- tasks.project_id SET NULL detaches its tasks
end $$;

-- Backfill so rows archived before 0014 (or via direct update) still auto-purge.
update public.tasks    set archived_at = now() where archived and archived_at is null;
update public.projects set archived_at = now() where archived and archived_at is null;

revoke all on function public.trash_task(uuid), public.restore_task(uuid), public.destroy_task(uuid),
  public.trash_project(uuid), public.restore_project(uuid), public.destroy_project(uuid) from public, anon;
grant execute on function public.trash_task(uuid), public.restore_task(uuid), public.destroy_task(uuid),
  public.trash_project(uuid), public.restore_project(uuid), public.destroy_project(uuid) to authenticated;

do $$
begin
  if (select confdeltype from pg_constraint where conname = 'task_comments_task_id_fkey')   is distinct from 'c'
  or (select confdeltype from pg_constraint where conname = 'task_recurrence_task_id_fkey') is distinct from 'c'
  or (select confdeltype from pg_constraint where conname = 'tasks_parent_task_id_fkey')    is distinct from 'c'
  or (select confdeltype from pg_constraint where conname = 'tasks_project_id_fkey')         is distinct from 'n'
  then raise exception 'FK on-delete rules not applied in 0014 (check constraint names: cascade x3, set null x1)';
  end if;
end $$;
