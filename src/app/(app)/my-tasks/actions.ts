"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import type { Priority, Status } from "@/lib/types";
import { sendMail } from "@/lib/email";
import { parseMentions, type MentionablePerson } from "@/lib/mentions";
import { sanitizeWeekdays, RULES, type Rule, type CustomUnit } from "@/lib/recurrence";

// Expected failures are RETURNED (thrown messages are replaced by a digest in production builds).
export type ActionResult = { ok: true } | { error: string };

export type TaskInput = {
  title: string;
  description?: string | null;
  assignee_id?: string | null;
  project_id?: string | null;
  priority?: Priority;
  status?: Status;
  due_date?: string | null;
  estimated_minutes?: number | null;
  section_id?: string | null;
  parent_task_id?: string | null;
};
// created_by is deliberately absent: it is set on insert only and is immutable afterwards.
export type TaskPatch = Partial<TaskInput>;

const NOT_PERMITTED = "Task not found or you don't have permission to change it.";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanTitle(title: string | undefined): string | null {
  const t = (title ?? "").trim();
  return t || null;
}

// Optional extras applied only when creating a task from the New Task form:
// label links, subtasks (child tasks), and a repeat rule. All attach to the new task's id.
export type CreateExtras = {
  labelIds?: string[];
  subtasks?: string[];
  recurrence?: {
    rule: Rule;
    weekdays: number[];
    next_due: string | null;
    interval_n?: number;
    interval_unit?: CustomUnit;
  };
};

// createTask returns the new task's id so the form can open the task afterwards.
export type CreateResult = { ok: true; id: string } | { error: string };

