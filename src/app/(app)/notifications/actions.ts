"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/app/(app)/my-tasks/actions";

function refresh() {
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

// RLS scopes both updates to the caller's own rows; zero rows (already read) is still success.
export async function markNotificationRead(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .is("read_at", null)
    .select("id");
  if (error) return { error: error.message };
  refresh();
  return { ok: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null)
    .select("id");
  if (error) return { error: error.message };
  refresh();
  return { ok: true };
}
