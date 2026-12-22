-- 0025: durable completed_by on tasks — who marked a task done.
--
-- Until now "who completed it" was derived at read time from the task_activity
-- log, which left it null for imported tasks (no activity) and for connector /
-- system completions (no auth user). This adds a real, stamped column so the
-- weekly report can credit the person who clicked complete, regardless of who
-- the task is assigned to.
--
-- Stamped by a BEFORE trigger that mirrors log_task_activity's actor capture:
--   - on the transition INTO done, set completed_by to the acting profile
--     (null for connector / system completions, which have no auth user);
--   - when a task leaves done (reopened), clear it so no stale completer remains.
-- An explicitly provided completed_by (e.g. an Asana import backfill) is kept
-- when there is no auth session, via coalesce. Additive only — no existing data
-- changes, and historical rows stay null until backfilled.

alter table public.tasks add column completed_by uuid references profiles(id);
create index tasks_completed_by_idx on public.tasks (completed_by);

create or replace function public.stamp_task_completed_by()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := (select id from profiles where auth_user_id = auth.uid());
begin
  if (tg_op = 'INSERT') then
    if new.status = 'done' and new.completed_by is null then
      new.completed_by := v_actor;
    end if;
    return new;
  end if;
  -- UPDATE
  if new.status = 'done' and old.status is distinct from 'done' then
    new.completed_by := coalesce(v_actor, new.completed_by);
  elsif new.status is distinct from 'done' then
    new.completed_by := null;
  end if;
  return new;
end $$;

create trigger tasks_stamp_completed_by before insert or update on public.tasks
  for each row execute function public.stamp_task_completed_by();