export async function createTask(input: TaskInput, extras?: CreateExtras): Promise<CreateResult> {
  const title = cleanTitle(input.title);
  if (!title) return { error: "Title is required." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const status = input.status ?? "todo";
  const { data: created, error } = await supabase
    .from("tasks")
    .insert({
      title,
      description: input.description || null,
      assignee_id: input.assignee_id ?? null,
      project_id: input.project_id ?? null,
      priority: input.priority ?? "medium",
      status,
      completed_at: status === "done" ? new Date().toISOString() : null,
      due_date: input.due_date || null,
      estimated_minutes: input.estimated_minutes ?? null,
      section_id: input.section_id ?? null,
      created_by: profile.id,
      parent_task_id: input.parent_task_id ?? null,
    })
    .select("id")
    .single();
  if (error || !created) return { error: error?.message ?? "Could not create the task." };

  // Best-effort enrichment: the task already exists, so a failure here must not
  // fail creation. The user can adjust labels/subtasks on the task's page.
  const newId = created.id as string;
  const labelIds = Array.from(new Set((extras?.labelIds ?? []).filter((id) => UUID_RE.test(id))));
  if (labelIds.length > 0) {
    await supabase.from("task_labels").insert(labelIds.map((label_id) => ({ task_id: newId, label_id })));
  }
  const subs = (extras?.subtasks ?? []).map((t) => (t ?? "").trim()).filter(Boolean).slice(0, 50);
  if (subs.length > 0) {
    await supabase.from("tasks").insert(
      subs.map((t) => ({
        title: t,
        status: "todo",
        priority: "medium",
        completed_at: null,
        created_by: profile.id,
        parent_task_id: newId,
        project_id: input.project_id ?? null,
      })),
    );
  }
  const rec = extras?.recurrence;
  if (rec && RULES.includes(rec.rule) && rec.rule !== "none" && rec.next_due) {
    const fields = recurrenceFields(rec);
    if (!("error" in fields)) {
      await supabase.from("task_recurrence").insert({ task_id: newId, next_due: rec.next_due, ...fields });
    }
  }

  revalidatePath("/my-tasks");
  if (input.parent_task_id) revalidatePath(`/my-tasks/${input.parent_task_id}`);
  return { ok: true, id: newId };
}

// Which parts of a task a clone carries over. The new task's name is always set
// (defaulting to "<title> (copy)"); every other piece is opt-in, mirroring
// Asana's "Duplicate task" dialog. Priority, estimate and status are not toggles:
// the copy always keeps priority/estimate and is always created as a fresh todo.
// Recurrence and comments are never copied — a clone is a one-off, so a repeat
// rule would otherwise spawn a second active series.
export type CloneOptions = {
  name: string;
  description: boolean;
  assignee: boolean;
  subtasks: boolean;
  attachments: boolean;
  tags: boolean;
  project: boolean;
  dueDate: boolean;
  dependencies: boolean;
  parent: boolean;
};

// Defaults match Asana's dialog: description, subtasks, attachments, tags,
// project and parent on; assignee, due date and dependencies off.
export const CLONE_DEFAULTS: Omit<CloneOptions, "name"> = {
  description: true,
  assignee: false,
  subtasks: true,
  attachments: true,
  tags: true,
  project: true,
  dueDate: false,
  dependencies: false,
  parent: true,
};

// Clone an existing task into a fresh open copy, like Asana's "Duplicate". The
// caller chooses what carries over via CloneOptions; anything omitted falls back
// to CLONE_DEFAULTS. The copy is always a new todo (never done) owned by the
// current user. Everything after the core insert is best-effort: the task
// already exists, so a failure enriching it must not fail the clone. Returns the
// new id.
export async function cloneTask(id: string, options?: Partial<CloneOptions>): Promise<CreateResult> {
  if (!UUID_RE.test(id)) return { error: NOT_PERMITTED };
  const opts = { ...CLONE_DEFAULTS, ...options };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  // RLS scopes this read to tasks the user may see; a filtered-out row returns null.
  const { data: src, error: readError } = await supabase
    .from("tasks")
    .select(
      "title, description, assignee_id, project_id, priority, due_date, estimated_minutes, section_id, parent_task_id",
    )
    .eq("id", id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!src) return { error: NOT_PERMITTED };

  // A section only belongs to its project, so it travels with the project toggle.
  const keepProject = opts.project;
  const { data: created, error } = await supabase
    .from("tasks")
    .insert({
      title: cleanTitle(options?.name) ?? `${src.title} (copy)`,
      description: opts.description ? (src.description ?? null) : null,
      assignee_id: opts.assignee ? (src.assignee_id ?? null) : null,
      project_id: keepProject ? (src.project_id ?? null) : null,
      priority: src.priority ?? "medium",
      status: "todo",
      completed_at: null,
      due_date: opts.dueDate ? (src.due_date ?? null) : null,
      estimated_minutes: src.estimated_minutes ?? null,
      section_id: keepProject ? (src.section_id ?? null) : null,
      created_by: profile.id,
      parent_task_id: opts.parent ? (src.parent_task_id ?? null) : null,
    })
    .select("id")
    .single();
  if (error || !created) return { error: error?.message ?? "Could not duplicate the task." };
  const newId = created.id as string;
  const newProjectId = keepProject ? (src.project_id ?? null) : null;

  if (opts.tags) await cloneLabels(supabase, id, newId);
  if (opts.subtasks) await cloneSubtasks(supabase, id, newId, newProjectId, profile.id, opts);
  if (opts.attachments) await cloneAttachments(supabase, id, newId, profile.id);
  if (opts.dependencies) await cloneDependencies(supabase, id, newId);

  revalidatePath("/my-tasks");
  if (src.project_id && keepProject) revalidatePath(`/projects/${src.project_id}`);
  if (opts.parent && src.parent_task_id) revalidatePath(`/my-tasks/${src.parent_task_id}`);
  return { ok: true, id: newId };
}

type Db = Awaited<ReturnType<typeof createClient>>;

// Copy the task's tag (label) links onto the new task. Best-effort.
async function cloneLabels(supabase: Db, srcId: string, newId: string): Promise<void> {
  const { data: labels } = await supabase.from("task_labels").select("label_id").eq("task_id", srcId);
  if (labels && labels.length > 0) {
    await supabase
      .from("task_labels")
      .insert(labels.map((l) => ({ task_id: newId, label_id: (l as { label_id: string }).label_id })));
  }
}

// Copy direct children (one level deep) as fresh todos under the new task. Child
// assignee and due date follow the same toggles as the parent. Best-effort.
async function cloneSubtasks(
  supabase: Db,
  srcId: string,
  newId: string,
  newProjectId: string | null,
  profileId: string,
  opts: Omit<CloneOptions, "name">,
): Promise<void> {
  const { data: kids } = await supabase
    .from("tasks")
    .select("title, description, assignee_id, priority, due_date, estimated_minutes")
    .eq("parent_task_id", srcId)
    .eq("archived", false)
    .order("created_at", { ascending: true });
  if (!kids || kids.length === 0) return;
  await supabase.from("tasks").insert(
    kids.map((k) => ({
      title: k.title,
      description: opts.description ? (k.description ?? null) : null,
      assignee_id: opts.assignee ? (k.assignee_id ?? null) : null,
      project_id: newProjectId,
      priority: k.priority ?? "medium",
      status: "todo",
      completed_at: null,
      due_date: opts.dueDate ? (k.due_date ?? null) : null,
      estimated_minutes: k.estimated_minutes ?? null,
      created_by: profileId,
      parent_task_id: newId,
    })),
  );
}

// Deep-copy each attachment's file: download from storage under the old task's
// path, re-upload under the new task's path, then record the row. Per-file
// best-effort so one unreadable file doesn't sink the rest.
async function cloneAttachments(supabase: Db, srcId: string, newId: string, profileId: string): Promise<void> {
  const { data: atts } = await supabase
    .from("task_attachments")
    .select("path, filename, size_bytes, content_type")
    .eq("task_id", srcId);
  if (!atts || atts.length === 0) return;
  const admin = createAdminClient();
  for (const a of atts) {
    const att = a as { path: string; filename: string; size_bytes: number | null; content_type: string | null };
    try {
      const { data: blob, error: dlError } = await admin.storage.from("attachments").download(att.path);
      if (dlError || !blob) continue;
      const safe = att.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
      const newPath = `${newId}/${crypto.randomUUID()}-${safe}`;
      const { error: upError } = await admin.storage
        .from("attachments")
        .upload(newPath, blob, { contentType: att.content_type ?? undefined });
      if (upError) continue;
      await supabase.from("task_attachments").insert({
        task_id: newId,
        uploaded_by: profileId,
        path: newPath,
        filename: att.filename,
        size_bytes: att.size_bytes,
        content_type: att.content_type,
      });
    } catch {
      // ignore this file; the clone keeps the others
    }
  }
}

// Recreate the task's dependency edges on the clone: what it waits on, and what
// waits on it. Duplicate-key collisions are ignored. Best-effort.
async function cloneDependencies(supabase: Db, srcId: string, newId: string): Promise<void> {
  const [blockedBy, blocking] = await Promise.all([
    supabase.from("task_dependencies").select("depends_on_task_id").eq("task_id", srcId),
    supabase.from("task_dependencies").select("task_id").eq("depends_on_task_id", srcId),
  ]);
  const rows: { task_id: string; depends_on_task_id: string }[] = [];
  for (const r of blockedBy.data ?? []) {
    rows.push({ task_id: newId, depends_on_task_id: (r as { depends_on_task_id: string }).depends_on_task_id });
  }
  for (const r of blocking.data ?? []) {
    rows.push({ task_id: (r as { task_id: string }).task_id, depends_on_task_id: newId });
  }
  if (rows.length > 0) await supabase.from("task_dependencies").insert(rows);
}

export async function updateTask(id: string, patch: TaskPatch): Promise<ActionResult> {
  const supabase = await createClient();
  const next: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const title = cleanTitle(patch.title);
    if (!title) return { error: "Title is required." };
    next.title = title;
  }
  if (patch.description !== undefined) next.description = patch.description || null;
  if (patch.assignee_id !== undefined) next.assignee_id = patch.assignee_id;
  if (patch.project_id !== undefined) next.project_id = patch.project_id;
  if (patch.priority !== undefined) next.priority = patch.priority;
  if (patch.due_date !== undefined) next.due_date = patch.due_date || null;
  if (patch.estimated_minutes !== undefined) next.estimated_minutes = patch.estimated_minutes;
  if (patch.section_id !== undefined) next.section_id = patch.section_id;
  if (patch.status !== undefined) {
    next.status = patch.status;
    if (patch.status !== "done") {
      next.completed_at = null;
    } else {
      // Only stamp completed_at on the transition INTO done; keep an existing value.
      const { data, error } = await supabase.from("tasks").select("completed_at").eq("id", id).maybeSingle();
      if (error) return { error: error.message };
      if (!data) return { error: NOT_PERMITTED };
      next.completed_at = data.completed_at ?? new Date().toISOString();
    }
  }
  return write(id, next);
}

