import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Priority, Status } from "@/lib/types";

// Data layer for the MCP connector. The connector authenticates as one shared
// team identity (everyone uses the same Claude account), so these run on the
// service-role client. Writes stamp an "actor" profile (MCP_ACTOR_PROFILE_ID,
// else the first active admin) for created_by / comment authorship.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Error whose message is safe and useful to show the model so it can recover. */
export class ToolError extends Error {}

type Client = SupabaseClient;
type PersonRow = { id: string; full_name: string | null; email: string };

function sb(): Client {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new ToolError("Server is missing Supabase configuration.");
  }
  return createAdminClient();
}

function assertDate(value: string | undefined, field: string): string | null {
  if (value === undefined || value === "") return null;
  if (!DATE_RE.test(value)) throw new ToolError(`${field} must be a date in YYYY-MM-DD format (got "${value}").`);
  return value;
}

async function resolveActor(client: Client): Promise<string> {
  const envId = process.env.MCP_ACTOR_PROFILE_ID;
  if (envId && UUID_RE.test(envId)) {
    const { data } = await client.from("people").select("id").eq("id", envId).maybeSingle();
    if (data) return data.id as string;
  }
  const { data } = await client
    .from("profiles")
    .select("id")
    .eq("role", "admin")
    .eq("active", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (data) return data.id as string;
  throw new ToolError("No actor profile is available. Set MCP_ACTOR_PROFILE_ID to a valid profile id.");
}

async function resolvePerson(client: Client, input: string): Promise<{ id: string; label: string }> {
  const v = input.trim();
  if (UUID_RE.test(v)) {
    const { data } = await client.from("people").select("id, full_name, email").eq("id", v).maybeSingle();
    if (!data) throw new ToolError(`No person has id ${v}.`);
    return { id: data.id as string, label: (data.full_name as string) || (data.email as string) };
  }
  const { data, error } = await client.from("people").select("id, full_name, email").eq("active", true);
  if (error) throw error;
  const people = (data ?? []) as PersonRow[];
  const lc = v.toLowerCase();
  let matches = people.filter((p) => (p.email ?? "").toLowerCase() === lc || (p.full_name ?? "").toLowerCase() === lc);
  if (matches.length === 0) {
    matches = people.filter((p) => (p.full_name ?? "").toLowerCase().includes(lc) || (p.email ?? "").toLowerCase().includes(lc));
  }
  if (matches.length === 0) throw new ToolError(`No active person matches "${input}". Call list_people to see names and emails.`);
  if (matches.length > 1) {
    throw new ToolError(
      `"${input}" matches ${matches.length} people: ${matches.map((m) => m.full_name || m.email).join(", ")}. Be more specific or pass the person's id.`,
    );
  }
  return { id: matches[0].id, label: matches[0].full_name || matches[0].email };
}

async function resolveProject(client: Client, input: string): Promise<{ id: string; label: string }> {
  const v = input.trim();
  if (UUID_RE.test(v)) {
    const { data } = await client.from("projects").select("id, name").eq("id", v).maybeSingle();
    if (!data) throw new ToolError(`No project has id ${v}.`);
    return { id: data.id as string, label: data.name as string };
  }
  const { data, error } = await client.from("projects").select("id, name").eq("archived", false);
  if (error) throw error;
  const projects = (data ?? []) as { id: string; name: string }[];
  const lc = v.toLowerCase();
  let matches = projects.filter((p) => (p.name ?? "").toLowerCase() === lc);
  if (matches.length === 0) matches = projects.filter((p) => (p.name ?? "").toLowerCase().includes(lc));
  if (matches.length === 0) throw new ToolError(`No active project matches "${input}". Call list_projects to see project names.`);
  if (matches.length > 1) {
    throw new ToolError(`"${input}" matches ${matches.length} projects: ${matches.map((m) => m.name).join(", ")}. Be more specific or pass the project's id.`);
  }
  return { id: matches[0].id, label: matches[0].name };
}

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  assignee_id: string | null;
  project_id: string | null;
  priority: Priority;
  status: Status;
  due_date: string | null;
  parent_task_id: string | null;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
};

type TaskView = {
  id: string;
  title: string;
  status: Status;
  priority: Priority;
  due_date: string | null;
  assignee: string | null;
  project: string | null;
  description: string | null;
  parent_task_id: string | null;
  created_at: string;
  completed_at: string | null;
};

