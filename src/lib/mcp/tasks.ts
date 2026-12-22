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

// estimated_minutes: a non-negative whole number of minutes, or null to clear.
function assertEstimate(value: number | null | undefined): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 0) throw new ToolError(`estimated_minutes must be a whole number of minutes >= 0 (got "${value}").`);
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

// Resolve a section filter to the set of matching section ids. Accepts a
// section id (UUID) or a name. Names aren't unique across projects, so when a
// project id is given the match is scoped to that project; otherwise any
// section with that name (in any project) matches. Returns [] when nothing
// matches, so the caller can short-circuit to an empty result.
async function resolveSectionIds(client: Client, input: string, projectId: string | null): Promise<string[]> {
  const v = input.trim();
  if (UUID_RE.test(v)) {
    const { data } = await client.from("sections").select("id").eq("id", v).maybeSingle();
    return data ? [data.id as string] : [];
  }
  let q = client.from("sections").select("id, name");
  if (projectId) q = q.eq("project_id", projectId);
  const { data, error } = await q;
  if (error) throw error;
  const lc = v.toLowerCase();
  return ((data ?? []) as { id: string; name: string }[])
    .filter((s) => (s.name ?? "").toLowerCase() === lc)
    .map((s) => s.id);
}

// Validate a parent task id (UUID) for subtask creation. Rejects self-parenting
// and archived parents. Accepts an id only — task titles are too ambiguous to resolve.
async function resolveParentTask(client: Client, parentId: string, childId?: string): Promise<string> {
  const v = parentId.trim();
  if (!UUID_RE.test(v)) throw new ToolError(`parent_task_id must be a task id (UUID), got "${parentId}". Use list_tasks or search_tasks to find it.`);
  if (childId && v === childId) throw new ToolError("A task cannot be its own parent.");
  const { data, error } = await client.from("tasks").select("id, archived").eq("id", v).maybeSingle();
  if (error) throw error;
  if (!data) throw new ToolError(`No task has id ${v} to use as a parent.`);
  if (data.archived) throw new ToolError(`Task ${v} is archived and cannot be a parent.`);
  return v;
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
  estimated_minutes: number | null;
  section_id: string | null;
  parent_task_id: string | null;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  completed_by: string | null;
  asana_gid: string | null;
};

type TaskView = {
  id: string;
  title: string;
  status: Status;
  priority: Priority;
  due_date: string | null;
  estimated_minutes: number | null;
  assignee: string | null;
  assignee_email: string | null;
  project: string | null;
  section: string | null;
  description: string | null;
  parent_task_id: string | null;
  recurring: boolean;
  recurrence_rule: string | null;
  created_at: string;
  completed_at: string | null;
  completed_by: string | null;
  completed_by_email: string | null;
  asana_gid: string | null;
};

// Fallback for rows completed before the tasks.completed_by column existed:
// who last moved each done task to "done", from the append-only task_activity
// log. Web completions carry the actor; connector/system completions have no
// auth user, so their actor_id is null and completed_by comes back null. Only
// consulted for done tasks whose completed_by column is still null.
async function completedByMap(client: Client, rows: TaskRow[]): Promise<Map<string, string | null>> {
  const doneIds = rows.filter((t) => t.status === "done" && !t.completed_by).map((t) => t.id);
  const out = new Map<string, string | null>();
  if (doneIds.length === 0) return out;
  const { data, error } = await client
    .from("task_activity")
    .select("task_id, actor_id, created_at")
    .in("task_id", doneIds)
    .eq("action", "status_changed")
    .filter("detail->>to", "eq", "done")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const actorByTask = new Map<string, string | null>();
  for (const r of ((data as { task_id: string; actor_id: string | null }[] | null) ?? [])) {
    if (!actorByTask.has(r.task_id)) actorByTask.set(r.task_id, r.actor_id); // desc order: first seen is most recent
  }
  const actorIds = [...new Set([...actorByTask.values()].filter(Boolean) as string[])];
  const nameById = new Map<string, string>();
  if (actorIds.length) {
    const { data: ppl, error: pErr } = await client.from("people").select("id, full_name, email").in("id", actorIds);
    if (pErr) throw pErr;
    for (const p of ((ppl as PersonRow[] | null) ?? [])) nameById.set(p.id, p.full_name || p.email);
  }
  for (const [taskId, actorId] of actorByTask) out.set(taskId, actorId ? nameById.get(actorId) ?? "Unknown" : null);
  return out;
}

