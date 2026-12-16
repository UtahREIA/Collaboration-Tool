"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import type { ActionResult } from "@/app/(app)/my-tasks/actions";

export async function createProject(input: { name: string; description?: string | null }): Promise<ActionResult> {
  const name = (input.name ?? "").trim();
  if (!name) return { error: "Project name is required." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  const { error } = await supabase
    .from("projects")
    .insert({ name, description: input.description?.trim() || null, owner_id: profile.id });
  if (error) return { error: error.message };
  revalidatePath("/projects");
  return { ok: true };
}

// Personal favorite: each person stars their own projects (RLS keeps stars private).
export async function toggleStar(id: string, starred: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };
  if (starred) {
    const { error } = await supabase.from("project_stars").insert({ profile_id: profile.id, project_id: id });
    if (error && error.code !== "23505") return { error: "Couldn't star the project." }; // 23505 = already starred
  } else {
    const { error } = await supabase.from("project_stars").delete().eq("profile_id", profile.id).eq("project_id", id);
    if (error) return { error: "Couldn't remove the star." };
  }
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  revalidatePath("/", "layout"); // refresh the sidebar
  return { ok: true };
}

// Team-wide pin: admins only; pinned projects float to the top for everyone.
export async function togglePin(id: string, pinned: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_project_pinned", { p_id: id, p_pinned: pinned });
  if (error) return { error: "Only admins can pin a project for the team." };
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function trashProject(id: string): Promise<ActionResult> {
  return rpcProject("trash_project", id);
}

export async function restoreProject(id: string): Promise<ActionResult> {
  return rpcProject("restore_project", id);
}

export async function destroyProject(id: string): Promise<ActionResult> {
  return rpcProject("destroy_project", id);
}

// Permission-checked SECURITY DEFINER RPCs; called with the user-session client so auth.uid() is set.
async function rpcProject(
  fn: "trash_project" | "restore_project" | "destroy_project",
  id: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, { p_id: id });
  if (error) {
    const msg = { trash_project: "delete", restore_project: "restore", destroy_project: "permanently delete" }[fn];
    return { error: `Couldn't ${msg} the project.` };
  }
  revalidatePath("/projects");
  revalidatePath("/trash");
  return { ok: true };
}
