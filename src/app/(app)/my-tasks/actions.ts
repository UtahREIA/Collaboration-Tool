"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import type { Priority, Status, Task } from "@/lib/types";

export type TaskInput = {
  title: string;
  description?: string | null;
  assignee_id?: string | null;
  project_id?: string | null;
  priority?: Priority;
  due_date?: string | null;
};
// created_by is deliberately absent: it is set on insert only and is immutable afterwards.
export type TaskPatch = Partial<TaskInput>;

function cleanTitle(title: string | undefined): string {
  const t = (title ?? "").trim();
  if (!t) throw new Error("Title is required");
  return t;
}

async function update(id: string, patch: Record<string, unknown>) {
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/my-tasks");
}

export async function createTask(input: TaskInput): Promise<Task> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) throw new Error("Not signed in");
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      title: cleanTitle(input.title),
      description: input.description || null,
      assignee_id: input.assignee_id ?? null,
      project_id: input.project_id ?? null,
      priority: input.priority ?? "medium",
      status: "todo",
      due_date: input.due_date || null,
      created_by: profile.id,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  revalidatePath("/my-tasks");
  return data as Task;
}

export async function updateTask(id: string, patch: TaskPatch): Promise<void> {
  const next: Record<string, unknown> = {};
  if (patch.title !== undefined) next.title = cleanTitle(patch.title);
  if (patch.description !== undefined) next.description = patch.description || null;
  if (patch.assignee_id !== undefined) next.assignee_id = patch.assignee_id;
  if (patch.project_id !== undefined) next.project_id = patch.project_id;
  if (patch.priority !== undefined) next.priority = patch.priority;
  if (patch.due_date !== undefined) next.due_date = patch.due_date || null;
  await update(id, next);
}

export async function setStatus(id: string, status: Status): Promise<void> {
  await update(id, {
    status,
    completed_at: status === "done" ? new Date().toISOString() : null,
  });
}

export async function archiveTask(id: string): Promise<void> {
  await update(id, { archived: true });
}
