-- 0026: Archive (deactivate) a project — distinct from Trash/Delete.
--
-- Archiving HIDES a project from the active project list and the MCP
-- list_projects tool, but KEEPS the project and all its tasks forever (no
-- auto-purge) and is fully reversible. This is deliberately separate from the
-- `archived` / `archived_at` trash flags (migration 0014), which move a project
-- to Trash and permanently delete it after 30 days. "Deactivate, do not delete."
--
-- active = true  → normal, shown everywhere
-- active = false → archived: hidden from the projects list and list_projects
-- Additive only; every existing project defaults to active.

alter table public.projects add column active boolean not null default true;
create index projects_active_idx on public.projects (active) where not active;

-- Admin-or-owner toggle, enforced server-side (SECURITY DEFINER), mirroring
-- trash_project's permission check.
create or replace function public.set_project_active(p_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if not exists (select 1 from projects p where p.id = p_id and (public.is_admin() or p.owner_id = me))
    then raise exception 'not permitted'; end if;
  update projects set active = p_active where id = p_id;
end $$;

revoke all on function public.set_project_active(uuid, boolean) from public, anon;
grant execute on function public.set_project_active(uuid, boolean) to authenticated;
