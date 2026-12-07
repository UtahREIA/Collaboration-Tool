"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import type { Priority, Status } from "@/lib/types";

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
  parent_task_id?: string | null;
};
// created_by is deliberately absent: it is set on insert only and is immutable afterwards.
export type TaskPatch = Partial<TaskInput>;

const NOT_PERMITTED = "Task not found or you don't have permission to change it.";

function cleanTitle(title: string | undefined): string | null {
  const t = (title ?? "").trim();
  return t || null;
}

export async function createTask(input: TaskInput): Promise<ActionResult> {
  const title = cleanTitle(input.title);
  if (!title) return { error: "Title is required." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const status = input.status ?? "todo";
  const { error } = await supabase.from("tasks").insert({
    title,
    description: input.description || null,
    assignee_id: input.assignee_id ?? null,
    project_id: input.project_id ?? null,
    priority: input.priority ?? "medium",
    status,
    completed_at: status === "done" ? new Date().toISOString() : null,
    due_date: input.due_date || null,
    created_by: profile.id,
    parent_task_id: input.parent_task_id ?? null,
  });
  if (error) return { error: error.message };
  revalidatePath("/my-tasks");
  if (input.parent_task_id) revalidatePath(`/my-tasks/${input.parent_task_id}`);
  return { ok: true };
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

export async function archiveTask(id: string): Promise<ActionResult> {
  return write(id, { archived: true });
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
  return { ok: true };
}

async function write(id: string, patch: Record<string, unknown>): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update(patch).eq("id", id).select("id");
  if (error) return { error: error.message };
  // RLS filtering a row out returns success with zero rows; surface it.
  if (!data || data.length === 0) return { error: NOT_PERMITTED };
  revalidatePath("/my-tasks");
  return { ok: true };
}
