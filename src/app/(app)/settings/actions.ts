"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentProfile } from "@/lib/auth";
import { AVATAR_EXT, validateAvatar } from "@/lib/avatar";

export type ActionResult = { ok: true } | { error: string };

const SIGNED_OUT = "You are signed out.";

export async function updateMyProfile(input: {
  full_name: string; pronouns: string; job_title: string; about: string;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const profile = await currentProfile(supabase);
  if (!profile || !profile.auth_user_id) return { error: SIGNED_OUT };
  const full_name = (input.full_name ?? "").trim();
  if (!full_name) return { error: "Name is required." };
  const { data, error } = await supabase
    .from("profiles")
    .update({
      full_name,
      pronouns: (input.pronouns ?? "").trim(),
      job_title: (input.job_title ?? "").trim(),
      about: (input.about ?? "").trim(),
    })
    .eq("auth_user_id", profile.auth_user_id)
    .select("id");
  if (error || !data || data.length === 0) return { error: "Could not update your profile." };
  revalidatePath("/settings");
  return { ok: true };
}

export async function changePassword(newPassword: string, confirm: string): Promise<ActionResult> {
  if (typeof newPassword !== "string" || newPassword.length < 8) return { error: "Password must be at least 8 characters." };
  if (newPassword !== confirm) return { error: "Passwords do not match." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function uploadAvatar(formData: FormData): Promise<ActionResult> {
  const profile = await currentProfile(await createClient());
  if (!profile) return { error: SIGNED_OUT };
  const file = formData.get("file") as File | null;
  const invalid = validateAvatar(file);
  if (invalid) return { error: invalid };
  const f = file as File;
  const path = `${profile.id}.${AVATAR_EXT[f.type]}`;
  const bytes = new Uint8Array(await f.arrayBuffer());
  const admin = createAdminClient();
  const { error: upErr } = await admin.storage.from("avatars").upload(path, bytes, { contentType: f.type, upsert: true });
  if (upErr) return { error: "Upload failed. Try again." };
  const { data: pub } = admin.storage.from("avatars").getPublicUrl(path);
  const url = `${pub.publicUrl}?v=${Date.now()}`;
  const { error: updErr } = await admin.from("profiles").update({ avatar_url: url }).eq("id", profile.id);
  if (updErr) return { error: "Could not save your photo. Try again." };
  revalidatePath("/settings");
  revalidatePath("/", "layout");
  return { ok: true };
}