async function hydrate(client: Client, rows: TaskRow[]): Promise<TaskView[]> {
  const personIds = [...new Set(rows.flatMap((t) => [t.assignee_id, t.completed_by].filter(Boolean) as string[]))];
  const projectIds = [...new Set(rows.map((t) => t.project_id).filter(Boolean) as string[])];
  const sectionIds = [...new Set(rows.map((t) => t.section_id).filter(Boolean) as string[])];
  const taskIds = rows.map((t) => t.id);
  const [peopleRes, projectsRes, sectionsRes, recurrenceRes, completedBy] = await Promise.all([
    personIds.length ? client.from("people").select("id, full_name, email").in("id", personIds) : Promise.resolve({ data: [], error: null }),
    projectIds.length ? client.from("projects").select("id, name").in("id", projectIds) : Promise.resolve({ data: [], error: null }),
    sectionIds.length ? client.from("sections").select("id, name").in("id", sectionIds) : Promise.resolve({ data: [], error: null }),
    taskIds.length ? client.from("task_recurrence").select("task_id, rule").in("task_id", taskIds).neq("rule", "none") : Promise.resolve({ data: [], error: null }),
    completedByMap(client, rows),
  ]);
  if (peopleRes.error) throw peopleRes.error;
  if (projectsRes.error) throw projectsRes.error;
  if (sectionsRes.error) throw sectionsRes.error;
  if (recurrenceRes.error) throw recurrenceRes.error;
  // A task is "recurring" if it has a task_recurrence row with a rule other than none.
  const ruleByTask = new Map((recurrenceRes.data as { task_id: string; rule: string }[] | null ?? []).map((r) => [r.task_id, r.rule]));
  const people = (peopleRes.data as PersonRow[] | null) ?? [];
  const personName = new Map(people.map((p) => [p.id, p.full_name || p.email]));
  const personEmail = new Map(people.map((p) => [p.id, p.email]));
  const projectName = new Map((projectsRes.data as { id: string; name: string }[] | null ?? []).map((p) => [p.id, p.name]));
  const sectionName = new Map((sectionsRes.data as { id: string; name: string }[] | null ?? []).map((s) => [s.id, s.name]));
  return rows.map((t) => {
    // Prefer the stamped column; fall back to the activity log for rows completed
    // before the column existed (name only — the log has no email).
    const byColumn = t.status === "done" && t.completed_by ? t.completed_by : null;
    return {
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      due_date: t.due_date,
      estimated_minutes: t.estimated_minutes,
      assignee: t.assignee_id ? personName.get(t.assignee_id) ?? "Unknown" : null,
      assignee_email: t.assignee_id ? personEmail.get(t.assignee_id) ?? null : null,
      project: t.project_id ? projectName.get(t.project_id) ?? "Unknown" : null,
      section: t.section_id ? sectionName.get(t.section_id) ?? "Unknown" : null,
      description: t.description,
      parent_task_id: t.parent_task_id,
      recurring: ruleByTask.has(t.id),
      recurrence_rule: ruleByTask.get(t.id) ?? null,
      created_at: t.created_at,
      completed_at: t.completed_at,
      completed_by: byColumn ? personName.get(byColumn) ?? "Unknown" : (t.status === "done" ? completedBy.get(t.id) ?? null : null),
      completed_by_email: byColumn ? personEmail.get(byColumn) ?? null : null,
      asana_gid: t.asana_gid,
    };
  });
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
  // Exclude both trashed (archived) and archived/inactive (active=false) projects.
  const { data, error } = await client.from("projects").select("id, name, description, asana_gid").eq("archived", false).eq("active", true).order("name");
  if (error) throw error;
  const projects = (data ?? []) as { id: string; name: string; description: string | null; asana_gid: string | null }[];
  // open_task_count = tasks in the project that are not trashed and not done
  // (todo + in_progress), so the report can reconcile against the source counts.
  const counts = await Promise.all(
    projects.map(async (p) => {
      const { count, error: cErr } = await client
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("project_id", p.id)
        .eq("archived", false)
        .neq("status", "done");
      if (cErr) throw cErr;
      return count ?? 0;
    }),
  );
  return projects.map((p, i) => ({ ...p, open_task_count: counts[i] }));
}

