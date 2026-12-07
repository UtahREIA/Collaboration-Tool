-- Notify config in a table. Hosted Supabase forbids setting custom GUCs (app.*) via ALTER DATABASE/ROLE
-- (permission denied / 42501), so the assignment trigger reads its target + secret from here instead.
-- Holds a secret (notify_secret). Never grant to anon/authenticated.
-- Locked down: anon/authenticated have no grants and RLS is on (no policies), so they cannot read it.
-- The trigger is SECURITY DEFINER owned by the migration role, which also owns this table, so it reads
-- the table as the owner (owners bypass RLS). service_role (BYPASSRLS) can also manage it.
-- Populate in the SQL editor:
--   insert into notify_config (key, value) values
--     ('notify_url', 'https://<your-app-domain>/api/notify'),
--     ('notify_secret', '<the same value as the Vercel NOTIFY_SECRET env>')
--   on conflict (key) do update set value = excluded.value;
create table if not exists public.notify_config (
  key text primary key,
  value text not null
);
alter table public.notify_config enable row level security;
revoke all on public.notify_config from anon, authenticated;

-- Re-create the trigger function: identical to 0007 EXCEPT v_url/v_secret now come from notify_config.
-- (The existing triggers tasks_notify_assignment_ins/_upd keep working — create-or-replace leaves them.)
create or replace function public.notify_task_assignment()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_email text;
  v_log uuid;
  v_url text;
  v_secret text;
begin
  begin
    select value into v_url from public.notify_config where key = 'notify_url';
    v_url := nullif(v_url, '');
    select value into v_secret from public.notify_config where key = 'notify_secret';
    v_secret := coalesce(v_secret, '');
  exception when others then
    v_url := null; v_secret := '';
  end;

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
