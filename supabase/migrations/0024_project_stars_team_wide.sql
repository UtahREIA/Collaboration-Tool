-- Make project stars team-wide and admin-managed.
--
-- Previously each person starred their own projects (private, own-rows RLS).
-- Now a star is SHARED: when an admin stars a project it is starred for
-- EVERYONE, and only admins can star / unstar. "Starred" = any project_stars
-- row exists for the project. Existing rows (set by an admin) carry over as the
-- initial shared stars.

-- Everyone can see the shared stars.
drop policy if exists ps_select on public.project_stars;
create policy ps_select on public.project_stars for select to authenticated using (true);

-- Writes go only through the admin-checked RPC below — no direct insert/delete.
drop policy if exists ps_insert on public.project_stars;
drop policy if exists ps_delete on public.project_stars;

-- Admin-only team star toggle. SECURITY DEFINER so the check is enforced
-- server-side, mirroring set_project_pinned. Starring records the acting admin;
-- unstarring clears the project's star for the whole team.
create or replace function public.set_project_starred(p_id uuid, p_starred boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  if p_starred then
    insert into public.project_stars (profile_id, project_id)
    values (public.my_profile_id(), p_id)
    on conflict (profile_id, project_id) do nothing;
  else
    delete from public.project_stars where project_id = p_id;
  end if;
end;
$$;
revoke all on function public.set_project_starred(uuid, boolean) from public;
grant execute on function public.set_project_starred(uuid, boolean) to authenticated;