async function hydrate(client: Client, rows: TaskRow[]): Promise<TaskView[]> {
  const personIds = [...new Set(rows.flatMap((t) => [t.assignee_id].filter(Boolean) as string[]))];
  const projectIds = [...new Set(rows.map((t) => t.project_id).filter(Boolean) as string[])];
  const [peopleRes, projectsRes] = await Promise.all([
    personIds.length ? client.from("people").select("id, full_name, email").in("id", personIds) : Promise.resolve({ data: [], error: null }),
    projectIds.length ? client.from("projects").select("id, name").in("id", projectIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (peopleRes.error) throw peopleRes.error;
  if (projectsRes.error) throw projectsRes.error;
  const personName = new Map((peopleRes.data as PersonRow[] | null ?? []).map((p) => [p.id, p.full_name || p.email]));
  const projectName = new Map((projectsRes.data as { id: string; name: string }[] | null ?? []).map((p) => [p.id, p.name]));
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    due_date: t.due_date,
    assignee: t.assignee_id ? personName.get(t.assignee_id) ?? "Unknown" : null,
    project: t.project_id ? projectName.get(t.project_id) ?? "Unknown" : null,
    description: t.description,
    parent_task_id: t.parent_task_id,
    created_at: t.created_at,
    completed_at: t.completed_at,
  }));
}

// ---- Tool implementations -------------------------------------------------

export async function listPeople() {
  const client = sb();
  const { data, error } = await client.from("people").select("id, full_name, email").eq("active", true).order("full_name");
  if (error) throw error;
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email, email: p.email }));
}

export async function listProjects() {
  const client = sb();
  const { data, error } = await client.from("projects").select("id, name, description").eq("archived", false).order("name");
  if (error) throw error;
  return data ?? [];
}

export type ListTasksInput = {
  project?: string;
  assignee?: string;
  status?: Status;
  priority?: Priority;
  due_before?: string;
  due_after?: string;
  query?: string;
  limit?: number;
};

export async function listTasks(input: ListTasksInput) {
  const client = sb();
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
  let q = client.from("tasks").select("*").eq("archived", false);
  if (input.project) q = q.eq("project_id", (await resolveProject(client, input.project)).id);
  if (input.assignee) q = q.eq("assignee_id", (await resolvePerson(client, input.assignee)).id);
  if (input.status) q = q.eq("status", input.status);
  if (input.priority) q = q.eq("priority", input.priority);
  const before = assertDate(input.due_before, "due_before");
  const after = assertDate(input.due_after, "due_after");
  if (before) q = q.lte("due_date", before);
  if (after) q = q.gte("due_date", after);
  if (input.query) q = q.ilike("title", `%${input.query}%`);
  q = q.order("created_at", { ascending: false }).limit(limit);
  const { data, error } = await q;
  if (error) throw error;
  return hydrate(client, (data ?? []) as TaskRow[]);
}

export async function searchTasks(query: string, limit = 50) {
  const client = sb();
  const n = Math.min(Math.max(limit, 1), 200);
  const term = `%${query}%`;
  const { data, error } = await client
    .from("tasks")
    .select("*")
    .eq("archived", false)
    .or(`title.ilike.${term},description.ilike.${term}`)
    .order("created_at", { ascending: false })
    .limit(n);
  if (error) throw error;
  return hydrate(client, (data ?? []) as TaskRow[]);
}

export async function getTask(taskId: string) {
  if (!UUID_RE.test(taskId)) throw new ToolError(`task_id must be a task id (UUID), got "${taskId}".`);
  const client = sb();
  const { data, error } = await client.from("tasks").select("*").eq("id", taskId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ToolError(`No task has id ${taskId}.`);
  const [view] = await hydrate(client, [data as TaskRow]);
  const [commentsRes, subtasksRes] = await Promise.all([
    client
      .from("task_comments")
      .select("id, body, created_at, author:people(full_name, email)")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true }),
    client
      .from("tasks")
      .select("id, title, status")
      .eq("parent_task_id", taskId)
      .eq("archived", false)
      .order("created_at", { ascending: true }),
  ]);
  if (commentsRes.error) throw commentsRes.error;
  if (subtasksRes.error) throw subtasksRes.error;
  // Supabase types a to-one embedded join as an array; normalize to one row.
  type Author = { full_name: string | null; email: string };
  type CRow = { id: string; body: string; created_at: string; author: Author | Author[] | null };
  const comments = ((commentsRes.data as unknown as CRow[]) ?? []).map((c) => {
    const a = Array.isArray(c.author) ? c.author[0] : c.author;
    return { id: c.id, body: c.body, created_at: c.created_at, author: a?.full_name || a?.email || "Unknown" };
  });
  return { ...view, comments, subtasks: subtasksRes.data ?? [] };
}

