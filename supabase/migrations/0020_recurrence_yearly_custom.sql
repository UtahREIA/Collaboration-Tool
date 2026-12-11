-- Recurrence: add Yearly and a single Custom ("every N days/weeks/months") rule. Additive only.
--
--   * task_recurrence.rule CHECK widened to include 'yearly' and 'custom'
--   * new nullable columns interval_n / interval_unit, required (and bounded) only when rule = 'custom'
--   * generate_due_recurrences re-created from 0009 (advisory lock, idempotency, search_path and
--     grants unchanged) with the advance block extended for the two new rules.
--
-- weekdays use Postgres isodow (1 = Monday ... 7 = Sunday).

alter table task_recurrence drop constraint if exists task_recurrence_rule_check;
alter table task_recurrence
  add constraint task_recurrence_rule_check
  check (rule in ('none', 'daily', 'weekly', 'monthly', 'yearly', 'custom'));

alter table task_recurrence add column if not exists interval_n int;
alter table task_recurrence add column if not exists interval_unit text;

alter table task_recurrence drop constraint if exists task_recurrence_custom_ck;
alter table task_recurrence
  add constraint task_recurrence_custom_ck
  check (rule <> 'custom' or (interval_n between 1 and 365 and interval_unit in ('day', 'week', 'month')));

create or replace function public.generate_due_recurrences(run_date date)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_count int := 0;
  v_next date;
  v_candidate date;
  i int;
begin
  -- Serialize concurrent invocations (at-least-once cron may overlap/retry). The lock is
  -- transaction-scoped, so it is released automatically at commit/rollback.
  perform pg_advisory_xact_lock(hashtext('generate_due_recurrences'));

  for r in
    select tr.task_id,
           tr.rule,
           tr.weekdays,
           tr.interval_n,
           tr.interval_unit,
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
    elsif r.rule = 'yearly' then
      v_next := (r.next_due + interval '1 year')::date;
    elsif r.rule = 'custom' then
      if r.interval_unit = 'day' then
        v_next := r.next_due + r.interval_n;
      elsif r.interval_unit = 'week' then
        -- With a weekday set, reuse the weekly logic (next matching weekday strictly after
        -- run_date); otherwise advance whole weeks from next_due.
        if r.weekdays is null or array_length(r.weekdays, 1) is null then
          v_next := r.next_due + 7 * r.interval_n;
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
            v_next := r.next_due + 7 * r.interval_n;
          end if;
        end if;
      elsif r.interval_unit = 'month' then
        v_next := (r.next_due + (r.interval_n || ' month')::interval)::date;
      else
        v_next := r.next_due;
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

-- create or replace preserves existing grants; re-assert them explicitly for clarity.
revoke all on function public.generate_due_recurrences(date) from public, anon, authenticated;
grant execute on function public.generate_due_recurrences(date) to service_role;