export async function setStatus(id: string, status: Status): Promise<ActionResult> {
  return updateTask(id, { status });
}

// Personal pin/favorite: each person stars their own tasks (RLS keeps stars
// private). Mirrors project stars. `starred` is the desired next state.
export async function toggleTaskStar(id: string, starred: boolean): Promise<ActionResult> {
  if (!UUID_RE.test(id)) return { error: NOT_PERMITTED };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  if (starred) {
    const { error } = await supabase.from("task_stars").insert({ profile_id: profile.id, task_id: id });
    if (error && error.code !== "23505") return { error: "Couldn't pin the task." }; // 23505 = already pinned
  } else {
    const { error } = await supabase.from("task_stars").delete().eq("profile_id", profile.id).eq("task_id", id);
    if (error) return { error: "Couldn't unpin the task." };
  }
  // Refresh the places a task appears. The client also calls router.refresh(),
  // which covers the exact page in view; these cover the rest.
  revalidatePath("/my-tasks");
  const { data: t } = await supabase.from("tasks").select("project_id").eq("id", id).maybeSingle();
  if (t?.project_id) revalidatePath(`/projects/${t.project_id}`);
  return { ok: true };
}

export async function trashTask(id: string): Promise<ActionResult> {
  return rpcTask("trash_task", id);
}

