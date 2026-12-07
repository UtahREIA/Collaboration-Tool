create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  uploaded_by uuid references profiles(id),
  path text not null,            -- storage object key within the 'attachments' bucket
  filename text not null,
  size_bytes int,
  content_type text,
  created_at timestamptz not null default now()
);
create index task_attachments_task_idx on public.task_attachments (task_id, created_at);

alter table public.task_attachments enable row level security;
revoke all on public.task_attachments from anon, authenticated;
grant select, insert, delete on public.task_attachments to authenticated;
-- Members can see all attachments (team tool); insert only as themselves; delete own or admin.
create policy ta_select on public.task_attachments for select to authenticated
  using (public.my_profile_id() is not null);
create policy ta_insert on public.task_attachments for insert to authenticated
  with check (uploaded_by = public.my_profile_id());
create policy ta_delete on public.task_attachments for delete to authenticated
  using (public.is_admin() or uploaded_by = public.my_profile_id());

-- Private bucket; access only via signed URLs the server issues.
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)   -- 25 MB
on conflict (id) do nothing;
