-- Assignment notifications at the DATABASE layer, so every write path (app, create_task(),
-- direct service-role insert) notifies the assignee.
-- Guarantee: the notification_log row is written in the SAME transaction as the task write.
-- The email itself is sent out of band: pg_net queues an HTTP call that fires after commit,
-- and the Edge Function updates the log row to 'sent' or 'failed'. A Resend outage therefore
-- can never roll back a task. Failed/pending rows are retriable (see notification_log_retry_idx).
--
-- Config (never hardcode secrets here). Set per environment, e.g.:
--   alter database postgres set app.notify_url = 'https://<ref>.functions.supabase.co/notify-assignment';
--   alter database postgres set app.notify_secret = '<same value as the function NOTIFY_SECRET secret>';
-- If app.notify_url is unset, the row stays 'pending' and no HTTP call is made.

create extension if not exists pg_net with schema extensions;

create table notification_log (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references tasks(id) on delete cascade,
  assignee_id uuid references profiles(id),
  email text,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now()
);
create index notification_log_task_id_idx on notification_log (task_id);
create index notification_log_retry_idx on notification_log (created_at) where status in ('pending', 'failed');

-- Service role only (bypasses RLS); no policies for anon/authenticated.
alter table notification_log enable row level security;
revoke all on notification_log from anon, authenticated;

create or replace function public.notify_task_assignment()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_email text;
  v_log uuid;
  v_url text := nullif(current_setting('app.notify_url', true), '');
  v_secret text := coalesce(current_setting('app.notify_secret', true), '');
begin
  select email into v_email from profiles where id = new.assignee_id;

  insert into notification_log (task_id, assignee_id, email, status)
  values (new.id, new.assignee_id, v_email, 'pending')
  returning id into v_log;

  if v_email is null then
    update notification_log set status = 'failed', error = 'no email' where id = v_log;
    return new;
  end if;

  if v_url is not null then
    begin
      perform net.http_post(
        url := v_url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
        body := jsonb_build_object(
          'log_id', v_log, 'task_id', new.id, 'email', v_email,
          'title', new.title, 'priority', new.priority, 'due_date', new.due_date)
      );
    exception when others then
      -- Never let a queueing problem roll back the task write.
      update notification_log set status = 'failed', error = 'enqueue: ' || sqlerrm where id = v_log;
    end;
  end if;
  return new;
end $$;

create trigger tasks_notify_assignment_ins
  after insert on tasks
  for each row when (new.assignee_id is not null)
  execute function public.notify_task_assignment();

create trigger tasks_notify_assignment_upd
  after update of assignee_id on tasks
  for each row when (new.assignee_id is not null and new.assignee_id is distinct from old.assignee_id)
  execute function public.notify_task_assignment();
