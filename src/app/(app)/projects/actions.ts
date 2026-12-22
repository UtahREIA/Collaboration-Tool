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

// Team-wide star: admins only. A starred project is starred for EVERYONE.
// The admin check is enforced server-side by the set_project_starred RPC.
export async function toggleStar(id: string, starred: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_project_starred", { p_id: id, p_starred: starred });
  if (error) return { error: "Only admins can star a project for the team." };
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  revalidatePath("/", "layout"); // refresh the sidebar for everyone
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

// Archive (deactivate) or unarchive a project. Distinct from trash/delete:
// archiving keeps the project and its tasks forever, just hides it from the
// active lists and the connector's list_projects. Admin-or-owner only
// (enforced by the set_project_active RPC).
export async function setProjectActive(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_project_active", { p_id: id, p_active: active });
  if (error) return { error: "Only an admin or the project owner can archive a project." };
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  revalidatePath("/", "layout"); // refresh the sidebar for everyone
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
