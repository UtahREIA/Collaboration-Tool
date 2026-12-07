"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import type { ActionResult } from "@/app/(app)/my-tasks/actions";

const MAX_BYTES = 25 * 1024 * 1024;

export async function createAttachmentUpload(
  taskId: string,
  filename: string,
  size: number,
  contentType: string,
): Promise<{ error: string } | { path: string; token: string }> {
  void contentType;
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile || profile.active === false) return { error: "You are signed out." };
  if (!filename || !filename.trim()) return { error: "File name is required." };
  if (!(size > 0 && size <= MAX_BYTES)) return { error: "File must be 25 MB or smaller." };

  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const path = `${taskId}/${crypto.randomUUID()}-${safe}`;
  const { data, error } = await createAdminClient().storage.from("attachments").createSignedUploadUrl(path);
  if (error || !data) return { error: "Could not start the upload." };
  return { path: data.path, token: data.token };
}

export async function confirmAttachment(input: {
  taskId: string;
  path: string;
  filename: string;
  size: number;
  contentType: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile || profile.active === false) return { error: "You are signed out." };
  if (!input.path.startsWith(input.taskId + "/")) return { error: "Invalid attachment path." };
  const { data, error } = await supabase
    .from("task_attachments")
    .insert({
      task_id: input.taskId,
      uploaded_by: profile.id,
      path: input.path,
      filename: input.filename.slice(0, 200),
      size_bytes: input.size,
      content_type: input.contentType,
    })
    .select("id");
  if (error || !data || data.length === 0) return { error: "Could not save the attachment." };
  revalidatePath(`/my-tasks/${input.taskId}`);
  return { ok: true };
}

export async function removeAttachment(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile || profile.active === false) return { error: "You are signed out." };
  const { data, error } = await supabase
    .from("task_attachments")
    .delete()
    .eq("id", id)
    .select("task_id, path");
  if (error || !data || data.length === 0) return { error: "Not found or not permitted." };
  const deleted = data[0] as { task_id: string; path: string };
  try {
    await createAdminClient().storage.from("attachments").remove([deleted.path]);
  } catch {}
  revalidatePath(`/my-tasks/${deleted.task_id}`);
  return { ok: true };
}

export async function signedDownloadUrl(path: string): Promise<string | null> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile || profile.active === false) return null;
  const { data: row } = await supabase
    .from("task_attachments")
    .select("id")
    .eq("path", path)
    .limit(1)
    .maybeSingle();
  if (!row) return null;
  const { data } = await createAdminClient().storage.from("attachments").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