export type CreateTaskInput = {
  title: string;
  description?: string;
  project?: string;
  assignee?: string;
  priority?: Priority;
  status?: Status;
  due_date?: string;
};

export async function createTask(input: CreateTaskInput) {
  const title = (input.title ?? "").trim();
  if (!title) throw new ToolError("title is required.");
  const client = sb();
  const actor = await resolveActor(client);
  const projectId = input.project ? (await resolveProject(client, input.project)).id : null;
  const assigneeId = input.assignee ? (await resolvePerson(client, input.assignee)).id : null;
  const status: Status = input.status ?? "todo";
  const row = {
    title,
    description: input.description || null,
    assignee_id: assigneeId,
    project_id: projectId,
    priority: (input.priority ?? "medium") as Priority,
    status,
    due_date: assertDate(input.due_date, "due_date"),
    created_by: actor,
    completed_at: status === "done" ? new Date().toISOString() : null,
  };
  const { data, error } = await client.from("tasks").insert(row).select("*").single();
  if (error || !data) throw new ToolError(error?.message ?? "Could not create the task.");
  const [view] = await hydrate(client, [data as TaskRow]);
  return view;
}

export type UpdateTaskInput = {
  task_id: string;
  title?: string;
  description?: string;
  project?: string | null;
  assignee?: string | null;
  priority?: Priority;
  status?: Status;
  due_date?: string | null;
};

export async function updateTask(input: UpdateTaskInput) {
  if (!UUID_RE.test(input.task_id)) throw new ToolError(`task_id must be a task id (UUID), got "${input.task_id}".`);
  const client = sb();
  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const t = input.title.trim();
    if (!t) throw new ToolError("title cannot be empty.");
    patch.title = t;
  }
  if (input.description !== undefined) patch.description = input.description || null;
  if (input.priority !== undefined) patch.priority = input.priority;
  if (input.due_date !== undefined) patch.due_date = input.due_date ? assertDate(input.due_date, "due_date") : null;
  if (input.project !== undefined) patch.project_id = input.project ? (await resolveProject(client, input.project)).id : null;
  if (input.assignee !== undefined) patch.assignee_id = input.assignee ? (await resolvePerson(client, input.assignee)).id : null;
  if (input.status !== undefined) {
    patch.status = input.status;
    if (input.status !== "done") {
      patch.completed_at = null;
    } else {
      const { data } = await client.from("tasks").select("completed_at").eq("id", input.task_id).maybeSingle();
      patch.completed_at = (data?.completed_at as string | null) ?? new Date().toISOString();
    }
  }
  if (Object.keys(patch).length === 0) throw new ToolError("No fields to update were provided.");
  const { data, error } = await client.from("tasks").update(patch).eq("id", input.task_id).select("*");
  if (error) throw new ToolError(error.message);
  if (!data || data.length === 0) throw new ToolError(`No task has id ${input.task_id}.`);
  const [view] = await hydrate(client, [data[0] as TaskRow]);
  return view;
}

export async function completeTask(taskId: string) {
  return updateTask({ task_id: taskId, status: "done" });
}

export async function addComment(taskId: string, body: string) {
  if (!UUID_RE.test(taskId)) throw new ToolError(`task_id must be a task id (UUID), got "${taskId}".`);
  const text = (body ?? "").trim();
  if (!text) throw new ToolError("Comment body cannot be empty.");
  const client = sb();
  const { data: task } = await client.from("tasks").select("id").eq("id", taskId).maybeSingle();
  if (!task) throw new ToolError(`No task has id ${taskId}.`);
  const actor = await resolveActor(client);
  const { data, error } = await client
    .from("task_comments")
    .insert({ task_id: taskId, author_id: actor, body: text })
    .select("id, created_at")
    .single();
  if (error || !data) throw new ToolError(error?.message ?? "Could not add the comment.");
  return { id: data.id as string, task_id: taskId, created_at: data.created_at as string };
}