export type ListTasksInput = {
  project?: string;
  section?: string;
  assignee?: string;
  status?: Status;
  priority?: Priority;
  due_before?: string;
  due_after?: string;
  completed_after?: string;
  completed_before?: string;
  exclude_archived_projects?: boolean;
  query?: string;
  limit?: number;
  offset?: number;
};

export async function listTasks(input: ListTasksInput) {
  const client = sb();
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
  const offset = Math.max(input.offset ?? 0, 0);
  let q = client.from("tasks").select("*").eq("archived", false);
  const projectId = input.project ? (await resolveProject(client, input.project)).id : null;
  if (projectId) q = q.eq("project_id", projectId);
  if (input.section) {
    const sectionIds = await resolveSectionIds(client, input.section, projectId);
    if (sectionIds.length === 0) return []; // no section matches -> no tasks
    q = q.in("section_id", sectionIds);
  }
  if (input.assignee) q = q.eq("assignee_id", (await resolvePerson(client, input.assignee)).id);
  if (input.status) q = q.eq("status", input.status);
  if (input.priority) q = q.eq("priority", input.priority);
  const before = assertDate(input.due_before, "due_before");
  const after = assertDate(input.due_after, "due_after");
  if (before) q = q.lte("due_date", before);
  if (after) q = q.gte("due_date", after);
  const completedAfter = assertDate(input.completed_after, "completed_after");
  const completedBefore = assertDate(input.completed_before, "completed_before");
  // completed_at is a timestamp; widen each date bound to cover the whole UTC day.
  if (completedAfter) q = q.gte("completed_at", `${completedAfter}T00:00:00.000Z`);
  if (completedBefore) q = q.lte("completed_at", `${completedBefore}T23:59:59.999Z`);
  // Opt-in: drop tasks that belong to an archived (inactive) project. Tasks with
  // no project are kept (the OR covers null, which a bare NOT IN would exclude).
  if (input.exclude_archived_projects) {
    const { data: inactive, error: pErr } = await client.from("projects").select("id").eq("active", false);
    if (pErr) throw pErr;
    const ids = (inactive ?? []).map((p) => p.id as string);
    if (ids.length) q = q.or(`project_id.is.null,project_id.not.in.(${ids.join(",")})`);
  }
  if (input.query) q = q.ilike("title", `%${input.query}%`);
  q = q.order("created_at", { ascending: false }).range(offset, offset + limit - 1);
  const { data, error } = await q;
  if (error) throw error;
  return hydrate(client, (data ?? []) as TaskRow[]);
}

export async function searchTasks(query: string, limit = 50, offset = 0) {
  const client = sb();
  const n = Math.min(Math.max(limit, 1), 200);
  const from = Math.max(offset, 0);
  const term = `%${query}%`;
  const { data, error } = await client
    .from("tasks")
    .select("*")
    .eq("archived", false)
    .or(`title.ilike.${term},description.ilike.${term}`)
    .order("created_at", { ascending: false })
    .range(from, from + n - 1);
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
  estimated_minutes?: number;
  parent_task_id?: string;
  completed_by?: string;
};

