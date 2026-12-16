-- Additive: provenance keys for the one-time Asana import.
-- Nullable (existing rows stay null; Postgres treats nulls as distinct, so the
-- unique indexes still permit many null rows) and used by the migration script
-- to upsert idempotently and to locate unassigned (e.g. Harmonie's) tasks later.
alter table public.projects         add column if not exists asana_gid text;
alter table public.tasks            add column if not exists asana_gid text;
alter table public.task_comments    add column if not exists asana_gid text;
alter table public.task_attachments add column if not exists asana_gid text;

create unique index if not exists projects_asana_gid_key         on public.projects (asana_gid);
create unique index if not exists tasks_asana_gid_key            on public.tasks (asana_gid);
create unique index if not exists task_comments_asana_gid_key    on public.task_comments (asana_gid);
create unique index if not exists task_attachments_asana_gid_key on public.task_attachments (asana_gid);
