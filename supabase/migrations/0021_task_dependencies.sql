-- Task dependencies: task_id is blocked by depends_on_task_id. Additive.
create table if not exists public.task_dependencies (
  task_id uuid not null references tasks(id) on delete cascade,
  depends_on_task_id uuid not null references tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, depends_on_task_id),
  constraint task_dependencies_no_self check (task_id <> depends_on_task_id)
);
create index if not exists task_dependencies_depends_on_idx on public.task_dependencies (depends_on_task_id);

alter table public.task_dependencies enable row level security;
revoke all on public.task_dependencies from anon, authenticated;
grant select, insert, delete on public.task_dependencies to authenticated;

-- Same shape as task_labels (0019): members read + link/unlink (all tasks are team-visible).
create policy td_select on public.task_dependencies for select to authenticated using (public.my_profile_id() is not null);
create policy td_insert on public.task_dependencies for insert to authenticated with check (public.my_profile_id() is not null);
create policy td_delete on public.task_dependencies for delete to authenticated using (public.my_profile_id() is not null);
