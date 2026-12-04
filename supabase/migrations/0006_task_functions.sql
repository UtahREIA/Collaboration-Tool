-- Narrow write path for Claude (service role / connector): resolve people by name, create tasks.
-- SECURITY DEFINER with pinned search_path. Not executable by anon/authenticated:
-- end users go through RLS; only the service role uses these.
-- Every failure raises BEFORE any insert, and the function is a single atomic statement
-- context, so no partial task or project row can survive an error.

create or replace view public.people with (security_invoker = true) as
  select id, full_name, email, role, active from public.profiles;

create or replace function public.resolve_person(identifier text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  ident text := lower(btrim(coalesce(identifier, '')));
  n int;
  found_id uuid;
begin
  if ident = '' then
    raise exception 'resolve_person: identifier is empty' using errcode = '22023';
  end if;

  -- 1. exact email
  select count(*), min(id::text)::uuid into n, found_id
    from profiles where active and lower(email) = ident;
  if n = 1 then return found_id; end if;

  -- 2. full name (an ambiguous full name does not fall through to first name)
  select count(*), min(id::text)::uuid into n, found_id
    from profiles where active and lower(btrim(full_name)) = ident;
  if n = 1 then return found_id; end if;
  if n > 1 then
    raise exception 'resolve_person: ambiguous, % active profiles match "%"', n, identifier using errcode = '22023';
  end if;

  -- 3. first name
  select count(*), min(id::text)::uuid into n, found_id
    from profiles where active and lower(split_part(btrim(full_name), ' ', 1)) = ident;
  if n = 1 then return found_id; end if;
  if n > 1 then
    raise exception 'resolve_person: ambiguous, % active profiles match "%"', n, identifier using errcode = '22023';
  end if;

  raise exception 'resolve_person: no active profile matches "%"', identifier using errcode = 'P0002';
end $$;

create or replace function public.create_task(
  p_title text,
  p_assignee text default null,
  p_priority text default 'medium',
  p_due date default null,
  p_project text default null,
  p_description text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignee uuid;
  v_project uuid;
  v_task uuid;
  v_proj_name text := nullif(btrim(coalesce(p_project, '')), '');
begin
  if nullif(btrim(coalesce(p_title, '')), '') is null then
    raise exception 'create_task: title is required' using errcode = '22023';
  end if;

  -- Resolve everything that can fail first, before any insert.
  if nullif(btrim(coalesce(p_assignee, '')), '') is not null then
    v_assignee := resolve_person(p_assignee);
  end if;
  if p_priority is null or p_priority not in ('high', 'medium', 'low') then
    raise exception 'create_task: priority must be high, medium or low' using errcode = '22023';
  end if;

  if v_proj_name is not null then
    select id into v_project from projects
      where not archived and lower(name) = lower(v_proj_name)
      order by created_at, id limit 1;
    if v_project is null then
      insert into projects (name) values (v_proj_name) returning id into v_project;
    end if;
  end if;

  insert into tasks (title, description, assignee_id, project_id, priority, due_date)
    values (btrim(p_title), p_description, v_assignee, v_project, p_priority, p_due)
    returning id into v_task;
  return v_task;
end $$;

revoke all on function public.resolve_person(text) from public, anon, authenticated;
revoke all on function public.create_task(text, text, text, date, text, text) from public, anon, authenticated;
grant execute on function public.resolve_person(text) to service_role;
grant execute on function public.create_task(text, text, text, date, text, text) to service_role;
