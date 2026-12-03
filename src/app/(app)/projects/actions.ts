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
