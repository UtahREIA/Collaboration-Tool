-- Star / pin projects.
--
-- Two independent mechanisms:
--   * pinned (team-wide): an admin pins a project so it floats to the top for
--     EVERYONE. One shared flag on the project.
--   * project_stars (personal): each person stars their own projects; a star is
--     private to that person.

-- ---------- team-wide pin ----------
alter table public.projects add column if not exists pinned boolean not null default false;
create index if not exists projects_pinned_idx on public.projects (pinned) where pinned;

-- Pinning is admin-only. SECURITY DEFINER so the check is enforced server-side,
-- mirroring the trash/restore project RPCs.
create or replace function public.set_project_pinned(p_id uuid, p_pinned boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  update public.projects set pinned = p_pinned where id = p_id;
end;
$$;
revoke all on function public.set_project_pinned(uuid, boolean) from public;
grant execute on function public.set_project_pinned(uuid, boolean) to authenticated;

-- ---------- personal favorites ----------
create table if not exists public.project_stars (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, project_id)
);
create index if not exists project_stars_profile_idx on public.project_stars (profile_id);

alter table public.project_stars enable row level security;
revoke all on public.project_stars from anon, authenticated;
grant select, insert, delete on public.project_stars to authenticated;

-- Each person reads and manages only their own stars.
create policy ps_select on public.project_stars for select to authenticated
  using (profile_id = public.my_profile_id());
create policy ps_insert on public.project_stars for insert to authenticated
  with check (profile_id = public.my_profile_id());
create policy ps_delete on public.project_stars for delete to authenticated
  using (profile_id = public.my_profile_id());