// Connector completions are credited to a real person, and you may only complete
// a task assigned to you. The caller names who is completing it (completed_by);
// it must be the task's assignee. The shared connector has no auth.uid(), so this
// is enforced here rather than by the DB trigger.
async function resolveCompleter(
  client: SupabaseClient,
  assigneeId: string | null,
  completedBy: string | undefined,
): Promise<string> {
  if (!completedBy) {
    throw new ToolError(
      "To mark a task done, pass completed_by (the person completing it). Through the connector you can only complete a task assigned to you.",
    );
  }
  const person = await resolvePerson(client, completedBy);
  if (!assigneeId) {
    throw new ToolError(
      "This task has no assignee, so it can't be completed through the connector. Assign it to yourself first, or complete it in the app.",
    );
  }
  if (assigneeId !== person.id) {
    throw new ToolError(
      "You can only mark your own tasks done through the connector. This task is assigned to someone else — ask them to complete it, or do it in the app.",
    );
  }
  return person.id;
}

export async function createTask(input: CreateTaskInput) {
  const title = (input.title ?? "").trim();
  if (!title) throw new ToolError("title is required.");
  const client = sb();
  const actor = await resolveActor(client);
  const projectId = input.project ? (await resolveProject(client, input.project)).id : null;
  const assigneeId = input.assignee ? (await resolvePerson(client, input.assignee)).id : null;
  const parentId = input.parent_task_id ? await resolveParentTask(client, input.parent_task_id) : null;
  const status: Status = input.status ?? "todo";
  // A task created already-done must belong to the person completing it, and is
  // credited to them (not the shared connector actor).
  const completedById = status === "done" ? await resolveCompleter(client, assigneeId, input.completed_by) : null;
  const row = {
    title,
    description: input.description || null,
    assignee_id: assigneeId,
    project_id: projectId,
    parent_task_id: parentId,
    priority: (input.priority ?? "medium") as Priority,
    status,
    due_date: assertDate(input.due_date, "due_date"),
    estimated_minutes: assertEstimate(input.estimated_minutes),
    created_by: actor,
    completed_at: status === "done" ? new Date().toISOString() : null,
    completed_by: completedById,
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
  estimated_minutes?: number | null;
  parent_task_id?: string | null;
  completed_by?: string;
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
  if (input.estimated_minutes !== undefined) patch.estimated_minutes = assertEstimate(input.estimated_minutes);
  if (input.project !== undefined) patch.project_id = input.project ? (await resolveProject(client, input.project)).id : null;
  if (input.assignee !== undefined) patch.assignee_id = input.assignee ? (await resolvePerson(client, input.assignee)).id : null;
  if (input.parent_task_id !== undefined) {
    patch.parent_task_id = input.parent_task_id ? await resolveParentTask(client, input.parent_task_id, input.task_id) : null;
  }
  if (input.status !== undefined) {
    patch.status = input.status;
    if (input.status !== "done") {
      // Reopening clears the completer; no identity needed.
      patch.completed_at = null;
      patch.completed_by = null;
    } else {
      const { data } = await client.from("tasks").select("completed_at, assignee_id").eq("id", input.task_id).maybeSingle();
      // You may only complete a task assigned to you, and it's credited to you.
      // Use the assignee this call lands on (if it's being changed in the same
      // update), otherwise the task's current assignee.
      const effectiveAssignee =
        input.assignee !== undefined
          ? (patch.assignee_id as string | null)
          : ((data?.assignee_id as string | null) ?? null);
      patch.completed_by = await resolveCompleter(client, effectiveAssignee, input.completed_by);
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

export async function completeTask(taskId: string, completedBy?: string) {
  return updateTask({ task_id: taskId, status: "done", completed_by: completedBy });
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