export async function restoreTask(id: string): Promise<ActionResult> {
  return rpcTask("restore_task", id);
}

export async function destroyTask(id: string): Promise<ActionResult> {
  return rpcTask("destroy_task", id);
}

// Existing Archive button: now moves the task to Trash (stamps archived_at).
export async function archiveTask(id: string): Promise<ActionResult> {
  return trashTask(id);
}

// Permission-checked SECURITY DEFINER RPCs; called with the user-session client so auth.uid() is set.
async function rpcTask(fn: "trash_task" | "restore_task" | "destroy_task", id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, { p_id: id });
  if (error) {
    const msg = { trash_task: "delete", restore_task: "restore", destroy_task: "permanently delete" }[fn];
    return { error: `Couldn't ${msg} the task.` };
  }
  revalidatePath("/my-tasks");
  revalidatePath("/trash");
  return { ok: true };
}

export type BulkDestroyResult = { ok: true; deleted: number } | { error: string };
export type BulkRestoreResult = { ok: true; restored: number } | { error: string };

// Permanently delete many trashed tasks at once (Trash "Delete selected forever").
// Loops the per-id permission-checked RPC so each deletion is still authorized
// individually; revalidates once at the end. Caps the batch to keep it bounded.
export async function destroyTasks(ids: string[]): Promise<BulkDestroyResult> {
  const unique = Array.from(new Set((ids ?? []).filter((id) => UUID_RE.test(id)))).slice(0, 500);
  if (unique.length === 0) return { error: "Nothing selected." };
  const supabase = await createClient();
  let deleted = 0;
  for (const id of unique) {
    const { error } = await supabase.rpc("destroy_task", { p_id: id });
    if (!error) deleted++;
  }
  revalidatePath("/my-tasks");
  revalidatePath("/trash");
  if (deleted === 0) return { error: "Couldn't permanently delete the selected tasks." };
  return { ok: true, deleted };
}

// Restore many trashed tasks at once (Trash "Restore selected"). Loops the
// per-id permission-checked RPC so each restore is still authorized individually.
export async function restoreTasks(ids: string[]): Promise<BulkRestoreResult> {
  const unique = Array.from(new Set((ids ?? []).filter((id) => UUID_RE.test(id)))).slice(0, 500);
  if (unique.length === 0) return { error: "Nothing selected." };
  const supabase = await createClient();
  let restored = 0;
  for (const id of unique) {
    const { error } = await supabase.rpc("restore_task", { p_id: id });
    if (!error) restored++;
  }
  revalidatePath("/my-tasks");
  revalidatePath("/trash");
  if (restored === 0) return { error: "Couldn't restore the selected tasks." };
  return { ok: true, restored };
}

