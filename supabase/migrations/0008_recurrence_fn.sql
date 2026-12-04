-- Recurring task generation. A daily cron (service role) calls this once per day.
-- For each active recurrence rule that has come due, clone the parent task as a fresh
-- `todo` instance dated to the fired occurrence, then advance the schedule.
--
-- SECURITY DEFINER with a pinned search_path (matches 0006_task_functions.sql): end users
-- never run this. Only the service role (the cron route) may execute it.
--
-- Idempotency (Review Focus #5): the WHERE clause skips any row already stamped with
-- last_generated = run_date, and last_generated is set in the SAME statement that inserts
-- the clone. A second or third call for the same date is therefore a true no-op.
--
-- weekdays use Postgres isodow (1 = Monday ... 7 = Sunday).

create or replace function public.generate_due_recurrences(run_date date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_count int := 0;
  v_next date;
  v_candidate date;
  i int;
begin
  for r in
    select tr.task_id,
           tr.rule,
           tr.weekdays,
           tr.next_due,
           t.title,
           t.description,
           t.assignee_id,
           t.project_id,
           t.priority,
           t.created_by
      from task_recurrence tr
      join tasks t on t.id = tr.task_id
     where tr.rule <> 'none'
       and tr.next_due is not null
       and tr.next_due <= run_date
       and (tr.last_generated is null or tr.last_generated <> run_date)
  loop
    -- Clone a fresh instance for the fired occurrence. The clone carries no recurrence row.
    insert into tasks
      (title, description, assignee_id, project_id, priority, created_by,
       status, due_date, completed_at, archived)
    values
      (r.title, r.description, r.assignee_id, r.project_id, r.priority, r.created_by,
       'todo', r.next_due, null, false);

    -- Advance next_due by the rule.
    if r.rule = 'daily' then
      v_next := r.next_due + 1;
    elsif r.rule = 'monthly' then
      v_next := (r.next_due + interval '1 month')::date;
    elsif r.rule = 'weekly' then
      -- The next date STRICTLY AFTER run_date whose isodow is in the weekday set.
      -- With no weekday set, fall back to a full week (+7).
      if r.weekdays is null or array_length(r.weekdays, 1) is null then
        v_next := run_date + 7;
      else
        v_next := null;
        for i in 1..7 loop
          v_candidate := run_date + i;
          if extract(isodow from v_candidate)::int = any (r.weekdays) then
            v_next := v_candidate;
            exit;
          end if;
        end loop;
        if v_next is null then
          v_next := run_date + 7;
        end if;
      end if;
    else
      v_next := r.next_due;
    end if;

    update task_recurrence
       set next_due = v_next,
           last_generated = run_date
     where task_id = r.task_id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

revoke all on function public.generate_due_recurrences(date) from public, anon, authenticated;
grant execute on function public.generate_due_recurrences(date) to service_role;
