-- Append-only task change history. Written only by the trigger below (SECURITY DEFINER); members read.
create table public.task_activity (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  actor_id uuid references profiles(id),          -- null = system/Claude (no session)
  action text not null,                            -- created | status_changed | assignee_changed | due_changed | project_changed
  detail jsonb not null default '{}'::jsonb,       -- readable {from,to} values
  created_at timestamptz not null default now()
);
create index task_activity_task_id_idx on task_activity (task_id, created_at);

alter table public.task_activity enable row level security;
revoke all on public.task_activity from anon, authenticated;
grant select on public.task_activity to authenticated;      -- read gated by the policy below
create policy task_activity_select on public.task_activity for select to authenticated
  using (public.my_profile_id() is not null);
-- No insert/update/delete policy: only the SECURITY DEFINER trigger (and service_role) write.

create or replace function public.log_task_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := (select id from profiles where auth_user_id = auth.uid());
begin
  if (tg_op = 'INSERT') then
    insert into task_activity (task_id, actor_id, action, detail)
      values (new.id, v_actor, 'created', '{}'::jsonb);
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into task_activity (task_id, actor_id, action, detail)
      values (new.id, v_actor, 'status_changed', jsonb_build_object('from', old.status, 'to', new.status));
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    insert into task_activity (task_id, actor_id, action, detail)
      values (new.id, v_actor, 'assignee_changed', jsonb_build_object(
        'from', (select full_name from profiles where id = old.assignee_id),
        'to',   (select full_name from profiles where id = new.assignee_id)));
  end if;

  if new.due_date is distinct from old.due_date then
    insert into task_activity (task_id, actor_id, action, detail)
      values (new.id, v_actor, 'due_changed', jsonb_build_object(
        'from', old.due_date::text, 'to', new.due_date::text));
  end if;

  if new.project_id is distinct from old.project_id then
    insert into task_activity (task_id, actor_id, action, detail)
      values (new.id, v_actor, 'project_changed', jsonb_build_object(
        'from', (select name from projects where id = old.project_id),
        'to',   (select name from projects where id = new.project_id)));
  end if;

  return new;
end $$;

create trigger tasks_log_activity_ins after insert on tasks
  for each row execute function public.log_task_activity();
create trigger tasks_log_activity_upd after update on tasks
  for each row execute function public.log_task_activity();
