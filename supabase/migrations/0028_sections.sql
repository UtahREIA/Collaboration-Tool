-- 0028: first-class, ordered sections within a project (Blueprint #6, "Full").
--
-- A section is a named, ordered grouping inside one project (like Asana
-- sections). A task belongs to 0 or 1 section (tasks.section_id). Deleting a
-- section un-sections its tasks (FK set null) rather than deleting them.
-- Reading is open to any signed-in user; create/rename/delete/reorder go
-- through admin-or-owner-checked RPCs. Additive.

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index sections_project_id_position_idx on public.sections (project_id, position);

alter table public.tasks add column section_id uuid references public.sections(id) on delete set null;
create index tasks_section_id_idx on public.tasks (section_id);

alter table public.sections enable row level security;
revoke all on public.sections from anon, authenticated;
grant select on public.sections to authenticated;
create policy sections_select on public.sections for select to authenticated using (true);

-- Can the caller manage this project's sections? Admin, or the project owner.
create or replace function public.section_can_manage(p_project uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin()
      or exists (select 1 from projects p where p.id = p_project and p.owner_id = public.my_profile_id())
$$;

create or replace function public.create_section(p_project uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare new_id uuid; next_pos int;
begin
  if not public.section_can_manage(p_project) then raise exception 'not permitted'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'name required'; end if;
  select coalesce(max(position) + 1, 0) into next_pos from sections where project_id = p_project;
  insert into sections (project_id, name, position) values (p_project, btrim(p_name), next_pos) returning id into new_id;
  return new_id;
end $$;

create or replace function public.rename_section(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare proj uuid;
begin
  select project_id into proj from sections where id = p_id;
  if proj is null then raise exception 'not found'; end if;
  if not public.section_can_manage(proj) then raise exception 'not permitted'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'name required'; end if;
  update sections set name = btrim(p_name) where id = p_id;
end $$;

create or replace function public.delete_section(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare proj uuid;
begin
  select project_id into proj from sections where id = p_id;
  if proj is null then return; end if;
  if not public.section_can_manage(proj) then raise exception 'not permitted'; end if;
  delete from sections where id = p_id;  -- tasks.section_id -> null via FK
end $$;

-- Move a section one slot earlier (p_dir < 0) or later (p_dir >= 0) by swapping
-- positions with its neighbor. No-op at the edge.
create or replace function public.move_section(p_id uuid, p_dir int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare proj uuid; my_pos int; swap_id uuid; swap_pos int;
begin
  select project_id, position into proj, my_pos from sections where id = p_id;
  if proj is null then raise exception 'not found'; end if;
  if not public.section_can_manage(proj) then raise exception 'not permitted'; end if;
  if p_dir < 0 then
    select id, position into swap_id, swap_pos from sections where project_id = proj and position < my_pos order by position desc limit 1;
  else
    select id, position into swap_id, swap_pos from sections where project_id = proj and position > my_pos order by position asc limit 1;
  end if;
  if swap_id is null then return; end if;
  update sections set position = swap_pos where id = p_id;
  update sections set position = my_pos where id = swap_id;
end $$;

revoke all on function public.create_section(uuid, text), public.rename_section(uuid, text),
  public.delete_section(uuid), public.move_section(uuid, int) from public, anon;
grant execute on function public.create_section(uuid, text), public.rename_section(uuid, text),
  public.delete_section(uuid), public.move_section(uuid, int) to authenticated;
grant execute on function public.section_can_manage(uuid) to authenticated;
