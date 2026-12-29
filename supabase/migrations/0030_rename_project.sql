-- 0030: rename a project. Admin-or-owner only, enforced server-side
-- (SECURITY DEFINER), mirroring set_project_active and rename_section. Additive.

create or replace function public.rename_project(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.my_profile_id();
begin
  if coalesce(btrim(p_name), '') = '' then raise exception 'name required'; end if;
  if not exists (select 1 from projects p where p.id = p_id and (public.is_admin() or p.owner_id = me))
    then raise exception 'not permitted'; end if;
  update projects set name = btrim(p_name) where id = p_id;
end $$;

revoke all on function public.rename_project(uuid, text) from public, anon;
grant execute on function public.rename_project(uuid, text) to authenticated;
