"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import type { ActionResult } from "@/app/(app)/my-tasks/actions";

const SIGNED_OUT = "You are signed out. Please sign in again.";
const DEFAULT_COLOR = "#64748b";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createLabel(name: string, color: string): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: SIGNED_OUT };
  const trimmed = (name ?? "").trim();
  if (!trimmed) return { error: "Label name is required." };
  if (trimmed.length > 40) return { error: "Label name must be 40 characters or fewer." };
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : DEFAULT_COLOR;
  const { error } = await supabase.from("labels").insert({ name: trimmed, color: safeColor }).select("id");
  if (error) {
    if (error.code === "23505") return { error: "A label with that name already exists." };
    return { error: "Could not create the label." };
  }
  return { ok: true };
}

export async function setTaskLabels(taskId: string, labelIds: string[]): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: SIGNED_OUT };
  if (!UUID_RE.test(taskId ?? "")) return { error: "Invalid task." };
  const ids = Array.from(new Set((labelIds ?? []).filter((id) => UUID_RE.test(id))));
  const { error: delError } = await supabase.from("task_labels").delete().eq("task_id", taskId);
  if (delError) return { error: "Could not update labels." };
  if (ids.length > 0) {
    const { error } = await supabase
      .from("task_labels")
      .insert(ids.map((label_id) => ({ task_id: taskId, label_id })));
    if (error) return { error: "Could not update labels." };
  }
  revalidatePath(`/my-tasks/${taskId}`);
  return { ok: true };
}

export async function deleteLabel(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: SIGNED_OUT };
  if (!UUID_RE.test(id ?? "")) return { error: "Invalid label." };
  const { data, error } = await supabase.from("labels").delete().eq("id", id).select("id");
  if (error) return { error: "Could not delete the label." };
  if (!data || data.length === 0) return { error: "Only admins can delete labels." };
  revalidatePath("/", "layout");
  return { ok: true };
}
