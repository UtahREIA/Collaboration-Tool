-- Pin / star tasks (personal).
--
-- Each person stars (pins) their own tasks — a task they want to keep in front
-- of them so it doesn't get lost. A star is private to that person, exactly
-- like project_stars (0022). No team-wide task pin: pinning a task is personal.

create table if not exists public.task_stars (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, task_id)
);
-- Covers "my starred tasks" lookups (the hot path on My Tasks / project views).
create index if not exists task_stars_profile_idx on public.task_stars (profile_id);

alter table public.task_stars enable row level security;
revoke all on public.task_stars from anon, authenticated;
grant select, insert, delete on public.task_stars to authenticated;

-- Each person reads and manages only their own stars.
create policy ts_select on public.task_stars for select to authenticated
  using (profile_id = public.my_profile_id());
create policy ts_insert on public.task_stars for insert to authenticated
  with check (profile_id = public.my_profile_id());
create policy ts_delete on public.task_stars for delete to authenticated
  using (profile_id = public.my_profile_id());
