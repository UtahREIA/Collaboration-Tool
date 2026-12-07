create table public.labels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default '#64748b',
  created_at timestamptz not null default now()
);
create table public.task_labels (
  task_id uuid not null references tasks(id) on delete cascade,
  label_id uuid not null references labels(id) on delete cascade,
  primary key (task_id, label_id)
);
create index task_labels_task_idx on public.task_labels (task_id);
create index task_labels_label_idx on public.task_labels (label_id);

alter table public.labels enable row level security;
alter table public.task_labels enable row level security;
revoke all on public.labels, public.task_labels from anon, authenticated;
grant select, insert, delete on public.labels to authenticated;       -- delete gated to admin by policy
grant select, insert, delete on public.task_labels to authenticated;

-- labels: members read + create; only admins delete (a label is shared across tasks).
create policy labels_select on public.labels for select to authenticated using (public.my_profile_id() is not null);
create policy labels_insert on public.labels for insert to authenticated with check (public.my_profile_id() is not null);
create policy labels_delete on public.labels for delete to authenticated using (public.is_admin());

-- task_labels: members read + tag/untag any task (all tasks are team-visible).
create policy tl_select on public.task_labels for select to authenticated using (public.my_profile_id() is not null);
create policy tl_insert on public.task_labels for insert to authenticated with check (public.my_profile_id() is not null);
create policy tl_delete on public.task_labels for delete to authenticated using (public.my_profile_id() is not null);

-- A few default labels (idempotent).
insert into public.labels (name, color) values
  ('Bug', '#dc2626'), ('Urgent', '#ea580c'), ('Design', '#7c3aed'), ('Follow-up', '#0d9488')
on conflict (name) do nothing;