export async function addComment(taskId: string, body: string): Promise<ActionResult> {
  const text = (body ?? "").trim();
  if (!text) return { error: "Comment can't be empty." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const { error } = await supabase.from("task_comments").insert({ task_id: taskId, author_id: profile.id, body: text });
  if (error) return { error: error.message };
  revalidatePath(`/my-tasks/${taskId}`);
  await notifyMentions(supabase, taskId, text, profile);
  return { ok: true };
}

export async function editComment(taskId: string, id: string, body: string): Promise<ActionResult> {
  const text = (body ?? "").trim();
  if (!text) return { error: "Comment can't be empty." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const { data, error } = await supabase.from("task_comments").update({ body: text }).eq("id", id).select("id");
  if (error || !data || data.length === 0) return { error: "Couldn't update the comment." };
  revalidatePath(`/my-tasks/${taskId}`);
  return { ok: true };
}

export async function deleteComment(taskId: string, id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const { data, error } = await supabase.from("task_comments").delete().eq("id", id).select("id");
  if (error || !data || data.length === 0) return { error: "Not found or not permitted." };
  revalidatePath(`/my-tasks/${taskId}`);
  return { ok: true };
}

export async function toggleReaction(taskId: string, commentId: string, emoji: string): Promise<ActionResult> {
  if (typeof emoji !== "string" || !emoji || emoji.length > 8) return { error: "Invalid reaction." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const me = profile.id;
  const { data: existing } = await supabase
    .from("comment_reactions")
    .select("id")
    .eq("comment_id", commentId)
    .eq("profile_id", me)
    .eq("emoji", emoji)
    .maybeSingle();
  const { error } = existing
    ? await supabase.from("comment_reactions").delete().eq("id", existing.id)
    : await supabase.from("comment_reactions").insert({ comment_id: commentId, profile_id: me, emoji });
  if (error) return { error: "Couldn't update the reaction." };
  revalidatePath(`/my-tasks/${taskId}`);
  return { ok: true };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Best-effort: nothing in here may fail the comment.
async function notifyMentions(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
  text: string,
  profile: { id: string; full_name?: string | null; email: string },
): Promise<void> {
  try {
    const { data: people, error } = await supabase.from("people").select("id, full_name, email").eq("active", true);
    if (error || !people) return;
    const mentioned = parseMentions(text, people as MentionablePerson[]).filter((p) => p.id !== profile.id);
    if (mentioned.length === 0) return;
    const { data: task } = await supabase.from("tasks").select("title").eq("id", taskId).maybeSingle();
    const taskTitle = task?.title ?? "a task";
    const link = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/my-tasks/${taskId}`;
    const who = profile.full_name || profile.email;
    const snippet = text.slice(0, 200);
    for (const p of mentioned) {
      try { await supabase.rpc("notify_user", { p_recipient: p.id, p_type: "mentioned", p_task: taskId, p_body: snippet }); } catch { /* ignore */ }
      if (!p.email) continue;
      try {
        await sendMail({
          to: p.email,
          subject: `${who} mentioned you on "${taskTitle}"`,
          text: `${who} mentioned you in a comment on "${taskTitle}":\n\n${snippet}\n\n${link}`,
          html: `<p>${esc(who)} mentioned you in a comment on "${esc(taskTitle)}":</p><blockquote>${esc(snippet)}</blockquote><p><a href="${esc(link)}">${esc(link)}</a></p>`,
        });
      } catch {
        // ignore send failure
      }
    }
  } catch {
    // ignore: mentions never fail the comment
  }
}

async function write(id: string, patch: Record<string, unknown>): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update(patch).eq("id", id).select("id, project_id");
  if (error) return { error: error.message };
  // RLS filtering a row out returns success with zero rows; surface it.
  if (!data || data.length === 0) return { error: NOT_PERMITTED };
  revalidatePath("/my-tasks");
  // Completing a recurring task fires a DB trigger that spawns the next open
  // instance onto the project board, so refresh that board too — otherwise the
  // new copy lands in the database but the board doesn't repaint to show it.
  const projectId = (data[0] as { project_id: string | null }).project_id;
  if (projectId) revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function addDependency(taskId: string, dependsOnId: string): Promise<ActionResult> {
  if (!UUID_RE.test(taskId) || !UUID_RE.test(dependsOnId)) return { error: "Invalid task." };
  if (taskId === dependsOnId) return { error: "A task can't depend on itself." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  // Direct reverse edge (B already depends on A) would be a 2-cycle.
  const { data: reverse, error: reverseError } = await supabase
    .from("task_dependencies")
    .select("task_id")
    .eq("task_id", dependsOnId)
    .eq("depends_on_task_id", taskId)
    .maybeSingle();
  if (reverseError) return { error: "Couldn't add the dependency." };
  if (reverse) return { error: "That task already depends on this one." };
  const { error } = await supabase.from("task_dependencies").insert({ task_id: taskId, depends_on_task_id: dependsOnId });
  if (error) {
    if (error.code === "23505") return { error: "That dependency already exists." };
    return { error: "Couldn't add the dependency." };
  }
  revalidatePath(`/my-tasks/${taskId}`);
  revalidatePath(`/my-tasks/${dependsOnId}`);
  return { ok: true };
}

export async function removeDependency(taskId: string, dependsOnId: string): Promise<ActionResult> {
  if (!UUID_RE.test(taskId) || !UUID_RE.test(dependsOnId)) return { error: "Invalid task." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const { error } = await supabase
    .from("task_dependencies")
    .delete()
    .eq("task_id", taskId)
    .eq("depends_on_task_id", dependsOnId);
  if (error) return { error: "Couldn't remove the dependency." };
  revalidatePath(`/my-tasks/${taskId}`);
  revalidatePath(`/my-tasks/${dependsOnId}`);
  return { ok: true };
}

const CUSTOM_UNITS: CustomUnit[] = ["day", "week", "month"];

/** Validate + normalize recurrence columns. Interval columns are null for non-custom rules;
 *  weekdays are kept only for weekly or custom-by-week. */
function recurrenceFields(input: {
  rule: Rule;
  weekdays: number[];
  interval_n?: number;
  interval_unit?: CustomUnit;
}):
  | { rule: Rule; weekdays: number[] | null; interval_n: number | null; interval_unit: CustomUnit | null }
  | { error: string } {
  if (input.rule === "custom") {
    const n = input.interval_n;
    if (!input.interval_unit || !CUSTOM_UNITS.includes(input.interval_unit)) {
      return { error: "Pick day, week or month for the custom repeat." };
    }
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 365) {
      return { error: "Custom repeat interval must be between 1 and 365." };
    }
    return {
      rule: "custom",
      weekdays: input.interval_unit === "week" ? sanitizeWeekdays(input.weekdays) : null,
      interval_n: n,
      interval_unit: input.interval_unit,
    };
  }
  return {
    rule: input.rule,
    weekdays: input.rule === "weekly" ? sanitizeWeekdays(input.weekdays) : null,
    interval_n: null,
    interval_unit: null,
  };
}

export async function setRecurrence(
  taskId: string,
  input: { rule: Rule; weekdays: number[]; next_due: string | null; interval_n?: number; interval_unit?: CustomUnit },
): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  if (!RULES.includes(input.rule)) return { error: "Invalid repeat option." };
  if (input.rule !== "none" && !input.next_due) return { error: "Pick the next date for the repeat." };
  const fields = recurrenceFields(input);
  if ("error" in fields) return { error: fields.error };
  const row = {
    task_id: taskId,
    ...fields,
    next_due: input.rule === "none" ? null : input.next_due,
  };
  const { error } = await supabase.from("task_recurrence").upsert(row, { onConflict: "task_id" }).select("task_id");
  if (error) return { error: "Could not save the repeat settings." };
  revalidatePath(`/my-tasks/${taskId}`);
  return { ok: true };
}
