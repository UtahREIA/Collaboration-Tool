export type Role = "admin" | "member";
export type Priority = "high" | "medium" | "low";
export type Status = "todo" | "in_progress" | "done";
export type RecurrenceRule = "none" | "daily" | "weekly" | "monthly";

export type Profile = {
  id: string;
  auth_user_id: string | null;
  full_name: string | null;
  email: string;
  role: Role;
  active: boolean;
  created_at: string;
  avatar_url: string | null;
  pronouns: string | null;
  job_title: string | null;
  about: string | null;
};

export type Invite = {
  email: string;
  invited_by: string | null;
  created_at: string;
};

export type Project = {
  id: string;
  name: string;
  description: string | null;
  owner_id: string | null;
  archived: boolean;
  archived_at: string | null;
  active: boolean;
  created_at: string;
  pinned: boolean;
};

export type Task = {
  id: string;
  title: string;
  description: string | null;
  assignee_id: string | null;
  project_id: string | null;
  priority: Priority;
  status: Status;
  due_date: string | null; // date (YYYY-MM-DD)
  estimated_minutes: number | null;
  section_id: string | null;
  parent_task_id: string | null;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  archived: boolean;
  archived_at: string | null;
};

export type Section = {
  id: string;
  project_id: string;
  name: string;
  position: number;
  created_at: string;
};

export type TaskComment = {
  id: string;
  task_id: string;
  author_id: string;
  body: string;
  created_at: string;
};

export type TaskRecurrence = {
  task_id: string;
  rule: RecurrenceRule;
  weekdays: number[] | null;
  next_due: string | null; // date (YYYY-MM-DD)
  last_generated: string | null; // date (YYYY-MM-DD)
};
