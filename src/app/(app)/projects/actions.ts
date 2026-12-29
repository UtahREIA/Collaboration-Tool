"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentProfile } from "@/lib/auth";
import type { ActionResult, BulkDestroyResult, BulkRestoreResult, CreateResult } from "@/app/(app)/my-tasks/actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

// Rename a project. Admin-or-owner only, enforced by the rename_project RPC.
export async function renameProject(id: string, name: string): Promise<ActionResult> {
  const clean = (name ?? "").trim();
  if (!clean) return { error: "Project name is required." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rename_project", { p_id: id, p_name: clean });
  if (error) return { error: "Only an admin or the project owner can rename this project." };
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  revalidatePath("/", "layout"); // the sidebar lists project names
  return { ok: true };
}

// Clone a project as a reusable template: a new project (owned by the caller)
// with the same description and the same section structure, but NO tasks. The
// caller owns the new project, so the create_section RPC authorizes them to add
// its sections. Sections are copied in their saved order; create_section assigns
// each the next position, so the order is preserved. Returns the new id so the
// caller can open it. Best-effort on sections: a section that fails to copy is
// skipped rather than aborting the whole clone (the new project still exists).
export async function cloneProject(id: string): Promise<CreateResult> {
  if (!UUID_RE.test(id)) return { error: "Project not found or you don't have permission to copy it." };
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile) return { error: "You are signed out. Please sign in again." };

  const { data: src, error: readError } = await supabase
    .from("projects")
    .select("name, description")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!src) return { error: "Project not found or you don't have permission to copy it." };

  const { data: created, error } = await supabase
    .from("projects")
    .insert({ name: `${src.name} (copy)`, description: src.description ?? null, owner_id: profile.id })
    .select("id")
    .single();
  if (error || !created) return { error: error?.message ?? "Could not clone the project." };
  const newId = created.id as string;

  const { data: sections } = await supabase
    .from("sections")
    .select("name")
    .eq("project_id", id)
    .order("position");
  for (const s of sections ?? []) {
    await supabase.rpc("create_section", { p_project: newId, p_name: (s as { name: string }).name });
  }

  revalidatePath("/projects");
  revalidatePath("/", "layout"); // refresh the sidebar's project list
  return { ok: true, id: newId };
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

// Sections: named, ordered groupings inside a project. Create/rename/delete/
// reorder are admin-or-owner only (enforced by the SECURITY DEFINER RPCs).
// Deleting a section un-sections its tasks (FK set null), never deletes them.

export async function createSection(projectId: string, name: string): Promise<ActionResult> {
  const clean = (name ?? "").trim();
  if (!clean) return { error: "Section name is required." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_section", { p_project: projectId, p_name: clean });
  if (error) return { error: "Only an admin or the project owner can add sections." };
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function renameSection(projectId: string, id: string, name: string): Promise<ActionResult> {
  const clean = (name ?? "").trim();
  if (!clean) return { error: "Section name is required." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rename_section", { p_id: id, p_name: clean });
  if (error) return { error: "Only an admin or the project owner can rename sections." };
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function deleteSection(projectId: string, id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_section", { p_id: id });
  if (error) return { error: "Only an admin or the project owner can delete sections." };
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

// dir < 0 moves the section one slot earlier; dir >= 0 one slot later.
export async function moveSection(projectId: string, id: string, dir: number): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("move_section", { p_id: id, p_dir: dir < 0 ? -1 : 1 });
  if (error) return { error: "Only an admin or the project owner can reorder sections." };
  revalidatePath(`/projects/${projectId}`);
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

// Permanently delete many trashed projects at once (Trash "Delete selected forever").
// Loops the per-id permission-checked RPC so each deletion is still authorized
// individually; revalidates once at the end. Caps the batch to keep it bounded.
export async function destroyProjects(ids: string[]): Promise<BulkDestroyResult> {
  const unique = Array.from(new Set((ids ?? []).filter((id) => UUID_RE.test(id)))).slice(0, 500);
  if (unique.length === 0) return { error: "Nothing selected." };
  const supabase = await createClient();
  let deleted = 0;
  for (const id of unique) {
    const { error } = await supabase.rpc("destroy_project", { p_id: id });
    if (!error) deleted++;
  }
  revalidatePath("/projects");
  revalidatePath("/trash");
  if (deleted === 0) return { error: "Couldn't permanently delete the selected projects." };
  return { ok: true, deleted };
}

// Restore many trashed projects at once (Trash "Restore selected"). Loops the
// per-id permission-checked RPC so each restore is still authorized individually.
export async function restoreProjects(ids: string[]): Promise<BulkRestoreResult> {
  const unique = Array.from(new Set((ids ?? []).filter((id) => UUID_RE.test(id)))).slice(0, 500);
  if (unique.length === 0) return { error: "Nothing selected." };
  const supabase = await createClient();
  let restored = 0;
  for (const id of unique) {
    const { error } = await supabase.rpc("restore_project", { p_id: id });
    if (!error) restored++;
  }
  revalidatePath("/projects");
  revalidatePath("/trash");
  revalidatePath("/", "layout"); // restored projects return to the sidebar
  if (restored === 0) return { error: "Couldn't restore the selected projects." };
  return { ok: true, restored };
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
