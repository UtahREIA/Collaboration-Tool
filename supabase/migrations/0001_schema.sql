-- Core schema: profiles, invites, projects, tasks, comments, recurrence.
-- Deactivate, do not delete: use profiles.active and projects/tasks.archived.

create table profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  full_name text,
  email text not null unique,
  role text not null default 'member' check (role in ('admin', 'member')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table invites (
  email text primary key,
  invited_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  owner_id uuid references profiles(id),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  assignee_id uuid references profiles(id),
  project_id uuid references projects(id),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  due_date date,
  parent_task_id uuid references tasks(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  archived boolean not null default false
);

create table task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id),
  author_id uuid not null references profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table task_recurrence (
  task_id uuid primary key references tasks(id),
  rule text not null default 'none' check (rule in ('none', 'daily', 'weekly', 'monthly')),
  weekdays int[],
  next_due date,
  last_generated date
);

create index tasks_assignee_id_idx on tasks (assignee_id);
create index tasks_project_id_idx on tasks (project_id);
create index tasks_status_idx on tasks (status);
create index task_comments_task_id_idx on task_comments (task_id);
