create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references profiles(id) on delete cascade,
  actor_id uuid references profiles(id),
  type text not null,                 -- assigned | mentioned | due_soon
  task_id uuid references tasks(id) on delete cascade,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_id) where read_at is null;

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, update on public.notifications to authenticated;
-- A recipient can read + update (mark read) ONLY their own rows. Inserts happen via the definer fns below.
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = public.my_profile_id());
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = public.my_profile_id()) with check (recipient_id = public.my_profile_id());

-- Create a notification for another user (used by the @mention path). Definer bypasses RLS.
create or replace function public.notify_user(p_recipient uuid, p_type text, p_task uuid, p_body text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_recipient is null then return; end if;
  insert into public.notifications (recipient_id, actor_id, type, task_id, body)
  values (p_recipient, public.my_profile_id(), p_type, p_task, p_body);
end $$;
revoke all on function public.notify_user(uuid, text, uuid, text) from public, anon;
grant execute on function public.notify_user(uuid, text, uuid, text) to authenticated;

-- In-app notification on task assignment (separate from the email trigger). Don't notify the actor
-- when they assign a task to themselves.
create or replace function public.notify_assignment_inapp()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_actor uuid := public.my_profile_id();
begin
  if new.assignee_id is distinct from v_actor then
    insert into public.notifications (recipient_id, actor_id, type, task_id, body)
    values (new.assignee_id, v_actor, 'assigned', new.id, new.title);
  end if;
  return new;
end $$;
create trigger tasks_notify_inapp_ins after insert on public.tasks
  for each row when (new.assignee_id is not null) execute function public.notify_assignment_inapp();
create trigger tasks_notify_inapp_upd after update of assignee_id on public.tasks
  for each row when (new.assignee_id is not null and new.assignee_id is distinct from old.assignee_id)
  execute function public.notify_assignment_inapp();
